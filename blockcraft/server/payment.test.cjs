'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {test}=require('node:test');
const {CATALOG,verifyInitData,createOrder,handleUpdate}=require('./payment-core.cjs');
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
 const orders=new Map(),paid=new Map(), calls=[],support=[];
 const conf={configured:true,enabled:true,token:TOKEN,secret:SECRET,miniAppUrl:'https://blockcraft.example',support:12345};
 const store={
  async rate(){return true},
  async owns(u,sku){return [...paid.values()].some(r=>r.user===u&&r.sku===sku&&r.status==='paid'&&CATALOG[sku].permanent)},
  async putOrder(o){orders.set(o.id,o);return true},
  async getOrder(id){return orders.get(id)},
  async cancel(u,id){const o=orders.get(id);if(!o||o.user!==u)return 'expired';if(!['pending','cancelled'].includes(o.state))return 'approved';o.state='cancelled';return 'cancelled'},
  async approve(f,qid){const o=orders.get(f.id);if(!o||o.user!==f.user||o.stars!==f.stars)return 'invalid_order';
    if(o.state==='approved'&&o.checkout===qid)return 'ok';
    if(o.state!=='pending')return 'unavailable';if(CATALOG[o.sku].permanent&&await this.owns(f.user,o.sku))return 'owned';
    o.state='approved';o.checkout=qid;return 'ok'},
  async record(f,charge){if(paid.has(charge))return 'already_recorded';const o=orders.get(f.id);if(!o||o.user!==f.user||o.stars!==f.stars||!['approved','paid'].includes(o.state))return 'invalid_order';
    const dup=o.state==='paid'||(CATALOG[o.sku].permanent&&await this.owns(f.user,o.sku));
    paid.set(charge,{orderId:o.id,sku:o.sku,user:o.user,stars:o.stars,status:dup?'duplicate':'paid'});
    if(!dup)o.state='paid';return dup?'duplicate_order':'paid'},
  async refund(f,charge){const r=paid.get(charge);if(!r||r.user!==f.user||r.orderId!==f.id||r.stars!==f.stars)return 'invalid_refund';r.status='refunded';orders.get(f.id).state='refunded';return 'refunded'},
  async list(u){return [...paid.values()].filter(r=>r.user===u).map(({user,...r})=>r)}
 };
 async function bot(token,method,payload){
  assert.equal(token,TOKEN);calls.push({method,payload});
  if(method==='getWebhookInfo')return {url:opts.badWebhook?'https://other.example':'https://blockcraft.example/api/payments?webhook=1'};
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
