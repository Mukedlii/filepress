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
// Short-lived GM directory. No Telegram identifiers are returned to clients.
const PULSE=`
redis.call('SET',KEYS[2],ARGV[3],'EX',60)
redis.call('ZADD',KEYS[1],ARGV[1],ARGV[2])
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',tonumber(ARGV[1])-60000)
redis.call('EXPIRE',KEYS[1],90)
return redis.call('GET',KEYS[3]) or ''
`;
// fun7o: online STAFF directory. Same 60 s window as ONLINE, but the
// staff user->role map is resolved server-side (logic.js STAFF_IDS +
// env GM ids in api/events.js) and only the staff members' presence
// install ids + role come back — Telegram identifiers never leave
// the server. A client can only land on this list by pulsing with a
// signed initData whose verified user id is staff; the install id in
// the pulse record is whatever that verified session announced.
const STAFF=`
local now=tonumber(ARGV[1])
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-60000)
local staff=cjson.decode(ARGV[2])
local out={}
for _,handle in ipairs(redis.call('ZRANGE',KEYS[1],0,-1)) do
 local raw=redis.call('GET',ARGV[3]..handle)
 if raw then
  local p=cjson.decode(raw)
  local role=staff[p.user]
  if role and p.mid and p.mid~='' then
   table.insert(out,{mid=p.mid,role=role})
  end
 end
end
return cjson.encode(out)
`;
const ONLINE=`
local now=tonumber(ARGV[1])
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-60000)
local out={}
local count=0
local query=ARGV[4]
for _,handle in ipairs(redis.call('ZRANGE',KEYS[1],0,-1)) do
 if handle~=ARGV[2] then
  local raw=redis.call('GET',ARGV[3]..handle)
  if raw then
   local p=cjson.decode(raw)
   if query=='' or string.find(p.search,query,1,true) then
    count=count+1
    if count>tonumber(ARGV[5]) and #out<40 then
     table.insert(out,{handle=handle,name=p.name,level=p.level,age=math.max(0,math.floor((now-p.at)/1000))})
    end
   end
  end
 end
end
return cjson.encode({players=out,total=count})
`;
const GIVE=`
local prior=redis.call('GET',KEYS[2])
if prior then
 local prev=cjson.decode(prior)
 if prev.handle~=ARGV[1] or prev.sku~=ARGV[2] then return 'conflict' end
 return prior
end
local raw=redis.call('GET',KEYS[1])
if not raw then return 'offline' end
local p=cjson.decode(raw)
if p.user==ARGV[3] or p.name~=ARGV[4] or tonumber(ARGV[5])-p.at>=60000 then return 'offline' end
local key=ARGV[6]..p.user
local r=cjson.decode(ARGV[7])
local saved=redis.call('HGET',key,r.id)
if saved and cjson.decode(saved).sku~=r.sku then return 'conflict' end
if not saved then
 redis.call('HSET',key,r.id,ARGV[7])
 redis.call('SET',ARGV[8]..p.user,r.id,'EX',86400)
end
local result=cjson.encode({handle=ARGV[1],sku=r.sku,name=p.name})
redis.call('SET',KEYS[2],result,'EX',86400)
return result
`;
function restCommand(url,token,fetcher=fetch){
 const base=new URL(url);if(base.protocol!=='https:'||!base.hostname.endsWith('.upstash.io'))throw Error('Invalid database endpoint');
 return async cmd=>{const r=await fetcher(base.href,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(cmd),signal:AbortSignal.timeout(3000)});if(!r.ok)throw Error('Database HTTP '+r.status);const j=await r.json();if(j.error)throw Error('Database operation failed');return j.result}
}
function createStore(command,clock=Date.now){
 const key=(kind,id)=>P+kind+':'+id,ledger=u=>key('receipts',u),evalLua=(s,k,a)=>command(['EVAL',s,String(k.length),...k,...a.map(String)]);
 const getCampaign=async code=>{const r=await command(['GET',key('campaign',code)]);return r?JSON.parse(r):null};
 return {
   async pulse(user,handle,name,level,mid=''){
    const at=clock();
    const search=name.toLowerCase()+' '+handle.slice(0,6);
    // fun7o: mid = the client's presence install id, announced by a
    // signed-initData session; the STAFF script pairs it with the
    // verified user so other clients can recognise staff avatars.
    const rec={user,name,level,at,search};
    if(typeof mid==='string'&&/^[A-Za-z0-9]{1,48}$/.test(mid))rec.mid=mid;
    return evalLua(PULSE,[P+'online',key('live',handle),key('latest',user)],[at,handle,JSON.stringify(rec)]);
   },
   async staff(map){
    const result=JSON.parse(await evalLua(STAFF,[P+'online'],[clock(),JSON.stringify(map||{}),P+'live:']));
    if(!Array.isArray(result))return [];
    return result.filter(e=>e&&typeof e.mid==='string'&&/^[A-Za-z0-9]{1,48}$/.test(e.mid)&&(e.role==='gm'||e.role==='gs')).slice(0,32);
   },
   async online(handle,query,offset){
    const result=JSON.parse(await evalLua(ONLINE,[P+'online'],[clock(),handle,P+'live:',query,offset]));
    return {players:Array.isArray(result.players)?result.players:[],total:result.total};
   },
   async give(gm,handle,name,r){
    const result=await evalLua(GIVE,[key('live',handle),key('direct',r.id)],[handle,r.sku,gm,name,clock(),P+'receipts:',JSON.stringify(r),P+'latest:']);
    return result==='offline'||result==='conflict'?null:JSON.parse(result);
   },
   getCampaign,
   async rate(user){return Number(await evalLua(RATE,[key('rate',user)],[60]))<=20},
   async createCampaign(code,c){return await command(['SET',key('campaign',code),JSON.stringify(c),'NX','EX',String(Math.ceil((c.expiresAt-clock())/1000)+86400)])==='OK'},
   async self(user,r){return JSON.parse(await evalLua(SELF,[ledger(user)],[r.id,JSON.stringify(r)]))},
   async claim(user,code,c,r){const v=await evalLua(CLAIM,[key('campaign',code),ledger(user)],[c.id,user,clock(),JSON.stringify(r)]);return ['invalid','expired'].includes(v)?null:JSON.parse(v)},
   async list(user){const v=await command(['HGETALL',ledger(user)]);const values=Array.isArray(v)?v.filter((_,i)=>i%2===1):Object.values(v||{});return values.map(x=>typeof x==='string'?JSON.parse(x):x)}
 };
}
module.exports={createStore,restCommand,CLAIM,RATE,SELF,STAFF,PULSE};
