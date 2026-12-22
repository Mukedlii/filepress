'use strict';
const assert = require('node:assert');
const { makeHandler, sign, receiptId, PRICES } = require('../api/payments.js');

const TOKEN = 'test-token';
const NOW = 1798000000000;
let store, commands;
function freshHandler() {
  store = new Map(); commands = [];
  return makeHandler({
    getConfig: () => ({ token: TOKEN, url: 'https://x.upstash.io', dbToken: 't', configured: true }),
    makeCommand: () => async cmd => {
      commands.push(cmd);
      if (cmd[0] === 'HSETNX') {
        const key = cmd[1] + '|' + cmd[2];
        if (store.has(key)) return 0;
        store.set(key, cmd[3]); return 1;
      }
      return 'OK';
    },
    clock: () => NOW,
  });
}
function res() {
  return { code: 0, body: null, status(n) { this.code = n; return this; },
           setHeader() { return this; }, json(o) { this.body = o; return this; } };
}
function grant(over = {}) {
  const b = { ts: NOW / 1000, userId: 12345, sku: 'coin_chest', stars: 25,
              chargeId: 'charge-abc-123', ...over };
  b.receiptId = receiptId(b.chargeId);
  b.sig = sign(TOKEN, b.ts, b.userId, b.sku, b.stars, b.chargeId);
  return b;
}
(async () => {
  let n = 0; const ok = (cond, msg) => { assert(cond, msg); n++; };

  ok(PRICES.size === 28, 'catalog has 28 SKUs');
  ok(PRICES.get('coin_chest') === 25 && PRICES.get('sky_island') === 300, 'prices');

  let handler = freshHandler();
  let r = res(); await handler({ method: 'GET' }, r);
  ok(r.code === 200 && r.body.configured === true, 'GET configured');

  r = res(); await handler({ method: 'POST', body: grant() }, r);
  ok(r.code === 200 && r.body.ok && r.body.duplicate === false, 'valid grant accepted');
  const saved = JSON.parse([...store.values()][0]);
  ok(saved.sku === 'coin_chest' && saved.paid === true && saved.stars === 25, 'receipt stored');
  ok([...store.keys()][0].startsWith('bc:events:v1:receipts:12345|'), 'receipt tied to user');

  r = res(); await handler({ method: 'POST', body: grant() }, r);
  ok(r.code === 200 && r.body.duplicate === true && store.size === 1, 'duplicate grant idempotent');

  r = res(); await handler({ method: 'POST', body: grant({ chargeId: 'charge-xyz-999' }) }, r);
  ok(r.body.duplicate === false && store.size === 2, 'second purchase grants again');

  const forged = grant({ chargeId: 'charge-forge-1' }); forged.sig = '0'.repeat(64);
  r = res(); await handler({ method: 'POST', body: forged }, r);
  ok(r.code === 401 && store.size === 2, 'forged signature rejected');

  const wrongPrice = grant({ chargeId: 'charge-price-1', stars: 1 });
  r = res(); await handler({ method: 'POST', body: wrongPrice }, r);
  ok(r.code === 400, 'price mismatch rejected even when signed');

  const unknown = grant({ chargeId: 'charge-unk-1', sku: 'event_lucky', stars: 20 });
  r = res(); await handler({ method: 'POST', body: unknown }, r);
  ok(r.code === 400, 'non-shop sku rejected');

  const stale = grant({ chargeId: 'charge-stale-1', ts: NOW / 1000 - 3600 });
  r = res(); await handler({ method: 'POST', body: stale }, r);
  ok(r.code === 400, 'stale grant rejected');

  const tamperedUser = grant({ chargeId: 'charge-tamp-1' }); tamperedUser.userId = 999;
  r = res(); await handler({ method: 'POST', body: tamperedUser }, r);
  ok(r.code === 401, 'tampered user rejected');

  console.log(`payments.test.cjs: ${n} assertions passed`);
})().catch(e => { console.error(e); process.exit(1); });
