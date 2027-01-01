//
//  ChapterStoreTests.swift
//  hainomiya-villageTests
//
//  第二章(買い切りの追加章)の購入・復元・返金・承認待ちを、StoreKit のテスト環境(Chapter2.storekit)で確かめる。
//  App Store Connect に商品がなくても、手元のシミュレータで動く。
//

import Foundation
import StoreKit
import StoreKitTest
import Testing
@testable import hainomiya_village

@MainActor
@Suite("第二章の購入(ChapterStore)", .serialized, .timeLimit(.minutes(1)))
struct ChapterStoreTests {
    let session: SKTestSession
    let defaults: UserDefaults

    init() throws {
        let url = try #require(
            Bundle(for: BundleToken.self).url(forResource: "Chapter2", withExtension: "storekit"),
            "テストのバンドルに Chapter2.storekit が入っていない"
        )
        session = try SKTestSession(contentsOf: url)
        session.resetToDefaultState()
        session.clearTransactions()
        session.disableDialogs = true
        session.askToBuyEnabled = false
        session.failTransactionsEnabled = false
        defaults = UserDefaults(suiteName: "ChapterStoreTests-\(UUID().uuidString)")!
    }

    func makeStore(debugDevice: Bool = false) -> ChapterStore {
        ChapterStore(defaults: defaults, isDebugDevice: { debugDevice })
    }

    /// 条件がそろうまで待つ(Transaction.updates の受け取りは非同期のため)
    func waitUntil(_ condition: @escaping () -> Bool, timeout: Duration = .seconds(5)) async -> Bool {
        let clock = ContinuousClock()
        let deadline = clock.now + timeout
        while clock.now < deadline {
            if condition() { return true }
            try? await Task.sleep(for: .milliseconds(50))
        }
        return condition()
    }

    @Test("商品の情報を読み込める(商品 ID と非消耗型)")
    func loadsProduct() async throws {
        let store = makeStore()
        await store.loadProduct()
        let product = try #require(store.product, "商品 \(ChapterStore.productID) を読み込めない")
        #expect(product.id == ChapterStore.productID)
        #expect(product.type == .nonConsumable)
        #expect(!product.displayPrice.isEmpty)
    }

    @Test("買う前は持っていない")
    func notOwnedBeforePurchase() async {
        let store = makeStore()
        await store.refresh()
        #expect(store.owned == false)
    }

    @Test("購入すると持っている状態になり、別のインスタンス(再起動)でも持っている")
    func purchaseUnlocks() async {
        let store = makeStore()
        let outcome = await store.purchase()
        guard case .purchased = outcome else {
            Issue.record("購入できなかった: \(outcome)")
            return
        }
        #expect(store.owned)

        // アプリを起動し直したのと同じく、購入記録から判定し直す
        let relaunched = makeStore()
        await relaunched.refresh()
        #expect(relaunched.owned)
    }

    @Test("購入すると onChange でページへ知らせる")
    func purchaseNotifies() async {
        let store = makeStore()
        var calls = 0
        store.onChange = { calls += 1 }
        _ = await store.purchase()
        #expect(calls > 0)
        #expect(store.pageState()["owned"] as? Bool == true)
    }

    @Test("購入が失敗したら、失敗の知らせを返して持っていないまま")
    func purchaseFailure() async {
        session.failTransactionsEnabled = true
        session.failureError = .unknown
        let store = makeStore()
        let outcome = await store.purchase()
        guard case .failed(let message) = outcome else {
            Issue.record("失敗として扱われない: \(outcome)")
            return
        }
        #expect(!message.isEmpty)
        #expect(store.owned == false)
    }

    @Test("承認待ち(ファミリーの承認)は pending を返し、承認されると自動で開く")
    func askToBuy() async throws {
        session.askToBuyEnabled = true
        let store = makeStore()
        store.start()
        let outcome = await store.purchase()
        guard case .pending = outcome else {
            Issue.record("承認待ちとして扱われない: \(outcome)")
            return
        }
        #expect(store.owned == false)

        let pending = try #require(session.allTransactions().first, "承認待ちの取引がない")
        try session.approveAskToBuyTransaction(identifier: pending.identifier)
        #expect(await waitUntil { store.owned }, "承認後も第二章が開かない")
    }

    @Test("承認が断られたら開かない")
    func askToBuyDeclined() async throws {
        session.askToBuyEnabled = true
        let store = makeStore()
        store.start()
        _ = await store.purchase()
        let pending = try #require(session.allTransactions().first)
        try session.declineAskToBuyTransaction(identifier: pending.identifier)
        try await Task.sleep(for: .milliseconds(500))
        await store.refresh()
        // Xcode 26 の StoreKit テスト環境では、断ったあとも Transaction.currentEntitlements に
        // 購入済み(PURCHASED、取り消し日なし)の記録が残る(SKTestSession 側では failed になっている)。
        // アプリの判定では区別できないので、既知の問題として記録する。実機の Sandbox で確かめること。
        // テスト環境が直ってこの期待が通るようになったら、withKnownIssue が失敗して知らせる。
        withKnownIssue("StoreKit テスト環境では、断った承認待ちが購入済みとして返る") {
            #expect(store.owned == false)
        }
    }

    @Test("返金されたら、持っていない状態に戻る")
    func refundRelocks() async throws {
        let store = makeStore()
        store.start()
        _ = await store.purchase()
        #expect(store.owned)

        let transaction = try #require(session.allTransactions().first)
        try session.refundTransaction(identifier: transaction.identifier)
        #expect(await waitUntil { !store.owned }, "返金後も第二章が開いたまま")

        let relaunched = makeStore()
        await relaunched.refresh()
        #expect(relaunched.owned == false)
    }

    @Test("ほかの端末で買った記録も、起動時に受け取って開く(Transaction.updates)")
    func purchaseOnAnotherDevice() async throws {
        let store = makeStore()
        store.start()
        try await Task.sleep(for: .milliseconds(300))
        #expect(store.owned == false)
        try await session.buyProduct(identifier: ChapterStore.productID)
        #expect(await waitUntil { store.owned }, "ほかの端末での購入が反映されない")
    }

    @Test("購入を復元: 買った記録があれば true、なければ false")
    func restore() async throws {
        let store = makeStore()
        #expect(await store.restore() == false)

        try await session.buyProduct(identifier: ChapterStore.productID)
        let fresh = makeStore()
        #expect(await fresh.restore())
        #expect(fresh.owned)
    }

    @Test("デバッグ端末でない端末では、購入せずに開く操作を受け付けない")
    func debugUnlockIgnoredOnNormalDevice() async {
        let store = makeStore(debugDevice: false)
        await store.debugUnlock()
        #expect(store.owned == false)
        #expect(defaults.bool(forKey: ChapterStore.debugUnlockKey) == false)

        // フラグだけ書き込まれていても、デバッグ端末でなければ開かない
        defaults.set(true, forKey: ChapterStore.debugUnlockKey)
        await store.refresh()
        #expect(store.owned == false)
    }

    @Test("デバッグ端末では、購入せずに開ける(再起動後も開いたまま)")
    func debugUnlockOnDebugDevice() async {
        let store = makeStore(debugDevice: true)
        await store.debugUnlock()
        #expect(store.owned)

        let relaunched = makeStore(debugDevice: true)
        await relaunched.refresh()
        #expect(relaunched.owned)
    }

    @Test("ページへ渡す状態のキーは、index.html の setChapter2State と同じ")
    func pageStateKeys() async {
        let store = makeStore(debugDevice: true)
        await store.loadProduct()
        let state = store.pageState(busy: true)
        #expect(Set(state.keys) == ["owned", "price", "debug", "busy"])
        #expect(state["busy"] as? Bool == true)
        #expect(state["debug"] as? Bool == true)
        #expect((state["price"] as? String)?.isEmpty == false)
        #expect(JSONSerialization.isValidJSONObject(state))
    }
}

private final class BundleToken {}
