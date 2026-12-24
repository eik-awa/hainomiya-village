// 結末のあとの「ありがとう」のページの「同じ作り手の、ほかのゲーム」。
const test = require('node:test');
const assert = require('node:assert/strict');
const { openGame, isValidTrack } = require('./page');

function openThanks(g) {
  g.eval('chooseEnd("kaesu")');
  g.eval('openPage("p48")');
}

test('ありがとうのページに、ほかのゲーム(ダンジョンローグ・深海戦航)が並ぶ', () => {
  const g = openGame();
  try {
    openThanks(g);
    const names = [...g.document.querySelectorAll('.other-games [data-q^="__app:"]')].map((e) => e.textContent);
    assert.deepEqual(names, ['ダンジョンローグ', '深海戦航']);
  } finally { g.close(); }
});

test('アプリ版: 押すと App Store の URL をネイティブへ送り、other_app_open を1回送る。検索はしない', () => {
  const g = openGame();
  try {
    openThanks(g);
    const before = g.eval('S.keywords.length');
    g.clear();
    g.document.querySelector('[data-q="__app:dungeon-rogue"]').click();
    assert.deepEqual(g.sent('openURL'), ['https://apps.apple.com/jp/app/id6788750579']);
    const ev = g.tracked('other_app_open');
    assert.deepEqual(ev.map(({ app, from }) => ({ app, from })), [{ app: 'dungeon-rogue', from: 'credits' }]);
    assert.ok(isValidTrack(ev[0]));
    assert.equal(g.tracked('search_zero').length, 0, '「__app:…」を言葉として検索しない');
    assert.equal(g.eval('S.keywords.length'), before);
    assert.match(g.document.querySelector('.addr').textContent, /thank-you/, 'ページはそのまま');
  } finally { g.close(); }
});

test('ブラウザ版: 新しいタブで App Store を開き、計測は送らない', () => {
  const g = openGame({ native: false });
  try {
    const opened = [];
    g.window.open = (url) => { opened.push(url); return null; };
    openThanks(g);
    g.document.querySelector('[data-q="__app:deep-sea"]').click();
    assert.deepEqual(opened, ['https://apps.apple.com/jp/app/id6833974033']);
    assert.deepEqual(g.messages, []);
    assert.deepEqual(g.errors, []);
  } finally { g.close(); }
});

test('アプリに openURL の受け口が無い古い版でも、落ちずに WKWebView の中で開かない', () => {
  const g = openGame();
  try {
    const opened = [];
    g.window.open = (url) => { opened.push(url); return null; };
    g.eval('delete window.webkit.messageHandlers.openURL');
    openThanks(g);
    g.document.querySelector('[data-q="__app:dungeon-rogue"]').click();
    assert.deepEqual(opened, []);
    assert.deepEqual(g.errors, []);
  } finally { g.close(); }
});

test('調査ノートの「このアプリのプライバシーポリシー」: アプリはネイティブへ URL を送る。物語の中のページは開かない', () => {
  const g = openGame();
  try {
    g.clear();
    g.document.querySelector('.appinfo button').click();
    assert.deepEqual(g.sent('openURL'), ['https://eik-awa.github.io/privacy_policy/']);
    assert.equal(g.tracked('page_found').length, 0);
    assert.deepEqual(g.errors, []);
  } finally { g.close(); }
});

test('調査ノートの「このアプリのプライバシーポリシー」: ブラウザ版は新しいタブで開く', () => {
  const g = openGame({ native: false });
  try {
    const opened = [];
    g.window.open = (url) => { opened.push(url); return null; };
    g.document.querySelector('.appinfo button').click();
    assert.deepEqual(opened, ['https://eik-awa.github.io/privacy_policy/']);
    assert.deepEqual(g.messages, []);
  } finally { g.close(); }
});
