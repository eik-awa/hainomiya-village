# テスト

第二章(買い切りの追加章)を出す前と、`index.html` や `ChapterStore.swift` を変えたあとに実行します。

## ゲーム本体(index.html)

```bash
npm install   # 初回だけ
npm test
```

Node.js と jsdom で `index.html` を読み込み、次を確かめます。

- `tests/web/chapter2-purchase.test.js`: 購入状態ごとの第二章の出し分け。未購入・結末前・しおりの改ざん・返金では開かないこと、購入・復元ボタンからアプリへ送る内容、公開しているブラウザ版で開けないこと。
- `tests/web/chapter2-playthrough.test.js`: 第二章を検索と合言葉で最後まで自動で遊び、50ページすべてに着くこと、各ページの検索語がゲーム内に書かれていること。三つの結末と、しおりからの再開も確かめます。

検索語をそのまま書かずに推して打ってもらうページは、`chapter2-playthrough.test.js` の `INFERRED` に、手がかりの文と一緒に書きます。

## アプリ(ChapterStore.swift)

Xcode で `⌘U`、またはコマンドラインで次を実行します。

```bash
cd hainomiya-village
xcodebuild test -project hainomiya-village.xcodeproj -scheme hainomiya-village -destination 'platform=iOS Simulator,name=iPhone 17'
```

`hainomiya-villageTests/Chapter2.storekit`(StoreKit のテスト環境)を使うので、App Store Connect に商品がなくても動きます。購入・失敗・承認待ち・返金・ほかの端末での購入・復元・デバッグ端末での解放を確かめます。テストの実行中は、アプリはゲーム画面・BGM・広告を起動しません。

「承認が断られたら開かない」は、StoreKit のテスト環境が断ったあとも購入済みの記録を返すため、既知の問題として記録しています。実機の Sandbox で確かめてください。
