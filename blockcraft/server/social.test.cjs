'use strict';
// fun6: api/social.js — server-arbitrated trades + stake duels.
// Fake command emulates GET/SET/DEL/INCR/EXPIRE plus the ACCEPT and
// SETTLE Lua scripts by identity (players.test.cjs pattern).
const assert = require('node:assert');
const crypto = require('node:crypto');
const { makeHandler, ACCEPT, SETTLE } = require('../api/social.js');

const TOKEN = 'test-token';
let NOW = 1798100000000;
let store, rates, seq;
function resetStore() { store = new Map(); rates = new Map(); seq = 0; }
function fakeCommand() {
  return async cmd => {
    const [op] = cmd;
    if (op === 'INCR') { const n = (rates.get(cmd[1]) || 0) + 1; rates.set(cmd[1], n); return n; }
    if (op === 'EXPIRE') return 1;
    if (op === 'GET') return store.get(cmd[1]) || null;
    if (op === 'SET') { store.set(cmd[1], cmd[2]); return 'OK'; }
    if (op === 'DEL') { store.delete(cmd[1]); return 1; }
    if (op === 'EVAL' && cmd[1] === ACCEPT) {
      const key = cmd[3], me = cmd[4], now = Number(cmd[5]);
      const raw = store.get(key); if (!raw) return 'gone';
      const s = JSON.parse(raw);
      if (s.status === 'open') {
        if (me === 'a') s.accA = true; else s.accB = true;
        if (s.accA && s.accB) {
          if (s.kind === 'trade') { s.status = 'committed'; s.final = { a: s.offerA, b: s.offerB }; }
          else { s.status = 'active'; s.startedAt = now; s.lastA = now; s.lastB = now; }
        }
        store.set(key, JSON.stringify(s));
      }
      return JSON.stringify(s);
    }
    if (op === 'EVAL' && cmd[1] === SETTLE) {
      const key = cmd[3], mode = cmd[4], me = cmd[5], now = Number(cmd[6]);
      const raw = store.get(key); if (!raw) return 'gone';
      const s = JSON.parse(raw);
      if (s.status === 'active') {
        if (mode === 'fell') { s.winner = me === 'a' ? 'b' : 'a'; s.status = 'settled'; s.settledAt = now; }
        else if (mode === 'draw') { s.winner = 'draw'; s.status = 'settled'; s.settledAt = now; }
        else if (mode === 'forfeit') {
          const oppLast = me === 'a' ? s.lastB : s.lastA;
          if (now - (oppLast || 0) > 12000 && now - (s.startedAt || now) > 15000) { s.winner = me; s.status = 'settled'; s.settledAt = now; }
        }
        if (s.status === 'settled') store.set(key, JSON.stringify(s));
      }
      return JSON.stringify(s);
    }
    throw Error('unexpected command ' + op);
  };
}
function freshHandler() {
  resetStore();
  return makeHandler({
    getConfig: () => ({ token: TOKEN, url: 'https://x.upstash.io', dbToken: 't', configured: true }),
    makeCommand: fakeCommand,
    clock: () => NOW,
    randomId: () => (seq++).toString(16).padStart(18, '0'),
  });
}
function res() {
  return { code: 0, body: null, status(n) { this.code = n; return this; }, setHeader() { return this; }, json(o) { this.body = o; return this; } };
}
function initData(userId) {
  const params = new URLSearchParams({ user: JSON.stringify({ id: userId }), auth_date: String(Math.floor(NOW / 1000)), query_id: 'AAE' });
  const check = [...params].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => k + '=' + v).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  params.set('hash', crypto.createHmac('sha256', secret).update(check).digest('hex'));
  return params.toString();
}
const A = initData(111), B = initData(222), C = initData(333);
const post = async (h, body) => { const r = res(); await h({ method: 'POST', body }, r); return r; };

(async () => {
  let n = 0; const ok = (c, m) => { assert(c, m); n++; };
  const h = freshHandler();

  // ---------- trade: full flow + accept-reset rule ----------
  let r = await post(h, { action: 'create', kind: 'trade', initData: A, offer: { coins: 10, items: { 7: 2 } } });
  ok(r.code === 200 && r.body.status === 'open' && r.body.me === 'a', 'trade created by A');
  const tid = r.body.id;
  ok(!JSON.stringify(r.body).includes('111'), 'view never leaks Telegram ids');
  r = await post(h, { action: 'status', initData: C, id: tid });
  ok(r.code === 403, 'stranger cannot read the session');
  r = await post(h, { action: 'join', initData: B, id: tid, offer: { coins: 0, items: { 20: 1 } } });
  ok(r.code === 200 && r.body.me === 'b' && r.body.bothIn === true, 'B joined');
  r = await post(h, { action: 'accept', initData: A, id: tid });
  ok(r.body.accA === true && r.body.status === 'open', 'A accepted, still open');
  // B changes their offer -> BOTH accepts reset (anti-scam)
  r = await post(h, { action: 'offer', initData: B, id: tid, offer: { coins: 5, items: { 20: 1 } } });
  ok(r.body.accA === false && r.body.accB === false, 'offer change reset both accepts');
  r = await post(h, { action: 'accept', initData: A, id: tid });
  r = await post(h, { action: 'accept', initData: B, id: tid });
  ok(r.body.status === 'committed', 'both accepts on current offers commit the trade');
  ok(r.body.final.a.coins === 10 && r.body.final.b.coins === 5 && r.body.final.b.items[20] === 1, 'final snapshot is the accepted offers');
  r = await post(h, { action: 'cancel', initData: A, id: tid });
  ok(r.code === 409, 'a committed trade cannot be cancelled');

  // cancel while open works
  r = await post(h, { action: 'create', kind: 'trade', initData: A });
  const t2 = r.body.id;
  await post(h, { action: 'join', initData: B, id: t2 });
  r = await post(h, { action: 'cancel', initData: B, id: t2 });
  ok(r.body.status === 'cancelled', 'either party can cancel while open');
  r = await post(h, { action: 'accept', initData: A, id: t2 });
  ok(r.code === 409, 'no accepts after cancel');

  // ---------- duel: stake required, activation, fell settles ----------
  r = await post(h, { action: 'create', kind: 'duel', initData: A, offer: { coins: 0, items: {} } });
  ok(r.code === 400, 'duel without a stake is refused');
  r = await post(h, { action: 'create', kind: 'duel', initData: A, offer: { coins: 50, items: { 20: 2 } } });
  const did = r.body.id;
  r = await post(h, { action: 'join', initData: B, id: did, offer: { coins: 30, items: {} } });
  ok(r.code === 200, 'B joined the duel with their stake');
  r = await post(h, { action: 'accept', initData: A, id: did });
  ok(r.body.status === 'open', 'one accept is not enough');
  r = await post(h, { action: 'accept', initData: B, id: did });
  ok(r.body.status === 'active' && r.body.startedAt === NOW, 'both accepts start the duel');
  // A falls -> B wins the whole pot (50+30 coins, 2 crystals ride on offerA/offerB)
  r = await post(h, { action: 'fell', initData: A, id: did });
  ok(r.body.status === 'settled' && r.body.winner === 'b', 'the fallen player loses, opponent wins');
  ok(r.body.offerA.coins + r.body.offerB.coins === 80, 'pot on record is both stakes');
  r = await post(h, { action: 'fell', initData: B, id: did });
  ok(r.body.winner === 'b', 'first settler wins: a late fell changes nothing');

  // ---------- duel: disconnect forfeits ----------
  NOW += 1000;
  r = await post(h, { action: 'create', kind: 'duel', initData: A, offer: { coins: 10, items: {} } });
  const d2 = r.body.id;
  await post(h, { action: 'join', initData: B, id: d2, offer: { coins: 10, items: {} } });
  await post(h, { action: 'accept', initData: A, id: d2 });
  r = await post(h, { action: 'accept', initData: B, id: d2 });
  ok(r.body.status === 'active', 'second duel active');
  // B goes silent; A keeps heartbeating; too early to forfeit yet
  NOW += 10000;
  r = await post(h, { action: 'heartbeat', initData: A, id: d2 });
  ok(r.body.status === 'active', 'no forfeit before the silence window');
  NOW += 6000; // B silent 16s, duel age >15s
  r = await post(h, { action: 'heartbeat', initData: A, id: d2 });
  ok(r.body.status === 'settled' && r.body.winner === 'a', 'silent opponent forfeits to the heartbeating player');

  // ---------- duel: draw ----------
  r = await post(h, { action: 'create', kind: 'duel', initData: A, offer: { coins: 7, items: {} } });
  const d3 = r.body.id;
  await post(h, { action: 'join', initData: B, id: d3, offer: { coins: 7, items: {} } });
  await post(h, { action: 'accept', initData: A, id: d3 });
  await post(h, { action: 'accept', initData: B, id: d3 });
  r = await post(h, { action: 'draw', initData: B, id: d3 });
  ok(r.body.status === 'settled' && r.body.winner === 'draw', 'draw settles with no winner');

  console.log('PASS social.test.cjs (' + n + ' assertions)');
})().catch(e => { console.error(e); process.exit(1); });
