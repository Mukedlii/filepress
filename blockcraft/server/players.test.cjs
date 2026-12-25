'use strict';
const assert = require('node:assert');
const crypto = require('node:crypto');
const { makeHandler, statsSign, RECORD, READ, SESSION_TTL } = require('../api/players.js');

const TOKEN = 'test-token';
let NOW = 1798000000000; // handler clock, ms
let redisNow = NOW / 1000; // fake redis clock, s

// Minimal in-memory stand-in for the two Lua scripts the endpoint runs.
let users, sessionKeys, sessionCount;
function resetStore() { users = new Set(); sessionKeys = new Map(); sessionCount = 0; }
function fakeCommand() {
  return async cmd => {
    assert.strictEqual(cmd[0], 'EVAL');
    const script = cmd[1];
    if (script === RECORD) {
      const user = cmd[6];
      const added = users.has(user) ? 0 : 1; users.add(user);
      const key = cmd[4];
      const exp = sessionKeys.get(key);
      const fresh = exp === undefined || exp <= redisNow;
      if (fresh) { sessionKeys.set(key, redisNow + SESSION_TTL); sessionCount++; }
      return JSON.stringify({ players: users.size, sessions: sessionCount, newPlayer: added === 1, freshSession: fresh });
    }
    if (script === READ) return JSON.stringify({ players: users.size, sessions: sessionCount });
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

  // Anonymous / forged opens are never counted.
  r = res(); await handler({ method: 'POST', body: {} }, r);
  ok(r.code === 401 && users.size === 0, 'missing initData rejected, nothing counted');
  r = res(); await handler({ method: 'POST', body: { initData: initData(111).replace(/.$/, '0') } }, r);
  ok(r.code === 401 && users.size === 0, 'tampered initData rejected, nothing counted');

  // First real player.
  r = res(); await handler({ method: 'POST', body: { initData: initData(111) } }, r);
  ok(r.code === 200 && r.body.players === 1 && r.body.sessions === 1 && r.body.counted === true, 'first player: 1 unique, 1 session');

  // Same user again within 30 minutes: same unique, no new session.
  r = res(); await handler({ method: 'POST', body: { initData: initData(111) } }, r);
  ok(r.code === 200 && r.body.players === 1 && r.body.sessions === 1 && r.body.counted === false, 'dedupe: repeat within 30 min adds neither unique nor session');

  // Second user: 2 uniques, 2 sessions.
  r = res(); await handler({ method: 'POST', body: { initData: initData(222) } }, r);
  ok(r.code === 200 && r.body.players === 2 && r.body.sessions === 2 && r.body.counted === true, 'second user: 2 uniques, 2 sessions');

  // After the 30-minute window the first user counts a new session, not a new unique.
  NOW += (SESSION_TTL + 60) * 1000; redisNow += SESSION_TTL + 60;
  r = res(); await handler({ method: 'POST', body: { initData: initData(111) } }, r);
  ok(r.code === 200 && r.body.players === 2 && r.body.sessions === 3 && r.body.counted === true, 'after 30 min: new session, unique count unchanged');

  // Bot stats read-back requires the derived-key signature.
  const ts = Math.floor(NOW / 1000);
  r = res(); await handler({ method: 'POST', body: { action: 'stats', ts, sig: 'deadbeef' } }, r);
  ok(r.code === 401, 'stats without valid signature rejected');
  r = res(); await handler({ method: 'POST', body: { action: 'stats', ts, sig: statsSign(TOKEN, ts) } }, r);
  ok(r.code === 200 && r.body.players === 2 && r.body.sessions === 3, 'signed stats returns totals');

  console.log(`players.test.cjs: ${n} assertions passed`);
})().catch(e => { console.error(e); process.exit(1); });
