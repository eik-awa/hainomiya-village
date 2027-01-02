//
//  SaveSync.swift
//  hainomiya-village
//
//  しおり(自動保存のコード)の選び方。保存先はこの端末(UserDefaults)と iCloud(NSUbiquitousKeyValueStore)の2つ。
//  iCloud に残しておくと、機種変更や入れ直しのあとも、同じ Apple アカウントなら続きから遊べる。
//  Foundation だけを使うので、tests/swift から macOS 上で確かめられる。
//

import Foundation

enum SaveSync {
    /// 保存に使うキー(この端末と iCloud で同じ)
    static let key = "hainomiya_save"

    /// しおりの進み具合。見つけたページの数を優先し、同じならフラグの数で比べる。読めないコードは -1。
    static func progress(of code: String?) -> Int {
        guard let code, code.hasPrefix("HAINOMIYA-"),
              let data = Data(base64Encoded: String(code.dropFirst("HAINOMIYA-".count))),
              let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return -1 }
        let pages = (obj["v"] as? [String: Any])?.count ?? 0
        let flags = (obj["f"] as? [String: Any])?.count ?? 0
        return pages * 1000 + flags
    }

    /// 起動時に読み込むしおり。進んでいるほうを選び、同じならこの端末のものを使う。どちらも読めなければ nil。
    static func pick(local: String?, cloud: String?) -> String? {
        let l = progress(of: local), c = progress(of: cloud)
        if l < 0 && c < 0 { return nil }
        return c > l ? cloud : local
    }

    /// 起動したあとに iCloud から届いたしおりで、いま遊んでいる記録を置き換えてよいか。
    /// 遊んでいる途中の人の画面を勝手に変えないよう、この端末でまだ1ページも見つけていないときだけ置き換える。
    static func shouldAdoptLate(local: String?, cloud: String?) -> Bool {
        progress(of: local) < 1000 && progress(of: cloud) >= 1000
    }
}
