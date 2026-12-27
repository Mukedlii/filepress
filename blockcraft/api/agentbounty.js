'use strict';
/* AgentBounty signup store: email -> unique referral code (AG-XXXXXX).
   Same hosting pattern as api/markcheck.js: the BlockCraft Vercel project
   already carries the venture Upstash Redis credentials; all keys here use
   the `agentbounty:` prefix and never touch game data. */
const crypto = require('node:crypto');
const { restCommand } = require('../server/gm-store.cjs');

const P = 'agentbounty:';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function config() {
  const url = process.env.BLOCKCRAFT_REDIS_URL;
  const dbToken = process.env.BLOCKCRAFT_REDIS_TOKEN;
  return { url, dbToken, configured: !!(url && dbToken) };
}
const json = (res, n, obj) => { res.status(n).setHeader('Cache-Control', 'no-store'); return res.json(obj); };

function newCode() {
  let s = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) s += ALPHABET[bytes[i] % ALPHABET.length];
  return 'AG-' + s;
}

function makeHandler({ getConfig = config, makeCommand = c => restCommand(c.url, c.dbToken), clock = Date.now } = {}) {
  return async function handler(req, res) {
    const c = getConfig();
    if (req.method === 'GET') return json(res, 200, { configured: c.configured });
    if (req.method !== 'POST') return json(res, 405, { error: 'Use POST' });
    if (!c.configured) return json(res, 503, { error: 'AgentBounty is being connected' });
    let b;
    try {
      b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!b || typeof b !== 'object' || Array.isArray(b) || JSON.stringify(b).length > 4000) throw Error();
    } catch { return json(res, 400, { error: 'Invalid request' }); }
    try {
      const command = makeCommand(c);
      const test = b.test === 1 || b.test === true;
      const px = test ? P + 'test:' : P;
      // crude per-IP rate guard (30/min)
      const ip = String((req.headers && (req.headers['x-forwarded-for'] || '')) || 'unknown').split(',')[0].trim();
      const ipHash = crypto.createHash('sha256').update(ip).digest('hex').slice(0, 16);
      const n = Number(await command(['INCR', px + 'rate:' + ipHash]) || 0);
      if (n === 1) await command(['EXPIRE', px + 'rate:' + ipHash, '60']);
      if (n > 30) return json(res, 429, { error: 'Too many requests' });

      if (b.action === 'signup') {
        if (b.hp) return json(res, 200, { ok: true }); // honeypot
        const email = String(b.email || '').trim().toLowerCase().slice(0, 200);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json(res, 400, { error: 'Please enter a valid email address' });
        const existing = await command(['HGET', px + 'codes', email]);
        if (existing) return json(res, 200, { ok: true, code: existing, existing: true });
        let code = null;
        for (let i = 0; i < 8 && !code; i++) {
          const cand = newCode();
          const set = await command(['SET', px + 'ref:' + cand, email, 'NX']);
          if (set) code = cand;
        }
        if (!code) return json(res, 503, { error: 'Could not allocate a code, please retry' });
        await command(['HSET', px + 'codes', email, code]);
        await command(['LPUSH', px + 'signups', JSON.stringify({ email, code, at: new Date(clock()).toISOString() })]);
        await command(['LTRIM', px + 'signups', '0', '999']);
        await command(['INCR', px + 'count:signups']);
        return json(res, 200, { ok: true, code });
      }
      if (b.action === 'count') {
        const v = Number(await command(['GET', px + 'count:signups']) || 0);
        return json(res, 200, { ok: true, signups: v });
      }
      return json(res, 400, { error: 'Unknown action' });
    } catch (e) {
      console.error('AgentBounty failed', e && e.name || 'Error');
      return json(res, 503, { error: 'AgentBounty temporarily unavailable' });
    }
  };
}
module.exports = makeHandler();
module.exports.makeHandler = makeHandler;
module.exports.PREFIX = P;
