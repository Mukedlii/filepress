'use strict';
/* BlockCraft player counter.
   The Mini App POSTs its signed Telegram initData once per game start;
   the server verifies it (same verifyTelegram as api/events.js), records
   the user id in a Redis set of unique players and — at most once per
   30 minutes per user — a session start. The payment bot reads the
   totals back with an HMAC-signed stats request (same derived-key
   pattern as the api/payments.js grants), so no new credentials exist
   anywhere. Anonymous opens (no valid initData) are never counted. The
   counter starts empty: no backfill, no invented numbers. */
const crypto = require('node:crypto');
const { restCommand } = require('../server/gm-store.cjs');
const { verifyTelegram } = require('../server/gm-core.cjs');

const P = 'bc:players:v1:';
const USERS = P + 'users';
const SESSIONS = P + 'sessions';
const SESSION_TTL = 1800; // 30 minutes between counted session starts

const RECORD = `
local added=redis.call('SADD',KEYS[1],ARGV[1])
local fresh=redis.call('SET',KEYS[2],'1','NX','EX',tonumber(ARGV[2]))
if fresh then redis.call('INCR',KEYS[3]) end
return cjson.encode({players=redis.call('SCARD',KEYS[1]),sessions=tonumber(redis.call('GET',KEYS[3]) or '0'),newPlayer=added==1,freshSession=fresh and true or false})
`;
const READ = `
return cjson.encode({players=redis.call('SCARD',KEYS[1]),sessions=tonumber(redis.call('GET',KEYS[2]) or '0')})
`;

function config() {
  const token = process.env.BLOCKCRAFT_BOT_TOKEN;
  const url = process.env.BLOCKCRAFT_REDIS_URL;
  const dbToken = process.env.BLOCKCRAFT_REDIS_TOKEN;
  return { token, url, dbToken, configured: !!(token && url && dbToken) };
}
const json = (res, n, obj) => { res.status(n).setHeader('Cache-Control', 'no-store'); return res.json(obj); };

function statsSign(token, ts) {
  const key = crypto.createHash('sha256').update('blockcraft-players-v1:' + token).digest();
  return crypto.createHmac('sha256', key).update('stats.' + ts).digest('hex');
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
    if (!c.configured) return json(res, 503, { error: 'Player counter is being connected' });
    let b;
    try {
      b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!b || typeof b !== 'object' || Array.isArray(b) || JSON.stringify(b).length > 16000) throw Error();
    } catch { return json(res, 400, { error: 'Invalid request' }); }
    try {
      const command = makeCommand(c);
      if (b.action === 'stats') {
        // Bot-only read-back: HMAC-signed with a key derived from the bot
        // token, exactly like the payment grant signatures.
        if (!Number.isSafeInteger(b.ts) || Math.abs(clock() / 1000 - b.ts) > 600)
          return json(res, 400, { error: 'Stale request' });
        if (!equal(b.sig, statsSign(c.token, b.ts)))
          return json(res, 401, { error: 'Bad signature' });
        const out = await command(['EVAL', READ, '2', USERS, SESSIONS]);
        return json(res, 200, JSON.parse(out));
      }
      const user = verifyTelegram(b.initData, c.token, clock());
      if (!user) return json(res, 401, { error: 'Reopen BlockCraft inside Telegram' });
      const out = await command(['EVAL', RECORD, '3', USERS, P + 'session:' + user, SESSIONS, user, String(SESSION_TTL)]);
      const r = JSON.parse(out);
      return json(res, 200, { ok: true, players: r.players, sessions: r.sessions, counted: r.freshSession === true });
    } catch (e) {
      console.error('BlockCraft player counter failed', e?.name || 'Error');
      return json(res, 503, { error: 'Player counter temporarily unavailable' });
    }
  };
}
module.exports = makeHandler();
module.exports.makeHandler = makeHandler;
module.exports.statsSign = statsSign;
module.exports.SESSION_TTL = SESSION_TTL;
module.exports.RECORD = RECORD;
module.exports.READ = READ;
module.exports.USERS = USERS;
module.exports.SESSIONS = SESSIONS;
