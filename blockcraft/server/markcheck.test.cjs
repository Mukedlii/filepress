'use strict';
const assert = require('node:assert');
const { makeHandler, statsSign } = require('../api/markcheck.js');

const TOKEN = 'test-token';
const NOW = 1798400000000;

// Generic in-memory Redis stand-in for the plain commands the endpoint uses.
let store;
function resetStore() { store = new Map(); }
function fakeCommand() {
  return async cmd => {
    const [op, key, ...rest] = cmd;
    if (op === 'GET') return store.has(key) ? String(store.get(key)) : null;
    if (op === 'INCR') { const v = Number(store.get(key) || 0) + 1; store.set(key, v); return v; }
    if (op === 'EXPIRE') return 1;
    if (op === 'LPUSH') { const a = store.get(key) || []; a.unshift(rest[0]); store.set(key, a); return a.length; }
    if (op === 'LTRIM') { const a = store.get(key) || []; store.set(key, a.slice(Number(rest[0]), Number(rest[1]) + 1)); return 'OK'; }
    if (op === 'LRANGE') { const a = store.get(key) || []; return a.slice(Number(rest[0]), Number(rest[1]) + 1); }
    throw Error('unexpected command ' + op);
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
const req = body => ({ method: 'POST', headers: { 'x-forwarded-for': '1.2.3.4' }, body });

(async () => {
  let n = 0; const ok = (cond, msg) => { assert(cond, msg); n++; };
  const handler = freshHandler();

  let r = res(); await handler({ method: 'GET', headers: {} }, r);
  ok(r.code === 200 && r.body.configured === true, 'GET configured');

  r = res(); await handler(req({ action: 'event', kind: 'run' }), r);
  ok(r.code === 200 && r.body.count === 1, 'run event counted');
  r = res(); await handler(req({ action: 'event', kind: 'upload' }), r);
  ok(r.code === 200 && r.body.count === 1, 'upload event counted');
  r = res(); await handler(req({ action: 'event', kind: 'bogus' }), r);
  ok(r.code === 400, 'unknown event kind rejected');

  r = res(); await handler(req({ action: 'signup', email: 'not-an-email' }), r);
  ok(r.code === 400, 'bad email rejected');
  r = res(); await handler(req({ action: 'signup', email: 'op@example.com', operator: true, paid: true, source: 'report', verdict: 'none' }), r);
  ok(r.code === 200 && r.body.ok === true, 'signup accepted');
  r = res(); await handler(req({ action: 'signup', email: 'curious@example.com', source: 'waitlist' }), r);
  ok(r.code === 200, 'plain waitlist signup accepted');

  // test traffic goes to separate keys
  r = res(); await handler(req({ action: 'event', kind: 'run', test: 1 }), r);
  ok(r.code === 200 && r.body.count === 1, 'test run counted separately');

  // stats needs a valid signature
  const ts = Math.floor(NOW / 1000);
  r = res(); await handler(req({ action: 'stats', ts, sig: 'deadbeef' }), r);
  ok(r.code === 401, 'bad stats signature rejected');
  r = res(); await handler(req({ action: 'stats', ts, sig: statsSign(TOKEN, ts) }), r);
  ok(r.code === 200, 'stats ok');
  ok(r.body.live.run === 1 && r.body.live.upload === 1, 'live counters read back');
  ok(r.body.live.signups === 2 && r.body.live.signups_operator === 1 && r.body.live.signups_paid === 1, 'signup flag counters read back');
  ok(r.body.live.signup_records.length === 2 && r.body.live.signup_records[0].email === 'curious@example.com', 'signup records stored newest-first');
  ok(r.body.test.run === 1 && r.body.test.signups === 0, 'test counters isolated');

  console.log('markcheck.test.cjs: ' + n + ' assertions passed');
})().catch(e => { console.error(e); process.exit(1); });
