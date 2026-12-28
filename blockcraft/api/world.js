'use strict';
/* BlockCraft shared world (fun6).
   One common world for everyone: the generated terrain (seed
   20261220, 160x160, world v3) plus a durable server-side edit delta
   in Redis. Every block break/place is one hash field
   ("x,y,z" -> "id:ts") in bc:world:v1:edits; the newest timestamp
   wins per cell (last write wins, exactly like the in-game rule).
   A capped log list (bc:world:v1:log, newest first, "ver:x,y,z,id,ts")
   lets returning clients sync incrementally by version; anything
   older falls back to a full HGETALL. The spawn pad is rejected
   server-side too (same rule as the client's setB), so the start
   point can never be mined out from under new players.
   Auth: signed Telegram initData, exactly like api/players.js.
   Storage shape at 5,000 edits: one hash with 5,000 fields (~11 B
   field + ~14 B value each) and a full-sync JSON array payload of
   roughly 110-130 KB — measured in server/world.test.cjs. */
const { restCommand } = require('../server/gm-store.cjs');
const { verifyTelegram } = require('../server/gm-core.cjs');
const L = require('../logic.js');

const P = 'bc:world:v1:';
const EDITS = P + 'edits';
const VER = P + 'ver';
const LOG = P + 'log';
const LOG_CAP = 30000;
const MAX_BATCH = 32;
const INC_CAP = 4000;
/* fun7: per-cell metadata side-store (storage-chest contents, sign
   texts) — the edit delta itself stays id-only, exactly as fun6.
   META hash: "x,y,z" -> JSON {m, ts} (m = cleaned meta or absent =
   deleted). MV is a version counter, MLOG the incremental journal
   (JSON entries, newest first). Same last-write-wins-by-ts rule. */
const META = P + 'meta';
const MV = P + 'mver';
const MLOG = P + 'mlog';
const MLOG_CAP = 5000;
const META_INC_CAP = 2000;
const META_MAX_BATCH = 16;
const META_SET = `
local applied=0
local ver=tonumber(redis.call('GET',KEYS[3]) or '0')
local entries=cjson.decode(ARGV[1])
for i=1,#entries do
  local e=entries[i]
  local field=e.x..','..e.y..','..e.z
  local cur=redis.call('HGET',KEYS[1],field)
  local curTs=-1
  if cur then local ok,dec=pcall(cjson.decode,cur); if ok and dec and dec.ts then curTs=tonumber(dec.ts) or -1 end end
  if e.ts>=curTs then
    ver=ver+1
    if e.m then redis.call('HSET',KEYS[1],field,cjson.encode({m=e.m,ts=e.ts}))
    else redis.call('HDEL',KEYS[1],field) end
    redis.call('LPUSH',KEYS[2],cjson.encode({v=ver,x=e.x,y=e.y,z=e.z,m=e.m,ts=e.ts}))
    applied=applied+1
  end
end
redis.call('SET',KEYS[3],tostring(ver))
redis.call('LTRIM',KEYS[2],'0',${MLOG_CAP - 1})
return cjson.encode({ver=ver,applied=applied})
`;
function cleanMetaEntry(e, now) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  const { x, y, z, ts } = e;
  if (![x, y, z, ts].every(Number.isSafeInteger)) return null;
  if (!L.inBounds(x, y, z)) return null;
  if (ts < 1 || ts > now + 300000) return null;
  if (e.m === null) return { x, y, z, m: null, ts };       // tombstone delete
  const m = L.cleanMeta(e.m);
  if (!m) return null;
  return { x, y, z, m, ts };
}

const APPLY = `
local applied=0
local ver=tonumber(redis.call('GET',KEYS[3]) or '0')
local edits=cjson.decode(ARGV[1])
for i=1,#edits do
  local e=edits[i]
  local field=e[1]..','..e[2]..','..e[3]
  local cur=redis.call('HGET',KEYS[1],field)
  local curTs=-1
  if cur then local p=string.find(cur,':',1,true); if p then curTs=tonumber(string.sub(cur,p+1)) or -1 end end
  if e[5]>=curTs then
    redis.call('HSET',KEYS[1],field,e[4]..':'..e[5])
    ver=ver+1
    redis.call('LPUSH',KEYS[2],ver..':'..e[1]..':'..e[2]..':'..e[3]..':'..e[4]..':'..e[5])
    applied=applied+1
  end
end
redis.call('SET',KEYS[3],tostring(ver))
redis.call('LTRIM',KEYS[2],'0',${LOG_CAP - 1})
return cjson.encode({ver=ver,applied=applied})
`;
const SYNC_INC = `
local since=tonumber(ARGV[1])
local raw=redis.call('LRANGE',KEYS[1],'0',${INC_CAP - 1})
local out={}
for i=1,#raw do
  local parts={}
  for w in string.gmatch(raw[i],'[^:]+') do parts[#parts+1]=w end
  local v=tonumber(parts[1])
  if v and v>since then out[#out+1]={tonumber(parts[2]),tonumber(parts[3]),tonumber(parts[4]),tonumber(parts[5]),tonumber(parts[6])}
  elseif v then break end
end
local full=0
if #raw==${INC_CAP} and #out==${INC_CAP} then full=1 end
return cjson.encode({full=full,edits=out})
`;

let PAD = null;
function spawnPad() {
  if (!PAD) { const w = L.generateWorld(20261220, 'meadow'); PAD = w.spawn.pad; }
  return PAD;
}
function config() {
  const token = process.env.BLOCKCRAFT_BOT_TOKEN;
  const url = process.env.BLOCKCRAFT_REDIS_URL;
  const dbToken = process.env.BLOCKCRAFT_REDIS_TOKEN;
  return { token, url, dbToken, configured: !!(token && url && dbToken) };
}
const json = (res, n, obj) => { res.status(n).setHeader('Cache-Control', 'no-store'); return res.json(obj); };

function cleanEdit(e, pad, now) {
  if (!Array.isArray(e) || e.length !== 5) return null;
  const [x, y, z, id, ts] = e;
  if (![x, y, z, id, ts].every(Number.isSafeInteger)) return null;
  if (!L.inBounds(x, y, z)) return null;
  if (id !== 0 && !L.BLOCKS[id]) return null;
  if (ts < 1 || ts > now + 300000) return null;
  if (pad && Math.abs(x - pad.x) <= (pad.r || 2) && Math.abs(z - pad.z) <= (pad.r || 2)) return null; // spawn pad is sealed
  return [x, y, z, id, ts];
}

function makeHandler({ getConfig = config, makeCommand = c => restCommand(c.url, c.dbToken), clock = Date.now, getPad = spawnPad } = {}) {
  return async function handler(req, res) {
    const c = getConfig();
    if (req.method === 'GET') return json(res, 200, { configured: c.configured });
    if (req.method !== 'POST') return json(res, 405, { error: 'Use POST' });
    if (!c.configured) return json(res, 503, { error: 'Shared world is being connected' });
    let b;
    try {
      b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!b || typeof b !== 'object' || Array.isArray(b) || JSON.stringify(b).length > 64000) throw Error();
    } catch { return json(res, 400, { error: 'Invalid request' }); }
    if (!['sync', 'edit', 'metaset', 'metasync'].includes(b.action)) return json(res, 400, { error: 'Unknown action' });
    try {
      const user = verifyTelegram(b.initData, c.token, clock());
      if (!user) return json(res, 401, { error: 'Reopen BlockCraft inside Telegram' });
      const command = makeCommand(c);
      const rateKey = P + 'rate:' + (b.action === 'edit' ? 'e:' : b.action === 'metaset' ? 'm:' : 's:') + user;
      const n = Number(await command(['INCR', rateKey]));
      if (n === 1) await command(['EXPIRE', rateKey, '60']);
      if (n > (b.action === 'edit' || b.action === 'metaset' ? 30 : 40)) return json(res, 429, { error: 'Slow down' });
      if (b.action === 'metaset') {
        if (!Array.isArray(b.entries) || b.entries.length < 1 || b.entries.length > META_MAX_BATCH)
          return json(res, 400, { error: 'Invalid entries' });
        const now = clock();
        const entries = [];
        for (const e of b.entries) { const ce = cleanMetaEntry(e, now); if (!ce) return json(res, 400, { error: 'Invalid entry' }); entries.push(ce); }
        const out = await command(['EVAL', META_SET, '3', META, MLOG, MV, JSON.stringify(entries)]);
        return json(res, 200, JSON.parse(out));
      }
      if (b.action === 'metasync') {
        const since = Number.isSafeInteger(b.since) && b.since > 0 ? b.since : 0;
        const ver = Number(await command(['GET', MV]) || 0);
        if (since >= ver) return json(res, 200, { ver, entries: [] });
        if (since > 0) {
          const raw = await command(['LRANGE', MLOG, '0', String(META_INC_CAP - 1)]);
          const entries = [];
          let gap = false;
          for (const line of raw || []) {
            let e; try { e = JSON.parse(line); } catch { continue; }
            if (!e || !Number.isSafeInteger(e.v)) continue;
            if (e.v <= since) break;
            entries.push({ x: e.x, y: e.y, z: e.z, m: e.m === undefined ? null : e.m, ts: e.ts });
            if (e.v === since + 1) break;
            if (e.v > since + 1 && entries.length >= META_INC_CAP) gap = true;
          }
          const oldest = entries.length ? entries[entries.length - 1] : null;
          if (!gap && oldest && oldest.v !== undefined) { /* covered down to since+1 or the journal end */ }
          if (!gap) return json(res, 200, { ver, entries });
        }
        const flat = await command(['HGETALL', META]);
        const entries = [];
        for (let i = 0; i + 1 < flat.length; i += 2) {
          const p = String(flat[i]).split(',').map(Number);
          let v; try { v = JSON.parse(String(flat[i + 1])); } catch { continue; }
          if (p.length === 3 && v && v.m) entries.push({ x: p[0], y: p[1], z: p[2], m: v.m, ts: v.ts || 0 });
        }
        return json(res, 200, { ver, full: 1, entries });
      }
      if (b.action === 'edit') {
        if (!Array.isArray(b.edits) || b.edits.length < 1 || b.edits.length > MAX_BATCH)
          return json(res, 400, { error: 'Invalid edits' });
        const pad = getPad();
        const now = clock();
        const edits = [];
        for (const e of b.edits) { const ce = cleanEdit(e, pad, now); if (!ce) return json(res, 400, { error: 'Invalid edit' }); edits.push(ce); }
        const out = await command(['EVAL', APPLY, '3', EDITS, LOG, VER, JSON.stringify(edits)]);
        return json(res, 200, JSON.parse(out));
      }
      // sync
      const since = Number.isSafeInteger(b.since) && b.since > 0 ? b.since : 0;
      const ver = Number(await command(['GET', VER]) || 0);
      if (since >= ver) return json(res, 200, { ver, edits: [] });
      if (since > 0) {
        const inc = JSON.parse(await command(['EVAL', SYNC_INC, '1', LOG, String(since)]));
        if (!inc.full) return json(res, 200, { ver, edits: inc.edits });
      }
      const flat = await command(['HGETALL', EDITS]);
      const edits = [];
      for (let i = 0; i + 1 < flat.length; i += 2) {
        const p = String(flat[i]).split(',').map(Number);
        const v = String(flat[i + 1]).split(':').map(Number);
        if (p.length === 3 && v.length === 2) edits.push([p[0], p[1], p[2], v[0], v[1]]);
      }
      return json(res, 200, { ver, edits });
    } catch (e) {
      console.error('BlockCraft shared world failed', e?.name || 'Error');
      return json(res, 503, { error: 'Shared world temporarily unavailable' });
    }
  };
}
module.exports = makeHandler();
module.exports.makeHandler = makeHandler;
module.exports.APPLY = APPLY;
module.exports.SYNC_INC = SYNC_INC;
module.exports.cleanEdit = cleanEdit;
module.exports.cleanMetaEntry = cleanMetaEntry;
module.exports.META_SET = META_SET;
module.exports.KEYS = { EDITS, VER, LOG, META, MV, MLOG };
