//
//  GameAnalytics.swift
//  hainomiya-village
//
//  Firebase Analytics(GA4)への計測。
//  - GoogleService-Info.plist がバンドルに無いときは何もしない(公開リポジトリには置かないため、
//    手元でこのフォルダに置いてビルドする。.gitignore 済み)。
//  - ATT の応答が済むまでは収集を止めておく(同意前の収集を避ける)。
//

import Foundation
import FirebaseCore
import FirebaseAnalytics

enum GameAnalytics {
    static var isConfigured: Bool { FirebaseApp.app() != nil }

    /// アプリの起動時に一度だけ呼ぶ。
    static func configureIfPossible() {
        guard FirebaseApp.app() == nil else { return }
        guard Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil else {
            print("[Analytics] GoogleService-Info.plist が無いため、計測はしない")
            return
        }
        FirebaseApp.configure()
        Analytics.setAnalyticsCollectionEnabled(false)
    }

    /// ATT の応答のあとに呼ぶ。
    static func enableCollection() {
        guard isConfigured else { return }
        Analytics.setAnalyticsCollectionEnabled(true)
    }

    static func log(_ event: AnalyticsEvent) {
        guard isConfigured else { return }
        Analytics.logEvent(event.name, parameters: event.parameters.isEmpty ? nil : event.parameters)
    }

    static func log(_ name: String, _ parameters: [String: Any] = [:]) {
        guard let event = AnalyticsEvent(name: name, parameters: parameters) else { return }
        log(event)
    }
}
