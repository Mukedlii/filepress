'use strict';
// fun7: api/world.js metadata side-store (storage chests + signs).
// The fake command emulates the META_SET Lua script by identity,
// following the same pattern as world.test.cjs.
const assert = require('node:assert');
const crypto = require('node:crypto');
const { makeHandler, META_SET, KEYS } = require('../api/world.js');

const TOKEN = 'test-token';
let NOW = 1798100000000;

let metaHash, mver, mlog, rates;
function resetStore() { metaHash = new Map(); mver = 0; mlog = []; rates = new Map(); }
function fakeCommand() {
  return async cmd => {
    const [op] = cmd;
    if (op === 'INCR') { const n = (rates.get(cmd[1]) || 0) + 1; rates.set(cmd[1], n); return n; }
    if (op === 'EXPIRE') return 1;
    if (op === 'GET') return cmd[1] === KEYS.MV ? String(mver) : null;
    if (op === 'HGETALL') {
      if (cmd[1] !== KEYS.META) throw Error('unexpected HGETALL ' + cmd[1]);
      const out = []; for (const [f, v] of metaHash) out.push(f, v); return out;
    }
    if (op === 'LRANGE') {
      if (cmd[1] !== KEYS.MLOG) throw Error('unexpected LRANGE ' + cmd[1]);
      return mlog.slice(Number(cmd[2]), Number(cmd[3]) + 1);
    }
    if (op === 'EVAL' && cmd[1] === META_SET) {
      const entries = JSON.parse(cmd[6]);
      let applied = 0;
      for (const e of entries) {
        const f = e.x + ',' + e.y + ',' + e.z;
        const cur = metaHash.get(f);
        const curTs = cur ? (JSON.parse(cur).ts || -1) : -1;
        if (e.ts >= curTs) {
          mver++;
          if (e.m) metaHash.set(f, JSON.stringify({ m: e.m, ts: e.ts }));
          else metaHash.delete(f);
          mlog.unshift(JSON.stringify({ v: mver, x: e.x, y: e.y, z: e.z, m: e.m === undefined ? null : e.m, ts: e.ts }));
          applied++;
        }
      }
      if (mlog.length > 5000) mlog.length = 5000;
      return JSON.stringify({ ver: mver, applied });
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
  const A = initData(111), B = initData(222);

  let r = await post(h, { action: 'metaset', entries: [{ x: 30, y: 15, z: 30, m: { t: 'chest', inv: { 7: 3 } }, ts: NOW }] });
  ok(r.code === 401, 'anonymous metaset rejected');

  // player A stores a chest; player B reads the same contents (two-client sync)
  r = await post(h, { action: 'metaset', initData: A, entries: [{ x: 30, y: 15, z: 30, m: { t: 'chest', inv: { 7: 3 } }, ts: NOW }] });
  ok(r.code === 200 && r.body.applied === 1 && r.body.ver === 1, 'chest meta stored, ver 1');
  r = await post(h, { action: 'metasync', initData: B, since: 0 });
  ok(r.code === 200 && r.body.entries.length === 1 && r.body.entries[0].m.inv[7] === 3,
    'second player syncs the same chest contents');

  // B takes a plank (newer ts) — incremental sync delivers exactly that
  r = await post(h, { action: 'metaset', initData: B, entries: [{ x: 30, y: 15, z: 30, m: { t: 'chest', inv: { 7: 2 } }, ts: NOW + 1000 }] });
  ok(r.body.applied === 1 && r.body.ver === 2, 'newer chest write applied');
  r = await post(h, { action: 'metasync', initData: A, since: 1 });
  ok(r.body.entries.length === 1 && r.body.entries[0].m.inv[7] === 2 && !r.body.full,
    'incremental metasync returns only the change');

  // a stale write must not resurrect taken items
  r = await post(h, { action: 'metaset', initData: A, entries: [{ x: 30, y: 15, z: 30, m: { t: 'chest', inv: { 7: 99 } }, ts: NOW + 500 }] });
  ok(r.body.applied === 0, 'stale meta write rejected by ts');
  r = await post(h, { action: 'metasync', initData: A, since: 0 });
  ok(r.body.entries[0].m.inv[7] === 2, 'chest contents unchanged after stale write');

  // sign text is cleaned server-side with the name rules
  r = await post(h, { action: 'metaset', initData: A, entries: [{ x: 31, y: 15, z: 30, m: { t: 'sign', text: 'Hello!!! ###' }, ts: NOW + 2000 }] });
  ok(r.body.applied === 1, 'sign meta stored');
  r = await post(h, { action: 'metasync', initData: B, since: 0 });
  const sign = r.body.entries.find(e => e.x === 31);
  ok(sign && sign.m.text === 'Hello' && sign.m.text.length <= 24, 'sign text cleaned + capped server-side');

  // tombstone delete propagates
  r = await post(h, { action: 'metaset', initData: A, entries: [{ x: 30, y: 15, z: 30, m: null, ts: NOW + 3000 }] });
  ok(r.body.applied === 1, 'tombstone applied');
  r = await post(h, { action: 'metasync', initData: B, since: 0 });
  ok(!r.body.entries.some(e => e.x === 30 && e.z === 30), 'deleted chest meta is gone from full sync');
  r = await post(h, { action: 'metasync', initData: B, since: r.body.ver - 1 });
  ok(r.body.entries.length === 1 && r.body.entries[0].m === null, 'incremental sync carries the tombstone');

  // validation
  r = await post(h, { action: 'metaset', initData: A, entries: [{ x: 30, y: 15, z: 30, m: { t: 'nope' }, ts: NOW + 4000 }] });
  ok(r.code === 400, 'unknown meta type rejected');
  r = await post(h, { action: 'metaset', initData: A, entries: [{ x: 500, y: 15, z: 30, m: { t: 'chest', inv: {} }, ts: NOW + 4000 }] });
  ok(r.code === 400, 'out-of-bounds meta rejected');
  r = await post(h, { action: 'metaset', initData: A, entries: Array.from({ length: 17 }, (_, i) => ({ x: 10, y: 10, z: 10 + i, m: { t: 'chest', inv: {} }, ts: NOW + 4000 })) });
  ok(r.code === 400, 'batch over 16 rejected');
  r = await post(h, { action: 'metaset', initData: A, entries: [{ x: 30, y: 15, z: 30, m: { t: 'chest', inv: { 9999: 5, 7: 2 } }, ts: NOW + 4000 }] });
  ok(r.code === 200 && r.body.applied === 1, 'chest with junk ids still stores');
  r = await post(h, { action: 'metasync', initData: B, since: 0 });
  const cleaned = r.body.entries.find(e => e.x === 30);
  ok(cleaned && cleaned.m.inv[7] === 2 && cleaned.m.inv[9999] === undefined, 'junk item ids stripped server-side');

  console.log('PASS fun7meta.test.cjs (' + n + ' assertions)');
})().catch(e => { console.error(e); process.exit(1); });
