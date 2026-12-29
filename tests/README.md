# 灰宮村のテスト

`index.html`(ゲーム本体)や Swift の広告・計測のコードを変えたら、変更の前後で実行する。

```bash
cd tests
npm install   # 初回のみ(jsdom)
npm test      # JS のテストのあと、Swift のテストも動かす
```

- `npm run test:js`: 実物の `../index.html` を jsdom で読み込み、本物の検索・クリックで確かめる(ロジックの書き直しではない)。アプリ(WKWebView)の中として動かすときは、ネイティブへの `postMessage` を記録して確かめる。
- `npm run test:swift`(`run-swift.sh`): `RewardLimiter.swift` と `AnalyticsEvent.swift` を、そのまま macOS 向けにコンパイルして動かす。広告や Firebase の SDK は要らない。

このフォルダは Xcode が自動で取り込むフォルダ(`hainomiya-village/hainomiya-village/`)の外に置く。中に置くと `node_modules` がアプリに入ってしまう。

## 何を確かめているか

| ファイル | 内容 |
|---|---|
| `search-and-pages.test.js` | 記録 No.1〜50 が1つずつある/目標とヒント3段の形/表記ゆれの正規化/「灰宮村」から1ページ目が見つかり、数と保存が進む/条件を満たさないページは出ない/0件が2回続くとその場にヒントが出る |
| `save.test.js` | アプリの自動保存→自動復元で続きから/壊れたコードで落ちない/復元で目標を「いま達成」と数えない/ブラウザ版の localStorage/しおりのコードの作成と読み込み |
| `hints-and-gates.test.js` | アプリはヒントで広告を頼み、届くまで二重に頼まない/解放は1回分だけ保存/ブラウザはその場で開く/残り回数の表示/**ページの案内の文(n回ごとに◯時間)と Swift の値が一致する**/3つの合言葉が表記ゆれ込みで開き、違う答えでは開かない |
| `page-hints.test.js` | 未発見のページのヒント: No.1〜50 のすべてに2段ある/2段目の言葉がそのページの検索語として通る/見つけたページには出ない/アプリは広告を頼み、解放で次の段が出る/ブラウザはその場で開く/目標のヒントの ID と計測は今までどおり |
| `tracking.test.js` | 計測のイベント(下の表)が、正しい値で1回ずつ送られる/戻る操作の再描画で二重に送らない/GA4 で扱える形/ブラウザ版では送らない/受け口の無い古いアプリでも落ちない |
| `review.test.js` | レビューのお願い: 【名前①】の目標の達成で `"milestone"` を1回だけ/ほかの目標・続きからの読み込み・ブラウザ版では頼まない/結末では今までどおり `"ending"` |
| `swift/main.swift` | 回数制限(3回でインターバル、終わりの時刻、1日の上限、日付が変わると戻る、再起動しても残る)/計測の名前と値の整形 |

## 計測のイベント(Firebase Analytics)

`GoogleService-Info.plist` を `hainomiya-village/hainomiya-village/` に置いたときだけ送る(公開リポジトリには置かない。`.gitignore` 済み)。ATT の応答までは収集しない。ブラウザ版(GitHub Pages)では送らない。

| イベント | いつ | 値 |
|---|---|---|
| `page_found` | ページを初めて見つけた | `page`(記録 No.)、`found`(見つけた数) |
| `milestone_done` | 目標を達成した | `milestone`(目標の番号、0から)、`found` |
| `search_zero` | 検索が0件だった | `streak`(続いた回数)、`stuck`(その場にヒントが出たか)、`milestone`(詰まっている目標。出ないときは -1)、`found` |
| `hint_tap` | ヒントのボタンを押した | 目標のヒント: `milestone`、`hint`(0=方向、1=具体的に、2=こたえ)、`from`(`note` / `stuck`)。未発見のページのヒント: `page`(記録 No.)、`hint`(0=どこを見るか、1=こたえ)、`from`(`page`) |
| `hint_unlock` | ヒントが開いた | `milestone` または `page`、`hint` |
| `gate_solved` / `gate_wrong` | 合言葉が合った/違った | `gate` |
| `ending` | 結末を選んだ | `type`(`kaesu` / `wasureru`)、`found` |
| `reset` | 最初からやり直した | `found` |
| `hint_ad` | ヒントの広告の結果(ネイティブ) | `result`(`shown` / `rewarded` / `closed_no_reward` / `blocked_daily` / `blocked_cooldown` / `not_ready` / `display_failed` / `load_failed` / `no_ads`)、`count_today`、`milestone`、`hint`(未発見のページのヒントは `hint_id` = `pg<記録 No.>_<段>`)、`minutes_left`(インターバルの残り分) |
| `hint_ad_cooldown_start` | 3回見てインターバルが始まった(ネイティブ) | `count_today` |
