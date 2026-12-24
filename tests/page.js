// 実物の ../index.html を jsdom で読み込む。ゲームの動きは変えず、jsdom に無いブラウザの機能だけを埋める。
const fs = require('node:fs');
const path = require('node:path');
const { webcrypto } = require('node:crypto');
const { TextEncoder, TextDecoder } = require('node:util');
const { JSDOM, VirtualConsole } = require('jsdom');

const HTML_PATH = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');

/**
 * ページを開く。
 * native: true ならアプリ(WKWebView)の中として動かす。ネイティブへの postMessage は messages に残る。
 * localSave: ブラウザ版の localStorage に入れておくしおりのコード。
 */
function openGame({ native = true, localSave } = {}) {
  const messages = [];
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => {
    if (/Not implemented/.test(e.message)) return; // location.reload など、jsdom に無いもの
    errors.push(e);
  });
  const dom = new JSDOM(html, {
    url: 'https://hainomiya.test/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(window) {
      window.scrollTo = () => {};
      Object.defineProperty(window, 'crypto', { value: webcrypto, configurable: true });
      window.TextEncoder = TextEncoder;
      window.TextDecoder = TextDecoder;
      window.HTMLMediaElement.prototype.play = () => Promise.resolve();
      window.HTMLMediaElement.prototype.pause = () => {};
      window.confirm = () => true;
      if (localSave) window.localStorage.setItem('hainomiya_save', localSave);
      if (native) {
        // 本文は Node 側の値に写して残す(ページ側の配列やオブジェクトのままだと比べにくい)
        const handler = (name) => ({ postMessage: (body) => messages.push({ name, body: JSON.parse(JSON.stringify(body)) }) });
        window.webkit = {
          messageHandlers: Object.fromEntries(
            ['hintReward', 'saveState', 'clearSave', 'requestReview', 'adSlot', 'audio', 'track', 'openURL']
              .map((n) => [n, handler(n)]),
          ),
        };
      }
    },
  });
  const { window } = dom;
  const g = {
    dom,
    window,
    document: window.document,
    messages,
    errors,
    /** ページの中の値を読む(const の S なども読める)。配列やオブジェクトは比べやすいよう Node 側の値に写す */
    eval: (code) => {
      const v = window.eval(code);
      return v !== null && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
    },
    /** 検索窓に入れて検索する */
    search(word) {
      window.eval(`doSearch(${JSON.stringify(word)})`);
    },
    /** 計測のイベントだけを取り出す */
    tracked(name) {
      return messages.filter((m) => m.name === 'track' && (!name || m.body.event === name)).map((m) => m.body);
    },
    sent(name) {
      return messages.filter((m) => m.name === name).map((m) => m.body);
    },
    clear() { messages.length = 0; },
    /** 合言葉の欄に入れて確かめる(SHA-256 の計算を待つ) */
    async submitGate(gate, value) {
      const btn = window.document.querySelector(`[data-gate="${gate}"]`);
      if (!btn) throw new Error(`合言葉の欄が画面に無い: ${gate}`);
      btn.closest('.gatebox').querySelector('input').value = value;
      btn.click();
      for (let i = 0; i < 50; i++) await new Promise((r) => setTimeout(r, 5));
    },
    close() { window.close(); },
  };
  return g;
}

/** 計測の値が GA4 で扱える形か(名前は英小文字と _、値は数か100文字以下の文字列) */
function isValidTrack(body) {
  if (!/^[a-z][a-z0-9_]{0,39}$/.test(body.event)) return false;
  return Object.entries(body).every(([k, v]) =>
    k === 'event' || (/^[a-z][a-z0-9_]{0,39}$/.test(k) &&
      ((typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 100))));
}

module.exports = { openGame, isValidTrack, HTML_PATH };
