// 第二章(買い切りの追加章)の購入状態と、ページの出し分けのテスト。
// 購入状態はアプリ(StoreKit)が setChapter2State でページに知らせる。ここではその知らせ方ごとに、
// 第二章が開く・開かない、購入ボタンの表示とアプリへの送信を確かめる。
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  loadGame, encodeSave, decodeSave, pageIds, chapter1ClearedSave, loadPaidAfterEnding,
} = require('./harness');

const CH2_IDS = pageIds(51, 100);

/** 第二章のページについて、検索語(keys)を全部打ってみて、検索結果に出た第二章のページを集める */
function searchableChapter2Pages(game) {
  const keys = game.run('Object.values(PAGES).filter(p=>p.chapter===2).flatMap(p=>p.keys||[])');
  const found = new Set();
  for (const k of keys) for (const id of game.search(k)) if (CH2_IDS.includes(id)) found.add(id);
  return [...found];
}

function unpaidAfterEnding(opts = {}) {
  const game = loadGame({ native: true, ...opts });
  game.run(`nativeAutoRestore(${JSON.stringify(chapter1ClearedSave())})`);
  game.setChapter2State({ owned: false, price: '¥480', debug: false, busy: false });
  return game;
}

test('ページの定義: 第二章は p51〜p100 の50ページで、すべて chapter:2 が付いている', (t) => {
  const game = loadGame();
  t.after(() => game.close());
  const ch2 = game.run('Object.values(PAGES).filter(p=>p.chapter===2&&p.num).map(p=>p.id)');
  assert.deepEqual([...ch2].sort(), [...CH2_IDS].sort());
  // やりこみ(名を呼ぶ・五つ目の段落)のページは記録番号を持たず、総ページ数に数えない
  const bonus = JSON.parse(game.run('JSON.stringify(Object.values(PAGES).filter(p=>p.bonus).map(p=>({id:p.id,num:p.num||0,chapter:p.chapter})))'));
  assert.deepEqual(bonus.map((b) => b.id).sort(), ['n_fu', 'n_go', 'n_i', 'n_mi', 'n_yo']);
  assert.ok(bonus.every((b) => b.num === 0 && b.chapter === 2));
  const nums = game.run('Object.values(PAGES).filter(p=>p.chapter===2&&p.num).map(p=>p.num)');
  assert.deepEqual([...nums].sort((a, b) => a - b), Array.from({ length: 50 }, (_, i) => 51 + i));
  // 第一章のページに chapter:2 を付け忘れても、付けすぎてもいない
  const ch1 = game.run('Object.values(PAGES).filter(p=>p.num&&p.num<=50).map(p=>p.chapter||1)');
  assert.ok(ch1.every((c) => c === 1));
  assert.deepEqual(game.errors, []);
});

test('未購入: 第一章の結末のあとでも、第二章のページは検索に出ず、直接も開けない', (t) => {
  const game = unpaidAfterEnding();
  t.after(() => game.close());
  assert.equal(game.ch2Open(), false);
  assert.equal(game.total(), 50);
  assert.deepEqual(searchableChapter2Pages(game), []);
  for (const id of CH2_IDS) assert.equal(game.open(id), false, `${id} が開けてしまう`);
  // 0件の画面でも「記録は存在します」とほのめかさない
  game.search('四十四番目');
  assert.doesNotMatch(game.mainText(), /それらしき記録は存在します/);
  assert.deepEqual(game.errors, []);
});

test('未購入: 調査ノートの目標とページ一覧に第二章が出ない', (t) => {
  const game = unpaidAfterEnding();
  t.after(() => game.close());
  assert.equal(game.run('currentMilestoneIndex()'), -1);
  game.run('toggleNote(true)');
  const note = game.win.document.getElementById('note');
  assert.match(note.textContent, /調査完了/);
  assert.match(note.textContent, /第二章のおしらせ/);
  assert.equal(game.win.document.getElementById('note-count').textContent, '50/50');
  assert.equal(game.win.document.querySelectorAll('#note-found > *').length, 50);
});

test('購入済みでも、第一章の結末を見るまでは第二章は開かない', (t) => {
  const game = loadGame({ native: true });
  t.after(() => game.close());
  const save = decodeSave(chapter1ClearedSave());
  save.e = '';
  game.run(`nativeAutoRestore(${JSON.stringify(encodeSave(save))})`);
  game.setChapter2State({ owned: true, price: '¥480', debug: false, busy: false });
  // 結末前の持ち主には、購入の案内ではなく「第二章から始める」を出す(入れ直しでしおりを無くした人のため)
  assert.equal(game.win.document.querySelector('#main .c2box [data-ch2="purchase"]'), null);
  assert.equal(game.win.document.querySelectorAll('#main [data-ch2start]').length, 2);
  assert.equal(game.ch2Open(), false);
  assert.equal(game.total(), 50);
  assert.deepEqual(searchableChapter2Pages(game), []);
});

for (const ending of ['kaesu', 'wasureru']) {
  test(`購入済み・第一章の結末「${ending}」: 第二章の入口が検索に出て、総ページ数が100になる`, (t) => {
    const game = loadPaidAfterEnding({ ending });
    t.after(() => game.close());
    assert.equal(game.ch2Open(), true);
    assert.equal(game.total(), 100);
    assert.deepEqual(game.search('四十四番目'), ['p51']);
    assert.equal(game.open('p51'), true);
    assert.equal(game.has('c2start'), true);
    assert.deepEqual(game.errors, []);
  });
}

test('しおりの改ざん: 第二章のフラグや既読を書き足しても、未購入なら開かない', (t) => {
  const save = decodeSave(chapter1ClearedSave());
  for (const id of CH2_IDS) save.v[id] = true;
  Object.assign(save.f, {
    c2start: true, c2deep: true, c2mado: true, g_mado: true, g_oyabone: true, g_mizunoe: true,
    c2call: true, c2end: true, c2e_tsugu: true,
  });
  // アプリにない項目を足しても、購入扱いにならない
  Object.assign(save, { owned: true, ch2: true, o: 1 });
  const code = encodeSave(save);

  for (const native of [true, false]) {
    const game = native ? loadGame({ native: true }) : loadGame({ localSave: code });
    if (native) {
      game.run(`nativeAutoRestore(${JSON.stringify(code)})`);
      game.setChapter2State({ owned: false, price: '', debug: false, busy: false });
    }
    assert.equal(game.ch2Open(), false, native ? 'アプリ' : 'ブラウザ');
    assert.equal(game.total(), 50);
    assert.equal(game.run('countVisited()'), 50, '第二章の既読が数に入っている');
    assert.deepEqual(searchableChapter2Pages(game), []);
    for (const id of ['p62', 'p92', 'p97', 'p100']) assert.equal(game.open(id), false);
    game.close();
  }
});

test('しおりに購入状態を入れない(しおりのコードから第二章を開けないように)', (t) => {
  const game = loadPaidAfterEnding();
  t.after(() => game.close());
  game.open('p51');
  const saved = decodeSave(game.lastSave());
  assert.deepEqual(Object.keys(saved).sort(), ['e', 'f', 'h', 'k', 'n', 'ql', 'st', 'v', 'y']);
  assert.doesNotMatch(JSON.stringify(saved), /owned|price|debug/);
});

test('返金・購入の取り消し: 持っていない知らせが来たら、第二章を閉じる', (t) => {
  const game = loadPaidAfterEnding();
  t.after(() => game.close());
  game.open('p51');
  game.run('flag("c2end")');
  game.setChapter2State({ owned: false, price: '¥480', debug: false, busy: false });
  assert.equal(game.ch2Open(), false);
  assert.equal(game.total(), 50);
  assert.equal(game.open('p52'), false);
  assert.deepEqual(searchableChapter2Pages(game), []);
  // 第二章のフラグが残っていても、よびなの検索は第一章の最終ページへ進める
  game.main().innerHTML = '';
  game.search('テスト');
  assert.equal(game.main().querySelector('.pageframe .addr')?.textContent, game.run('PAGES.p50.url'),
    'よびなを検索しても何も表示されない');
});

test('購入の流れ(アプリ): ボタンを押すとアプリへ purchase を送り、解放の知らせでトップに戻る', (t) => {
  const game = unpaidAfterEnding();
  t.after(() => game.close());
  const doc = game.win.document;
  const buy = doc.querySelector('#main .c2box [data-ch2="purchase"]');
  assert.ok(buy, 'トップに購入ボタンがない');
  assert.equal(buy.textContent, '第二章を開く(¥480)');
  assert.ok(doc.querySelector('#main .c2box [data-ch2="restore"]'), '購入を復元のボタンがない');
  assert.equal(doc.querySelector('#main .c2box [data-ch2="debugUnlock"]'), null, 'デバッグ用のボタンが出ている');

  game.click(buy);
  assert.deepEqual(game.posts.filter((p) => p.name === 'chapter2'), [{ name: 'chapter2', body: 'purchase' }]);
  const busy = doc.querySelector('#main .c2box [data-ch2="purchase"]');
  assert.equal(busy.disabled, true);
  assert.equal(busy.textContent, '手続き中…');
  // 手続き中は二度押しできない
  game.click(busy);
  assert.equal(game.posts.filter((p) => p.name === 'chapter2').length, 1);

  game.setChapter2State({ owned: true, price: '¥480', debug: false, busy: false });
  assert.equal(game.ch2Open(), true);
  assert.ok(game.toasts().includes('第二章を解放しました'));
  assert.equal(doc.querySelector('#main .c2box [data-ch2="purchase"]'), null, '購入後も購入の案内が残っている');
  assert.match(game.mainText(), /四十四番目/);
});

test('購入の流れ(アプリ): キャンセル・失敗のときは手続き中を解いて、もう一度押せる', (t) => {
  const game = unpaidAfterEnding();
  t.after(() => game.close());
  const doc = game.win.document;
  game.click(doc.querySelector('#main .c2box [data-ch2="purchase"]'));
  game.setChapter2State({ owned: false, price: '¥480', debug: false, busy: false });
  const buy = doc.querySelector('#main .c2box [data-ch2="purchase"]');
  assert.equal(buy.disabled, false);
  assert.equal(buy.textContent, '第二章を開く(¥480)');
  assert.equal(game.ch2Open(), false);
  assert.ok(!game.toasts().includes('第二章を解放しました'));
});

test('購入を復元: アプリへ restore を送る', (t) => {
  const game = unpaidAfterEnding();
  t.after(() => game.close());
  game.click(game.win.document.querySelector('#main .c2box [data-ch2="restore"]'));
  assert.deepEqual(game.posts.filter((p) => p.name === 'chapter2').map((p) => p.body), ['restore']);
});

test('起動時に購入記録を読み終えて開いたときは、解放の知らせを出さずにトップを描き直す', (t) => {
  const game = unpaidAfterEnding();
  t.after(() => game.close());
  game.setChapter2State({ owned: true, price: '¥480', debug: false, busy: false });
  assert.equal(game.ch2Open(), true);
  assert.ok(!game.toasts().includes('第二章を解放しました'));
  assert.equal(game.win.document.querySelector('#main .c2box [data-ch2="purchase"]'), null);
});

test('価格を読み込めないときは、ボタンに値段を出さない', (t) => {
  const game = loadGame({ native: true });
  t.after(() => game.close());
  game.run(`nativeAutoRestore(${JSON.stringify(chapter1ClearedSave())})`);
  game.setChapter2State({ owned: false, price: '', debug: false, busy: false });
  assert.equal(game.win.document.querySelector('#main .c2box [data-ch2="purchase"]').textContent, '第二章を開く');
});

test('価格の文字列はエスケープして表示する', (t) => {
  const game = unpaidAfterEnding();
  t.after(() => game.close());
  game.setChapter2State({ owned: false, price: '<img src=x onerror=alert(1)>', debug: false, busy: false });
  const box = game.win.document.querySelector('#main .c2box [data-ch2="purchase"]');
  assert.equal(box.querySelector('img'), null);
  assert.match(box.textContent, /<img src=x/);
});

test('購入の仕組みがない古いアプリでは、押しても送らずに案内を出す', (t) => {
  const game = unpaidAfterEnding({ withoutChapter2Handler: true });
  t.after(() => game.close());
  game.click(game.win.document.querySelector('#main .c2box [data-ch2="purchase"]'));
  assert.ok(game.toasts().includes('このバージョンでは購入できません'));
  assert.equal(game.posts.filter((p) => p.name === 'chapter2').length, 0);
});

test('デバッグ端末(アプリ): 「購入せずに開く」が出て、押すとアプリへ debugUnlock を送る', (t) => {
  const game = unpaidAfterEnding();
  t.after(() => game.close());
  game.setChapter2State({ owned: false, price: '¥480', debug: true, busy: false });
  const dbg = game.win.document.querySelector('#main .c2box [data-ch2="debugUnlock"]');
  assert.ok(dbg);
  game.click(dbg);
  assert.deepEqual(game.posts.filter((p) => p.name === 'chapter2').map((p) => p.body), ['debugUnlock']);
  assert.equal(game.ch2Open(), false, 'アプリの判定を待たずに開いてしまう');
});

test('公開しているブラウザ版: 購入ボタンを出さず、どの操作でも第二章を開かない', (t) => {
  const game = loadGame({ localSave: chapter1ClearedSave() });
  t.after(() => game.close());
  const box = game.win.document.querySelector('#main .c2box');
  assert.ok(box, '結末のあとに第二章の案内がない');
  assert.equal(box.querySelector('button'), null);
  assert.match(box.textContent, /iPhone アプリ版/);
  for (const action of ['purchase', 'restore', 'debugUnlock']) game.run(`ch2Action(${JSON.stringify(action)})`);
  assert.equal(game.ch2Open(), false);
  assert.equal(game.win.localStorage.getItem('hainomiya_ch2_debug'), null);
});

test('ブラウザの開発環境(debug-config.js あり): 「購入せずに開く」で開き、再読み込み後も開いたまま', (t) => {
  const game = loadGame({ debug: true, localSave: chapter1ClearedSave() });
  t.after(() => game.close());
  game.click(game.win.document.querySelector('#main .c2box [data-ch2="debugUnlock"]'));
  assert.equal(game.ch2Open(), true);
  assert.equal(game.win.localStorage.getItem('hainomiya_ch2_debug'), '1');

  // 再読み込み: 開発環境では localStorage のフラグから開いたままになる
  const reloaded = loadGame({ debug: true, localSave: chapter1ClearedSave(), storage: { hainomiya_ch2_debug: '1' } });
  t.after(() => reloaded.close());
  assert.equal(reloaded.ch2Open(), true);
  // 公開版(debug-config.js なし)では、同じフラグがあっても開かない
  const published = loadGame({ localSave: chapter1ClearedSave(), storage: { hainomiya_ch2_debug: '1' } });
  t.after(() => published.close());
  assert.equal(published.ch2Open(), false);
});
