'use strict';
/* BlockCraft weekly leaderboard (fun2).
   Metric: blocks mined this ISO week (the client computes its own
   weekly progress from its lifetime counter with a Monday baseline —
   the expedition pattern — and submits it with its signed Telegram
   initData, verified exactly like api/players.js). The board is one
   Redis sorted set per week (bc:lb:v1:<week>) plus a names hash;
   a submit only ever RAISES a player's stored score, never lowers
   it, and the response carries display names + scores only — no
   Telegram ids ever leave the server. Game state is local by design,
   so scores are self-reported; this is a friendly board, not a
   prize competition (there are no prizes). */
const { restCommand } = require('../server/gm-store.cjs');
const { verifyTelegram } = require('../server/gm-core.cjs');
const L = require('../logic.js');

const P = 'bc:lb:v1:';
const NAMES = P + 'names';
const BOARD_TTL = 21 * 86400; // keep a finished week readable for 2 more
const MAX_SCORE = 10000000;

const SUBMIT = `
local cur=redis.call('ZSCORE',KEYS[1],ARGV[1])
if (not cur) or tonumber(ARGV[2])>tonumber(cur) then redis.call('ZADD',KEYS[1],tonumber(ARGV[2]),ARGV[1]) end
redis.call('HSET',KEYS[2],ARGV[1],ARGV[3])
redis.call('EXPIRE',KEYS[1],tonumber(ARGV[4]))
local top={}
local raw=redis.call('ZREVRANGE',KEYS[1],'0','9','WITHSCORES')
for i=1,#raw,2 do
  top[#top+1]={user=raw[i],name=redis.call('HGET',KEYS[2],raw[i]) or '',score=tonumber(raw[i+1])}
end
return cjson.encode({rank=redis.call('ZREVRANK',KEYS[1],ARGV[1]),score=tonumber(redis.call('ZSCORE',KEYS[1],ARGV[1]) or '0'),total=redis.call('ZCARD',KEYS[1]),top=top})
`;
const TOP = `
local top={}
local raw=redis.call('ZREVRANGE',KEYS[1],'0','9','WITHSCORES')
for i=1,#raw,2 do
  top[#top+1]={user=raw[i],name=redis.call('HGET',KEYS[2],raw[i]) or '',score=tonumber(raw[i+1])}
end
local mine=redis.call('ZSCORE',KEYS[1],ARGV[1])
return cjson.encode({rank=mine and redis.call('ZREVRANK',KEYS[1],ARGV[1]) or nil,score=tonumber(mine or '0'),total=redis.call('ZCARD',KEYS[1]),top=top})
`;

function config() {
  const token = process.env.BLOCKCRAFT_BOT_TOKEN;
  const url = process.env.BLOCKCRAFT_REDIS_URL;
  const dbToken = process.env.BLOCKCRAFT_REDIS_TOKEN;
  return { token, url, dbToken, configured: !!(token && url && dbToken) };
}
const json = (res, n, obj) => { res.status(n).setHeader('Cache-Control', 'no-store'); return res.json(obj); };

function shape(out, user, week) {
  const r = JSON.parse(out);
  return {
    ok: true, week,
    total: r.total,
    me: { rank: r.rank === null || r.rank === undefined ? null : r.rank + 1, score: r.score },
    top: (r.top || []).map(e => ({
      name: L.cleanName(e.name) || 'Explorer',
      score: e.score,
      you: e.user === user,
      // fun7o: cosmetic staff role from the server-side user id, so
      // the board can badge the owner like every other name surface.
      role: L.roleForId(e.user),
    })),
  };
}

function makeHandler({ getConfig = config, makeCommand = c => restCommand(c.url, c.dbToken), clock = Date.now } = {}) {
  return async function handler(req, res) {
    const c = getConfig();
    if (req.method === 'GET') return json(res, 200, { configured: c.configured });
    if (req.method !== 'POST') return json(res, 405, { error: 'Use POST' });
    if (!c.configured) return json(res, 503, { error: 'Leaderboard is being connected' });
    let b;
    try {
      b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!b || typeof b !== 'object' || Array.isArray(b) || JSON.stringify(b).length > 16000) throw Error();
    } catch { return json(res, 400, { error: 'Invalid request' }); }
    if (b.action !== 'submit' && b.action !== 'top') return json(res, 400, { error: 'Unknown action' });
    try {
      const user = verifyTelegram(b.initData, c.token, clock());
      if (!user) return json(res, 401, { error: 'Reopen BlockCraft inside Telegram' });
      const week = L.weekKey(new Date(clock()));
      const board = P + week;
      const command = makeCommand(c);
      if (b.action === 'submit') {
        if (!Number.isSafeInteger(b.score) || b.score < 0 || b.score > MAX_SCORE)
          return json(res, 400, { error: 'Invalid score' });
        const name = L.cleanName(typeof b.name === 'string' ? b.name : '') || 'Explorer';
        const out = await command(['EVAL', SUBMIT, '2', board, NAMES, user, String(b.score), name, String(BOARD_TTL)]);
        return json(res, 200, shape(out, user, week));
      }
      const out = await command(['EVAL', TOP, '2', board, NAMES, user]);
      return json(res, 200, shape(out, user, week));
    } catch (e) {
      console.error('BlockCraft leaderboard failed', e?.name || 'Error');
      return json(res, 503, { error: 'Leaderboard temporarily unavailable' });
    }
  };
}
module.exports = makeHandler();
module.exports.makeHandler = makeHandler;
module.exports.SUBMIT = SUBMIT;
module.exports.TOP = TOP;
module.exports.NAMES = NAMES;
module.exports.BOARD_TTL = BOARD_TTL;
module.exports.boardKey = week => P + week;
