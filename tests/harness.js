// index.html(ゲーム本体)を jsdom で読み込み、テストから操作するための道具。
//
// - native: true で iPhone アプリ(WKWebView)の中として動かす。window.webkit.messageHandlers を
//   偽物に差し替え、ページからアプリへ送られたメッセージを posts に記録する。
// - debug: true でブラウザの開発環境(debug-config.js がある状態)として動かす。
// - localSave: ブラウザ版の localStorage に入れておくしおりコード(起動時に読み込まれる)。
// - storage: そのほか localStorage に入れておく値(再読み込みの代わりに使う)。
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { webcrypto } = require('node:crypto');
const { JSDOM, VirtualConsole } = require('jsdom');

const INDEX_HTML = path.join(__dirname, '..', 'index.html');
const HTML = fs.readFileSync(INDEX_HTML, 'utf8');

const NATIVE_HANDLERS = [
  'hintReward', 'saveState', 'clearSave', 'requestReview', 'adSlot', 'audio', 'track', 'openURL', 'chapter2', 'haptic',
];

function loadGame({ native = false, debug = false, localSave = null, storage = {}, withoutChapter2Handler = false } = {}) {
  const posts = [];
  const errors = [];
  const virtualConsole = new VirtualConsole();
  // jsdom が未実装の機能(音声の再生など)の警告は無視し、ゲームの JS の例外だけを集める
  virtualConsole.on('jsdomError', (e) => {
    if (/Not implemented/.test(String(e && e.message))) return;
    errors.push(e);
  });

  const dom = new JSDOM(HTML, {
    url: 'https://hainomiya.test/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(win) {
      Object.defineProperty(win, 'crypto', { value: webcrypto, configurable: true });
      win.TextEncoder = TextEncoder;
      win.scrollTo = () => {};
      win.alert = () => {};
      win.confirm = () => true;
      win.open = () => null;
      win.document.execCommand = () => true;
      win.addEventListener('error', (ev) => errors.push(ev.error || ev.message));
      if (localSave) win.localStorage.setItem('hainomiya_save', localSave);
      for (const [k, v] of Object.entries(storage)) win.localStorage.setItem(k, v);
      if (debug) win.__DEBUG_CONFIG__ = { VENDOR_IDS: ['test'] };
      if (native) {
        const messageHandlers = {};
        for (const name of NATIVE_HANDLERS) {
          if (withoutChapter2Handler && name === 'chapter2') continue;
          messageHandlers[name] = { postMessage: (body) => posts.push({ name, body }) };
        }
        win.webkit = { messageHandlers };
      }
    },
  });

  const win = dom.window;
  const game = {
    win,
    dom,
    posts,
    errors,
    /** ゲームのスクリプトと同じスコープで式を評価する(const で宣言された S や PAGES も見える) */
    run(code) { return win.eval(code); },
    get S() { return win.eval('S'); },
    main() { return win.document.getElementById('main'); },
    mainText() { return game.main().textContent; },
    /** 検索窓に打って検索したのと同じ処理を通し、出てきたページの id を返す */
    search(q) {
      win.eval(`doSearch(${JSON.stringify(q)})`);
      return [...game.main().querySelectorAll('[data-q^="__open:"]')]
        .map((el) => el.getAttribute('data-q').slice('__open:'.length));
    },
    /** ページを開く。実際にそのページが表示されたら true(既読かどうかとは別に、表示で判定する) */
    open(id) {
      game.main().innerHTML = '';
      win.eval(`openPage(${JSON.stringify(id)})`);
      const addr = game.main().querySelector('.pageframe .addr');
      return !!addr && addr.textContent === win.eval(`PAGES[${JSON.stringify(id)}].url`);
    },
    seen(id) { return !!win.eval(`S.visited[${JSON.stringify(id)}]`); },
    has(flag) { return !!win.eval(`S.flags[${JSON.stringify(flag)}]`); },
    ch2Open() { return win.eval('ch2Open()'); },
    total() { return win.eval('TOTAL'); },
    /** アプリが StoreKit の判定結果をページへ知らせるのと同じ呼び出し */
    setChapter2State(st) { win.eval(`setChapter2State(${JSON.stringify(st)})`); },
    /** 直近に出したお知らせ(toast)の文言 */
    toasts() { return [...win.document.querySelectorAll('#toasts .toast')].map((e) => e.textContent); },
    click(el) { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true })); },
    /** 合言葉の入力欄に答えを入れてボタンを押し、判定(非同期)が終わるまで待つ */
    async answerGate(gate, answer) {
      const btn = game.main().querySelector(`[data-gate="${gate}"]`);
      if (!btn) throw new Error(`合言葉の欄 ${gate} が今のページにありません`);
      const input = btn.closest('.gatebox').querySelector('input');
      input.value = answer;
      game.click(btn);
      const flag = win.eval(`GATES[${JSON.stringify(gate)}].flag`);
      for (let i = 0; i < 50 && !game.has(flag); i++) await new Promise((r) => setTimeout(r, 5));
      return game.has(flag);
    },
    /** アプリが保存したしおりコード(ネイティブ)か、localStorage のしおりコード(ブラウザ) */
    lastSave() {
      if (native) {
        const saves = posts.filter((p) => p.name === 'saveState');
        return saves.length ? saves[saves.length - 1].body : null;
      }
      return win.localStorage.getItem('hainomiya_save');
    },
    close() { win.close(); },
  };
  return game;
}

/** しおりコードを作る(ゲームの makeSave と同じ形式) */
function encodeSave(data) {
  return 'HAINOMIYA-' + Buffer.from(JSON.stringify(data), 'utf8').toString('base64');
}
function decodeSave(code) {
  return JSON.parse(Buffer.from(code.slice('HAINOMIYA-'.length), 'base64').toString('utf8'));
}

function pageIds(from, to) {
  const ids = [];
  for (let n = from; n <= to; n++) ids.push('p' + String(n).padStart(2, '0'));
  return ids;
}

/** 第一章(p01〜p50)を読み終え、結末を選んだ状態のしおり */
function chapter1ClearedSave({ ending = 'kaesu', name = 'テスト' } = {}) {
  const v = {};
  for (const id of pageIds(1, 50)) v[id] = true;
  // 第一章の目標(MILESTONES)の達成に要るフラグ
  const f = { named: true, know_shiro: true, g_manju: true, know_mikage: true, g_butsu: true, g_kaere: true };
  return encodeSave({ v, f, k: [], y: 3, n: name, e: ending, h: {}, ql: [] });
}

/** 第二章を購入済みで、第一章を終えた状態のアプリを起動する */
function loadPaidAfterEnding(opts = {}) {
  const game = loadGame({ native: true, ...opts });
  game.run(`nativeAutoRestore(${JSON.stringify(chapter1ClearedSave(opts))})`);
  game.setChapter2State({ owned: true, price: '¥480', debug: false, busy: false });
  return game;
}

module.exports = { loadGame, encodeSave, decodeSave, pageIds, chapter1ClearedSave, loadPaidAfterEnding };
