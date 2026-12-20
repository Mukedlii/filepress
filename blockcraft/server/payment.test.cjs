'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {test}=require('node:test');
const {CATALOG,verifyInitData,createOrder,handleUpdate,drawPaidOutfit}=require('./payment-core.cjs');
const {makeHandler}=require('../api/payments.js');
const L=require('../logic.js');
const TOKEN='test-only-token',SECRET='test-only-secret',NOW=1730000000000,USER='12345';
const invoiceUrl='https://t.me/$test_invoice';
const orderId='bc1_'+'a'.repeat(32);
function init(user=Number(USER),date=NOW/1000){
 const data=new URLSearchParams({auth_date:String(date),query_id:'test',user:JSON.stringify({id:user,first_name:'Test'})});
 const check=[...data].sort(([a],[b])=>a<b?-1:1).map(([k,v])=>k+'='+v).join('\n');
 const key=crypto.createHmac('sha256','WebAppData').update(TOKEN).digest();
 data.set('hash',crypto.createHmac('sha256',key).update(check).digest('hex'));
 return data.toString();
}
test('signed Telegram identity: validate HMAC, tampering, duplicate keys and freshness',()=>{
 assert.equal(verifyInitData(init(),TOKEN,NOW),USER);
 assert.equal(verifyInitData(init(),TOKEN+'bad',NOW),null);
 assert.equal(verifyInitData(init().replace('12345','12346'),TOKEN,NOW),null);
 assert.equal(verifyInitData(init()+'&auth_date='+NOW/1000,TOKEN,NOW),null);
 assert.equal(verifyInitData(init(12345,NOW/1000-3601),TOKEN,NOW),null);
 assert.equal(verifyInitData(init(12345,NOW/1000+61),TOKEN,NOW),null);
});
test('catalog binds prices on server; invalid products cannot create invoices',()=>{
 assert.equal(CATALOG.diamond_tool.stars,150);
 assert.equal(createOrder(USER,'diamond_tool',NOW,orderId).stars,150);
 assert.equal(createOrder(USER,'toString',NOW,orderId),null);
 assert.equal(createOrder('invalid','diamond_tool'),null);
});
function mockService(opts={}){
 const orders=new Map(),paid=new Map(), calls=[],support=[],randomLimits=new Set();
 let currentWebhook=opts.initialWebhook??(opts.badWebhook?'https://other.example':'https://blockcraft.example/api/payments?webhook=1');
 const conf={configured:true,enabled:true,token:TOKEN,secret:SECRET,miniAppUrl:'https://blockcraft.example',support:12345};
 const store={
  async rate(){return true},
  async randomAvailable(user){return !randomLimits.has(user)},
  async owns(u,sku){return [...paid.values()].some(r=>r.user===u&&r.sku===sku&&r.status==='paid'&&CATALOG[sku].permanent)},
  async putOrder(o){orders.set(o.id,o);return true},
  async getOrder(id){return orders.get(id)},
  async cancel(u,id){const o=orders.get(id);if(!o||o.user!==u)return 'expired';if(!['pending','cancelled'].includes(o.state))return 'approved';o.state='cancelled';return 'cancelled'},
  async approve(f,qid){const o=orders.get(f.id);if(!o||o.user!==f.user||o.stars!==f.stars)return 'invalid_order';
    if(o.state==='approved'&&o.checkout===qid)return 'ok';
    if(o.state!=='pending')return 'unavailable';if(o.random){if(randomLimits.has(f.user))return 'random_limit';randomLimits.add(f.user);}if(CATALOG[o.sku].permanent&&await this.owns(f.user,o.sku))return 'owned';
    o.state='approved';o.checkout=qid;return 'ok'},
  async record(f,charge,reward){if(paid.has(charge))return 'already_recorded';const o=orders.get(f.id);if(!o||o.user!==f.user||o.stars!==f.stars||!['approved','paid'].includes(o.state))return 'invalid_order';
    const dup=o.state==='paid'||(CATALOG[o.sku].permanent&&await this.owns(f.user,o.sku));
    paid.set(charge,{orderId:o.id,sku:o.sku,user:o.user,stars:o.stars,status:dup?'duplicate':'paid',...(reward?{reward}:{})});
    if(!dup)o.state='paid';return dup?'duplicate_order':'paid'},
  async refund(f,charge){const r=paid.get(charge);if(!r||r.user!==f.user||r.orderId!==f.id||r.stars!==f.stars)return 'invalid_refund';r.status='refunded';orders.get(f.id).state='refunded';return 'refunded'},
  async list(u){return [...paid.values()].filter(r=>r.user===u).map(({user,...r})=>r)}
 };
 async function bot(token,method,payload){
  assert.equal(token,TOKEN);calls.push({method,payload});
  if(method==='getMe')return {username:opts.botUsername||'BlockCraftGame_bot'};
  if(method==='getWebhookInfo')return {url:currentWebhook};
  if(method==='setWebhook'){currentWebhook=payload.url;return true;}
  if(method==='createInvoiceLink')return invoiceUrl;
  if(method==='sendMessage')support.push(payload);
  return true;
 }
 const handler=makeHandler({getConfig:()=>({...conf,...opts.config}),makeStore:()=>store,callTelegram:bot,clock:()=>NOW});
 const request=async(body,webhook=false,secret=SECRET)=>{
  let result;const res={status(n){this.code=n;return this},setHeader(){},json(v){result={status:this.code,data:v};return result}};
  await handler({method:'POST',body,query:webhook?{webhook:'1'}:{},headers:{'x-telegram-bot-api-secret-token':secret}},res);return result;
 };
 return {orders,paid,calls,store,support,request};
}
test('HTTP flow: real invoice intent, precheckout authentication, receipt, sync, replay, refund',async()=>{
 const app=mockService(),req=app.request;
 let response=await req({action:'invoice',sku:'diamond_tool',stars:1,initData:init()});
 assert.equal(response.status,200);assert.equal(response.data.stars,150);assert.equal(response.data.invoice,invoiceUrl);
 const id=response.data.orderId;
 const invoice=app.calls.find(x=>x.method==='createInvoiceLink').payload;
 assert.deepEqual(invoice.prices,[{label:'Diamond Pickaxe',amount:150}]);
 assert.equal(invoice.currency,'XTR');assert.equal(invoice.payload,id);
 const pre=(amount=150,user=12345)=>({pre_checkout_query:{id:'query',from:{id:user},total_amount:amount,currency:'XTR',invoice_payload:id}});
 assert.equal((await req(pre(),true,'invalid')).status,403);
 await req(pre(1),true);
 assert.equal(app.calls.at(-1).payload.ok,false);
 await req(pre(150,54321),true);
 assert.equal(app.calls.at(-1).payload.ok,false);
 await req(pre(),true);
 assert.equal(app.calls.at(-1).payload.ok,true);
 assert.equal((await req({action:'sync',initData:init()})).data.receipts.length,0);
 const receipt={invoice_payload:id,total_amount:150,currency:'XTR',telegram_payment_charge_id:'test-charge'};
 await req({message:{from:{id:12345},successful_payment:receipt}},true);
 await req({message:{from:{id:12345},successful_payment:receipt}},true);
 let sync=(await req({action:'sync',initData:init()})).data;
 assert.equal(sync.receipts.length,1);assert.equal(sync.receipts[0].status,'paid');
 assert.equal((await req({action:'sync',initData:init(54321)})).data.receipts.length,0);
 assert.equal((await req({action:'invoice',sku:'diamond_tool',initData:init()})).status,409);
 const s=L.defaultState();
 assert.equal(L.applyReceipt(s,sync.receipts[0]),true);
 assert.equal(L.applyReceipt(s,sync.receipts[0]),false);assert.equal(s.tool,'diamond');
 await req({message:{from:{id:12345},chat:{id:12345},refunded_payment:receipt}},true);
 sync=(await req({action:'sync',initData:init()})).data;
 assert.equal(sync.receipts[0].status,'refunded');
 assert.equal(L.applyReceipt(s,sync.receipts[0]),true);assert.equal(s.tool,'hand');assert.equal(s.owned.diamond_tool,undefined);
 assert.equal(L.applyReceipt(s,sync.receipts[0]),false);
});
test('disabled/unconfigured checkout, wrong webhook, expired identity and cancellation fail closed',async()=>{
 let app=mockService({badWebhook:true});
 assert.equal((await app.request({action:'invoice',sku:'coin_chest',initData:init()})).status,503);
 assert.equal(app.calls.some(x=>x.method==='createInvoiceLink'),false);
 app=mockService({config:{enabled:false}});
 assert.equal((await app.request({action:'invoice',sku:'coin_chest',initData:init()})).status,503);
 app=mockService();
 assert.equal((await app.request({action:'invoice',sku:'coin_chest',initData:'fake'})).status,401);
 let created=await app.request({action:'invoice',sku:'coin_chest',initData:init()});
 const id=created.data.orderId;
 assert.equal((await app.request({action:'cancel',orderId:id,initData:init()})).status,200);
 await app.request({pre_checkout_query:{id:'q',from:{id:12345},total_amount:25,currency:'XTR',invoice_payload:id}},true);
 assert.equal(app.calls.at(-1).payload.ok,false);
});
test('receipt grants consumables exactly once per saved state, preserves legacy and crafted equipment',()=>{
 const s=L.defaultState();
 let r={orderId,sku:'coin_chest',stars:25,status:'paid'};
 assert.equal(L.applyReceipt(s,r),true);assert.equal(s.coins,500);assert.equal(L.applyReceipt(s,r),false);assert.equal(s.coins,500);
 assert.equal(L.applyReceipt(s,{...r,orderId:'bc1_'+'b'.repeat(32),stars:1}),false);
 const p={orderId:'bc1_'+'b'.repeat(32),sku:'diamond_tool',stars:150,status:'paid'};
 s.tool='diamond';s.craftedTools.diamond=true;
 L.applyReceipt(s,p);L.applyReceipt(s,{...p,status:'refunded'});assert.equal(s.tool,'diamond');
});
test('support action sends request and acknowledgement',async()=>{
 const app=mockService();await app.request({message:{from:{id:12345},chat:{id:12345,type:'private'},text:'/paysupport My receipt is pending'}},true);
 assert.equal(app.support.length,2);
});

test('discounted random chest is gated to explicitly verified adults and one approval per week',async()=>{
 const off=mockService();assert.equal((await off.request({action:'invoice',sku:'outfit_lucky_chest',initData:init()})).status,403);
 assert.equal(CATALOG.outfit_lucky_chest.stars,20);assert.equal(CATALOG.outfit_lucky_chest.permanent,false);
 const app=mockService({config:{randomEnabled:true,randomAdults:new Set([USER])}});
 assert.equal((await app.request({action:'invoice',sku:'outfit_lucky_chest',initData:init(54321)})).status,403);
 const first=await app.request({action:'invoice',sku:'outfit_lucky_chest',initData:init(),stars:1});
 assert.equal(first.status,200);assert.equal(first.data.stars,20);
 const pre={pre_checkout_query:{id:'query',from:{id:12345},total_amount:20,currency:'XTR',invoice_payload:first.data.orderId}};
 await app.request(pre,true);assert.equal(app.calls.at(-1).payload.ok,true);
 assert.equal((await app.request({action:'invoice',sku:'outfit_lucky_chest',initData:init()})).status,403);
 const receipt={invoice_payload:first.data.orderId,total_amount:20,currency:'XTR',telegram_payment_charge_id:'lucky-payment'};
 await app.request({message:{from:{id:12345},successful_payment:receipt}},true);
 const r=(await app.request({action:'sync',initData:init()})).data.receipts[0];
 assert.ok(L.outfitById(r.reward));const state=L.defaultState();assert.ok(L.applyReceipt(state,r));assert.equal(L.applyReceipt(state,r),false);assert.ok(L.ownsOutfit(state,r.reward));
 await app.request({message:{from:{id:12345},successful_payment:receipt}},true);
 const again=(await app.request({action:'sync',initData:init()})).data.receipts[0];assert.equal(again.reward,r.reward);
 await app.request({message:{from:{id:12345},chat:{id:12345},refunded_payment:receipt}},true);
 const refunded=(await app.request({action:'sync',initData:init()})).data.receipts[0];assert.ok(L.applyReceipt(state,refunded));assert.equal(L.ownsOutfit(state,r.reward),false);
});
test('cryptographic paid draw tier boundaries agree with displayed odds',()=>{
 for(const [number,expected] of [[0,'common'],[6199,'common'],[6200,'rare'],[9199,'rare'],[9200,'epic'],[9899,'epic'],[9900,'legendary'],[9999,'legendary']]){
   const result=drawPaidOutfit(max=>max===10000?number:0);assert.equal(L.outfitById(result).rarity,expected);
 }
});

test('webhook setup is restricted to GM, opt-in and disabled checkout',async()=>{
 const config={enabled:false,setupEnabled:true,gmIds:new Set([USER])};
 const app=mockService({config,initialWebhook:''});
 const request=(action,extra={})=>app.request({action,initData:init(),...extra});
 assert.equal((await request('setup_status',{initData:init(54321)})).status,403);
 assert.equal((await request('setup_status')).data.webhook,'not_connected');
 assert.equal((await request('setup_webhook')).status,400);
 assert.equal(app.calls.some(x=>x.method==='setWebhook'),false);
 const result=await request('setup_webhook',{confirmNoOtherHandler:true});
 assert.equal(result.status,200);assert.equal(result.data.supportVerified,true);
 const installed=app.calls.find(x=>x.method==='setWebhook').payload;
 assert.equal(installed.secret_token,SECRET);assert.equal(installed.drop_pending_updates,false);
 assert.equal((await request('setup_status')).data.webhook,'connected');
 assert.equal((await app.request({action:'invoice',sku:'diamond_tool',initData:init()})).status,503);
 for(const other of [mockService({config,initialWebhook:'https://existing.example/hook'}),mockService({config,botUsername:'Wrong_bot'})]){
  assert.equal((await other.request({action:'setup_webhook',initData:init(),confirmNoOtherHandler:true})).status,409);
  assert.equal(other.calls.some(x=>x.method==='setWebhook'),false);
 }
 const disabled=mockService({config:{...config,setupEnabled:false}});
 assert.equal((await disabled.request({action:'setup_status',initData:init()})).status,403);
 const live=mockService({config:{...config,enabled:true}});
 assert.equal((await live.request({action:'setup_webhook',initData:init(),confirmNoOtherHandler:true})).status,403);
});
