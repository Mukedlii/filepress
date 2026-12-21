'use strict';
const PREFIX='bc:stars:v1:';
const APPROVE=`
local raw=redis.call('GET',KEYS[1])
if not raw then return 'invalid_order' end
local o=cjson.decode(raw)
if o.user~=ARGV[1] or o.stars~=tonumber(ARGV[2]) then return 'invalid_order' end
if o.state=='approved' and o.checkout==ARGV[3] then return 'ok' end
if o.state~='pending' or tonumber(ARGV[4])-o.createdAt>86400000 then return 'unavailable' end
if o.random then
 if not redis.call('SET',KEYS[4],o.id,'NX','EX',604800) then return 'random_limit' end
end
if o.permanent then
 if redis.call('SISMEMBER',KEYS[2],o.sku)==1 then return 'owned' end
 if not redis.call('SET',KEYS[3],o.id,'NX','EX',900) then return 'pending' end
end
o.state='approved';o.checkout=ARGV[3];o.approvedAt=tonumber(ARGV[4])
redis.call('SET',KEYS[1],cjson.encode(o))
return 'ok'
`;
const RECORD=`
local previous=redis.call('GET',KEYS[2])
if previous then return 'already_recorded' end
local raw=redis.call('GET',KEYS[1])
if not raw then return 'invalid_order' end
local o=cjson.decode(raw)
if o.user~=ARGV[1] or o.stars~=tonumber(ARGV[2]) or (o.state~='approved' and o.state~='paid') then return 'invalid_order' end
local duplicate=(o.state=='paid')
if o.permanent and redis.call('SISMEMBER',KEYS[4],o.sku)==1 then duplicate=true end
local receipt={orderId=o.id,sku=o.sku,stars=o.stars,charge=ARGV[3],paidAt=tonumber(ARGV[4]),status=(duplicate and 'duplicate' or 'paid')}
if o.random then if ARGV[5]=='' then return 'invalid_order' end; receipt.reward=ARGV[5] end
redis.call('SET',KEYS[2],cjson.encode(receipt))
redis.call('HSET',KEYS[3],ARGV[3],cjson.encode(receipt))
if not duplicate then
 o.state='paid';o.charge=ARGV[3];o.paidAt=tonumber(ARGV[4])
 redis.call('SET',KEYS[1],cjson.encode(o))
 if o.permanent then redis.call('SADD',KEYS[4],o.sku) end
end
if o.permanent and redis.call('GET',KEYS[5])==o.id then redis.call('DEL',KEYS[5]) end
if duplicate then return 'duplicate_order' end
return 'paid'
`;
const REFUND=`
local raw=redis.call('GET',KEYS[1])
local chargeRaw=redis.call('GET',KEYS[2])
if not raw or not chargeRaw then return 'invalid_refund' end
local o=cjson.decode(raw);local r=cjson.decode(chargeRaw)
if o.user~=ARGV[1] or o.stars~=tonumber(ARGV[2]) or r.orderId~=o.id or r.charge~=ARGV[3] then return 'invalid_refund' end
if r.status=='refunded' then return 'already_refunded' end
local wasPaid=(r.status=='paid')
r.status='refunded';r.refundedAt=tonumber(ARGV[4])
redis.call('SET',KEYS[2],cjson.encode(r));redis.call('HSET',KEYS[3],ARGV[3],cjson.encode(r))
if wasPaid and o.permanent then redis.call('SREM',KEYS[4],o.sku) end
if wasPaid then o.state='refunded';redis.call('SET',KEYS[1],cjson.encode(o)) end
return 'refunded'
`;
const CANCEL=`
local raw=redis.call('GET',KEYS[1])
if not raw then return 'expired' end
local o=cjson.decode(raw)
if o.user~=ARGV[1] then return 'expired' end
if o.state=='cancelled' then return 'cancelled' end
if o.state~='pending' then return 'approved' end
o.state='cancelled'
redis.call('SET',KEYS[1],cjson.encode(o),'EX',86400)
return 'cancelled'
`;
const RATE=`
local n=redis.call('INCR',KEYS[1])
if n==1 then redis.call('EXPIRE',KEYS[1],tonumber(ARGV[1])) end
return n
`;
function createStore(command,clock=Date.now) {
  const key=(kind,id)=>PREFIX+kind+':'+id;
  const orderKey=id=>key('order',id);
  const receipts=user=>key('receipts',user);
  const permanent=user=>key('owned',user);
  const lock=(user,sku)=>key('lock',user+':'+sku);
  // Retrieve sku only to declare all Redis keys. Lua re-validates the same order.
  async function getOrder(id) {const r=await command(['GET',orderKey(id)]);return r?JSON.parse(r):null}
  const evalLua=(script,keys,args)=>command(['EVAL',script,String(keys.length),...keys,...args.map(String)]);
  return {
    getOrder,
    async ping() {return (await command(['PING']))==='PONG'},
    async rate(user) {return Number(await evalLua(RATE,[key('rate',user)],[60]))<=8},
    async putOrder(o) {return (await command(['SET',orderKey(o.id),JSON.stringify(o),'NX','EX','86400']))==='OK'},
    async randomAvailable(user) {return !(await command(['GET',key('random-limit',user)]))},
    async owns(user,sku) {return Number(await command(['SISMEMBER',permanent(user),sku]))===1},
    async cancel(user,id){return evalLua(CANCEL,[orderKey(id)],[user])},
    async approve(f,qid) {
      const o=await getOrder(f.id);if(!o||o.user!==f.user) return 'invalid_order';
      return evalLua(APPROVE,[orderKey(f.id),permanent(f.user),lock(f.user,o.sku),key('random-limit',f.user)],[f.user,f.stars,qid,clock()]);
    },
    async record(f,charge,reward) {
      const o=await getOrder(f.id);if(!o||o.user!==f.user) return 'invalid_order';
      return evalLua(RECORD,[orderKey(f.id),key('charge',charge),receipts(f.user),permanent(f.user),lock(f.user,o.sku)],[f.user,f.stars,charge,clock(),reward||'']);
    },
    async refund(f,charge) {
      const o=await getOrder(f.id);if(!o||o.user!==f.user) return 'invalid_refund';
      return evalLua(REFUND,[orderKey(f.id),key('charge',charge),receipts(f.user),permanent(f.user)],[f.user,f.stars,charge,clock()]);
    },
    async list(user) {
      const r=await command(['HGETALL',receipts(user)]);
      const vals=Array.isArray(r)?r.filter((_,i)=>i%2===1):Object.values(r||{});
      return vals.map(raw=>typeof raw==='string'?JSON.parse(raw):raw)
        .filter(x=>x&&x.orderId&&x.sku)
        .sort((a,b)=>a.paidAt-b.paidAt)
        .map(({orderId,sku,stars,status,paidAt,reward})=>({orderId,sku,stars,status,paidAt,...(reward?{reward}:{})}));
    }
  };
}
function restCommand(url,token,fetcher=fetch) {
  const base=new URL(url);
  if(base.protocol!=='https:'||!base.hostname.endsWith('.upstash.io')) throw new Error('Invalid Redis endpoint');
  return async command=>{
    const response=await fetcher(base.href,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout(2500)});
    if(!response.ok) throw new Error('Ledger HTTP '+response.status);
    const json=await response.json();if(json.error)throw new Error('Ledger command failed');return json.result;
  };
}
module.exports={createStore,restCommand,APPROVE,RECORD,REFUND,RATE,CANCEL};
