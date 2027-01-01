// 第二章を、購入した人と同じ操作(検索・合言葉・名を置く・結末を選ぶ)で最後まで遊び、
// 50ページすべてにたどり着けること、それぞれのページの検索語がゲームの中に書かれていることを確かめる。
// 第一章のときにあった「手がかりがなく辿り着けないページ」(ページ25・35)を、第二章で起こさないためのテスト。
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pageIds, loadPaidAfterEnding } = require('./harness');

const CH2_IDS = pageIds(51, 100);

// 合言葉の答え(docs/chapter2-design.md の「答えの一覧」、ヒント3と同じ)
const ANSWERS = { kanna: '神無月', mado: 'まどのむこう', oyabone: '親骨', mizunoe: '壬戌' };
const ENDING_PAGE = { torimodosu: 'p93', tsugu: 'p94', kaname: 'p95' };

// 検索語そのものは書かず、読んだことから推して打ってもらうページ。
// ページを足したり文章を変えたりしてここに当てはまらなくなったら、手がかりの文を見直す。
const INFERRED = {
  // 運営だより「掲示板の六つ目のスレッド」と、第一章の「灰宮村スレ」〜「灰宮村スレ5」の呼び方から推す
  p82: ['掲示板の六つ目のスレッド', '灰宮村スレ'],
  // 親骨のページ「扇の、紙の部分」と、返却窓口「扇の部分の呼び名は…窓の外の検索エンジンでお調べください」から、現実の検索で調べる
  p83: ['扇の、紙の部分', '窓の外の検索エンジンでお調べください'],
};

/**
 * 第二章を自動で遊ぶ。
 * - 検索は、それまでに読んだ文章・メール・いまの目標のヒントに出てきた言葉だけを打つ(clueOnly)。
 *   手がかりのない言葉でしか開けないページは noClue に記録し、そのページは検索語を直接打って先へ進む。
 * - 合言葉は ANSWERS を入れ、よびなのページでは end の結末を選ぶ。
 */
async function playChapter2(game, { end = 'torimodosu' } = {}) {
  const norm = (s) => game.run(`norm(${JSON.stringify(s)})`);
  const pages = game.run('Object.values(PAGES).filter(p=>p.chapter===2).map(p=>({id:p.id,keys:p.keys||[]}))');
  const noClue = [];
  let corpus = '';
  const read = () => {
    corpus += '\n' + norm(game.mainText());
    // ヒントは広告を見れば必ず読めるので、いまの目標のヒント3つも手がかりに含める
    const mi = game.run('currentMilestoneIndex()');
    if (mi >= 0) corpus += '\n' + norm(game.run(`MILESTONES[${mi}].goal + MILESTONES[${mi}].hints.join(" ")`));
  };

  // 第一章は読み終えているので、第一章のページの題名は知っている(「灰宮村スレ5」など)
  corpus += norm(game.run('Object.values(PAGES).filter(p=>p.num&&p.num<=50).map(p=>p.title).join("\\n")'));
  // トップの二通目のメールから始める
  game.run('goHome()');
  read();

  const isClued = (p) => {
    // 検索語がそのまま書かれているか、空白で区切った語がどれも書かれていれば、手がかりありとする
    // (例: 「御津川ダム」と「2026年」から「御津川ダム 2026」)
    const clued = p.keys.filter((k) => k.split(/\s+/).every((w) => corpus.includes(norm(w))));
    if (!clued.length && INFERRED[p.id] && INFERRED[p.id].every((c) => corpus.includes(norm(c)))) return p.keys;
    return clued;
  };

  for (let round = 0; round < 300; round++) {
    let progressed = false;

    // 手がかりのあるページを、検索結果から開く
    for (const p of pages) {
      if (game.seen(p.id) || !p.keys.length) continue;
      const key = isClued(p).find((k) => game.search(k).includes(p.id));
      if (!key) continue;
      assert.ok(game.open(p.id), `${p.id} が検索結果から開けない`);
      read();
      progressed = true;
    }

    // 合言葉: 読んだページにある、まだ解いていない欄に答えを入れる
    for (const id of CH2_IDS.filter(game.seen)) {
      game.open(id);
      for (const btn of game.main().querySelectorAll('[data-gate]')) {
        const gate = btn.getAttribute('data-gate');
        const flag = game.run(`GATES[${JSON.stringify(gate)}].flag`);
        if (!flag || game.has(flag)) continue;
        assert.ok(gate in ANSWERS, `答えを知らない合言葉 ${gate}(${id})`);
        assert.ok(await game.answerGate(gate, ANSWERS[gate]), `合言葉 ${gate} に「${ANSWERS[gate]}」が通らない`);
        read();
        progressed = true;
      }
    }

    // 淵に名を置く(p61)
    if (game.seen('p61') && !game.has('c2deep') && game.open('p61')) {
      const btn = game.main().querySelector('button[onclick^="placeName"]');
      if (btn) { game.click(btn); read(); progressed = true; }
    }

    // よびな(p92)で結末を選ぶ
    if (game.seen('p92') && !game.has('c2end')) {
      game.open('p92');
      const btn = game.main().querySelector(`button[onclick="chooseEnd2('${end}')"]`);
      assert.ok(btn, `結末「${end}」のボタンがない`);
      game.click(btn);
      read();
      progressed = true;
    }

    // 結末のあと、自分のよびなを検索する(p97 は検索語を持たない)
    if (game.has('c2end') && !game.seen('p97')) {
      game.search(game.S.playerName);
      if (game.seen('p97')) { read(); progressed = true; }
    }

    // ほかに進めることがないときだけ、手がかりのない検索語を直接打つ(noClue に記録する)
    if (!progressed) {
      for (const p of pages) {
        if (game.seen(p.id) || !p.keys.length) continue;
        if (p.keys.some((k) => game.search(k).includes(p.id)) && game.open(p.id)) {
          noClue.push(`${p.id}(${p.keys.join('/')})`);
          read();
          progressed = true;
          break;
        }
      }
    }

    if (CH2_IDS.every(game.seen) || !progressed) break;
  }
  return { noClue, missing: CH2_IDS.filter((id) => !game.seen(id)) };
}

for (const end of Object.keys(ENDING_PAGE)) {
  test(`通しプレイ(第二章の結末「${end}」): 50ページすべてに、ゲーム内の手がかりからたどり着ける`, async (t) => {
    const game = loadPaidAfterEnding({ ending: 'kaesu' });
    t.after(() => game.close());
    const { noClue, missing } = await playChapter2(game, { end });
    assert.deepEqual(missing, [], '辿り着けないページがある');
    assert.deepEqual(noClue, [], 'ゲームの中に検索語が書かれていないページがある');
    assert.equal(game.run('c2End()'), end);
    assert.equal(game.seen(ENDING_PAGE[end]), true);
    assert.equal(game.run('countVisited()'), 100);
    assert.equal(game.run('currentMilestoneIndex()'), -1, '全ページを見ても目標が残っている');
    assert.deepEqual(game.errors, [], 'ゲームの JS で例外が出た');
  });
}

test('通しプレイ(第一章の結末「wasureru」): 第二章を最後まで遊べる', async (t) => {
  const game = loadPaidAfterEnding({ ending: 'wasureru' });
  t.after(() => game.close());
  const { missing } = await playChapter2(game);
  assert.deepEqual(missing, []);
  assert.deepEqual(game.errors, []);
});

test('結末は最初に選んだものを正とする(あとから別の結末を押しても変わらない)', async (t) => {
  const game = loadPaidAfterEnding();
  t.after(() => game.close());
  await playChapter2(game, { end: 'tsugu' });
  game.run("chooseEnd2('kaname')");
  assert.equal(game.run('c2End()'), 'tsugu');
  assert.equal(game.has('c2e_kaname'), false);
});

test('第二章の進行は、しおりから再開しても続きから遊べる(購入状態はアプリから受け取り直す)', async (t) => {
  const game = loadPaidAfterEnding();
  t.after(() => game.close());
  await playChapter2(game);
  const code = game.lastSave();

  const { loadGame } = require('./harness');
  const resumed = loadGame({ native: true });
  t.after(() => resumed.close());
  resumed.run(`nativeAutoRestore(${JSON.stringify(code)})`);
  assert.equal(resumed.run('countVisited()'), 50, '購入状態を受け取る前に第二章の既読が数に入っている');
  resumed.setChapter2State({ owned: true, price: '', debug: false, busy: false });
  assert.equal(resumed.run('countVisited()'), 100);
  assert.equal(resumed.run('c2End()'), game.run('c2End()'));
});
