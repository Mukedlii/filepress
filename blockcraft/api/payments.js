'use strict';
/* BlockCraft Stars entitlement grant endpoint.
   The payment bot (long-polling, holds the bot token) POSTs a grant after a
   verified Telegram successful_payment. The grant is HMAC-signed with a key
   derived from the bot token, so only the bot can create paid receipts.
   Receipts land in the same Redis ledger api/events.js serves; the Mini App
   syncs them with signed Telegram initData (entitlement tied to user id,
   survives reinstall, idempotent per Telegram charge id). */
const crypto = require('node:crypto');
const { restCommand } = require('../server/gm-store.cjs');
const L = require('../logic.js');

const PRICES = new Map([...L.SHOP, ...L.WARDROBE_OFFERS].map(i => [i.id, i.stars]));
const RECEIPTS = 'bc:events:v1:receipts:';
const LATEST = 'bc:events:v1:latest:';

function config() {
  const token = process.env.BLOCKCRAFT_BOT_TOKEN;
  const url = process.env.BLOCKCRAFT_REDIS_URL;
  const dbToken = process.env.BLOCKCRAFT_REDIS_TOKEN;
  return { token, url, dbToken, configured: !!(token && url && dbToken) };
}
const json = (res, n, obj) => { res.status(n).setHeader('Cache-Control', 'no-store'); return res.json(obj); };

function receiptId(chargeId) {
  return crypto.createHash('sha256').update('blockcraft-pay:' + chargeId).digest('hex').slice(0, 32);
}
function sign(token, ts, userId, sku, stars, chargeId) {
  const key = crypto.createHash('sha256').update('blockcraft-pay-v1:' + token).digest();
  return crypto.createHmac('sha256', key)
    .update(`${ts}.${userId}.${sku}.${stars}.${chargeId}.${receiptId(chargeId)}`).digest('hex');
}
function equal(a, b) {
  return typeof a === 'string' && typeof b === 'string' &&
    Buffer.byteLength(a) === Buffer.byteLength(b) &&
    crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function makeHandler({ getConfig = config, makeCommand = c => restCommand(c.url, c.dbToken), clock = Date.now } = {}) {
  return async function handler(req, res) {
    const c = getConfig();
    if (req.method === 'GET') return json(res, 200, { configured: c.configured });
    if (req.method !== 'POST') return json(res, 405, { error: 'Use POST' });
    if (!c.configured) return json(res, 503, { error: 'Payment service is being connected' });
    let b;
    try {
      b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!b || typeof b !== 'object' || Array.isArray(b) || JSON.stringify(b).length > 4000) throw Error();
    } catch { return json(res, 400, { error: 'Invalid request' }); }
    const { ts, userId, sku, stars, chargeId } = b;
    if (!Number.isSafeInteger(ts) || Math.abs(clock() / 1000 - ts) > 600)
      return json(res, 400, { error: 'Stale grant' });
    if (!Number.isSafeInteger(userId) || userId <= 0 ||
        typeof chargeId !== 'string' || chargeId.length < 8 || chargeId.length > 128)
      return json(res, 400, { error: 'Invalid grant' });
    if (!PRICES.has(sku) || PRICES.get(sku) !== stars)
      return json(res, 400, { error: 'Unknown item or price' });
    if (!equal(b.sig, sign(c.token, ts, userId, sku, stars, chargeId)) ||
        b.receiptId !== receiptId(chargeId))
      return json(res, 401, { error: 'Bad signature' });
    try {
      const command = makeCommand(c);
      const receipt = { id: b.receiptId, sku, paid: true, stars, at: clock() };
      const added = await command(['HSETNX', RECEIPTS + userId, b.receiptId, JSON.stringify(receipt)]);
      if (Number(added) === 1)
        await command(['SET', LATEST + userId, b.receiptId, 'EX', '86400']);
      return json(res, 200, { ok: true, duplicate: Number(added) !== 1 });
    } catch (e) {
      console.error('BlockCraft payment grant failed', e?.name || 'Error');
      return json(res, 503, { error: 'Payment service temporarily unavailable' });
    }
  };
}
module.exports = makeHandler();
module.exports.makeHandler = makeHandler;
module.exports.sign = sign;
module.exports.receiptId = receiptId;
module.exports.PRICES = PRICES;
