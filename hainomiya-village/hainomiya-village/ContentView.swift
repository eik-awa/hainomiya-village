//
//  ContentView.swift
//  hainomiya-village
//
//  Created by eiki ogawa on 2026/07/26.
//

import SwiftUI
import WebKit
import StoreKit

struct ContentView: View {
    /// 第二章を購入した人には、画面下のバナー広告を出さない(購入の特典)。
    @ObservedObject private var store = ChapterStore.shared

    var body: some View {
        VStack(spacing: 0) {
            WebView(url: Bundle.main.url(forResource: "index", withExtension: "html"))
                .ignoresSafeArea(edges: [.top, .horizontal])
            if !store.owned {
                AdBannerView(adUnitID: LevelPlayConfig.bannerAdUnitID)
                    .frame(height: 50)
            }
        }
        .ignoresSafeArea(edges: .top)
    }
}

struct WebView: UIViewControllerRepresentable {
    let url: URL?

    func makeUIViewController(context: Context) -> WebViewController {
        WebViewController(htmlURL: url)
    }

    func updateUIViewController(_ uiViewController: WebViewController, context: Context) {}
}

/// Hosts the game's WKWebView and bridges the in-page "ヒント" unlock buttons: the
/// page posts a hint id via `hintReward`, and once the rewarded ad has been watched
/// (subject to the daily limit / cooldown) we call back into `unlockHint(id)` in the page's JS.
/// Also handles auto-save/restore via `saveState` and `clearSave` message handlers,
/// and forwards play statistics posted to `track` (`{event, ...params}`) to Firebase Analytics.
final class WebViewController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private var webView: WKWebView!
    private let htmlURL: URL?
    private var inlineAd: InlineAdSlotController?
    private static let saveKey = SaveSync.key
    /// iCloud のしおり。iCloud の権限がない・サインインしていないときは、この端末の中だけで動く(害はない)。
    private let cloud = NSUbiquitousKeyValueStore.default

    init(htmlURL: URL?) {
        self.htmlURL = htmlURL
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func loadView() {
        let contentController = WKUserContentController()
        contentController.add(self, name: "hintReward")
        contentController.add(self, name: "saveState")
        contentController.add(self, name: "clearSave")
        contentController.add(self, name: "requestReview")
        contentController.add(self, name: "adSlot")
        contentController.add(self, name: "audio")
        contentController.add(self, name: "track")
        contentController.add(self, name: "openURL")
        contentController.add(self, name: "chapter2")
        contentController.add(self, name: "haptic")
        contentController.add(self, name: "shareSave")
        let config = WKWebViewConfiguration()
        config.userContentController = contentController
        config.mediaTypesRequiringUserActionForPlayback = []
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        // 画面の左端から右へスワイプで「もどる」。ページ内の履歴(pushState)をさかのぼり、JS 側の popstate で描画し直す。
        webView.allowsBackForwardNavigationGestures = true
        self.webView = webView
        view = webView
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        if let htmlURL {
            webView.loadFileURL(htmlURL, allowingReadAccessTo: htmlURL.deletingLastPathComponent())
        }

        inlineAd = InlineAdSlotController(webView: webView, presenter: self)

        let rewarded = RewardedHintController.shared
        rewarded.onUnlock = { [weak self] hintID in
            let safeID = hintID.replacingOccurrences(of: "\\", with: "\\\\")
                .replacingOccurrences(of: "'", with: "\\'")
            self?.webView.evaluateJavaScript("unlockHint('\(safeID)')")
        }
        rewarded.onStatusChange = { [weak self] in self?.pushAdStatus() }
        rewarded.onFinish = { [weak self] in self?.webView.evaluateJavaScript("resumeAudio()") }
        let store = ChapterStore.shared
        store.onChange = { [weak self] in self?.pushChapter2State() }
        store.start()

        // 入れ直した直後などは、iCloud のしおりが起動よりあとに届く。まだ何も見つけていなければ、それで続きから始める。
        NotificationCenter.default.addObserver(forName: NSUbiquitousKeyValueStore.didChangeExternallyNotification, object: cloud, queue: .main) { [weak self] _ in
            self?.adoptLateCloudSave()
        }
        cloud.synchronize()

        // 日付またはインターバルが変わっている可能性があるので、前面に戻るたびに状態を送り直す。
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            self?.pushAdStatus()
        }
    }

    /// 広告の残り回数とインターバルをページ側に渡す(ノートの表示用)。制限の判定自体はネイティブ側が行う。
    private func pushAdStatus() {
        let status = RewardedHintController.shared.status
        webView.evaluateJavaScript("setAdStatus(\(status.remaining),\(status.cooldownUntilMs))")
    }

    /// 第二章を持っているか、価格、デバッグ端末か、手続き中かをページ側に渡す。
    private func pushChapter2State(busy: Bool = false) {
        let state = ChapterStore.shared.pageState(busy: busy)
        guard let data = try? JSONSerialization.data(withJSONObject: state),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("typeof setChapter2State==='function'&&setChapter2State(\(json))")
    }

    private func handleChapter2(_ action: String) {
        Task { @MainActor in
            let store = ChapterStore.shared
            switch action {
            case "purchase":
                switch await store.purchase() {
                case .failed(let message):
                    showAlert("購入できませんでした", message)
                case .pending:
                    showAlert("購入の承認待ちです", "承認されると、自動で第二章が開きます。")
                case .purchased, .cancelled:
                    break
                }
            case "restore":
                if await !store.restore() {
                    showAlert("復元できる購入がありません", "この Apple アカウントで第二章を購入した記録が見つかりませんでした。")
                }
            case "debugUnlock":
                await store.debugUnlock()
            default:
                break
            }
            pushChapter2State()
            webView.evaluateJavaScript("resumeAudio()", completionHandler: nil)
        }
    }

    private func showAlert(_ title: String, _ message: String) {
        let alert = UIAlertController(title: title, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        present(alert, animated: true)
    }

    // MARK: - WKNavigationDelegate

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pushAdStatus()
        pushChapter2State()
        // この端末と iCloud のしおりのうち、進んでいるほうで続きから
        if let savedCode = SaveSync.pick(local: UserDefaults.standard.string(forKey: Self.saveKey),
                                         cloud: cloud.string(forKey: Self.saveKey)) {
            restore(savedCode)
        }
        webView.evaluateJavaScript("startAudioIfNeeded()")
    }

    private func restore(_ code: String) {
        let safe = code
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "'", with: "\\'")
        webView.evaluateJavaScript("nativeAutoRestore('\(safe)')")
    }

    private func adoptLateCloudSave() {
        let local = UserDefaults.standard.string(forKey: Self.saveKey)
        guard let remote = cloud.string(forKey: Self.saveKey),
              SaveSync.shouldAdoptLate(local: local, cloud: remote) else { return }
        UserDefaults.standard.set(remote, forKey: Self.saveKey)
        restore(remote)
    }

    /// しおりを共有シートで送る(メモ・メール・ファイルなど、好きな場所に保存できる)。
    private func shareSave(_ text: String) {
        let sheet = UIActivityViewController(activityItems: [text], applicationActivities: nil)
        // iPad では、共有シートを画面の右上から出す
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.maxX - 60, y: view.safeAreaInsets.top + 20, width: 1, height: 1)
        sheet.completionWithItemsHandler = { [weak self] _, _, _, _ in
            self?.webView.evaluateJavaScript("resumeAudio()")
        }
        present(sheet, animated: true)
    }

    // MARK: - WKUIDelegate

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "キャンセル", style: .cancel) { [weak self] _ in
            completionHandler(false)
            self?.webView.evaluateJavaScript("resumeAudio()")
        })
        alert.addAction(UIAlertAction(title: "やり直す", style: .destructive) { _ in completionHandler(true) })
        present(alert, animated: true)
    }

    // MARK: - Review

    /// レビュー依頼。場面は中盤の山場("milestone")とエンディング到達後("ending")。
    /// 同じバージョンでは場面ごとに一度だけ依頼する(表示可否と年間の回数は iOS が判断する)。
    /// エンディングの記録の名前は前の版と同じにして、すでに頼んだ人に同じ版で二度頼まない。
    private func requestReviewOncePerVersion(reason: String) {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        let key: String
        switch reason {
        case "milestone": key = "review_requested_version_milestone"
        default: key = "review_requested_version"
        }
        guard UserDefaults.standard.string(forKey: key) != version,
              let scene = view.window?.windowScene else { return }
        UserDefaults.standard.set(version, forKey: key)
        AppStore.requestReview(in: scene)
    }

    // MARK: - WKScriptMessageHandler

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        switch message.name {
        case "saveState":
            if let code = message.body as? String {
                UserDefaults.standard.set(code, forKey: Self.saveKey)
                cloud.set(code, forKey: Self.saveKey)
            }
        case "clearSave":
            // 「最初からやり直す」。iCloud のしおりも消す(ほかの端末で続きが出てこないように)
            UserDefaults.standard.removeObject(forKey: Self.saveKey)
            cloud.removeObject(forKey: Self.saveKey)
            cloud.synchronize()
        case "shareSave":
            if let text = message.body as? String { shareSave(text) }
        case "adSlot":
            // ページ内の広告枠の位置(ドキュメント座標)。visible=false か不正な値なら隠す。
            guard let dict = message.body as? [String: Any],
                  dict["visible"] as? Bool == true,
                  let x = (dict["x"] as? NSNumber)?.doubleValue,
                  let y = (dict["y"] as? NSNumber)?.doubleValue,
                  let w = (dict["w"] as? NSNumber)?.doubleValue,
                  let h = (dict["h"] as? NSNumber)?.doubleValue else {
                inlineAd?.update(slot: nil)
                return
            }
            inlineAd?.update(slot: CGRect(x: x, y: y, width: w, height: h))
        case "track":
            // ページ側の計測(ページの発見・0件の検索・ヒント・結末など)。名前と値は AnalyticsEvent で整える。
            if let event = AnalyticsEvent(messageBody: message.body) {
                GameAnalytics.log(event)
            }
        case "audio":
            NativeAudioController.shared.handle(message.body)
        case "requestReview":
            requestReviewOncePerVersion(reason: message.body as? String ?? "ending")
        case "openURL":
            // 調査ノートの「ほかのアプリ」から、App Store のページを開く(https だけを通す)
            guard let s = message.body as? String, let url = URL(string: s), url.scheme == "https" else { return }
            UIApplication.shared.open(url)
        case "chapter2":
            guard let action = message.body as? String else { return }
            handleChapter2(action)
        case "haptic":
            // ページの発見・合言葉の正解/不正解・0件の手応え。端末の設定で振動を切っていれば鳴らない。
            switch message.body as? String {
            case "found": UIImpactFeedbackGenerator(style: .light).impactOccurred()
            case "ok": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "ng": UINotificationFeedbackGenerator().notificationOccurred(.error)
            case "miss": UIImpactFeedbackGenerator(style: .soft).impactOccurred(intensity: 0.5)
            default: break
            }
        case "hintReward":
            guard let hintID = message.body as? String else { return }
            RewardedHintController.shared.requestHint(hintID, from: self)
        default:
            break
        }
    }
}

#Preview {
    ContentView()
}
