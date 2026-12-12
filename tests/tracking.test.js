// 計測(アプリ版のみ): 何を送るか、二重に送らないか、ブラウザでは送らないか、GA4 で扱える形か。
const test = require('node:test');
const assert = require('node:assert/strict');
const { openGame, isValidTrack } = require('./page');

test('ページを初めて見つけたら page_found(ページの番号と、見つけた数)。2回目は送らない', () => {
  const g = openGame();
  try {
    g.search('灰宮村');
    g.document.querySelector('[data-q="__open:p01"]').click();
    g.eval('openPage("p01")');
    assert.deepEqual(g.tracked('page_found').map(({ page, found }) => ({ page, found })), [{ page: 1, found: 1 }]);
  } finally { g.close(); }
});

test('目標を達成したら milestone_done(目標の番号)', () => {
  const g = openGame();
  try {
    g.search('灰宮村');
    g.document.querySelector('[data-q="__open:p01"]').click();
    assert.deepEqual(g.tracked('milestone_done').map((e) => e.milestone), [0]);
  } finally { g.close(); }
});

test('0件の検索は search_zero(続いた回数と、その場にヒントが出たか)。戻る操作の再描画では送らない', () => {
  const g = openGame();
  try {
    g.search('灰宮村');
    g.document.querySelector('[data-q="__open:p01"]').click();
    g.search('ないことば1');
    g.search('ないことば2');
    const zero = g.tracked('search_zero');
    assert.deepEqual(zero.map(({ streak, stuck }) => ({ streak, stuck })), [{ streak: 1, stuck: 0 }, { streak: 2, stuck: 1 }]);
    assert.equal(zero[1].milestone, 1, '詰まっている目標の番号');
    g.eval('doSearch("ないことば2","none")'); // 戻る・進むで描き直すとき
    assert.equal(g.tracked('search_zero').length, 2);
  } finally { g.close(); }
});

test('ヒント: 押したら hint_tap(どこから)、開いたら hint_unlock', () => {
  const g = openGame();
  try {
    g.eval('toggleNote(true)');
    const btn = g.document.querySelector('#note .hintunlock');
    btn.click();
    const [mi, hi] = btn.dataset.hint.split('_').map(Number);
    assert.deepEqual(g.tracked('hint_tap').map(({ milestone, hint, from }) => ({ milestone, hint, from })), [{ milestone: mi, hint: hi, from: 'note' }]);
    g.eval(`unlockHint(${JSON.stringify(btn.dataset.hint)})`);
    assert.deepEqual(g.tracked('hint_unlock').map(({ milestone, hint }) => ({ milestone, hint })), [{ milestone: mi, hint: hi }]);
  } finally { g.close(); }
});

test('詰まった場所(0件のページ)のヒントは from=stuck', () => {
  const g = openGame();
  try {
    g.search('灰宮村');
    g.document.querySelector('[data-q="__open:p01"]').click();
    g.search('ないことば1');
    g.search('ないことば2');
    g.document.querySelector('#stuck-hints .hintunlock').click();
    assert.equal(g.tracked('hint_tap')[0].from, 'stuck');
  } finally { g.close(); }
});

test('合言葉: 違えば gate_wrong、合えば gate_solved', async () => {
  const g = openGame();
  try {
    g.eval('openPage("p28")');
    await g.submitGate('pass28', 'ちがう');
    await g.submitGate('pass28', '曼珠沙華');
    assert.deepEqual(g.tracked().filter((e) => e.event.startsWith('gate_')).map((e) => [e.event, e.gate]),
      [['gate_wrong', 'pass28'], ['gate_solved', 'pass28']]);
  } finally { g.close(); }
});

test('結末を選んだら ending(どちらを選んだか)', () => {
  const g = openGame();
  try {
    g.eval('chooseEnd("kaesu")');
    assert.deepEqual(g.tracked('ending').map((e) => e.type), ['kaesu']);
  } finally { g.close(); }
});

test('最初からやり直すと reset(それまでに見つけた数)', () => {
  const g = openGame();
  try {
    g.search('灰宮村');
    g.document.querySelector('[data-q="__open:p01"]').click();
    g.eval('hardReset()');
    assert.deepEqual(g.tracked('reset').map((e) => e.found), [1]);
  } finally { g.close(); }
});

test('送る計測はすべて GA4 で扱える形(名前は英小文字と _、値は数か短い文字列)', async () => {
  const g = openGame();
  try {
    g.search('灰宮村');
    g.document.querySelector('[data-q="__open:p01"]').click();
    g.search('ないことば1'); g.search('ないことば2');
    g.document.querySelector('#stuck-hints .hintunlock').click();
    g.eval('unlockHint("1_0")');
    g.eval('openPage("p28")');
    await g.submitGate('pass28', 'ちがう');
    g.eval('chooseEnd("wasureru")');
    const all = g.tracked();
    assert.ok(all.length >= 7);
    for (const e of all) assert.ok(isValidTrack(e), JSON.stringify(e));
  } finally { g.close(); }
});

test('ブラウザ版では計測を何も送らない', () => {
  const g = openGame({ native: false });
  try {
    g.search('灰宮村');
    g.document.querySelector('[data-q="__open:p01"]').click();
    g.search('ないことば');
    assert.deepEqual(g.messages, []);
    assert.deepEqual(g.errors, []);
  } finally { g.close(); }
});

test('アプリに track の受け口が無い古い版でも、落ちずに遊べる', () => {
  const g = openGame();
  try {
    g.eval('delete window.webkit.messageHandlers.track');
    g.search('灰宮村');
    g.document.querySelector('[data-q="__open:p01"]').click();
    assert.equal(g.eval('S.visited.p01'), true);
    assert.deepEqual(g.errors, []);
  } finally { g.close(); }
});
