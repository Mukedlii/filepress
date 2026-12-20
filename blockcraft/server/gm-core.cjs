'use strict';
const crypto=require('node:crypto');
const L=require('../logic.js');
const CODE=/^[A-Z0-9]{12}$/;
const UID=/^[1-9][0-9]{0,15}$/;
const REQUEST=/^[a-f0-9]{32}$/;
function equal(a,b){return typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b))}
function verifyTelegram(data,token,now=Date.now()){
 if(typeof data!=='string'||data.length>12000||!token)return null;
 try{
  const p=new URLSearchParams(data),keys=[...p.keys()];if(keys.length!==new Set(keys).size)return null;
  const hash=p.get('hash');if(!/^[a-f0-9]{64}$/.test(hash||''))return null;p.delete('hash');
  const check=[...p].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
  const secret=crypto.createHmac('sha256','WebAppData').update(token).digest();
  if(!equal(hash,crypto.createHmac('sha256',secret).update(check).digest('hex')))return null;
  const date=Number(p.get('auth_date')),id=JSON.parse(p.get('user')).id;
  return Number.isSafeInteger(date)&&now/1000-date<=3600&&date-now/1000<=60&&Number.isSafeInteger(id)&&UID.test(String(id))?String(id):null;
 }catch{return null}
}
function receipt(sku,id,randomInt=crypto.randomInt){
 if(!REQUEST.test(id)||!L.EVENT_ITEMS.some(item=>item.id===sku))return null;
 const r={id,sku};
 if(sku==='event_lucky'){
  const n=randomInt(10000);let sum=0;
  const tier=L.RARITIES.find(o=>{sum+=o.chance*100;return n<sum;});
  if(!tier)throw Error('Invalid random draw');
  const pool=L.OUTFITS.filter(o=>o.rarity===tier.id);
  r.reward=pool[randomInt(pool.length)].id;
 }
 return r;
}
function createCampaign({sku,limit,days,recipient},now=Date.now()){
 if(!L.EVENT_ITEMS.some(o=>o.id===sku)||!Number.isSafeInteger(limit)||limit<1||limit>1000||!Number.isSafeInteger(days)||days<1||days>30)return null;
 if(recipient!==undefined&&recipient!==''&&(!UID.test(String(recipient))||limit!==1))return null;
 return {id:crypto.randomBytes(16).toString('hex'),sku,limit,remaining:limit,expiresAt:now+days*86400000,...(recipient?{recipient:String(recipient)}:{})};
}
module.exports={CODE,UID,REQUEST,verifyTelegram,receipt,createCampaign};
