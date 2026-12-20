'use strict';
const crypto=require('node:crypto');
const {verifyTelegram}=require('../server/gm-core.cjs');
const {restCommand}=require('../server/gm-store.cjs');
// One atomic state update. Four persistent plots, a shared strip and a weekly raid.
const script=`
local u,op,code,now=ARGV[1],ARGV[2],ARGV[3],tonumber(ARGV[4])
local count=redis.call('INCR',KEYS[1])
if count==1 then redis.call('EXPIRE',KEYS[1],60) end
if count>30 then return 'Slow down' end
if op=='host' then
 code=redis.call('GET',KEYS[2]) or code
 redis.call('SET',KEYS[2],code,'EX',2592000)
end
local key='bc:realm:v1:'..code
local raw=redis.call('GET',key)
if not raw and op~='host' then return 'Unknown or expired invite' end
local r=raw and cjson.decode(raw) or {members={},blocks={},week=-1}
local slot=0
for i,v in ipairs(r.members) do if v==u then slot=i end end
if slot==0 then
 if op~='host' and op~='join' then return 'Join first' end
 if #r.members>=4 then return 'Realm full' end
 table.insert(r.members,u)
 slot=#r.members
end
local week=math.floor(now/604800)
if r.week~=week then r.hp=120;r.week=week;r.votes={};r.strikes={} end
r.positions=r.positions or {}
local loc=cjson.decode(ARGV[7] or '[]')
if #loc==3 and op~='host' and op~='join' then r.positions[tostring(slot)]={loc[1],loc[2],loc[3],now} end
local visible={}
for k,v in pairs(r.positions) do if now-v[4]<26 then visible[k]=v end end
local err=''
local sid=tostring(slot)
r.profiles=r.profiles or {}
local profile=cjson.decode(ARGV[8] or '{}')
if profile.name then r.profiles[sid]=profile end
if r.hitWeek~=week then r.hits={};r.hitWeek=week end
local messages={}
for _,m in ipairs(r.chat or {}) do if now-m.at<86400 then table.insert(messages,m) end end
if op=='chat' then
 for _,m in ipairs(messages) do if m.slot==slot and now-m.at<4 then return 'Wait four seconds' end end
 table.insert(messages,{slot=slot,name=profile.name,text=ARGV[9],at=now})
 if #messages>12 then table.remove(messages,1) end
end
r.chat=messages
local changes=cjson.decode(ARGV[5])
for _,v in ipairs(changes) do
 local x,y,z,id=v[1],v[2],v[3],v[4]
 local plot=math.floor((x-32)/12)+1
 if z>=50 or plot==slot then
 local k=x..','..y..','..z
 if id==0 then r.blocks[k]=nil else r.blocks[k]=id end
 else err='Protected plot' end
end
if op=='vote' then
 local n=tonumber(ARGV[6])
 if n and n~=slot and r.members[n] then r.votes[u]=n else err='Choose another occupied plot' end
end
if op=='strike' and now-(r.strikes[u] or 0)>=5 then
 r.hits[sid]=(r.hits[sid] or 0)+math.min(4,r.hp)
 r.hp=math.max(0,r.hp-4);r.strikes[u]=now
end
local scores={0,0,0,0}
for _,n in pairs(r.votes) do scores[n]=scores[n]+1 end
local data=cjson.encode(r)
if string.len(cjson.encode(r.blocks))>44000 and #changes>0 and (not raw or string.len(cjson.encode(r.blocks))>string.len(cjson.encode(cjson.decode(raw).blocks))) then return 'Realm full. Remove blocks first' end
redis.call('SET',key,data,'EX',2592000)
return cjson.encode({chat=messages,hits=r.hits,profiles=r.profiles,positions=visible,slot=slot,code=code,blocks=r.blocks,hp=r.hp,scores=scores,size=#r.members,notice=err,week=week})
`;
function valid(v){
 if(!Array.isArray(v)||v.length!==4||!v.every(Number.isSafeInteger))return false;
 const [x,y,z,id]=v;
 return x>=32&&x<80&&z>=38&&z<64&&y>=12&&y<28&&((id>=31&&id<=78)||[0,2,3,7,5,8,9,14,15,19,20,28,29,30].includes(id));
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 const e=process.env,send=(n,error)=>res.status(n).json({error});
 if(req.method!=='POST')return send(405,'Use POST');
 const b=req.body||{},user=verifyTelegram(b.initData,e.BLOCKCRAFT_BOT_TOKEN);
 if(!user)return send(401,'Reopen inside Telegram');
 const {action,changes=[]}=b;
 if(!['host','join','sync','strike','vote','chat'].includes(action)||!Array.isArray(changes)||changes.length>32||!changes.every(valid))return send(400,'Invalid request');
 const code=action==='host'?crypto.randomBytes(10).toString('hex'):String(b.code||'');
 if(!/^[a-f0-9]{20}$/.test(code))return send(400,'Enter a 20-character invite');
 try{
 const run=restCommand(e.BLOCKCRAFT_REDIS_URL,e.BLOCKCRAFT_REDIS_TOKEN);
 const pos=Array.isArray(b.pos)&&b.pos.length===3&&b.pos.every(n=>Number.isFinite(n)&&Math.abs(n)<150)?b.pos.map(n=>Math.round(n*10)/10):[];
 const extra=action==='host'&&b.extra===true;
 if(extra&&Number(await run(['SISMEMBER','bc:stars:v1:owned:'+user,'second_realm']))!==1){
   const gifts=await require('../server/gm-store.cjs').createStore(run).list(user);
   if(!gifts.some(r=>r.sku==='second_realm'))return send(403,'Second realm entitlement required');
 }
 const profile={name:require('../logic.js').cleanName(b.name)||'Builder',level:Math.max(1,Math.min(999,Math.trunc(Number(b.level)||1))),vip:b.vip===true};
 const message=typeof b.message==='string'?b.message.replace(/[\p{Cc}\p{Cf}]/gu,' ').trim():'';
 if(action==='chat'&&(!message||message.length>100))return send(400,'Use 1–100 characters');
 const result=await run(['EVAL',script,'2','bc:rl:'+user,(extra?'bc:host2:':'bc:host:')+user,user,action,code,String(Math.floor(Date.now()/1000)),JSON.stringify(changes),String(Number(b.vote)||0),JSON.stringify(pos),JSON.stringify(profile),message]);
 if(!result.startsWith('{'))return send(409,result);
 return res.status(200).json(JSON.parse(result));
 }catch{return send(503,'Realm temporarily unavailable')}
};
module.exports.script=script;module.exports.valid=valid;
