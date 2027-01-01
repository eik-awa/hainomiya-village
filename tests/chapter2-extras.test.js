// 第二章のやりこみ(名を呼ぶ・五つ目の段落)と、購入した人の特典(広告なし・ヒント無料・第二章から始める)、
// 遊びやすさの工夫(もしかして・入力候補・振動・調査の記録)を確かめる。
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGame, decodeSave, encodeSave, chapter1ClearedSave, loadPaidAfterEnding } = require('./harness');

/** 奥灰の七つの家まで進んだ状態(名を置き、六つの家を回った) */
function inOkuhai(opts = {}) {
  const game = loadPaidAfterEnding(opts);
  for (const id of ['p51', 'p52', 'p53', 'p59', 'p60', 'p61']) game.run(`S.visited.${id}=true`);
  game.run('flag("c2start");flag("c2deep")');
  for (const id of ['p63', 'p64', 'p65', 'p66', 'p67', 'p68', 'p69']) game.open(id);
  return game;
}

test('名を呼ぶ: 住人の名を打つと記録外のページが開き、総ページ数には数えない', (t) => {
  const game = inOkuhai({ ending: 'wasureru' });
  t.after(() => game.close());
  const before = game.run('countVisited()');
  assert.deepEqual(game.search('はやせとおる'), ['n_fu']);
  assert.ok(game.open('n_fu'));
  assert.equal(game.has('c2n_fu'), true);
  assert.equal(game.run('countVisited()'), before, '記録外のページが数に入っている');
  assert.match(game.win.document.querySelector('.pagenum').textContent, /記録外/);
  assert.ok(game.toasts().some((m) => /名を呼びました/.test(m)));
  // 有村圭一は、第一章の記者のページと並んで出る
  assert.ok(game.search('有村圭一').includes('n_mi'));
  assert.deepEqual(game.errors, []);
});

test('名を呼ぶ: 第一章で名を返した人は、有村圭一のブログ(p80)で一行を受け取れば呼んだことになる', (t) => {
  const game = inOkuhai({ ending: 'kaesu' });
  t.after(() => game.close());
  assert.equal(game.search('有村圭一').includes('n_mi'), false, '名を返した人のみの家に有村がいる');
  const called = game.run('residentsCalled()');
  game.run('S.visited.p75=true;S.visited.p79=true');
  game.open('p80');
  assert.equal(game.run('residentsCalled()'), called + 1);
  assert.match(game.mainText(), /呼ぶ者がいるかぎり/);
});

test('五つ目の段落: 五人すべて呼び、結末を選ぶまで開かない。開くと完全調査になり目標がすべて終わる', (t) => {
  const game = inOkuhai({ ending: 'wasureru' });
  t.after(() => game.close());
  game.open('p72'); // 姫野汀
  for (const [q, id] of [['早瀬透', 'n_fu'], ['有村圭一', 'n_mi'], ['六条ふみ', 'n_yo']]) {
    assert.ok(game.search(q).includes(id), q);
    game.open(id);
  }
  assert.deepEqual(game.search('五つ目の段落'), []);
  game.open('n_i');
  assert.equal(game.run('residentsCalled()'), 5);
  assert.deepEqual(game.search('五つ目の段落'), [], '結末の前に開いてしまう');
  game.run('flag("c2e_tsugu");flag("c2end")');
  assert.deepEqual(game.search('五つ目の段落'), ['n_go']);
  assert.ok(game.open('n_go'));
  assert.equal(game.has('c2true'), true);
  assert.match(game.mainText(), /名を呼ぶ人である/);
  assert.doesNotMatch(game.mainText(), /▓/, '受け取った行が塗りつぶされたまま');
  assert.deepEqual(game.errors, []);
});

test('調査ノート: 奥灰で姫野汀の名を呼ぶと「呼んだ名」の欄が出る', (t) => {
  const game = inOkuhai();
  t.after(() => game.close());
  game.run('toggleNote(true)');
  assert.equal(game.win.document.getElementById('note-names').textContent, '');
  game.open('p72');
  game.run('toggleNote(true)');
  assert.match(game.win.document.getElementById('note-names').textContent, /呼んだ名 1\/5/);
  assert.match(game.win.document.getElementById('note-names').textContent, /むの家 —— 呼んではいけない/);
});

test('購入した人: 広告枠を出さず、ヒントは広告を頼まずにその場で開く', (t) => {
  const game = loadPaidAfterEnding();
  t.after(() => game.close());
  game.search('存在しない言葉');
  game.search('存在しない言葉2');
  assert.equal(game.win.document.getElementById('mrec-slot'), null, '購入した人に広告枠が出ている');
  const btn = game.win.document.querySelector('.hintunlock');
  assert.ok(btn, '0件が続いてもヒントが出ない');
  assert.doesNotMatch(btn.textContent, /広告/);
  game.click(btn);
  assert.equal(game.posts.filter((p) => p.name === 'hintReward').length, 0, '購入した人に広告を頼んでいる');
  assert.equal(Object.keys(game.S.hintUnlocked).length, 1);
});

test('購入していない人: 今までどおり、広告枠を出し、ヒントは広告で開く', (t) => {
  const game = loadGame({ native: true });
  t.after(() => game.close());
  game.search('存在しない言葉');
  assert.ok(game.win.document.getElementById('mrec-slot'));
  game.search('存在しない言葉2');
  game.click(game.win.document.querySelector('.hintunlock'));
  assert.equal(game.posts.filter((p) => p.name === 'hintReward').length, 1);
});

test('第二章から始める: 購入済みで結末前の人は、第一章の結末を選んで第二章から遊べる', (t) => {
  const game = loadGame({ native: true });
  t.after(() => game.close());
  game.setChapter2State({ owned: true, price: '¥480', debug: false, busy: false });
  assert.equal(game.ch2Open(), false);
  game.click(game.win.document.querySelector('#main [data-ch2start="wasureru"]'));
  // いったん確かめる。「やめる」なら何も変わらない
  assert.equal(game.ch2Open(), false);
  game.click(game.win.document.querySelector('#main [data-ch2go=""]'));
  assert.equal(game.S.ending, '');
  game.click(game.win.document.querySelector('#main [data-ch2start="wasureru"]'));
  game.click(game.win.document.querySelector('#main [data-ch2go="wasureru"]'));
  assert.equal(game.ch2Open(), true);
  assert.equal(game.S.ending, 'wasureru');
  assert.equal(game.has('c1skip'), true);
  assert.equal(game.total(), 100);
  assert.match(game.mainText(), /四十四件目/, 'トップに二通目のメールが出ない');
  // 目標は第二章の最初のもの(第一章の目標が残っていても出さない)
  assert.equal(game.run('MILESTONES[currentMilestoneIndex()].chapter'), 2);
  assert.deepEqual(game.search('四十四番目'), ['p51']);
  assert.deepEqual(game.errors, []);
});

test('第二章から始める: 持っていない人には出ず、呼び出しても何も起きない', (t) => {
  const game = loadGame({ native: true });
  t.after(() => game.close());
  game.setChapter2State({ owned: false, price: '¥480', debug: false, busy: false });
  assert.equal(game.win.document.querySelectorAll('[data-ch2start]').length, 0);
  game.run('ch2QuickStart("kaesu")');
  assert.equal(game.S.ending, '');
});

test('調査ノート: アプリでは、いつでも購入と「購入を復元」ができる(第一章の途中でも)', (t) => {
  const game = loadGame({ native: true });
  t.after(() => game.close());
  game.setChapter2State({ owned: false, price: '¥480', debug: false, busy: false });
  game.run('toggleNote(true)');
  const restore = game.win.document.querySelector('#note-ch2 [data-ch2="restore"]');
  assert.ok(restore, 'ノートに購入を復元がない');
  game.click(restore);
  assert.deepEqual(game.posts.filter((p) => p.name === 'chapter2').map((p) => p.body), ['restore']);
  // 復元で持ち主になったら、知らせてトップに戻す
  game.setChapter2State({ owned: true, price: '¥480', debug: false, busy: false });
  assert.ok(game.toasts().some((m) => /購入ありがとうございます/.test(m)));
  assert.equal(game.win.document.getElementById('note').classList.contains('on'), false);
});

test('もしかして: 余計な言葉を足した検索で、含まれている検索語を提案する', (t) => {
  const game = loadGame({ native: true });
  t.after(() => game.close());
  game.search('灰宮村について');
  const dym = game.win.document.querySelector('.dym');
  assert.ok(dym, '「もしかして」が出ない');
  assert.match(dym.textContent, /灰宮村/);
  // まだ読んでいないページの検索語の一部からは、提案しない(先の展開を明かさない)
  game.search('ミカゲ社の');
  assert.equal(game.win.document.querySelector('.dym'), null);
});

test('入力候補・調査の記録・振動: 手がかりが検索窓の候補に入り、検索回数がしおりに残り、発見で振動を頼む', (t) => {
  const game = loadGame({ native: true });
  t.after(() => game.close());
  game.search('灰宮村');
  game.open('p01');
  const opts = [...game.win.document.querySelectorAll('#kwlist option')].map((o) => o.value);
  assert.ok(opts.length > 0 && opts.every((v) => game.S.keywords.includes(v)));
  game.search('ないことば');
  const st = decodeSave(game.lastSave()).st;
  assert.deepEqual(st, { q: 2, z: 1 });
  const h = game.posts.filter((p) => p.name === 'haptic').map((p) => p.body);
  assert.ok(h.includes('found') && h.includes('miss'));
});

test('古いしおり(調査の記録なし)も読める', (t) => {
  const save = decodeSave(chapter1ClearedSave());
  delete save.st;
  const game = loadGame({ native: true });
  t.after(() => game.close());
  game.run(`nativeAutoRestore(${JSON.stringify(encodeSave(save))})`);
  assert.deepEqual(JSON.parse(game.run('JSON.stringify(S.stat)')), { q: 0, z: 0 });
  game.search('灰宮村');
  assert.equal(game.run('S.stat.q'), 1);
});
