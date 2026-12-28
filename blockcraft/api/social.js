'use strict';
/* BlockCraft social sessions (fun6): player-to-player TRADES and
   STAKE DUELS, arbitrated by the server.
   A session is one JSON record in Redis (bc:social:v1:<id>) holding
   both parties (Telegram ids from signed initData — ids never leave
   the server; clients find each other over the MQTT presence layer
   and pass only the random session code), both offers/pots, accept
   flags and the state machine:
     trade: open --(both accept, Lua)--> committed (final offers frozen)
     duel:  open --(both accept, Lua)--> active --(fell/forfeit/draw,
            Lua, first settler wins)--> settled (winner recorded)
   Any offer change resets BOTH accepts (anti-scam rule). The
   money-critical transitions (accept/commit, settle) are single Lua
   scripts, so they are atomic; the rest is party-checked
   read-modify-write. The server records the AGREEMENT; applying it
   to the local saves is the clients' job (game state is local by
   design) — each client applies a committed/settled record exactly
   once, keyed by the session id in its save.
   Stakes are validated for shape only (L.cleanOffer); whether a
   player actually owns the offered goods — and that none of them are
   Stars-bought — is enforced client-side via the paid-taint ledger
   in logic.js (stakeable amounts), because balances live in saves. */
const crypto = require('node:crypto');
const { restCommand } = require('../server/gm-store.cjs');
const { verifyTelegram } = require('../server/gm-core.cjs');
const L = require('../logic.js');

const P = 'bc:social:v1:';
const TRADE_TTL = 900;
const DUEL_TTL = 1800;

const ACCEPT = `
local raw=redis.call('GET',KEYS[1])
if not raw then return 'gone' end
local s=cjson.decode(raw)
if s.status=='open' then
  if ARGV[1]=='a' then s.accA=true else s.accB=true end
  if s.accA and s.accB then
    if s.kind=='trade' then
      s.status='committed'; s.final={a=s.offerA,b=s.offerB}
    else
      s.status='active'; s.startedAt=tonumber(ARGV[2]); s.lastA=tonumber(ARGV[2]); s.lastB=tonumber(ARGV[2])
    end
  end
  redis.call('SET',KEYS[1],cjson.encode(s),'EX',tonumber(ARGV[3]))
end
return cjson.encode(s)
`;
const SETTLE = `
local raw=redis.call('GET',KEYS[1])
if not raw then return 'gone' end
local s=cjson.decode(raw)
if s.status=='active' then
  local mode=ARGV[1]; local me=ARGV[2]; local now=tonumber(ARGV[3])
  if mode=='fell' then
    s.winner=(me=='a') and 'b' or 'a'; s.status='settled'; s.settledAt=now
  elseif mode=='draw' then
    s.winner='draw'; s.status='settled'; s.settledAt=now
  elseif mode=='forfeit' then
    local oppLast=(me=='a') and s.lastB or s.lastA
    if now-(oppLast or 0)>12000 and now-(s.startedAt or now)>15000 then
      s.winner=me; s.status='settled'; s.settledAt=now
    end
  end
  if s.status=='settled' then redis.call('SET',KEYS[1],cjson.encode(s),'EX',tonumber(ARGV[4])) end
end
return cjson.encode(s)
`;

function config() {
  const token = process.env.BLOCKCRAFT_BOT_TOKEN;
  const url = process.env.BLOCKCRAFT_REDIS_URL;
  const dbToken = process.env.BLOCKCRAFT_REDIS_TOKEN;
  return { token, url, dbToken, configured: !!(token && url && dbToken) };
}
const json = (res, n, obj) => { res.status(n).setHeader('Cache-Control', 'no-store'); return res.json(obj); };
const ttlFor = s => (s.kind === 'duel' ? DUEL_TTL : TRADE_TTL);

function view(s, user) {
  const me = s.a === user ? 'a' : s.b === user ? 'b' : null;
  if (!me) return null;
  return {
    ok: true, id: s.id, kind: s.kind, status: s.status, me,
    offerA: s.offerA, offerB: s.offerB, accA: s.accA, accB: s.accB,
    final: s.final || null, winner: s.winner || null,
    bothIn: !!s.b, startedAt: s.startedAt || null,
  };
}

function makeHandler({ getConfig = config, makeCommand = c => restCommand(c.url, c.dbToken), clock = Date.now, randomId = () => crypto.randomBytes(9).toString('hex') } = {}) {
  return async function handler(req, res) {
    const c = getConfig();
    if (req.method === 'GET') return json(res, 200, { configured: c.configured });
    if (req.method !== 'POST') return json(res, 405, { error: 'Use POST' });
    if (!c.configured) return json(res, 503, { error: 'Social play is being connected' });
    let b;
    try {
      b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!b || typeof b !== 'object' || Array.isArray(b) || JSON.stringify(b).length > 16000) throw Error();
    } catch { return json(res, 400, { error: 'Invalid request' }); }
    const ACTIONS = ['create', 'join', 'offer', 'accept', 'cancel', 'status', 'heartbeat', 'fell', 'forfeit', 'draw'];
    if (!ACTIONS.includes(b.action)) return json(res, 400, { error: 'Unknown action' });
    try {
      const user = verifyTelegram(b.initData, c.token, clock());
      if (!user) return json(res, 401, { error: 'Reopen BlockCraft inside Telegram' });
      const command = makeCommand(c);
      const rateKey = P + 'rate:' + user;
      const n = Number(await command(['INCR', rateKey]));
      if (n === 1) await command(['EXPIRE', rateKey, '60']);
      if (n > 90) return json(res, 429, { error: 'Slow down' });
      const now = clock();

      if (b.action === 'create') {
        if (b.kind !== 'trade' && b.kind !== 'duel') return json(res, 400, { error: 'Unknown kind' });
        const offer = L.cleanOffer(b.offer === undefined ? { coins: 0, items: {} } : b.offer);
        if (!offer) return json(res, 400, { error: 'Invalid offer' });
        if (b.kind === 'duel' && L.offerEmpty(offer)) return json(res, 400, { error: 'A duel needs a stake' });
        const s = {
          id: randomId(), kind: b.kind, a: user, b: null,
          offerA: offer, offerB: { coins: 0, items: {} },
          accA: false, accB: false, status: 'open', final: null, winner: null,
          createdAt: now, startedAt: null, lastA: now, lastB: 0,
        };
        await command(['SET', P + s.id, JSON.stringify(s), 'EX', ttlFor(s)]);
        return json(res, 200, view(s, user));
      }

      if (typeof b.id !== 'string' || !/^[a-f0-9]{18}$/.test(b.id)) return json(res, 400, { error: 'Invalid session' });
      const key = P + b.id;
      const raw = await command(['GET', key]);
      if (!raw) return json(res, 404, { error: 'Session expired' });
      const s = JSON.parse(raw);
      const me = s.a === user ? 'a' : s.b === user ? 'b' : null;

      if (b.action === 'join') {
        if (me) return json(res, 200, view(s, user));
        if (s.b || s.status !== 'open') return json(res, 409, { error: 'Session is full or closed' });
        const offer = L.cleanOffer(b.offer === undefined ? { coins: 0, items: {} } : b.offer);
        if (!offer) return json(res, 400, { error: 'Invalid offer' });
        if (s.kind === 'duel' && L.offerEmpty(offer)) return json(res, 400, { error: 'A duel needs a stake' });
        s.b = user; s.offerB = offer; s.lastB = now;
        await command(['SET', key, JSON.stringify(s), 'EX', ttlFor(s)]);
        return json(res, 200, view(s, user));
      }
      if (!me) return json(res, 403, { error: 'Not your session' });

      if (b.action === 'status') {
        // fold a due forfeit into the read so a lone poller settles too
        if (s.status === 'active') {
          const out = await command(['EVAL', SETTLE, '1', key, 'forfeit', me, String(now), String(ttlFor(s))]);
          if (out !== 'gone') return json(res, 200, view(JSON.parse(out), user));
        }
        return json(res, 200, view(s, user));
      }
      if (b.action === 'offer') {
        if (s.status !== 'open' || !s.b) return json(res, 409, { error: 'Session not open' });
        const offer = L.cleanOffer(b.offer);
        if (!offer) return json(res, 400, { error: 'Invalid offer' });
        if (s.kind === 'duel' && L.offerEmpty(offer)) return json(res, 400, { error: 'A duel needs a stake' });
        if (me === 'a') s.offerA = offer; else s.offerB = offer;
        s.accA = false; s.accB = false; // anti-scam: any change resets both accepts
        await command(['SET', key, JSON.stringify(s), 'EX', ttlFor(s)]);
        return json(res, 200, view(s, user));
      }
      if (b.action === 'accept') {
        if (s.status !== 'open' || !s.b) return json(res, 409, { error: 'Session not open' });
        const out = await command(['EVAL', ACCEPT, '1', key, me, String(now), String(ttlFor(s))]);
        if (out === 'gone') return json(res, 404, { error: 'Session expired' });
        return json(res, 200, view(JSON.parse(out), user));
      }
      if (b.action === 'cancel') {
        if (s.status !== 'open') return json(res, 409, { error: 'Too late to cancel' });
        s.status = 'cancelled';
        await command(['SET', key, JSON.stringify(s), 'EX', 300]);
        return json(res, 200, view(s, user));
      }
      if (b.action === 'heartbeat') {
        if (s.status !== 'active') return json(res, 200, view(s, user));
        if (me === 'a') s.lastA = now; else s.lastB = now;
        await command(['SET', key, JSON.stringify(s), 'EX', ttlFor(s)]);
        const out = await command(['EVAL', SETTLE, '1', key, 'forfeit', me, String(now), String(ttlFor(s))]);
        if (out !== 'gone') return json(res, 200, view(JSON.parse(out), user));
        return json(res, 200, view(s, user));
      }
      if (b.action === 'fell' || b.action === 'forfeit' || b.action === 'draw') {
        if (s.kind !== 'duel') return json(res, 400, { error: 'Duels only' });
        const out = await command(['EVAL', SETTLE, '1', key, b.action, me, String(now), String(ttlFor(s))]);
        if (out === 'gone') return json(res, 404, { error: 'Session expired' });
        return json(res, 200, view(JSON.parse(out), user));
      }
      return json(res, 400, { error: 'Unknown action' });
    } catch (e) {
      console.error('BlockCraft social failed', e?.name || 'Error');
      return json(res, 503, { error: 'Social play temporarily unavailable' });
    }
  };
}
module.exports = makeHandler();
module.exports.makeHandler = makeHandler;
module.exports.ACCEPT = ACCEPT;
module.exports.SETTLE = SETTLE;
module.exports.PREFIX = P;
