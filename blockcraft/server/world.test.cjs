'use strict';
// fun6: api/world.js — durable shared-world delta in Redis.
// The fake command emulates the two Lua scripts by identity (same
// pattern as players.test.cjs) plus HGETALL/GET/INCR/EXPIRE.
const assert = require('node:assert');
const crypto = require('node:crypto');
const { makeHandler, APPLY, SYNC_INC } = require('../api/world.js');
const L = require('../logic.js');

const TOKEN = 'test-token';
let NOW = 1798100000000;

let hash, ver, log, rates;
function resetStore() { hash = new Map(); ver = 0; log = []; rates = new Map(); }
function fakeCommand() {
  return async cmd => {
    const [op] = cmd;
    if (op === 'INCR') { const n = (rates.get(cmd[1]) || 0) + 1; rates.set(cmd[1], n); return n; }
    if (op === 'EXPIRE') return 1;
    if (op === 'GET') return cmd[1].endsWith(':ver') ? String(ver) : null;
    if (op === 'HGETALL') { const out = []; for (const [f, v] of hash) out.push(f, v); return out; }
    if (op === 'EVAL' && cmd[1] === APPLY) {
      const edits = JSON.parse(cmd[6]);
      let applied = 0;
      for (const [x, y, z, id, ts] of edits) {
        const f = x + ',' + y + ',' + z;
        const cur = hash.get(f);
        const curTs = cur ? Number(cur.split(':')[1]) : -1;
        if (ts >= curTs) { hash.set(f, id + ':' + ts); ver++; log.unshift(ver + ':' + x + ':' + y + ':' + z + ':' + id + ':' + ts); applied++; }
      }
      if (log.length > 30000) log.length = 30000;
      return JSON.stringify({ ver, applied });
    }
    if (op === 'EVAL' && cmd[1] === SYNC_INC) {
      const since = Number(cmd[4]);
      const out = [];
      for (const e of log.slice(0, 4000)) {
        const p = e.split(':').map(Number);
        if (p[0] > since) out.push(p.slice(1)); else break;
      }
      return JSON.stringify({ full: 0, edits: out });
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
    getPad: () => ({ x: 80, z: 80, r: 2, h: 12 }),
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
const post = async (h, body) => { const r = res(); await h({ method: 'POST', body }, r); return r; };

(async () => {
  let n = 0; const ok = (c, m) => { assert(c, m); n++; };
  const h = freshHandler();

  let r = await post(h, { action: 'sync', since: 0 });
  ok(r.code === 401, 'anonymous sync rejected');
  r = await post(h, { action: 'sync', initData: initData(111), since: 0 });
  ok(r.code === 200 && r.body.ver === 0 && r.body.edits.length === 0, 'empty world syncs empty');

  // one edit lands, full sync returns it
  r = await post(h, { action: 'edit', initData: initData(111), edits: [[30, 15, 30, 9, 1000]] });
  ok(r.code === 200 && r.body.applied === 1 && r.body.ver === 1, 'edit applied, ver 1');
  r = await post(h, { action: 'sync', initData: initData(222), since: 0 });
  ok(r.body.edits.length === 1 && r.body.edits[0][3] === 9, 'second player sees the build');

  // last write wins by timestamp: an older place must NOT resurrect
  r = await post(h, { action: 'edit', initData: initData(222), edits: [[30, 15, 30, 0, 2000]] });
  ok(r.body.applied === 1, 'newer break applied');
  r = await post(h, { action: 'edit', initData: initData(111), edits: [[30, 15, 30, 7, 1500]] });
  ok(r.body.applied === 0, 'stale place rejected by ts');
  r = await post(h, { action: 'sync', initData: initData(111), since: 0 });
  ok(r.body.edits[0][3] === 0, 'cell stays broken');

  // incremental sync returns only what is newer than `since`
  r = await post(h, { action: 'sync', initData: initData(111), since: 1 });
  ok(r.body.ver === 2 && r.body.edits.length === 1 && r.body.edits[0][4] === 2000, 'incremental sync by version');
  r = await post(h, { action: 'sync', initData: initData(111), since: 2 });
  ok(r.body.edits.length === 0, 'up-to-date sync is empty');

  // validation: spawn pad is sealed server-side, bad ids/bounds rejected
  r = await post(h, { action: 'edit', initData: initData(111), edits: [[80, 15, 80, 9, 3000]] });
  ok(r.code === 400, 'spawn pad edit rejected');
  r = await post(h, { action: 'edit', initData: initData(111), edits: [[30, 15, 30, 9999, 3000]] });
  ok(r.code === 400, 'unknown block id rejected');
  r = await post(h, { action: 'edit', initData: initData(111), edits: [[500, 15, 30, 9, 3000]] });
  ok(r.code === 400, 'out-of-bounds edit rejected');
  r = await post(h, { action: 'edit', initData: initData(111), edits: Array.from({ length: 33 }, (_, i) => [10, 10, 10 + i, 9, 3000]) });
  ok(r.code === 400, 'batch over 32 rejected');

  // ---- synthetic 5,000-edit world: join payload measurement ----
  const h2 = freshHandler();
  let ts = 100000;
  for (let base = 0; base < 5000; base += 32) {
    const batch = [];
    for (let i = base; i < Math.min(base + 32, 5000); i++) {
      const x = 10 + (i % 100), z = 10 + Math.floor(i / 100) % 100, y = 12 + (i % 5);
      batch.push([x, y, z, 9, ts + i]);
    }
    const rr = await post(h2, { action: 'edit', initData: initData(111), edits: batch });
    assert.equal(rr.code, 200, 'batch ok at ' + base);
    rates.clear(); // keep the fake under the per-minute cap for the bulk load
  }
  const full = await post(h2, { action: 'sync', initData: initData(222), since: 0 });
  ok(full.body.edits.length === 5000, 'full sync returns all 5,000 edits');
  const bytes = Buffer.byteLength(JSON.stringify(full.body));
  ok(bytes < 200000, 'join payload under 200 KB');
  console.log('MEASURED join payload for 5,000-edit world:', bytes, 'bytes (' + (bytes / 1024).toFixed(1) + ' KiB), edits:', full.body.edits.length);
  console.log('PASS world.test.cjs (' + n + ' assertions)');
})().catch(e => { console.error(e); process.exit(1); });
