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
import FirebaseCore

@main
struct hainomiya_villageApp: App {
    @Environment(\.scenePhase) private var scenePhase
    @State private var didRequestTracking = false

    /// 単体テストの実行中(テストの入れ物としてアプリが起動したとき)か。
    /// このときはゲーム画面・BGM・広告・Firebase を起動しない(シミュレータで音が鳴らないように)。
    static let isRunningTests = ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil

    init() {
        if Self.isRunningTests { return }
        // GoogleService-Info.plist を読み込んで Firebase を初期化する。
        FirebaseApp.configure()
        // BGM は環境音(ambient)として鳴らす。Now Playing に出ず、ほかのアプリの音楽も止めない。
        // カテゴリのみ設定し、setActive(true) は実際に鳴らすときまで呼ばない。
        NativeAudioController.configureSession()
        // 計測(GoogleService-Info.plist があるときだけ)。ATT の応答までは収集を止めておく。
        GameAnalytics.configureIfPossible()
        print("[DebugBadge] Identifier: \(DebugDeviceConfig.persistentDeviceID)")
    }

    var body: some Scene {
        WindowGroup {
            if Self.isRunningTests {
                Color.clear
            } else {
                ContentView()
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active && !Self.isRunningTests {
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
            await ATTrackingManager.requestTrackingAuthorization()
            GameAnalytics.enableCollection()

            // 子ども向けアプリではないことを明示する。未設定だと広告が制限される。
            LPMPrivacySettings.setCOPPA(false)

            LevelPlayAdsController.shared.initialize()
        }
    }
}
