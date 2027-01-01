// 遊びやすさの工夫: 検索結果の行全体のタップ、発見の判子、文字の大きさ、いまの目標の1行、しおりの共有。
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGame, decodeSave } = require('./harness');

test('検索結果: 行のどこを押してもページが開く(題名の文字だけでなく)', (t) => {
  const game = loadGame({ native: true });
  t.after(() => game.close());
  assert.deepEqual(game.search('灰宮村'), ['p01']);
  game.click(game.main().querySelector('.hit .s'));
  assert.equal(game.seen('p01'), true);
});

test('発見の判子: 初めて開いたページにだけ押し、右上の数を弾ませる', (t) => {
  const game = loadGame({ native: true });
  t.after(() => game.close());
  game.search('灰宮村');
  game.open('p01');
  const stamp = game.main().querySelector('.foundstamp');
  assert.ok(stamp, '判子がない');
  assert.match(stamp.textContent, /発見No\.01/);
  assert.ok(game.win.document.getElementById('pagecount').classList.contains('bump'));
  game.open('p01');
  assert.equal(game.main().querySelector('.foundstamp'), null, '読み返しでも判子が出る');
});

test('いまの目標の1行: 検索画面の上に出て、押すと調査ノートが開く。設定で消せる', (t) => {
  const game = loadGame({ native: true });
  t.after(() => game.close());
  game.search('灰宮村');
  game.open('p01');
  game.search('灰宮村');
  const bar = game.main().querySelector('.goalbar');
  assert.ok(bar, '目標の1行がない');
  game.click(bar);
  assert.ok(game.win.document.getElementById('note').classList.contains('on'));
  game.run('setPref("goalbar",false)');
  game.search('灰宮村');
  assert.equal(game.main().querySelector('.goalbar'), null);
  // 設定は端末に残り、しおりには入らない
  assert.equal(JSON.parse(game.win.localStorage.getItem('hainomiya_pref')).goalbar, false);
  assert.equal('pref' in decodeSave(game.lastSave()), false);
});

test('いまの目標の1行: 0件の助け舟に目標が出るときは重ねない', (t) => {
  const game = loadGame({ native: true });
  t.after(() => game.close());
  game.search('ないことば1');
  game.search('ないことば2');
  assert.ok(game.main().querySelector('.stuckbox'));
  assert.equal(game.main().querySelector('.goalbar'), null);
});

test('文字の大きさ: 調査ノートで選ぶと画面に反映され、次に開いたときも残る', (t) => {
  const game = loadGame({ native: true });
  t.after(() => game.close());
  assert.equal(game.win.document.body.dataset.font, 'm');
  game.run('toggleNote(true)');
  const xl = [...game.win.document.querySelectorAll('#note-prefs .prefbtn')].find((b) => b.textContent === '特大');
  game.click(xl);
  assert.equal(game.win.document.body.dataset.font, 'xl');
  const again = loadGame({ native: true, storage: { hainomiya_pref: game.win.localStorage.getItem('hainomiya_pref') } });
  t.after(() => again.close());
  assert.equal(again.win.document.body.dataset.font, 'xl');
});

test('しおり: アプリに共有の受け口があれば共有シートへ送り、共有した文をそのまま貼っても開ける', (t) => {
  const game = loadGame({ native: true });
  t.after(() => game.close());
  game.win.webkit.messageHandlers.shareSave = { postMessage: (b) => game.posts.push({ name: 'shareSave', body: b }) };
  game.search('灰宮村');
  game.open('p01');
  game.run('makeSave()');
  const sent = game.posts.filter((p) => p.name === 'shareSave').map((p) => p.body);
  assert.equal(sent.length, 1);
  assert.match(sent[0], /^灰宮村\(サグリ検索\)のしおり\nHAINOMIYA-/);

  const other = loadGame({ native: true });
  t.after(() => other.close());
  other.win.document.getElementById('savearea').value = sent[0];
  other.run('loadSave()');
  assert.equal(other.seen('p01'), true, '共有した文から開けない');
});
