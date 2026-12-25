// レビュー依頼(アプリ版のみ): 中盤の山場と結末で、場面の名前を付けてネイティブへ頼むか。ブラウザでは頼まないか。
const test = require('node:test');
const assert = require('node:assert/strict');
const { openGame } = require('./page');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('【名前①】(犬の名)の目標を達成したら、少し待ってから "milestone" で頼む。ほかの目標では頼まない', async () => {
  const g = openGame();
  try {
    assert.equal(g.eval('MILESTONES[REVIEW_MILESTONE].goal').startsWith('【名前①】'), true, '頼む目標は【名前①】');
    g.search('灰宮村');
    g.document.querySelector('[data-q="__open:p01"]').click(); // 目標0の達成
    await wait(3200);
    assert.deepEqual(g.sent('requestReview'), [], '最初の目標では頼まない');
    g.eval('MILESTONES.slice(0, REVIEW_MILESTONE).forEach((m, i) => { S.milestoneDone[i] = true; })');
    g.eval('S.flags.know_shiro = true; checkMilestones(false)');
    assert.deepEqual(g.sent('requestReview'), [], 'すぐには頼まない(達成の音のあと)');
    await wait(3200);
    assert.deepEqual(g.sent('requestReview'), ['milestone']);
    g.eval('checkMilestones(false)');
    await wait(3200);
    assert.deepEqual(g.sent('requestReview'), ['milestone'], '達成済みの目標では二度頼まない');
  } finally { g.close(); }
});

test('続きから読み込んで達成済みと数えるとき(音なし)は頼まない', async () => {
  const g = openGame();
  try {
    g.eval('S.flags.know_shiro = true; checkMilestones(true)');
    await wait(3200);
    assert.deepEqual(g.sent('requestReview'), []);
  } finally { g.close(); }
});

test('結末の「ありがとう」のページでは、今までどおり "ending" で頼む', async () => {
  const g = openGame();
  try {
    g.eval('PAGES.p48.after()');
    await wait(3200);
    assert.deepEqual(g.sent('requestReview'), ['ending']);
  } finally { g.close(); }
});

test('ブラウザ版では頼まない(落ちない)', async () => {
  const g = openGame({ native: false });
  try {
    g.eval('S.flags.know_shiro = true; checkMilestones(false)');
    await wait(3200);
    assert.deepEqual(g.errors, []);
  } finally { g.close(); }
});
