//
//  ChapterStore.swift
//  hainomiya-village
//
//  第二章(買い切りの追加章)の購入と、持っているかどうかの判定。
//  持っているかどうかは StoreKit の購入記録から毎回判定し、しおり(セーブ)には入れない。
//  デバッグ端末では、購入せずに開く操作も受け付ける。
//

import Foundation
import StoreKit
import Combine

@MainActor
final class ChapterStore: ObservableObject {
    static let shared = ChapterStore()

    /// App Store Connect で作る「非消耗型」の商品 ID。商品を作るときはこの ID に合わせる。
    static let productID = "hainomiya_village.chapter2"
    static let debugUnlockKey = "chapter2_debug_unlocked"

    /// デバッグ用の解放フラグの保存先。テストでは使い捨ての UserDefaults を渡す。
    private let defaults: UserDefaults
    /// デバッグ端末かどうか。テストでは固定の値を返すものを渡す。
    private let isDebugDevice: () -> Bool

    init(defaults: UserDefaults = .standard, isDebugDevice: @escaping () -> Bool = { DebugDeviceConfig.isDebugDevice }) {
        self.defaults = defaults
        self.isDebugDevice = isDebugDevice
    }

    /// 持っているか。購入した人には画面下のバナー広告を出さない(ContentView が見ている)。
    @Published private(set) var owned = false
    private(set) var product: Product?
    /// 持っているかどうかや価格が変わったときに呼ぶ(ページ側へ知らせる)。
    var onChange: (() -> Void)?

    private var updatesTask: Task<Void, Never>?

    enum Outcome {
        case purchased
        case cancelled
        case pending
        case failed(String)
    }

    /// アプリの起動時に1回呼ぶ。ほかの端末での購入や、承認待ちだった購入の完了も受け取る。
    func start() {
        guard updatesTask == nil else { return }
        updatesTask = Task { [weak self] in
            for await result in Transaction.updates {
                if case .verified(let transaction) = result {
                    await transaction.finish()
                }
                await self?.refresh()
            }
        }
        Task {
            await refresh()
            await loadProduct()
        }
    }

    func loadProduct() async {
        product = try? await Product.products(for: [Self.productID]).first
        onChange?()
    }

    func refresh() async {
        var has = isDebugDevice() && defaults.bool(forKey: Self.debugUnlockKey)
        for await result in Transaction.currentEntitlements {
            if case .verified(let transaction) = result,
               transaction.productID == Self.productID,
               transaction.revocationDate == nil {
                has = true
            }
        }
        owned = has
        onChange?()
    }

    func purchase() async -> Outcome {
        if product == nil { await loadProduct() }
        guard let product else {
            return .failed("商品の情報を読み込めませんでした。通信できる状態で、もう一度お試しください。")
        }
        do {
            switch try await product.purchase() {
            case .success(let verification):
                guard case .verified(let transaction) = verification else {
                    return .failed("購入を確認できませんでした。")
                }
                await transaction.finish()
                await refresh()
                return .purchased
            case .userCancelled:
                return .cancelled
            case .pending:
                return .pending
            @unknown default:
                return .cancelled
            }
        } catch {
            return .failed("購入を完了できませんでした。時間をおいて、もう一度お試しください。")
        }
    }

    /// 「購入を復元」。App Store の購入記録を取り直してから判定する。
    func restore() async -> Bool {
        try? await AppStore.sync()
        await refresh()
        return owned
    }

    /// ページ(index.html の setChapter2State)へ渡す状態。キーはページ側と合わせる。
    func pageState(busy: Bool = false) -> [String: Any] {
        [
            "owned": owned,
            "price": product?.displayPrice ?? "",
            "debug": isDebugDevice(),
            "busy": busy,
        ]
    }

    /// デバッグ端末だけ、購入せずに開く。
    func debugUnlock() async {
        guard isDebugDevice() else { return }
        defaults.set(true, forKey: Self.debugUnlockKey)
        await refresh()
    }
}
