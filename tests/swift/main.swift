// RewardLimiter(ヒント広告の回数制限)と AnalyticsEvent(計測の整形)のテスト。
// 本物のソースをそのまま macOS 向けにコンパイルして動かす(tests/run-swift.sh)。広告や Firebase の SDK は使わない。

import Foundation

var failures = 0
var passed = 0
func check(_ cond: @autoclosure () -> Bool, _ name: String, file: String = #file, line: Int = #line) {
    if cond() { passed += 1 } else { failures += 1; print("✖ \(name)(\(line)行目)") }
}
func freshDefaults() -> UserDefaults {
    let suite = "hainomiya-tests-\(UUID().uuidString)"
    let d = UserDefaults(suiteName: suite)!
    d.removePersistentDomain(forName: suite)
    return d
}
var tokyo = Calendar(identifier: .gregorian)
tokyo.timeZone = TimeZone(identifier: "Asia/Tokyo")!
func at(_ y: Int, _ mo: Int, _ d: Int, _ h: Int, _ mi: Int = 0) -> Date {
    tokyo.date(from: DateComponents(year: y, month: mo, day: d, hour: h, minute: mi))!
}

// --- RewardLimiter ---
do {
    let l = RewardLimiter(defaults: freshDefaults(), calendar: tokyo)
    let t0 = at(2026, 12, 6, 9)
    check(l.availability(now: t0) == .available, "最初は見られる")
    check(l.remaining(now: t0) == RewardLimiter.dailyLimit, "最初の残りは1日の上限と同じ")
    for i in 1..<RewardLimiter.burstSize {
        check(l.recordReward(now: t0) == false, "\(i)回目ではインターバルにならない")
        check(l.availability(now: t0) == .available, "\(i)回目のあとも続けて見られる")
    }
    check(l.recordReward(now: t0) == true, "\(RewardLimiter.burstSize)回目でインターバルが始まる")
    check(l.availability(now: t0) == .cooldown(until: t0.addingTimeInterval(RewardLimiter.cooldown)), "インターバルの終わりは cooldown 後")
    check(l.availability(now: t0.addingTimeInterval(RewardLimiter.cooldown - 1)) != .available, "終わる1秒前はまだ見られない")
    check(l.availability(now: t0.addingTimeInterval(RewardLimiter.cooldown)) == .available, "終わった時刻から見られる")
}

do {
    // 1日の上限: インターバルを守りながら上限まで見ると、その日はもう見られない。上限に達した回ではインターバルを始めない。
    let l = RewardLimiter(defaults: freshDefaults(), calendar: tokyo)
    var now = at(2026, 12, 6, 0, 1)
    var watched = 0
    while case .available = l.availability(now: now) {
        l.recordReward(now: now)
        watched += 1
        if case .cooldown(let until) = l.availability(now: now) { now = until }
        if watched > 100 { break }
    }
    check(watched == RewardLimiter.dailyLimit, "1日に見られるのはちょうど上限の回数(\(watched))")
    check(l.availability(now: now) == .dailyLimit, "上限のあとは dailyLimit")
    check(l.remaining(now: now) == 0, "残りは0")
    check(l.cooldownUntil == nil || l.cooldownUntil! <= now, "上限に達した回では新しいインターバルを始めない")
    // 日付が変わると回数もインターバルも戻る
    let tomorrow = at(2026, 12, 7, 0, 0)
    check(l.availability(now: tomorrow) == .available, "日付が変わると見られる")
    check(l.remaining(now: tomorrow) == RewardLimiter.dailyLimit, "日付が変わると残りが戻る")
}

do {
    // インターバル中に日付が変わったら、インターバルも消える(翌日に持ち越さない)
    let l = RewardLimiter(defaults: freshDefaults(), calendar: tokyo)
    let late = at(2026, 12, 6, 23, 30)
    for _ in 0..<RewardLimiter.burstSize { l.recordReward(now: late) }
    check(l.availability(now: late) != .available, "23:30 にインターバルが始まる")
    check(l.availability(now: at(2026, 12, 7, 0, 1)) == .available, "0:01 には見られる")
}

do {
    // 保存されるので、作り直しても(アプリを再起動しても)同じ状態
    let d = freshDefaults()
    let t0 = at(2026, 12, 6, 12)
    let a = RewardLimiter(defaults: d, calendar: tokyo)
    for _ in 0..<RewardLimiter.burstSize { a.recordReward(now: t0) }
    let b = RewardLimiter(defaults: d, calendar: tokyo)
    check(b.count(now: t0) == RewardLimiter.burstSize, "再起動後も回数が残る")
    check(b.availability(now: t0) != .available, "再起動後もインターバルが残る")
}

check(RewardLimiter.cooldownText == {
    let m = Int(RewardLimiter.cooldown / 60)
    return m % 60 == 0 ? "\(m / 60)時間" : "\(m)分"
}(), "案内の文の長さは cooldown から作る")

// --- AnalyticsEvent ---
check(AnalyticsEvent.cleanName("page_found") == "page_found", "名前: そのまま")
check(AnalyticsEvent.cleanName("Hint-Tap") == "hint_tap", "名前: 小文字にし、- を _ に")
check(AnalyticsEvent.cleanName("1st") == nil, "名前: 数字で始まるものは送らない")
check(AnalyticsEvent.cleanName("") == nil, "名前: 空は送らない")
check(AnalyticsEvent.cleanName("firebase_x") == nil, "名前: 予約の接頭辞は送らない")
check(AnalyticsEvent.cleanName("ヒント") == nil, "名前: 日本語だけのものは送らない")
check(AnalyticsEvent.cleanName(String(repeating: "a", count: 60))?.count == 40, "名前: 40文字で切る")

do {
    // JS から届く形(WKScriptMessage の本文)
    let body: [String: Any] = ["event": "search_zero", "streak": NSNumber(value: 2), "stuck": true,
                               "gate": "pass28", "nested": ["x": 1], "long": String(repeating: "あ", count: 150)]
    let e = AnalyticsEvent(messageBody: body)
    check(e != nil, "本文から作れる")
    check(e?.name == "search_zero", "event が名前になる")
    check(e?.parameters["streak"] as? NSNumber == 2, "数はそのまま")
    check(e?.parameters["stuck"] as? NSNumber == 1, "真偽は 1/0 に")
    check(e?.parameters["gate"] as? String == "pass28", "文字列はそのまま")
    check(e?.parameters["nested"] == nil, "入れ子は捨てる")
    check((e?.parameters["long"] as? String)?.count == 100, "長い文字列は100文字で切る")
    check(e?.parameters["event"] == nil, "event はパラメータに残さない")
}
check(AnalyticsEvent(messageBody: "page_found") == nil, "本文が辞書でなければ送らない")
check(AnalyticsEvent(messageBody: ["streak": 1]) == nil, "event が無ければ送らない")
do {
    var many: [String: Any] = ["event": "x"]
    for i in 0..<40 { many["p\(i)"] = i }
    check(AnalyticsEvent(messageBody: many)?.parameters.count == AnalyticsEvent.maxParameters, "パラメータは25個まで")
}

// --- SaveSync(この端末と iCloud のしおりの選び方) ---
func saveCode(pages: Int, flags: Int) -> String {
    var v: [String: Bool] = [:], f: [String: Bool] = [:]
    for i in 0..<pages { v["p\(i)"] = true }
    for i in 0..<flags { f["f\(i)"] = true }
    let json = try! JSONSerialization.data(withJSONObject: ["v": v, "f": f, "n": "ためし"])
    return "HAINOMIYA-" + json.base64EncodedString()
}
do {
    let a = saveCode(pages: 10, flags: 3), b = saveCode(pages: 12, flags: 0), c = saveCode(pages: 10, flags: 5)
    check(SaveSync.progress(of: a) == 10_003, "進み具合はページ数を優先して数える")
    check(SaveSync.progress(of: "こわれた") == -1 && SaveSync.progress(of: nil) == -1, "読めないしおりは -1")
    check(SaveSync.pick(local: a, cloud: b) == b, "iCloud のほうが進んでいれば iCloud")
    check(SaveSync.pick(local: b, cloud: a) == b, "この端末のほうが進んでいればこの端末")
    check(SaveSync.pick(local: a, cloud: c) == c, "ページ数が同じならフラグの多いほう")
    check(SaveSync.pick(local: a, cloud: a) == a, "同じならこの端末")
    check(SaveSync.pick(local: nil, cloud: a) == a, "入れ直して端末に無ければ iCloud")
    check(SaveSync.pick(local: a, cloud: "こわれた") == a, "iCloud が壊れていればこの端末")
    check(SaveSync.pick(local: nil, cloud: nil) == nil, "どちらも無ければ読み込まない")
    check(SaveSync.shouldAdoptLate(local: nil, cloud: a), "まだ何も見つけていなければ、あとから届いた iCloud で始める")
    check(SaveSync.shouldAdoptLate(local: saveCode(pages: 0, flags: 2), cloud: a), "ページ0なら置き換える")
    check(!SaveSync.shouldAdoptLate(local: saveCode(pages: 1, flags: 0), cloud: b), "遊んでいる途中なら置き換えない")
    check(!SaveSync.shouldAdoptLate(local: nil, cloud: saveCode(pages: 0, flags: 1)), "iCloud にもページが無ければ置き換えない")
    // ページ(JS)の makeSave と同じ作り方(UTF-8 を base64)で、日本語の名前が入っていても読める
    check(SaveSync.progress(of: saveCode(pages: 2, flags: 0)) == 2000, "日本語を含むしおりも読める")
}

print("Swift: \(passed) 件通過、\(failures) 件失敗")
exit(failures == 0 ? 0 : 1)
