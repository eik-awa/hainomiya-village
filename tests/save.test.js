// しおり(進行の保存)と、アプリの自動保存・自動復元。
const test = require('node:test');
const assert = require('node:assert/strict');
const { openGame } = require('./page');

function playALittle(g) {
  g.search('灰宮村');
  g.document.querySelector('[data-q="__open:p01"]').click();
  g.eval('unlockHint("1_0")');
}

test('アプリの自動保存のコードを、次の起動で読み込むと同じところから続く', () => {
  const g1 = openGame();
  let code;
  try {
    playALittle(g1);
    const saves = g1.sent('saveState');
    code = saves[saves.length - 1];
    assert.match(code, /^HAINOMIYA-/);
  } finally { g1.close(); }

  const g2 = openGame();
  try {
    g2.eval(`nativeAutoRestore(${JSON.stringify(code)})`);
    assert.equal(g2.eval('S.visited.p01'), true);
    assert.equal(g2.eval('S.hintUnlocked["1_0"]'), true);
    assert.equal(g2.document.getElementById('pagecount').textContent, '1/50');
  } finally { g2.close(); }
});

test('自動復元: 壊れたコード・別の形式・空の進行は読み込まず、落ちない', () => {
  const g = openGame();
  try {
    for (const bad of ['', 'XYZ', 'HAINOMIYA-%%%', 'HAINOMIYA-' + Buffer.from('{"v":{}}').toString('base64')]) {
      g.eval(`nativeAutoRestore(${JSON.stringify(bad)})`);
    }
    assert.deepEqual(g.eval('Object.keys(S.visited)'), []);
    assert.deepEqual(g.errors, []);
  } finally { g.close(); }
});

test('自動復元では、達成済みの目標を「いま達成した」と数えない(効果音・計測を出さない)', () => {
  const g1 = openGame();
  let code;
  try {
    playALittle(g1);
    code = g1.sent('saveState').pop();
  } finally { g1.close(); }
  const g2 = openGame();
  try {
    g2.eval(`nativeAutoRestore(${JSON.stringify(code)})`);
    assert.deepEqual(g2.tracked('milestone_done'), []);
  } finally { g2.close(); }
});

test('ブラウザ版: localStorage のしおりから起動時に続きを読む', () => {
  const g1 = openGame({ native: false });
  let code;
  try {
    playALittle(g1);
    code = g1.window.localStorage.getItem('hainomiya_save');
    assert.match(code, /^HAINOMIYA-/);
  } finally { g1.close(); }
  const g2 = openGame({ native: false, localSave: code });
  try {
    assert.equal(g2.eval('S.visited.p01'), true);
  } finally { g2.close(); }
});

test('しおりのコードを作って貼り直すと、同じ進行に戻る', () => {
  const g = openGame({ native: false });
  try {
    playALittle(g);
    g.eval('makeSave()');
    const code = g.document.getElementById('savearea').value;
    g.eval('S.visited={}; S.hintUnlocked={}');
    g.document.getElementById('savearea').value = code;
    g.eval('loadSave()');
    assert.equal(g.eval('S.visited.p01'), true);
    assert.equal(g.eval('S.hintUnlocked["1_0"]'), true);
  } finally { g.close(); }
});
