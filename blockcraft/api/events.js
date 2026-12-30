'use strict';
const crypto=require('node:crypto');
const {CODE,REQUEST,verifyTelegram,receipt,createCampaign}=require('../server/gm-core.cjs');
const {createStore,restCommand}=require('../server/gm-store.cjs');
const {cleanName,STAFF_IDS}=require('../logic.js');
function config(){
 const token=process.env.BLOCKCRAFT_BOT_TOKEN,url=process.env.BLOCKCRAFT_REDIS_URL,dbToken=process.env.BLOCKCRAFT_REDIS_TOKEN;
 const gmIds=new Set(String(process.env.BLOCKCRAFT_GM_IDS||'').split(',').map(s=>s.trim()).filter(s=>/^[1-9][0-9]{0,15}$/.test(s)));
 return {token,url,dbToken,gmIds,configured:!!(token&&url&&dbToken)};
}
const json=(res,n,obj)=>{res.status(n).setHeader('Cache-Control','no-store');return res.json(obj)};
function makeHandler({getConfig=config,makeStore=c=>createStore(restCommand(c.url,c.dbToken)),clock=Date.now}={}){
 return async function handler(req,res){
  const c=getConfig();
  if(req.method==='GET')return json(res,200,{configured:c.configured});
  if(req.method!=='POST')return json(res,405,{error:'Use POST'});
  if(!c.configured)return json(res,503,{error:'Event service is being connected'});
  let b;try{b=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!b||typeof b!=='object'||Array.isArray(b)||JSON.stringify(b).length>16000)throw Error()}catch{return json(res,400,{error:'Invalid request'})}
  const user=verifyTelegram(b.initData,c.token,clock());
  if(!user)return json(res,401,{error:'Reopen BlockCraft inside Telegram'});
  const gm=c.gmIds.has(user);
  // fun7o: cosmetic staff role (badge, name colour, aura), resolved
  // from the VERIFIED telegram id only: logic.js STAFF_IDS (the owner
  // + the still-empty GS appointee list) union the env GM set. This
  // never grants permissions — the action gates below keep using
  // `gm` exactly as before; the role only drives how a player LOOKS.
  const staffMap={};
  for(const r of Object.keys(STAFF_IDS))for(const id of STAFF_IDS[r])staffMap[id]=r;
  for(const id of c.gmIds)staffMap[id]='gm';
  const role=staffMap[user]||null;
  try{
   const store=makeStore(c);
   if(!await store.rate(user))return json(res,429,{error:'Try again in a minute'});
   const handle=()=>crypto.createHmac('sha256',c.token).update('blockcraft-live-v1:'+user).digest('hex').slice(0,32);
   if(b.action==='pulse'){
    const name=cleanName(b.name)||'Explorer';
    const level=Number.isSafeInteger(b.level)&&b.level>=1&&b.level<=999?b.level:1;
    // fun7o: the client announces its presence install id; the store
    // pairs it with THIS verified user, and the response carries the
    // caller's own role + the online-staff roster (install id + role
    // only) so clients can badge staff avatars. A role claim in the
    // request body is meaningless and ignored by design.
    const mid=typeof b.mid==='string'&&/^[A-Za-z0-9]{1,48}$/.test(b.mid)?b.mid:'';
    const latest=await store.pulse(user,handle(),name,level,mid);
    const staff=typeof store.staff==='function'?await store.staff(staffMap):[];
    return json(res,200,{latest,tag:handle().slice(0,6),role,staff});
   }
   if(b.action==='sync')return json(res,200,{gm,receipts:await store.list(user)});
   if(b.action==='claim'){
    const code=typeof b.code==='string'?b.code.trim().toUpperCase():'';
    if(!CODE.test(code))return json(res,400,{error:'Invalid gift code'});
    const campaign=await store.getCampaign(code);if(!campaign)return json(res,404,{error:'Gift code expired or unavailable'});
    const r=receipt(campaign.sku,campaign.id);if(!r)return json(res,400,{error:'Invalid gift'});
    const claimed=await store.claim(user,code,campaign,r);if(!claimed)return json(res,409,{error:'Gift expired, unavailable or intended for another player'});
    return json(res,200,{receipt:claimed});
   }
   if(!gm)return json(res,403,{error:'GM permission required'});
   if(b.action==='online'){
    const query=cleanName(b.query).toLowerCase();
    const offset=Number.isSafeInteger(b.offset)&&b.offset>=0?b.offset:0;
    return json(res,200,await store.online(handle(),query,offset));
   }
   if(b.action==='give'){
    if(typeof b.handle!=='string'||!REQUEST.test(b.handle)||b.handle===handle()||typeof b.requestId!=='string'||!REQUEST.test(b.requestId)||!b.name||cleanName(b.name)!==b.name)
     return json(res,400,{error:'Select a player again'});
    const id=crypto.createHash('sha256').update('direct:'+user+':'+b.requestId).digest('hex').slice(0,32);
    const r=receipt(b.sku,id);
    if(!r)return json(res,400,{error:'Unknown item'});
    r.direct=true;
    const gift=await store.give(user,b.handle,b.name,r);
    if(!gift)return json(res,409,{error:'Selection expired or changed. Refresh the player list.'});
    return json(res,200,{gift});
   }
   if(b.action==='self'){
    if(typeof b.requestId!=='string'||!REQUEST.test(b.requestId))return json(res,400,{error:'Invalid grant request'});
    const r=receipt(b.sku,b.requestId);if(!r)return json(res,400,{error:'Unknown item'});
    return json(res,200,{receipt:await store.self(user,r)});
   }
   if(b.action==='create'){
    const campaign=createCampaign(b,clock());if(!campaign)return json(res,400,{error:'Invalid item, count, duration or recipient'});
    // 12 hex characters = 48 bits; code attempts are authenticated and rate limited.
    for(let i=0;i<3;i++){const code=crypto.randomBytes(6).toString('hex').toUpperCase();if(await store.createCampaign(code,campaign))return json(res,200,{code,sku:campaign.sku,limit:campaign.limit,expiresAt:campaign.expiresAt})}
    return json(res,503,{error:'Could not create gift code'});
   }
   return json(res,400,{error:'Unsupported action'});
  }catch(e){console.error('BlockCraft event operation failed',e?.name||'Error');return json(res,503,{error:'Event service temporarily unavailable'})}
 }
}
module.exports=makeHandler();module.exports.makeHandler=makeHandler;
