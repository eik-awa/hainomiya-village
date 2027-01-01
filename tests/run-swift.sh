#!/bin/sh
# RewardLimiter.swift・AnalyticsEvent.swift・SaveSync.swift を、テストと一緒に macOS 向けにコンパイルして動かす。
# Xcode の Command Line Tools(swiftc)があれば動く。広告や Firebase の SDK は要らない。
set -e
cd "$(dirname "$0")"
SRC=../hainomiya-village/hainomiya-village
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
swiftc -o "$OUT/swift-tests" "$SRC/RewardLimiter.swift" "$SRC/AnalyticsEvent.swift" "$SRC/SaveSync.swift" swift/main.swift
"$OUT/swift-tests"
