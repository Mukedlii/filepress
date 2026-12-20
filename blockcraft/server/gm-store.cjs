'use strict';
const P='bc:events:v1:';
const RATE="local n=redis.call('INCR',KEYS[1]);if n==1 then redis.call('EXPIRE',KEYS[1],tonumber(ARGV[1])) end;return n";
const SELF="local p=redis.call('HGET',KEYS[1],ARGV[1]);if p then return p end;redis.call('HSET',KEYS[1],ARGV[1],ARGV[2]);return ARGV[2]";
const CLAIM=`
local raw=redis.call('GET',KEYS[1])
if not raw then return 'invalid' end
local c=cjson.decode(raw)
if c.id~=ARGV[1] then return 'invalid' end
if c.recipient and c.recipient~=ARGV[2] then return 'invalid' end
local prev=redis.call('HGET',KEYS[2],c.id)
if prev then return prev end
if c.expiresAt<=tonumber(ARGV[3]) or c.remaining<=0 then return 'expired' end
local r=cjson.decode(ARGV[4])
if r.id~=c.id or r.sku~=c.sku then return 'invalid' end
c.remaining=c.remaining-1
redis.call('HSET',KEYS[2],c.id,ARGV[4])
redis.call('SET',KEYS[1],cjson.encode(c),'KEEPTTL')
return ARGV[4]
`;
function restCommand(url,token,fetcher=fetch){
 const base=new URL(url);if(base.protocol!=='https:'||!base.hostname.endsWith('.upstash.io'))throw Error('Invalid database endpoint');
 return async cmd=>{const r=await fetcher(base.href,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(cmd),signal:AbortSignal.timeout(3000)});if(!r.ok)throw Error('Database HTTP '+r.status);const j=await r.json();if(j.error)throw Error('Database operation failed');return j.result}
}
function createStore(command,clock=Date.now){
 const key=(kind,id)=>P+kind+':'+id,ledger=u=>key('receipts',u),evalLua=(s,k,a)=>command(['EVAL',s,String(k.length),...k,...a.map(String)]);
 const getCampaign=async code=>{const r=await command(['GET',key('campaign',code)]);return r?JSON.parse(r):null};
 return {
   getCampaign,
   async rate(user){return Number(await evalLua(RATE,[key('rate',user)],[60]))<=20},
   async createCampaign(code,c){return await command(['SET',key('campaign',code),JSON.stringify(c),'NX','EX',String(Math.ceil((c.expiresAt-clock())/1000)+86400)])==='OK'},
   async self(user,r){return JSON.parse(await evalLua(SELF,[ledger(user)],[r.id,JSON.stringify(r)]))},
   async claim(user,code,c,r){const v=await evalLua(CLAIM,[key('campaign',code),ledger(user)],[c.id,user,clock(),JSON.stringify(r)]);return ['invalid','expired'].includes(v)?null:JSON.parse(v)},
   async list(user){const v=await command(['HGETALL',ledger(user)]);const values=Array.isArray(v)?v.filter((_,i)=>i%2===1):Object.values(v||{});return values.map(x=>typeof x==='string'?JSON.parse(x):x)}
 };
}
module.exports={createStore,restCommand,CLAIM,RATE,SELF};
