// 検索とページの発見: 最初の一歩(灰宮村)から、ページが見つかり、数え、保存されること。
const test = require('node:test');
const assert = require('node:assert/strict');
const { openGame } = require('./page');

test('ページの定義: 記録 No.1〜100 がちょうど1つずつあり、第一章(1〜50)だけが TOTAL に数えられる', () => {
  const g = openGame();
  try {
    const nums = g.eval('Object.values(PAGES).filter(p=>p.num).map(p=>p.num).sort((a,b)=>a-b)');
    const ch1 = g.eval('Object.values(PAGES).filter(p=>p.num&&p.chapter!==2).map(p=>p.num).sort((a,b)=>a-b)');
    assert.equal(g.eval('TOTAL'), 50); // 第二章を開いていないときは50
    assert.deepEqual(nums, Array.from({ length: 100 }, (_, i) => i + 1));
    assert.deepEqual(ch1, Array.from({ length: 50 }, (_, i) => i + 1));
  } finally { g.close(); }
});

test('ページの定義: 検索語を持つページは、検索語が正規化しても空にならない', () => {
  const g = openGame();
  try {
    const bad = g.eval('Object.values(PAGES).filter(p=>p.keys&&p.keys.some(k=>!norm(k))).map(p=>p.id)');
    assert.deepEqual(bad, []);
  } finally { g.close(); }
});

test('目標: どれも目標の文とヒント3段(方向・具体的に・こたえ)を持つ', () => {
  const g = openGame();
  try {
    const shapes = g.eval('MILESTONES.map(m=>[typeof m.goal, m.hints.length, typeof m.done])');
    assert.ok(shapes.length > 0);
    for (const [goal, hints, done] of shapes) {
      assert.equal(goal, 'string');
      assert.equal(hints, 3);
      assert.equal(done, 'function');
    }
  } finally { g.close(); }
});

test('正規化: ひらがな・全角・空白・記号の違いを同じ言葉として扱う', () => {
  const g = openGame();
  try {
    assert.equal(g.eval('norm("はいのみや むら")'), g.eval('norm("ハイノミヤムラ")'));
    assert.equal(g.eval('norm("ＡＢＣ")'), 'abc');
    assert.equal(g.eval('norm("「4:44」")'), '444');
  } finally { g.close(); }
});

test('「灰宮村」を検索 → 結果から開くと、1ページ目が見つかり、数と保存が進む', () => {
  const g = openGame();
  try {
    g.search('灰宮村');
    const hit = g.document.querySelector('[data-q="__open:p01"]');
    assert.ok(hit, '検索結果に p01 が出る');
    hit.click();
    assert.equal(g.eval('S.visited.p01'), true);
    assert.equal(g.document.getElementById('pagecount').textContent, '1/50');
    assert.ok(g.sent('saveState').length >= 1, 'アプリへ自動保存が送られる');
    // 1つ目の目標(p01 を見る)が達成になる
    assert.equal(g.eval('MILESTONES[0].done()'), true);
  } finally { g.close(); }
});

test('ひらがなで検索しても同じ結果が出る', () => {
  const g = openGame();
  try {
    g.search('はいのみやむら');
    assert.ok(g.document.querySelector('[data-q="__open:p01"]'));
  } finally { g.close(); }
});

test('条件を満たさないページは、検索しても結果に出ない(「辿り着けません」の案内)', () => {
  const g = openGame();
  try {
    // 条件(req)つきで、最初は満たしていないページを1つ探す
    const locked = g.eval(`(()=>{const p=Object.values(PAGES).find(p=>p.keys&&p.req&&!p.req(S));return p?{id:p.id,key:p.keys[0]}:null})()`);
    assert.ok(locked, '条件つきのページがある');
    g.search(locked.key);
    assert.equal(g.document.querySelector(`[data-q="__open:${locked.id}"]`), null);
    assert.match(g.document.getElementById('main').textContent, /辿り着けません/);
  } finally { g.close(); }
});

test('0件が2回続くと、その場に「いまの目標」とヒントが出る', () => {
  const g = openGame();
  try {
    g.search('灰宮村');
    g.document.querySelector('[data-q="__open:p01"]').click();
    g.search('ぜったいにないことば1');
    assert.equal(g.document.getElementById('stuck-hints'), null, '1回目はまだ出ない');
    g.search('ぜったいにないことば2');
    assert.ok(g.document.getElementById('stuck-hints'), '2回目で出る');
  } finally { g.close(); }
});
