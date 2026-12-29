// 未発見のページのヒント(調査ノートの「?????」を押すと出る2段のヒント)。
const test = require('node:test');
const assert = require('node:assert/strict');
const { openGame } = require('./page');

function openRow(g, id) {
  g.eval('toggleNote(true)');
  const row = g.document.querySelector(`#note .pghint[data-pg="${id}"]`);
  assert.ok(row, `${id} のヒントのボタンがある`);
  row.click();
  return g.document.querySelector(`#note .unk.open .pghints`);
}

test('ヒントの表: 記録 No.1〜50 のすべてに、2段のヒントがある', () => {
  const g = openGame();
  try {
    const ids = g.eval('Object.values(PAGES).filter(p=>p.num).map(p=>p.id)');
    assert.equal(ids.length, 50);
    for (const id of ids) {
      const hs = g.eval(`PAGE_HINTS[${JSON.stringify(id)}]`);
      assert.ok(Array.isArray(hs) && hs.length === 2 && hs.every((h) => typeof h === 'string' && h.length > 0), id);
    }
  } finally { g.close(); }
});

test('ヒントの表: 2段目の「」の言葉は、そのページの検索語として実際に通る(隠しページの No.49・50 を除く)', () => {
  const g = openGame();
  try {
    const ids = g.eval('Object.values(PAGES).filter(p=>p.num&&p.keys.length).map(p=>p.id)');
    for (const id of ids) {
      const ans = g.eval(`PAGE_HINTS[${JSON.stringify(id)}][1]`);
      const word = (ans.match(/「([^」]+)」/) || [])[1];
      assert.ok(word, `${id}: 2段目に検索する言葉がある`);
      const ok = g.eval(`PAGES[${JSON.stringify(id)}].keys.map(norm).includes(norm(${JSON.stringify(word)}))`);
      assert.ok(ok, `${id}: 「${word}」はこのページの検索語`);
    }
  } finally { g.close(); }
});

function visit(g, id) {
  g.eval(`S.visited[${JSON.stringify(id)}]=true`);
}

test('ノート: 見つけたページと、まだたどり着けないページにはヒントのボタンが無い。たどり着けるページにはある', () => {
  const g = openGame();
  try {
    g.search('灰宮村');
    g.document.querySelector('[data-q="__open:p01"]').click();
    g.eval('toggleNote(true)');
    assert.equal(g.document.querySelector('#note .pghint[data-pg="p01"]'), null);
    assert.ok(g.document.querySelector('#note .pghint[data-pg="p02"]'));
    assert.ok(g.document.querySelector('#note .got.q[data-q="__open:p01"]'), '見つけたページは今までどおり読み返せる');
    assert.equal(g.document.querySelector('#note .pghint[data-pg="p03"]'), null, 'No.2 を見るまで No.3 のヒントは出ない');
    assert.equal(g.document.querySelector('#note .pghint[data-pg="p45"]'), null, '物語の先のページは出ない');
    const ready = [...g.document.querySelectorAll('#note .pghint')].map((b) => b.dataset.pg);
    assert.deepEqual(ready, ['p02', 'p04', 'p06', 'p07'], 'No.1 を見て条件を満たすページだけ');
  } finally { g.close(); }
});

test('隠しページ: No.49 は No.7 を見たあと、No.50 は No.42 で よびな を記帳したあとに出る', () => {
  const g = openGame({ native: false });
  try {
    g.eval('toggleNote(true)');
    assert.equal(g.document.querySelector('#note .pghint[data-pg="p49"]'), null);
    assert.equal(g.document.querySelector('#note .pghint[data-pg="p50"]'), null);
    visit(g, 'p07'); visit(g, 'p42');
    g.eval('renderNote()');
    assert.ok(g.document.querySelector('#note .pghint[data-pg="p49"]'));
    assert.equal(g.document.querySelector('#note .pghint[data-pg="p50"]'), null, 'よびなが無いうちは出ない');
    g.eval('S.playerName="テスト"; renderNote()');
    assert.ok(g.document.querySelector('#note .pghint[data-pg="p50"]'));
  } finally { g.close(); }
});

test('アプリ: 押すと1段目だけが出て、広告を頼む。解放されると2段目のボタンが出る', () => {
  const g = openGame();
  try {
    visit(g, 'p14');
    const box = openRow(g, 'p25');
    const btns = [...box.querySelectorAll('.hintunlock')];
    assert.deepEqual(btns.map((b) => b.dataset.hint), ['pg25_0'], '先の段は順番に開ける');
    btns[0].click();
    assert.deepEqual(g.sent('hintReward'), ['pg25_0']);
    const tap = g.tracked('hint_tap');
    assert.equal(tap.length, 1);
    assert.equal(tap[0].page, 25); assert.equal(tap[0].hint, 0); assert.equal(tap[0].from, 'page');
    assert.equal(tap[0].milestone, undefined, '目標のヒントとは別に数える');
    assert.equal(g.document.querySelector('#note .hintunlock[data-hint="pg25_0"]').disabled, true, '届くまで押せない');

    g.clear();
    g.eval('unlockHint("pg25_0")');
    assert.equal(g.eval('S.hintUnlocked["pg25_0"]'), true);
    assert.equal(g.sent('saveState').length, 1, '解放は保存される');
    const un = g.tracked('hint_unlock');
    assert.equal(un.length, 1); assert.equal(un[0].page, 25); assert.equal(un[0].hint, 0);
    const open = g.document.querySelector('#note .unk.open .pghints');
    assert.ok(open.textContent.includes('最後の記事'), '1段目の文が見える');
    assert.deepEqual([...open.querySelectorAll('.hintunlock')].map((b) => b.dataset.hint), ['pg25_1']);
  } finally { g.close(); }
});

test('ブラウザ: 押すとその場で開き、広告は頼まない。もう一度押すと閉じる', () => {
  const g = openGame({ native: false });
  try {
    visit(g, 'p01');
    const box = openRow(g, 'p02');
    box.querySelector('.hintunlock').click();
    assert.equal(g.eval('S.hintUnlocked["pg2_0"]'), true);
    g.document.querySelector('#note .hintunlock[data-hint="pg2_1"]').click();
    const txt = g.document.querySelector('#note .unk.open .pghints').textContent;
    assert.ok(txt.includes('「灰宮村スレ」と検索'));
    assert.deepEqual(g.messages, []);
    g.document.querySelector('#note .pghint[data-pg="p02"]').click();
    assert.equal(g.document.querySelector('#note .unk.open'), null);
  } finally { g.close(); }
});

test('目標のヒントは今までどおり(ID の形と計測)', () => {
  const g = openGame();
  try {
    g.eval('toggleNote(true)');
    const btn = g.document.querySelector('#note-goal .hintunlock');
    assert.equal(btn.dataset.hint, '0_0');
    btn.click();
    const tap = g.tracked('hint_tap');
    assert.equal(tap[0].milestone, 0); assert.equal(tap[0].from, 'note'); assert.equal(tap[0].page, undefined);
  } finally { g.close(); }
});
