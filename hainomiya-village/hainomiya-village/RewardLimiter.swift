//
//  RewardLimiter.swift
//  hainomiya-village
//
//  ヒント解放用のリワード広告の視聴回数の制限。
//  制限: 1日10回まで / 3回視聴するごとに3時間のインターバル。
//  広告の SDK に依存しない(Foundation だけ)ので、tests/swift から macOS 上でそのまま動かして確かめられる。
//

import Foundation

/// 視聴回数の制限を管理する。状態は UserDefaults に保存し、日付が変わると回数・インターバルともリセットする。
struct RewardLimiter {
    static let dailyLimit = 10
    static let burstSize = 3
    static let cooldown: TimeInterval = 3 * 60 * 60

    /// 案内の文に使うインターバルの長さ(例: "3時間"、"30分")。値を変えても文がずれないよう、ここから作る。
    static var cooldownText: String {
        let minutes = Int(cooldown / 60)
        if minutes % 60 == 0 { return "\(minutes / 60)時間" }
        return "\(minutes)分"
    }

    enum Availability: Equatable {
        case available
        case dailyLimit
        case cooldown(until: Date)
    }

    private let defaults: UserDefaults
    private let calendar: Calendar
    private let dayKey = "reward_day"
    private let countKey = "reward_count"
    private let cooldownKey = "reward_cooldown_until"

    init(defaults: UserDefaults = .standard, calendar: Calendar = .current) {
        self.defaults = defaults
        self.calendar = calendar
    }

    /// 今日の開始時刻が保存値と違えば、回数とインターバルを初期化する。
    private func rollDayIfNeeded(now: Date) {
        let today = calendar.startOfDay(for: now).timeIntervalSince1970
        guard defaults.double(forKey: dayKey) != today else { return }
        defaults.set(today, forKey: dayKey)
        defaults.set(0, forKey: countKey)
        defaults.removeObject(forKey: cooldownKey)
    }

    func count(now: Date = Date()) -> Int {
        rollDayIfNeeded(now: now)
        return defaults.integer(forKey: countKey)
    }

    var cooldownUntil: Date? {
        let t = defaults.double(forKey: cooldownKey)
        return t > 0 ? Date(timeIntervalSince1970: t) : nil
    }

    func remaining(now: Date = Date()) -> Int {
        max(0, Self.dailyLimit - count(now: now))
    }

    func availability(now: Date = Date()) -> Availability {
        if count(now: now) >= Self.dailyLimit { return .dailyLimit }
        if let until = cooldownUntil, until > now { return .cooldown(until: until) }
        return .available
    }

    /// 報酬を付与した時点で呼ぶ。バースト(3回)を使い切ったらインターバルを開始する。
    /// インターバルを始めたときは true を返す(計測用)。
    @discardableResult
    func recordReward(now: Date = Date()) -> Bool {
        let next = count(now: now) + 1
        defaults.set(next, forKey: countKey)
        if next % Self.burstSize == 0 && next < Self.dailyLimit {
            defaults.set(now.addingTimeInterval(Self.cooldown).timeIntervalSince1970, forKey: cooldownKey)
            return true
        }
        return false
    }
}
