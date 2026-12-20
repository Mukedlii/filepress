'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {test}=require('node:test');
const {verifyTelegram,receipt,createCampaign}=require('./gm-core.cjs');
const {makeHandler}=require('../api/events.js');
const L=require('../logic.js');
const NOW=1730000000000,TOKEN='test-bot',GM='12345';
function signed(user=12345,time=NOW/1000){
 const data=new URLSearchParams({auth_date:String(time),query_id:'test',user:JSON.stringify({id:user})});
 const hash=[...data].sort(([a],[b])=>a<b?-1:1).map(([k,v])=>k+'='+v).join('\n');
 data.set('hash',crypto.createHmac('sha256',crypto.createHmac('sha256','WebAppData').update(TOKEN).digest()).update(hash).digest('hex'));
 return data.toString();
}
function service(){
 const campaigns=new Map(),ledger=new Map();
 const list=u=>ledger.get(u)||new Map();
 const sessions=new Map();
 const store={
  async pulse(user,handle,name,level){sessions.set(handle,{user,name,level});return ''},
  async online(self){return {players:[...sessions].filter(([h])=>h!==self).map(([handle,{name,level}])=>({name,level,handle}))}},
  async give(gm,handle,name,r){
   const p=sessions.get(handle);if(!p||p.name!==name||gm===p.user)return null;
   await this.self(p.user,r);return {handle,name,sku:r.sku};
  },
  async rate(){return true},async list(u){return [...list(u).values()]},
  async createCampaign(code,c){if(campaigns.has(code))return false;campaigns.set(code,c);return true},
  async getCampaign(code){return campaigns.get(code)},
  async self(u,r){const l=list(u);if(!l.has(r.id))l.set(r.id,r);ledger.set(u,l);return l.get(r.id)},
  async claim(u,code,c,r){const l=list(u);if(c.recipient&&c.recipient!==u)return null;if(l.has(c.id))return l.get(c.id);if(!c.remaining||c.expiresAt<=NOW)return null;c.remaining--;return this.self(u,r)}
 };
 const handler=makeHandler({getConfig:()=>({token:TOKEN,gmIds:new Set([GM]),configured:true}),makeStore:()=>store,clock:()=>NOW});
 const req=async(body,user=12345)=>{let response;await handler({method:'POST',body:{initData:signed(user),...body}}, {status(n){this.code=n;return this},setHeader(){},json(v){response={status:this.code,data:v};return response}});return response};
 return {req,campaigns,ledger};
}
test('only signed telegram sessions with exact server-authorized GM ID may grant or create',async()=>{
 const app=service();assert.equal(verifyTelegram(signed(),TOKEN,NOW),GM);
 assert.equal(verifyTelegram(signed().replace('12345','54321'),TOKEN,NOW),null);
 assert.equal(verifyTelegram(signed(12345,NOW/1000-3601),TOKEN,NOW),null);
 assert.equal((await app.req({action:'sync'},12345)).data.gm,true);
 assert.equal((await app.req({action:'sync'},54321)).data.gm,false);
 assert.equal((await app.req({action:'self',sku:'event_starter',requestId:'a'.repeat(32)},54321)).status,403);
 assert.equal((await app.req({action:'create',sku:'event_lucky',limit:20,days:7},54321)).status,403);
 assert.equal((await app.req({action:'self',sku:'event_starter',requestId:'a'.repeat(32),initData:'fake'})).status,401);
 const r=(await app.req({action:'self',sku:'event_starter',requestId:'a'.repeat(32)})).data.receipt;
 const state=L.defaultState();assert.ok(L.applyEventReceipt(state,r));assert.equal(state.coins,150);
 assert.equal(L.applyEventReceipt(state,r),false);assert.equal(state.coins,150);
 assert.equal((await app.req({action:'self',sku:'event_lucky',requestId:'a'.repeat(32)})).data.receipt.sku,'event_starter');
 assert.equal((await app.req({action:'self',sku:'arbitrary',requestId:'b'.repeat(32)})).status,400);
});
test('free event limit, per-user receipt, repeat, expiry and private recipient',async()=>{
 const app=service(),r=await app.req({action:'create',sku:'event_lucky',limit:2,days:7});
 assert.equal(r.status,200);assert.equal(r.data.code.length,12);
 const code=r.data.code;
 const first=(await app.req({action:'claim',code},54321)).data.receipt;
 const retry=(await app.req({action:'claim',code},54321)).data.receipt;
 assert.deepEqual(first,retry);assert.ok(L.outfitById(first.reward));
 const state=L.defaultState();assert.ok(L.applyEventReceipt(state,first));assert.ok(L.ownsOutfit(state,first.reward));assert.equal(L.applyEventReceipt(state,retry),false);
 assert.equal((await app.req({action:'claim',code},23456)).status,200);
 assert.equal((await app.req({action:'claim',code},34567)).status,409);
 assert.equal((await app.req({action:'sync'},54321)).data.receipts.length,1);
 const privateCode=(await app.req({action:'create',sku:'diamond_tool',limit:1,days:1,recipient:'34567'})).data.code;
 assert.equal((await app.req({action:'claim',code:privateCode},54321)).status,409);
 assert.equal((await app.req({action:'claim',code:privateCode},34567)).status,200);
 const expired=(await app.req({action:'create',sku:'event_starter',limit:1,days:1})).data.code;
 app.campaigns.get(expired).expiresAt=NOW;assert.equal((await app.req({action:'claim',code:expired},34567)).status,409);
 assert.equal((await app.req({action:'create',sku:'event_starter',limit:1001,days:1})).status,400);
 assert.equal((await app.req({action:'create',sku:'event_starter',limit:2,days:1,recipient:'34567'})).status,400);
});
test('free lucky draw boundaries and campaign validation',()=>{
 for(const [x,rarity] of [[0,'common'],[6200,'rare'],[9200,'epic'],[9900,'legendary']]){
  const r=receipt('event_lucky','f'.repeat(32),max=>max===10000?x:0);
  assert.equal(L.outfitById(r.reward).rarity,rarity);
 }
 assert.equal(createCampaign({sku:'not-a-product',limit:1,days:7}),null);
 assert.equal(createCampaign({sku:'event_lucky',limit:1,days:31}),null);
});
test('live player list and direct grants are GM-only and target authenticated sessions',async()=>{
 const app=service(),requestId='b'.repeat(32);
 const player=await app.req({action:'pulse',name:'Anna',level:7,user:'12345'},54321);
 assert.equal(player.status,200);
 for(const action of ['online','give'])assert.equal((await app.req({action},54321)).status,403);
 assert.equal((await app.req({action:'pulse',initData:'bad'})).status,401);
 const roster=(await app.req({action:'online'})).data;
 assert.equal(roster.players.length,1);
 const selected=roster.players[0];
 assert.equal(selected.name,'Anna');assert.equal(selected.level,7);
 assert.equal(selected.handle.slice(0,6),player.data.tag);assert(!('user' in selected));
 const send={action:'give',name:'Anna',handle:selected.handle,recipient:'999',sku:'event_starter',requestId};
 assert.equal((await app.req({...send,sku:'unknown'})).status,400);
 assert.equal((await app.req({...send,handle:'54321'})).status,400);
 assert.equal((await app.req({...send,name:'Another'})).status,409);
 assert.equal((await app.req(send)).status,200);
 assert.equal((await app.req(send)).status,200);
 const receipts=(await app.req({action:'sync'},54321)).data.receipts;
 assert.equal(receipts.length,1);assert.equal(receipts[0].direct,true);
 assert.equal((await app.req({action:'sync'},999)).data.receipts.length,0);
 const state=L.defaultState();assert.ok(L.applyEventReceipt(state,receipts[0]));
 assert.equal(state.coins,150);
});
