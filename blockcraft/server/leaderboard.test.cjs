'use strict';
// fun2: weekly leaderboard endpoint — fake Redis interprets the two
// Lua scripts with real sorted-set semantics (ZADD raise-only is in
// the script; the fake applies the script's operations in order).
const assert = require('node:assert');
const crypto = require('node:crypto');
const { makeHandler, SUBMIT, TOP, boardKey } = require('../api/leaderboard.js');
const L = require('../logic.js');

const TOKEN = 'test-token';
let NOW = Date.UTC(2026, 11, 23, 12, 0, 0); // Wednesday of 2026-W52

// --- fake redis: boards = Map(key -> Map(user -> score)), names = Map
let boards, names;
function resetStore() { boards = new Map(); names = new Map(); }
function board(key) { if (!boards.has(key)) boards.set(key, new Map()); return boards.get(key); }
function sortedTop(key) {
  return [...board(key).entries()].map(([user, score]) => ({ user, score }))
    .sort((a, b) => b.score - a.score || (a.user < b.user ? -1 : 1)).slice(0, 10);
}
function fakeCommand() {
  return async cmd => {
    assert.strictEqual(cmd[0], 'EVAL');
    const script = cmd[1];
    const key = cmd[3], namesKey = cmd[4];
    if (script === SUBMIT) {
      const user = cmd[5], score = Number(cmd[6]), name = cmd[7];
      const b = board(key);
      if (!b.has(user) || score > b.get(user)) b.set(user, score); // raise-only
      names.set(user, name);
      const top = sortedTop(key).map(e => ({ ...e, name: names.get(e.user) || '' }));
      const rank = [...board(key).entries()].sort((a, b2) => b2[1] - a[1]).findIndex(([u]) => u === user);
      return JSON.stringify({ rank, score: b.get(user), total: b.size, top });
    }
    if (script === TOP) {
      const user = cmd[5];
      const b = board(key);
      const top = sortedTop(key).map(e => ({ ...e, name: names.get(e.user) || '' }));
      const rank = b.has(user) ? [...b.entries()].sort((a, b2) => b2[1] - a[1]).findIndex(([u]) => u === user) : null;
      return JSON.stringify({ rank, score: b.get(user) || 0, total: b.size, top });
    }
    throw Error('unexpected script');
  };
}
function freshHandler() {
  resetStore();
  return makeHandler({
    getConfig: () => ({ token: TOKEN, url: 'https://x.upstash.io', dbToken: 't', configured: true }),
    makeCommand: fakeCommand,
    clock: () => NOW,
  });
}
function res() {
  return { code: 0, body: null, status(n) { this.code = n; return this; },
           setHeader() { return this; }, json(o) { this.body = o; return this; } };
}
function initData(userId) {
  const params = new URLSearchParams({ user: JSON.stringify({ id: userId }), auth_date: String(Math.floor(NOW / 1000)), query_id: 'AAE' });
  const check = [...params].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => k + '=' + v).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  params.set('hash', crypto.createHmac('sha256', secret).update(check).digest('hex'));
  return params.toString();
}

(async () => {
  let n = 0; const ok = (cond, msg) => { assert(cond, msg); n++; };
  const handler = freshHandler();

  let r = res(); await handler({ method: 'GET' }, r);
  ok(r.code === 200 && r.body.configured === true, 'GET configured');

  // forged / anonymous submits never reach the board
  r = res(); await handler({ method: 'POST', body: { action: 'submit', initData: initData(111).replace(/.$/, '0'), name: 'X', score: 5 } }, r);
  ok(r.code === 401 && boards.size === 0, 'tampered initData rejected');

  // bad scores are refused before any write
  for (const bad of [-1, 1.5, '50', 10000001, NaN]) {
    r = res(); await handler({ method: 'POST', body: { action: 'submit', initData: initData(111), name: 'X', score: bad } }, r);
    ok(r.code === 400, 'score ' + bad + ' rejected');
  }
  ok(boards.size === 0, 'nothing written by rejected submits');

  // first submit: rank 1, week key is the server's ISO week
  r = res(); await handler({ method: 'POST', body: { action: 'submit', initData: initData(111), name: 'Anna', score: 120 } }, r);
  ok(r.code === 200 && r.body.week === '2026-W52' && r.body.me.rank === 1 && r.body.me.score === 120 && r.body.total === 1, 'first submit leads');
  ok(r.body.top[0].you === true && r.body.top[0].name === 'Anna', 'own row flagged, no id exposed');
  ok(!('user' in r.body.top[0]), 'telegram ids never leave the server');

  // a lower re-submit never lowers the stored score
  r = res(); await handler({ method: 'POST', body: { action: 'submit', initData: initData(111), name: 'Anna', score: 40 } }, r);
  ok(r.body.me.score === 120, 'raise-only: lower submit ignored');

  // second player overtakes; dirty names are cleaned server-side
  r = res(); await handler({ method: 'POST', body: { action: 'submit', initData: initData(222), name: '  B<>b!! the   Builder  ', score: 300 } }, r);
  ok(r.code === 200 && r.body.me.rank === 1, 'second player overtakes');
  ok(r.body.top[0].name === L.cleanName('  B<>b!! the   Builder  '), 'name cleaned with cleanName');
  r = res(); await handler({ method: 'POST', body: { action: 'top', initData: initData(111) } }, r);
  ok(r.body.me.rank === 2 && r.body.top.length === 2 && r.body.top[1].you === true, 'top action reads without writing');

  // top is capped at 10 rows
  for (let i = 0; i < 12; i++) {
    r = res(); await handler({ method: 'POST', body: { action: 'submit', initData: initData(1000 + i), name: 'P' + i, score: 10 + i } }, r);
  }
  r = res(); await handler({ method: 'POST', body: { action: 'top', initData: initData(111) } }, r);
  ok(r.body.top.length === 10 && r.body.total === 14, 'top capped at 10, total counts everyone');

  // a new ISO week is a fresh board — last week's scores do not leak in
  NOW = Date.UTC(2026, 11, 29, 12, 0, 0); // Monday of 2026-W53
  r = res(); await handler({ method: 'POST', body: { action: 'submit', initData: initData(111), name: 'Anna', score: 7 } }, r);
  ok(r.body.week === '2026-W53' && r.body.total === 1 && r.body.me.score === 7, 'new week, fresh board');
  ok(boards.has(boardKey('2026-W52')) && boards.get(boardKey('2026-W52')).size === 14, 'old week board kept under its own key');

  console.log(`leaderboard.test.cjs: ${n} assertions passed`);
})().catch(e => { console.error(e); process.exit(1); });
