'use strict';
/* MarkCheck validation counters + signup store.
   Lives in the BlockCraft Vercel project only because that project already
   carries the venture Upstash Redis credentials (BLOCKCRAFT_REDIS_URL /
   BLOCKCRAFT_REDIS_TOKEN) — all keys here use a separate `markcheck:`
   prefix and never touch game data. Events and signups are counted so the
   7-day validation can be judged; callers may pass test:1 to keep their
   own verification traffic in separate `markcheck:test:` keys.
   Read-back is bot-style: an HMAC-signed `stats` action whose key derives
   from BLOCKCRAFT_BOT_TOKEN, exactly like api/players.js. */
const crypto = require('node:crypto');
const { restCommand } = require('../server/gm-store.cjs');

const P = 'markcheck:';
const KINDS = new Set(['run', 'upload', 'quiz']);

function config() {
  const token = process.env.BLOCKCRAFT_BOT_TOKEN;
  const url = process.env.BLOCKCRAFT_REDIS_URL;
  const dbToken = process.env.BLOCKCRAFT_REDIS_TOKEN;
  return { token, url, dbToken, configured: !!(token && url && dbToken) };
}
const json = (res, n, obj) => { res.status(n).setHeader('Cache-Control', 'no-store'); return res.json(obj); };

function statsSign(token, ts) {
  const key = crypto.createHash('sha256').update('markcheck-v1:' + token).digest();
  return crypto.createHmac('sha256', key).update('stats.' + ts).digest('hex');
}
function equal(a, b) {
  return typeof a === 'string' && typeof b === 'string' &&
    Buffer.byteLength(a) === Buffer.byteLength(b) &&
    crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
const prefix = test => test ? P + 'test:' : P;

function makeHandler({ getConfig = config, makeCommand = c => restCommand(c.url, c.dbToken), clock = Date.now } = {}) {
  return async function handler(req, res) {
    const c = getConfig();
    if (req.method === 'GET') return json(res, 200, { configured: c.configured });
    if (req.method !== 'POST') return json(res, 405, { error: 'Use POST' });
    if (!c.configured) return json(res, 503, { error: 'MarkCheck is being connected' });
    let b;
    try {
      b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!b || typeof b !== 'object' || Array.isArray(b) || JSON.stringify(b).length > 8000) throw Error();
    } catch { return json(res, 400, { error: 'Invalid request' }); }
    try {
      const command = makeCommand(c);
      const test = b.test === 1 || b.test === true;
      const px = prefix(test);
      if (b.action === 'stats') {
        if (!Number.isSafeInteger(b.ts) || Math.abs(clock() / 1000 - b.ts) > 600)
          return json(res, 400, { error: 'Stale request' });
        if (!equal(b.sig, statsSign(c.token, b.ts)))
          return json(res, 401, { error: 'Bad signature' });
        const out = {};
        for (const t of [false, true]) {
          const p2 = prefix(t);
          const vals = {};
          for (const k of ['run', 'upload', 'quiz', 'signups', 'signups_operator', 'signups_paid']) {
            vals[k] = Number(await command(['GET', p2 + 'count:' + k]) || 0);
          }
          const raw = await command(['LRANGE', p2 + 'signups', '0', '199']);
          vals.signup_records = (raw || []).map(s => { try { return JSON.parse(s); } catch { return null; } }).filter(Boolean);
          out[t ? 'test' : 'live'] = vals;
        }
        return json(res, 200, out);
      }
      // crude per-IP rate guard for the public actions (60/min)
      const ip = String((req.headers && (req.headers['x-forwarded-for'] || '')) || 'unknown').split(',')[0].trim();
      const ipHash = crypto.createHash('sha256').update(ip).digest('hex').slice(0, 16);
      const rateKey = P + 'rate:' + ipHash;
      const n = Number(await command(['INCR', rateKey]) || 0);
      if (n === 1) await command(['EXPIRE', rateKey, '60']);
      if (n > 60) return json(res, 429, { error: 'Too many requests' });

      if (b.action === 'event') {
        if (!KINDS.has(b.kind)) return json(res, 400, { error: 'Unknown event kind' });
        const v = await command(['INCR', px + 'count:' + b.kind]);
        return json(res, 200, { ok: true, count: Number(v) });
      }
      if (b.action === 'signup') {
        if (b.hp) return json(res, 200, { ok: true }); // honeypot: silently accept
        const email = String(b.email || '').trim().slice(0, 200);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json(res, 400, { error: 'Please enter a valid email address' });
        const rec = {
          email,
          operator: b.operator === true,
          paid: b.paid === true,
          source: b.source === 'waitlist' ? 'waitlist' : 'report',
          verdict: typeof b.verdict === 'string' ? b.verdict.slice(0, 40) : null,
          quiz: typeof b.quiz === 'string' ? b.quiz.slice(0, 40) : null,
          at: new Date(clock()).toISOString()
        };
        await command(['LPUSH', px + 'signups', JSON.stringify(rec)]);
        await command(['LTRIM', px + 'signups', '0', '999']);
        await command(['INCR', px + 'count:signups']);
        if (rec.operator) await command(['INCR', px + 'count:signups_operator']);
        if (rec.paid) await command(['INCR', px + 'count:signups_paid']);
        return json(res, 200, { ok: true });
      }
      return json(res, 400, { error: 'Unknown action' });
    } catch (e) {
      console.error('MarkCheck failed', e?.name || 'Error');
      return json(res, 503, { error: 'MarkCheck temporarily unavailable' });
    }
  };
}
module.exports = makeHandler();
module.exports.makeHandler = makeHandler;
module.exports.statsSign = statsSign;
module.exports.PREFIX = P;
