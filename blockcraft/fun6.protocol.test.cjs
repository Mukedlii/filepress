'use strict';
// fun6 protocol test: TWO simulated clients speaking the exact wire
// protocol the game uses — MQTT-style messages (presence / social req /
// nudge / duel-hit / duel-hp) routed by an in-memory broker stub, and
// the REAL api/social.js + api/world.js handlers arbitrating state.
// This proves the message flow end to end at protocol level; the final
// proof remains two real phones (the game code itself is DOM/WebGL and
// is covered by the logic suites + the owner's playtest).
const assert = require('node:assert');
const crypto = require('node:crypto');
const social = require('./api/social.js');
const world = require('./api/world.js');
const L = require('./logic.js');

const TOKEN = 'test-token';
let NOW = 1798100000000;
const initData = uid => {
  const params = new URLSearchParams({ user: JSON.stringify({ id: uid }), auth_date: String(Math.floor(NOW / 1000)), query_id: 'AAE' });
  const check = [...params].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => k + '=' + v).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  params.set('hash', crypto.createHmac('sha256', secret).update(check).digest('hex'));
  return params.toString();
};
// --- fake redis (GET/SET/INCR/EXPIRE/HGETALL + the Lua scripts by identity) ---
// One shared store at module level: each handler call builds a fresh
// client (like the REST client in production) over the same database.
const store = new Map(), hash = new Map(), rates = new Map();
let ver = 0; const log = [];
function makeFake() {
  return async cmd => {
    const [op] = cmd;
    if (op === 'INCR') { const n = (rates.get(cmd[1]) || 0) + 1; rates.set(cmd[1], n); return n; }
    if (op === 'EXPIRE') return 1;
    if (op === 'GET') return cmd[1].endsWith(':ver') ? String(ver) : (store.get(cmd[1]) || null);
    if (op === 'SET') { store.set(cmd[1], cmd[2]); return 'OK'; }
    if (op === 'HGETALL') { const out = []; for (const [f, v] of hash) out.push(f, v); return out; }
    if (op === 'EVAL' && cmd[1] === world.APPLY) {
      let applied = 0;
      for (const [x, y, z, id, ts] of JSON.parse(cmd[6])) {
        const f = x + ',' + y + ',' + z, cur = hash.get(f), curTs = cur ? Number(cur.split(':')[1]) : -1;
        if (ts >= curTs) { hash.set(f, id + ':' + ts); ver++; log.unshift(ver + ':' + x + ':' + y + ':' + z + ':' + id + ':' + ts); applied++; }
      }
      return JSON.stringify({ ver, applied });
    }
    if (op === 'EVAL' && cmd[1] === world.SYNC_INC) {
      const since = Number(cmd[4]), out = [];
      for (const e of log.slice(0, 4000)) { const p = e.split(':').map(Number); if (p[0] > since) out.push(p.slice(1)); else break; }
      return JSON.stringify({ full: 0, edits: out });
    }
    if (op === 'EVAL' && cmd[1] === social.ACCEPT) {
      const raw = store.get(cmd[3]); if (!raw) return 'gone';
      const s = JSON.parse(raw), me = cmd[4], now = Number(cmd[5]);
      if (s.status === 'open') {
        if (me === 'a') s.accA = true; else s.accB = true;
        if (s.accA && s.accB) {
          if (s.kind === 'trade') { s.status = 'committed'; s.final = { a: s.offerA, b: s.offerB }; }
          else { s.status = 'active'; s.startedAt = now; s.lastA = now; s.lastB = now; }
        }
        store.set(cmd[3], JSON.stringify(s));
      }
      return JSON.stringify(s);
    }
    if (op === 'EVAL' && cmd[1] === social.SETTLE) {
      const raw = store.get(cmd[3]); if (!raw) return 'gone';
      const s = JSON.parse(raw), mode = cmd[4], me = cmd[5], now = Number(cmd[6]);
      if (s.status === 'active') {
        if (mode === 'fell') { s.winner = me === 'a' ? 'b' : 'a'; s.status = 'settled'; s.settledAt = now; }
        else if (mode === 'draw') { s.winner = 'draw'; s.status = 'settled'; s.settledAt = now; }
        else if (mode === 'forfeit') {
          const opp = me === 'a' ? s.lastB : s.lastA;
          if (now - (opp || 0) > 12000 && now - (s.startedAt || now) > 15000) { s.winner = me; s.status = 'settled'; s.settledAt = now; }
        }
        if (s.status === 'settled') store.set(cmd[3], JSON.stringify(s));
      }
      return JSON.stringify(s);
    }
    throw Error('unexpected ' + op);
  };
}
const cfg = () => ({ token: TOKEN, url: 'https://x.upstash.io', dbToken: 't', configured: true });
let seq = 0;
const socialH = social.makeHandler({ getConfig: cfg, makeCommand: makeFake, clock: () => NOW, randomId: () => (seq++).toString(16).padStart(18, 'f') });
const worldH = world.makeHandler({ getConfig: cfg, makeCommand: makeFake, clock: () => NOW, getPad: () => ({ x: 80, z: 80, r: 2, h: 12 }) });
const res = () => ({ code: 0, body: null, status(n) { this.code = n; return this; }, setHeader() { return this; }, json(o) { this.body = o; return this; } });
const call = async (h, body) => { const r = res(); await h({ method: 'POST', body }, r); return r.body; };

// --- two client stubs: same guards as game.js handleSocialMsg/duelHurt ---
function makeClient(uid, mpId) {
  return {
    uid, mpId, initData: initData(uid), peers: new Map(), inReq: null, duel: null, hp: 20,
    save: { coins: 200, inv: { 7: 40, 20: 3 }, done: new Set(), escrow: null },
    pos: { x: 50, z: 50 },
    receive(sub, m) {
      if (!m || m.from === this.mpId) return;
      if (sub === 'presence') { this.peers.set(m.from, { x: m.x, z: m.z, name: m.name }); return; }
      if (sub !== 'social' || m.to !== this.mpId) return;
      if (m.kind === 'req' && !this.inReq && !this.duel) this.inReq = m;
      if (m.kind === 'duel-hit' && this.duel && this.duel.id === m.sess && m.from === this.duel.peerId) {
        const p = this.peers.get(m.from);
        const d = p ? Math.hypot(p.x - this.pos.x, p.z - this.pos.z) : 1e9;
        if (d <= L.REACH + 2.5) this.hp = Math.max(0, this.hp - m.dmg);
      }
    },
  };
}
const bus = { subs: [], publish(from, sub, m) { for (const c of this.subs) c.receive(sub, { ...m, from }); } };

(async () => {
  let n = 0; const ok = (c, m) => { assert(c, m); n++; };
  const A = makeClient(111, 'instA1111'), B = makeClient(222, 'instB2222');
  bus.subs = [A, B];

  // presence: both announce, both see each other (the fun5 bug shape)
  bus.publish(A.mpId, 'presence', { x: 50, z: 50, name: 'Ann' });
  bus.publish(B.mpId, 'presence', { x: 53, z: 50, name: 'Bob' });
  ok(A.peers.has(B.mpId) && B.peers.has(A.mpId), 'presence: both clients see each other (count = 2 per side)');

  // shared world: A builds, B joins later and loads it from the server
  let w = await call(worldH, { action: 'edit', initData: A.initData, edits: [[40, 14, 40, 9, 5000], [41, 14, 40, 9, 5001]] });
  ok(w.applied === 2, 'A\'s build reached the server delta');
  w = await call(worldH, { action: 'sync', initData: B.initData, since: 0 });
  ok(w.edits.length === 2 && w.edits[0][3] === 9, 'B loads A\'s build on join — builds persist across players');

  // trade over the wire: A creates + sends req; B's guard accepts it
  const t = await call(socialH, { action: 'create', kind: 'trade', initData: A.initData, offer: { coins: 20, items: { 7: 5 } } });
  bus.publish(A.mpId, 'social', { to: B.mpId, kind: 'req', sess: t.id, skind: 'trade', name: 'Ann' });
  ok(B.inReq && B.inReq.sess === t.id, 'trade request delivered to B only');
  ok(A.inReq === null, 'request not echoed to the sender');
  const j = await call(socialH, { action: 'join', initData: B.initData, id: t.id, offer: { coins: 0, items: { 20: 1 } } });
  ok(j.bothIn === true, 'B joined the trade');
  await call(socialH, { action: 'accept', initData: A.initData, id: t.id });
  const committed = await call(socialH, { action: 'accept', initData: B.initData, id: t.id });
  ok(committed.status === 'committed', 'trade committed when both accepted');
  // both clients apply exactly once (S.socialDone semantics)
  for (const [c, other] of [[A, B], [B, A]]) {
    if (c.save.done.has(t.id)) continue;
    c.save.done.add(t.id);
    const mine = c === A ? committed.final.a : committed.final.b;
    const theirs = c === A ? committed.final.b : committed.final.a;
    c.save.coins += theirs.coins - mine.coins;
    for (const id in mine.items) c.save.inv[id] -= mine.items[id];
    for (const id in theirs.items) c.save.inv[id] = (c.save.inv[id] || 0) + theirs.items[id];
  }
  ok(A.save.coins === 180 && A.save.inv[20] === 4 && A.save.inv[7] === 35, 'A paid 20c+5 planks, received 1 crystal');
  ok(B.save.coins === 220 && B.save.inv[7] === 45 && B.save.inv[20] === 2, 'B received 20c+5 planks, paid 1 crystal');

  // duel over the wire: challenge carries the pot; hits only from the peer, in reach
  B.inReq = null; // B accepted the trade; the request card closed
  const d = await call(socialH, { action: 'create', kind: 'duel', initData: A.initData, offer: { coins: 30, items: {} } });
  bus.publish(A.mpId, 'social', { to: B.mpId, kind: 'req', sess: d.id, skind: 'duel', name: 'Ann', pot: { coins: 30, items: {} } });
  ok(B.inReq && B.inReq.pot.coins === 30, 'duel challenge shows A\'s stake to B before joining');
  await call(socialH, { action: 'join', initData: B.initData, id: d.id, offer: { coins: 30, items: {} } });
  await call(socialH, { action: 'accept', initData: A.initData, id: d.id });
  const active = await call(socialH, { action: 'accept', initData: B.initData, id: d.id });
  ok(active.status === 'active', 'duel active after both confirm the pot');
  // escrow: both stakes leave both saves at activation
  for (const c of [A, B]) { c.save.coins -= 30; c.save.escrow = { id: d.id, pot: { coins: 30, items: {} } }; c.duel = { id: d.id, peerId: c === A ? B.mpId : A.mpId }; }
  bus.publish(A.mpId, 'social', { to: B.mpId, kind: 'duel-hit', sess: d.id, dmg: 8 });
  ok(B.hp === 12, 'duel hit from the opponent in reach lands');
  bus.publish(A.mpId, 'social', { to: B.mpId, kind: 'duel-hit', sess: 'ffffffffffffffffff', dmg: 8 });
  ok(B.hp === 12, 'hit with a foreign session id is dropped');
  B.pos = { x: 120, z: 120 }; // B runs far away
  bus.publish(A.mpId, 'social', { to: B.mpId, kind: 'duel-hit', sess: d.id, dmg: 8 });
  ok(B.hp === 12, 'hit from out of reach is dropped');
  B.pos = { x: 53, z: 50 };
  bus.publish(A.mpId, 'social', { to: B.mpId, kind: 'duel-hit', sess: d.id, dmg: 12 });
  ok(B.hp === 0, 'B falls');
  const settled = await call(socialH, { action: 'fell', initData: B.initData, id: d.id });
  ok(settled.status === 'settled' && settled.winner === 'a', 'server settles: A wins');
  // winner applies the pot exactly once; loser loses only the escrowed stake
  const pot = L.addOffers(settled.offerA, settled.offerB);
  A.save.coins += pot.coins; A.save.escrow = null;
  B.save.escrow = null;
  ok(A.save.coins === 180 - 30 + 60, 'winner: stake back + opponent stake (+60 net of escrow)');
  ok(B.save.coins === 220 - 30, 'loser: stake gone, nothing else touched');

  console.log('PASS fun6.protocol.test.cjs (' + n + ' assertions)');
})().catch(e => { console.error(e); process.exit(1); });
