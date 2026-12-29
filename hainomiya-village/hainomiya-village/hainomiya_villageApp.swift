//
//  hainomiya_villageApp.swift
//  hainomiya-village
//
//  Created by eiki ogawa on 2026/07/26.
//

import SwiftUI
import AVFoundation
import AppTrackingTransparency
import IronSource

@main
struct hainomiya_villageApp: App {
    @Environment(\.scenePhase) private var scenePhase
    @State private var didRequestTracking = false

    init() {
        // BGM は環境音(ambient)として鳴らす。Now Playing に出ず、ほかのアプリの音楽も止めない。
        // カテゴリのみ設定し、setActive(true) は実際に鳴らすときまで呼ばない。
        NativeAudioController.configureSession()
        // 計測(GoogleService-Info.plist があるときだけ)。ATT の応答までは収集を止めておく。
        GameAnalytics.configureIfPossible()
        print("[DebugBadge] Identifier: \(DebugDeviceConfig.persistentDeviceID)")
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active {
                requestTrackingThenStartAds()
            }
        }
    }

    private func requestTrackingThenStartAds() {
        guard !didRequestTracking else { return }
        didRequestTracking = true

        Task {
            // UI が完全にアクティブになるまで少し待ってからダイアログを表示する。
            try? await Task.sleep(nanoseconds: 500_000_000)
            // まだ答えていない人には、何のための許可かを先に1画面で伝える。
            await TrackingIntro.shared.presentIfNeeded()
            await ATTrackingManager.requestTrackingAuthorization()
            GameAnalytics.enableCollection()

            // 子ども向けアプリではないことを明示する。未設定だと広告が制限される。
            LPMPrivacySettings.setCOPPA(false)

            LevelPlayAdsController.shared.initialize()
        }
    }
}
