# 灰宮村のテスト

`index.html`(ゲーム本体)や Swift の広告・計測のコードを変えたら、変更の前後で実行する。

```bash
cd tests
npm install   # 初回のみ(jsdom)
npm test      # JS のテストのあと、Swift のテストも動かす
```

- `npm run test:js`: 実物の `../index.html` を jsdom で読み込み、本物の検索・クリックで確かめる(ロジックの書き直しではない)。アプリ(WKWebView)の中として動かすときは、ネイティブへの `postMessage` を記録して確かめる。
- `npm run test:swift`(`run-swift.sh`): `RewardLimiter.swift`・`AnalyticsEvent.swift`・`SaveSync.swift` を、そのまま macOS 向けにコンパイルして動かす。広告や Firebase の SDK は要らない。

このフォルダは Xcode が自動で取り込むフォルダ(`hainomiya-village/hainomiya-village/`)の外に置く。中に置くと `node_modules` がアプリに入ってしまう。

## 何を確かめているか

| ファイル | 内容 |
|---|---|
| `search-and-pages.test.js` | 記録 No.1〜50 が1つずつある/目標とヒント3段の形/表記ゆれの正規化/「灰宮村」から1ページ目が見つかり、数と保存が進む/条件を満たさないページは出ない/0件が2回続くとその場にヒントが出る |
| `save.test.js` | アプリの自動保存→自動復元で続きから/壊れたコードで落ちない/復元で目標を「いま達成」と数えない/ブラウザ版の localStorage/しおりのコードの作成と読み込み |
| `hints-and-gates.test.js` | アプリはヒントで広告を頼み、届くまで二重に頼まない/解放は1回分だけ保存/ブラウザはその場で開く/残り回数の表示/**ページの案内の文(n回ごとに◯時間)と Swift の値が一致する**/3つの合言葉が表記ゆれ込みで開き、違う答えでは開かない |
| `tracking.test.js` | 計測のイベント(下の表)が、正しい値で1回ずつ送られる/戻る操作の再描画で二重に送らない/GA4 で扱える形/ブラウザ版では送らない/受け口の無い古いアプリでも落ちない |
| `chapter2-purchase.test.js` | 第二章(買い切り)の出し分け: 未購入・結末前・しおりの改ざん・返金では開かない/購入・復元ボタンからアプリへ送る内容/公開しているブラウザ版では開けない |
| `chapter2-playthrough.test.js` | 第二章を検索と合言葉で最後まで自動で遊び、50ページすべてに着く/各ページの検索語がゲーム内に書かれている/三つの結末/しおりからの再開。検索語をそのまま書かずに推して打ってもらうページは、`INFERRED` に手がかりの文と一緒に書く |
| `chapter2-extras.test.js` | 名を呼ぶ(記録外のページ・総ページ数に数えない・名を返した人の有村)/五つ目の段落は五人と結末がそろうまで開かない/購入した人は広告枠なし・ヒントは広告を頼まない/第二章から始める(確かめてから・持っていない人には出ない)/ノートから購入と復元/もしかして/入力候補/調査の記録/振動/古いしおり |
| `ux.test.js` | 検索結果は行のどこを押しても開く/発見の判子は初めてのときだけ/いまの目標の1行(押すとノート、設定で消せる、助け舟と重ねない)/文字の大きさ(次に開いても残る)/しおりの共有と、共有した文をそのまま貼っても開ける |
| `review.test.js` | レビューのお願い: 【名前①】の目標の達成で `"milestone"` を1回だけ/ほかの目標・続きからの読み込み・ブラウザ版では頼まない/結末では今までどおり `"ending"` |
| `swift/main.swift` | 回数制限(3回でインターバル、終わりの時刻、1日の上限、日付が変わると戻る、再起動しても残る)/計測の名前と値の整形/しおりの選び方(この端末と iCloud の進んでいるほう、あとから届いた iCloud は未発見のときだけ取り込む) |

## 計測のイベント(Firebase Analytics)

`GoogleService-Info.plist` を `hainomiya-village/hainomiya-village/` に置いたときだけ送る(公開リポジトリには置かない。`.gitignore` 済み)。ATT の応答までは収集しない。ブラウザ版(GitHub Pages)では送らない。

| イベント | いつ | 値 |
|---|---|---|
| `page_found` | ページを初めて見つけた | `page`(記録 No.)、`found`(見つけた数) |
| `milestone_done` | 目標を達成した | `milestone`(目標の番号、0から)、`found` |
| `search_zero` | 検索が0件だった | `streak`(続いた回数)、`stuck`(その場にヒントが出たか)、`milestone`(詰まっている目標。出ないときは -1)、`found` |
| `hint_tap` | ヒントのボタンを押した | `milestone`、`hint`(0=方向、1=具体的に、2=こたえ)、`from`(`note` / `stuck`) |
| `hint_unlock` | ヒントが開いた | `milestone`、`hint` |
| `gate_solved` / `gate_wrong` | 合言葉が合った/違った | `gate` |
| `ending` | 結末を選んだ | `type`(`kaesu` / `wasureru`)、`found` |
| `reset` | 最初からやり直した | `found` |
| `name_called` | 第二章で住人の名を呼んだ | `who`(`fu` / `mi` / `yo` / `i`)、`found`(呼んだ数) |
| `true_ending` | 第二章の「五つ目の段落」を開いた | `type`(第二章の結末) |
| `ch2_tap` | 第二章の購入・復元のボタンを押した | `action` |
| `ch2_owned` | 第二章を持っているかが変わった | `owned`(0/1)、`busy`(購入・復元の操作中だったか) |
| `ch2_quickstart` | 第一章をとばして第二章から始めた | `type`(`kaesu` / `wasureru`) |
| `hint_ad` | ヒントの広告の結果(ネイティブ) | `result`(`shown` / `rewarded` / `closed_no_reward` / `blocked_daily` / `blocked_cooldown` / `not_ready` / `display_failed` / `load_failed` / `no_ads`)、`count_today`、`milestone`、`hint`、`minutes_left`(インターバルの残り分) |
| `hint_ad_cooldown_start` | 3回見てインターバルが始まった(ネイティブ) | `count_today` |

## アプリ(ChapterStore.swift)のテスト

Xcode で `⌘U`、またはコマンドラインで次を実行する。

```bash
cd hainomiya-village
xcodebuild test -project hainomiya-village.xcodeproj -scheme hainomiya-village -destination 'platform=iOS Simulator,name=iPhone 17'
```

`hainomiya-villageTests/Chapter2.storekit`(StoreKit のテスト環境)を使うので、App Store Connect に商品がなくても動く。購入・失敗・承認待ち・返金・ほかの端末での購入・復元・デバッグ端末での解放を確かめる。テストの実行中は、アプリはゲーム画面・BGM・広告を起動しない。

「承認が断られたら開かない」は、StoreKit のテスト環境が断ったあとも購入済みの記録を返すため、既知の問題として記録している。実機の Sandbox で確かめる。
