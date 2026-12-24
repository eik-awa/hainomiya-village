//
//  TrackingIntro.swift
//  hainomiya-village
//
//  トラッキング許可(ATT)の OS のダイアログの前に1回だけ出す、説明の画面。
//  ダンジョンローグ(DR-023)・深海戦航(DS-009)と同じ形で、言葉と色だけ灰宮村に合わせた。
//
//  Apple の決まりに合わせて、次を守ること:
//  - ボタンは OS のダイアログへ進む1つだけにする(「あとで」「閉じる」を付けない)
//  - ボタンに「許可」の語を使わない。OS のダイアログに似せない
//  - 許可と引き換えの報酬を出さない。許可しなくても遊べる内容を変えない
//

import AppTrackingTransparency
import Combine
import SwiftUI

@MainActor
final class TrackingIntro: ObservableObject {
    static let shared = TrackingIntro()

    @Published private(set) var isPresented = false
    private var continuation: CheckedContinuation<Void, Never>?

    private init() {}

    /// まだ許可・拒否を選んでいない人にだけ説明を出し、「次へ」が押されるまで待つ。
    /// すでに答えた人や、端末の設定でダイアログ自体が出ない人には何も出さずに戻る。
    func presentIfNeeded() async {
        guard ATTrackingManager.trackingAuthorizationStatus == .notDetermined, continuation == nil else { return }
        await withCheckedContinuation { c in
            continuation = c
            isPresented = true
        }
    }

    func proceed() {
        isPresented = false
        continuation?.resume()
        continuation = nil
    }
}

struct TrackingIntroView: View {
    let onNext: () -> Void

    // ゲームの色(--shu / --ink / --paper)
    private let shu = Color(red: 0xa3 / 255, green: 0x35 / 255, blue: 0x2c / 255)
    private let ink = Color(red: 0x23 / 255, green: 0x21 / 255, blue: 0x1c / 255)
    private let paper = Color(red: 0xf7 / 255, green: 0xf5 / 255, blue: 0xf0 / 255)

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(spacing: 32) {
                    paragraph([["調べる前に、", "正直な話"]])
                        .font(.title2.bold())
                        .foregroundColor(shu)

                    VStack(spacing: 24) {
                        paragraph([
                            ["この村を", "無料で", "調べられるのは、"],
                            ["広告の", "収入が", "あるからです。"],
                        ])
                        paragraph([
                            ["次の画面で", "許可して", "もらえると、"],
                            ["あなたに", "合った", "広告が", "出やすくなり、"],
                            ["収入も", "増えやすく", "なります。"],
                            ["新しい", "章や", "謎を", "作る", "元手です。"],
                        ])
                        paragraph([
                            ["断っても", "大丈夫。"],
                            ["遊べる内容も、", "広告の数も", "同じです。"],
                        ])
                    }
                    .font(.body)
                    .lineSpacing(8)
                    .foregroundColor(ink)

                    Button(action: onNext) {
                        Text("次へ")
                            .font(.headline)
                            .foregroundColor(paper)
                            .frame(maxWidth: .infinity, minHeight: 50)
                            .background(shu, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                }
                .frame(maxWidth: 400)
                .padding(32)
                .frame(maxWidth: .infinity, minHeight: geo.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .background(paper.ignoresSafeArea())
        .accessibilityAddTraits(.isModal)
    }

    /// 決めた位置で改行する段落。行は文節ごとに渡す。画面が狭い・文字が大きいなどで
    /// 1行に収まらないときも、文節の切れ目でだけ折り返す(文節の中は改行禁止の文字でつなぐ)。
    private func paragraph(_ lines: [[String]]) -> some View {
        let shown = lines.map { line in
            line.map { $0.map(String.init).joined(separator: "\u{2060}") }.joined(separator: "\u{200B}")
        }.joined(separator: "\n")
        return Text(shown)
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityLabel(lines.joined().joined())
    }
}
