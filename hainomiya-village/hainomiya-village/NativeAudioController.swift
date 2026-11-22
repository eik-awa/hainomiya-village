//
//  NativeAudioController.swift
//  hainomiya-village
//
//  BGM と効果音を AVAudioPlayer でネイティブ再生する(ダンジョンローグと同じ方式)。
//
//  以前は WebView 内の HTML Audio / AudioContext で鳴らしていたため、WebKit がメディア再生として扱い、
//  コントロールセンターやロック画面に「サグリ検索」が表示され、アプリを閉じても残っていた。
//  .ambient + .mixWithOthers で鳴らすと、
//  - 「再生中」の表示(Now Playing)に出ない
//  - Apple Music などほかのアプリの音楽を止めない
//  - アプリがバックグラウンドに入ると鳴りやむ
//  ようになる。ページ側(index.html)はアプリ内では音声要素を作らず、"audio" ハンドラへ指示だけ送る。
//

import AVFoundation
import UIKit

final class NativeAudioController: NSObject {
    static let shared = NativeAudioController()

    /// "under": 通常の BGM、"behind": 暗いフェーズ(deep/abyss)の BGM
    private var bgmPlayers: [String: AVAudioPlayer] = [:]
    private var sePlayer: AVAudioPlayer?
    /// ページ側が今鳴らしたい曲。nil なら無音(黒画面の演出中・最終ページなど)。
    private var currentTrack: String?
    /// BGM の音量(ページの「音 大/小/切」に対応)。効果音はこの2倍(上限1.0)。
    private var volume: Float = 0.35
    private var isInBackground = false

    private override init() {
        super.init()
        Self.configureSession()
        bgmPlayers["under"] = Self.makePlayer("The_Hinges_Sigh", loops: true)
        bgmPlayers["behind"] = Self.makePlayer("Behind_the_Paper_Screen", loops: true)
        sePlayer = Self.makePlayer("select_button", loops: false)

        let nc = NotificationCenter.default
        nc.addObserver(self, selector: #selector(handleInterruption(_:)),
                       name: AVAudioSession.interruptionNotification, object: AVAudioSession.sharedInstance())
        nc.addObserver(self, selector: #selector(didEnterBackground),
                       name: UIApplication.didEnterBackgroundNotification, object: nil)
        nc.addObserver(self, selector: #selector(willEnterForeground),
                       name: UIApplication.willEnterForegroundNotification, object: nil)
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    /// カテゴリだけ設定する。setActive(true) は実際に鳴らすときまで呼ばない(起動直後にほかの音楽を止めないため)。
    static func configureSession() {
        try? AVAudioSession.sharedInstance().setCategory(.ambient, mode: .default, options: [.mixWithOthers])
    }

    private static func makePlayer(_ name: String, loops: Bool) -> AVAudioPlayer? {
        guard let url = Bundle.main.url(forResource: name, withExtension: "mp3"),
              let player = try? AVAudioPlayer(contentsOf: url) else { return nil }
        player.numberOfLoops = loops ? -1 : 0
        player.prepareToPlay()
        return player
    }

    // MARK: - ページからの指示

    /// body の例: {a:"bgm", track:"under"|"behind"|"", fade:1.5} / {a:"volume", v:0.35} / {a:"se"}
    func handle(_ body: Any) {
        guard let dict = body as? [String: Any], let action = dict["a"] as? String else { return }
        switch action {
        case "bgm":
            let track = dict["track"] as? String ?? ""
            currentTrack = track.isEmpty ? nil : track
            let fade = (dict["fade"] as? NSNumber)?.doubleValue ?? 0
            applyBgm(fade: fade)
        case "volume":
            guard let v = (dict["v"] as? NSNumber)?.floatValue else { return }
            volume = max(0, min(1, v))
            bgmPlayers.values.forEach { $0.volume = volume }
            applyBgm(fade: 0)
        case "se":
            playSE()
        default:
            break
        }
    }

    // MARK: - 再生

    private func applyBgm(fade: TimeInterval) {
        // 鳴らさない曲は一時停止する(再開したときに続きから鳴るよう、位置は戻さない)。
        for (key, player) in bgmPlayers where key != currentTrack && player.isPlaying {
            player.pause()
        }
        guard let track = currentTrack, let player = bgmPlayers[track] else { return }
        guard volume > 0, !isInBackground else {
            if player.isPlaying { player.pause() }
            return
        }
        // 同じ曲がすでに鳴っていれば何もしない(ページは15秒ごとに同じ指示を送ってくる)。
        guard !player.isPlaying else { return }

        // 広告SDKがカテゴリを書き換えている場合に備えて、鳴らす直前に設定し直す。
        Self.configureSession()
        try? AVAudioSession.sharedInstance().setActive(true)
        if fade > 0 {
            player.volume = 0
            player.play()
            player.setVolume(volume, fadeDuration: fade)
        } else {
            player.volume = volume
            player.play()
        }
    }

    private func playSE() {
        guard let se = sePlayer, volume > 0, !isInBackground else { return }
        Self.configureSession()
        try? AVAudioSession.sharedInstance().setActive(true)
        se.volume = min(1, volume * 2)
        se.currentTime = 0
        se.play()
    }

    // MARK: - アプリの状態と割り込み

    @objc private func didEnterBackground() {
        isInBackground = true
        bgmPlayers.values.forEach { if $0.isPlaying { $0.pause() } }
        sePlayer?.stop()
    }

    @objc private func willEnterForeground() {
        isInBackground = false
        applyBgm(fade: 0.8)
    }

    /// 電話・アラーム・Siri などの割り込みが終わったら、鳴らしているべき BGM を再開する
    /// (AVAudioPlayer は割り込み後に自動では再開しない)。
    @objc private func handleInterruption(_ notification: Notification) {
        guard let raw = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: raw),
              type == .ended else { return }
        DispatchQueue.main.async { [weak self] in self?.applyBgm(fade: 0.8) }
    }
}
