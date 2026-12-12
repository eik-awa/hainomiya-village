// ヒントの解放(アプリは広告、ブラウザはその場)と、合言葉の欄。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openGame } = require('./page');

function openNoteHints(g) {
  g.eval('toggleNote(true)');
  return [...g.document.querySelectorAll('#note .hintunlock')];
}

test('アプリ: ヒントのボタンを押すと広告を頼み、届くまでボタンは押せない(連打で二重に頼まない)', () => {
  const g = openGame();
  try {
    const [btn] = openNoteHints(g);
    assert.ok(btn, 'ノートにヒントのボタンがある');
    const hid = btn.dataset.hint;
    btn.click();
    assert.deepEqual(g.sent('hintReward'), [hid]);
    const again = g.document.querySelector(`#note .hintunlock[data-hint="${hid}"]`);
    assert.equal(again.disabled, true);
    again.click();
    assert.equal(g.sent('hintReward').length, 1);
    assert.equal(g.eval(`!!S.hintUnlocked[${JSON.stringify(hid)}]`), false, '広告を見るまでは開かない');
  } finally { g.close(); }
});

test('アプリ: ネイティブが unlockHint を呼ぶとヒントが開き、保存される。2回呼ばれても1回分', () => {
  const g = openGame();
  try {
    const [btn] = openNoteHints(g);
    const hid = btn.dataset.hint;
    btn.click();
    g.clear();
    g.eval(`unlockHint(${JSON.stringify(hid)})`);
    g.eval(`unlockHint(${JSON.stringify(hid)})`);
    assert.equal(g.eval(`S.hintUnlocked[${JSON.stringify(hid)}]`), true);
    assert.equal(g.sent('saveState').length, 1);
    assert.equal(g.tracked('hint_unlock').length, 1);
    assert.equal(g.eval('HINT_PENDING'), '');
  } finally { g.close(); }
});

test('ブラウザ: ヒントのボタンを押すとその場で開き、広告は頼まない', () => {
  const g = openGame({ native: false });
  try {
    const [btn] = openNoteHints(g);
    const hid = btn.dataset.hint;
    btn.click();
    assert.equal(g.eval(`S.hintUnlocked[${JSON.stringify(hid)}]`), true);
    assert.deepEqual(g.messages, []);
  } finally { g.close(); }
});

test('広告の残り回数の表示: 上限・インターバル中の文が出る', () => {
  const g = openGame();
  try {
    g.eval('toggleNote(true)');
    g.eval('setAdStatus(7,0)');
    assert.match(g.document.getElementById('note').textContent, /本日あと7回/);
    g.eval(`setAdStatus(7,Date.now()+60*60*1000)`);
    assert.match(g.document.getElementById('note').textContent, /以降に視聴できます/);
    g.eval('setAdStatus(0,0)');
    assert.match(g.document.getElementById('note').textContent, /上限に達しました/);
  } finally { g.close(); }
});

test('広告の制限の案内: ページの文(n回ごとに◯時間/◯分)が、ネイティブの値(RewardLimiter)と一致する', () => {
  const swift = fs.readFileSync(path.join(__dirname, '..', 'hainomiya-village', 'hainomiya-village', 'RewardLimiter.swift'), 'utf8');
  const burst = +swift.match(/static let burstSize = (\d+)/)[1];
  const cooldownExpr = swift.match(/static let cooldown: TimeInterval = ([\d\s*]+)/)[1];
  const seconds = cooldownExpr.split('*').map((x) => +x.trim()).reduce((a, b) => a * b, 1);
  const minutes = seconds / 60;
  const expected = minutes % 60 === 0 ? `${minutes / 60}時間` : `${minutes}分`;
  const g = openGame();
  try {
    g.eval('toggleNote(true)');
    g.eval('setAdStatus(5,0)');
    const text = g.document.getElementById('note').textContent;
    assert.ok(text.includes(`${burst}回ごとに${expected}`), `ページの文が「${burst}回ごとに${expected}」になっていない: ${text.match(/\d+回ごとに[^)]*/)}`);
  } finally { g.close(); }
});

const GATES = [
  { gate: 'pass28', page: 'p28', answers: ['曼珠沙華', 'まんじゅしゃげ', 'マンジュシャゲ'], flag: 'g_manju' },
  { gate: 'butsumetsu', page: 'p32', answers: ['仏滅', 'ぶつめつ'], flag: 'g_butsu' },
  { gate: 'kaere', page: 'p43', answers: ['KAERE', 'カエレ', 'かえれ'], flag: 'g_kaere' },
];

for (const { gate, page, answers, flag } of GATES) {
  test(`合言葉 ${gate}: 違う答えでは開かず、正しい答え(表記ゆれ込み)で開く`, async () => {
    for (const answer of answers) {
      const g = openGame();
      try {
        g.eval(`openPage(${JSON.stringify(page)})`);
        await g.submitGate(gate, 'ちがうこたえ');
        assert.equal(g.eval(`!!S.flags.${flag}`), false);
        assert.notEqual(g.document.querySelector('.gatebox .wrong').textContent, '');
        await g.submitGate(gate, answer);
        assert.equal(g.eval(`!!S.flags.${flag}`), true, `「${answer}」で開く`);
      } finally { g.close(); }
    }
  });
}
