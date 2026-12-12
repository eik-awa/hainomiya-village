//
//  AnalyticsEvent.swift
//  hainomiya-village
//
//  計測のイベント名と値を、Firebase(GA4)が受け付ける形に整える。
//  Firebase に依存しない(Foundation だけ)ので、tests/swift から macOS 上で確かめられる。
//

import Foundation

struct AnalyticsEvent: Equatable {
    let name: String
    let parameters: [String: NSObject]

    static func == (a: AnalyticsEvent, b: AnalyticsEvent) -> Bool {
        a.name == b.name && NSDictionary(dictionary: a.parameters).isEqual(to: b.parameters)
    }

    /// GA4 の制限: 名前は英字で始まり、英数字と _ だけ・40文字まで。値の文字列は100文字まで。
    /// 1イベントのパラメータは25個まで。`firebase_` などの予約の接頭辞は使えない。
    static let maxNameLength = 40
    static let maxValueLength = 100
    static let maxParameters = 25
    private static let reservedPrefixes = ["firebase_", "google_", "ga_"]

    /// 名前を整える。使えない文字は _ にし、英字で始まらなければ nil(送らない)。
    static func cleanName(_ raw: String) -> String? {
        let replaced = String(raw.lowercased().map { ch -> Character in
            (ch.isASCII && (ch.isLetter || ch.isNumber)) || ch == "_" ? ch : "_"
        }).prefix(maxNameLength)
        let name = String(replaced)
        guard let first = name.first, first.isASCII, first.isLetter else { return nil }
        if reservedPrefixes.contains(where: { name.hasPrefix($0) }) { return nil }
        return name
    }

    /// ページ(JS)から届いた辞書を整える。`event` が名前、そのほかがパラメータ。
    /// 値は文字列と数だけを通す(真偽は 0/1 に、それ以外は捨てる)。
    init?(name rawName: String, parameters raw: [String: Any]) {
        guard let name = Self.cleanName(rawName) else { return nil }
        var params: [String: NSObject] = [:]
        for key in raw.keys.sorted() {
            guard params.count < Self.maxParameters, let k = Self.cleanName(key) else { continue }
            switch raw[key] {
            case let n as NSNumber:
                // JS の true/false は CFBoolean の NSNumber で届く。GA4 で数として集計できるよう 0/1 にする。
                params[k] = CFGetTypeID(n) == CFBooleanGetTypeID() ? NSNumber(value: n.boolValue ? 1 : 0) : n
            case let s as String:
                params[k] = String(s.prefix(Self.maxValueLength)) as NSString
            default:
                continue
            }
        }
        self.name = name
        self.parameters = params
    }

    /// WKScriptMessage の本文(`{event: "...", ...}`)から作る。
    init?(messageBody body: Any) {
        guard let dict = body as? [String: Any], let event = dict["event"] as? String else { return nil }
        var rest = dict
        rest.removeValue(forKey: "event")
        self.init(name: event, parameters: rest)
    }
}
