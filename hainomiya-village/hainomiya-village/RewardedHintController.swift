//
//  RewardedHintController.swift
//  hainomiya-village
//
//  ヒント解放用のリワード広告(Unity LevelPlay)。視聴回数の制限は RewardLimiter.swift。
//  広告の結果は `hint_ad` として計測する(GameAnalytics)。
//

import UIKit
import IronSource

/// リワード広告の読み込み・表示と、視聴後のヒント解放を担当する。
final class RewardedHintController: NSObject, LPMRewardedAdDelegate {
    static let shared = RewardedHintController()

    /// ヒント解放を通知する(hint id)。ページ側 JS の unlockHint へ橋渡しする。
    var onUnlock: ((String) -> Void)?
    /// 残り回数やインターバルが変わったときに呼ばれる。
    var onStatusChange: (() -> Void)?
    /// 広告やダイアログがネイティブ側で閉じたときに呼ばれる(BGM 復帰用)。
    var onFinish: (() -> Void)?

    let limiter = RewardLimiter()

    private var ad: LPMRewardedAd?
    private var isLoading = false
    private var pendingHintID: String?
    /// 報酬を受け取ったか(閉じたときに「報酬なしで閉じた」を見分ける計測用)。
    private var pendingRewarded = false

    private override init() { super.init() }

    /// シミュレータとデバッグ端末では本番広告を出さず、制限だけ適用して即解放する。
    private var usesRealAds: Bool {
        #if targetEnvironment(simulator)
        return false
        #else
        return !DebugDeviceConfig.isDebugDevice
        #endif
    }

    // MARK: - Status

    /// ページ側へ渡す状態: (今日の残り回数, インターバル終了時刻[epoch ms]。無ければ 0)
    var status: (remaining: Int, cooldownUntilMs: Int64) {
        let remaining = limiter.remaining()
        if case .cooldown(let until) = limiter.availability() {
            return (remaining, Int64(until.timeIntervalSince1970 * 1000))
        }
        return (remaining, 0)
    }

    // MARK: - Loading

    /// SDK 初期化完了後に呼ぶ。広告が未ロードなら読み込みを始める。
    func preload() {
        guard usesRealAds, LevelPlayAdsController.shared.isInitialized else { return }
        guard !isLoading, ad?.isAdReady() != true else { return }
        let newAd = LPMRewardedAd(adUnitId: LevelPlayConfig.rewardedAdUnitID)
        newAd.setDelegate(self)
        ad = newAd
        isLoading = true
        newAd.loadAd()
    }

    /// 広告の結果を計測する。result: blocked_daily / blocked_cooldown / not_ready / no_ads /
    /// shown / rewarded / display_failed / closed_no_reward / load_failed
    private func logResult(_ result: String, hintID: String? = nil, extra: [String: Any] = [:]) {
        var params: [String: Any] = ["result": result, "count_today": limiter.count()]
        if let hintID { params.merge(Self.hintParams(hintID)) { a, _ in a } }
        params.merge(extra) { a, _ in a }
        GameAnalytics.log("hint_ad", params)
    }

    /// ヒント ID("<目標の番号>_<ヒントの番号>")を計測のパラメータにする。
    static func hintParams(_ hintID: String) -> [String: Any] {
        let parts = hintID.split(separator: "_").compactMap { Int($0) }
        guard parts.count == 2 else { return ["hint_id": hintID] }
        return ["milestone": parts[0], "hint": parts[1]]
    }

    private func scheduleRetry() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self] in
            self?.preload()
        }
    }

    // MARK: - Request

    func requestHint(_ hintID: String, from presenter: UIViewController) {
        guard pendingHintID == nil else { return }

        switch limiter.availability() {
        case .dailyLimit:
            logResult("blocked_daily", hintID: hintID)
            showAlert("本日の視聴上限です", "広告を見て解放できるのは1日\(RewardLimiter.dailyLimit)回までです。明日またお試しください。", on: presenter)
            return
        case .cooldown(let until):
            logResult("blocked_cooldown", hintID: hintID, extra: ["minutes_left": max(0, Int(until.timeIntervalSinceNow / 60))])
            let time = DateFormatter.localizedString(from: until, dateStyle: .none, timeStyle: .short)
            showAlert("インターバル中です", "広告は\(RewardLimiter.burstSize)回視聴するごとに\(RewardLimiter.cooldownText)あけてください。\n\(time)以降に視聴できます。", on: presenter)
            return
        case .available:
            break
        }

        guard usesRealAds else {
            logResult("no_ads", hintID: hintID)
            grant(hintID)
            return
        }

        guard let ad, ad.isAdReady() else {
            logResult("not_ready", hintID: hintID)
            preload()
            showAlert("広告を準備中です", "しばらくしてからもう一度お試しください。", on: presenter)
            return
        }

        pendingHintID = hintID
        pendingRewarded = false
        ad.showAd(viewController: presenter, placementName: nil)
    }

    private func grant(_ hintID: String) {
        if limiter.recordReward() {
            GameAnalytics.log("hint_ad_cooldown_start", ["count_today": limiter.count()])
        }
        onUnlock?(hintID)
        onStatusChange?()
    }

    private func showAlert(_ title: String, _ message: String, on presenter: UIViewController) {
        let alert = UIAlertController(title: title, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak self] _ in self?.onFinish?() })
        presenter.present(alert, animated: true)
    }

    // MARK: - LPMRewardedAdDelegate

    func didLoadAd(with adInfo: LPMAdInfo) {
        isLoading = false
        print("[Rewarded] loaded")
    }

    func didFailToLoadAd(withAdUnitId adUnitId: String, error: Error) {
        isLoading = false
        ad = nil
        print("[Rewarded] load failed (\(adUnitId)): \(error)")
        GameAnalytics.log("hint_ad", ["result": "load_failed", "error_code": (error as NSError).code])
        scheduleRetry()
    }

    func didDisplayAd(with adInfo: LPMAdInfo) {
        print("[Rewarded] displayed")
        if let hintID = pendingHintID { logResult("shown", hintID: hintID) }
    }

    func didRewardAd(with adInfo: LPMAdInfo, reward: LPMReward) {
        guard let hintID = pendingHintID else { return }
        pendingHintID = nil
        pendingRewarded = true
        logResult("rewarded", hintID: hintID)
        grant(hintID)
    }

    func didFailToDisplayAd(with adInfo: LPMAdInfo, error: Error) {
        print("[Rewarded] display failed: \(error)")
        if let hintID = pendingHintID { logResult("display_failed", hintID: hintID, extra: ["error_code": (error as NSError).code]) }
        pendingHintID = nil
        ad = nil
        preload()
        onFinish?()
    }

    func didCloseAd(with adInfo: LPMAdInfo) {
        // 報酬を受け取らずに閉じた場合も含め、次の広告を読み込む。
        // 報酬コールバックがクローズより後に届く場合に備え、保留中のヒントは少し遅れて破棄する。
        ad = nil
        preload()
        onFinish?()
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
            guard let self else { return }
            if let hintID = self.pendingHintID, !self.pendingRewarded {
                self.logResult("closed_no_reward", hintID: hintID)
            }
            self.pendingHintID = nil
        }
    }
}
