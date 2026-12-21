'use strict';
const {CATALOG,ID,safeEqual,verifyInitData,createOrder,handleUpdate}=require('../server/payment-core.cjs');
const {createStore,restCommand}=require('../server/payment-store.cjs');
const ENV=process.env;
function config() {
  const token=ENV.BLOCKCRAFT_BOT_TOKEN,secret=ENV.BLOCKCRAFT_WEBHOOK_SECRET;
  const dbUrl=ENV.BLOCKCRAFT_REDIS_URL,dbToken=ENV.BLOCKCRAFT_REDIS_TOKEN;
  const support=ENV.BLOCKCRAFT_SUPPORT_CHAT_ID;
  const miniAppUrl=ENV.BLOCKCRAFT_MINI_APP_URL;
  const configured=Boolean(token&&secret&&dbUrl&&dbToken&&support&&miniAppUrl);
  const enabled=configured&&ENV.BLOCKCRAFT_PAYMENTS_ENABLED==='1';
  // Never enable paid random goods without independent jurisdiction/age review.
  const randomEnabled=enabled&&ENV.BLOCKCRAFT_PAID_RANDOM_ENABLED==='1';
  const randomAdults=new Set((ENV.BLOCKCRAFT_VERIFIED_ADULT_IDS||'').split(',').map(x=>x.trim()).filter(x=>/^[1-9][0-9]{0,15}$/.test(x)));
  const setupEnabled=ENV.BLOCKCRAFT_WEBHOOK_SETUP_ENABLED==='1'&&!enabled;
  const gmIds=new Set(String(ENV.BLOCKCRAFT_GM_IDS||'').split(',').map(x=>x.trim()).filter(x=>/^[1-9][0-9]{0,15}$/.test(x)));
  return {token,secret,dbUrl,dbToken,support,miniAppUrl,configured,enabled,randomEnabled,randomAdults,setupEnabled,gmIds};
}
const json=(res,status,data)=>{res.status(status).setHeader('Cache-Control','no-store');return res.json(data)};
async function telegram(token,method,payload) {
  const r=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(4500)});
  if(!r.ok)throw new Error('Telegram HTTP '+r.status);
  const j=await r.json();if(!j.ok)throw new Error('Telegram API request failed');return j.result;
}
function makeHandler({getConfig=config,makeStore=c=>createStore(restCommand(c.dbUrl,c.dbToken)),callTelegram=telegram,clock=Date.now}={}) {
  return async function handler(req,res) {
    const c=getConfig();
    const eligibleRandom=user=>c.randomEnabled===true&&c.randomAdults?.has(user)===true;
    if(req.method==='GET') return json(res,200,{enabled:c.enabled,configured:c.configured,currency:'XTR'});
    if(req.method!=='POST') return json(res,405,{error:'Use POST'});
    if(!c.configured) return json(res,503,{error:'Payments are being configured'});
    let body;
    try {
      body=typeof req.body==='string'?JSON.parse(req.body):req.body;
      if(!body||typeof body!=='object'||Array.isArray(body)||JSON.stringify(body).length>65536)return json(res,400,{error:'Invalid body'});
    } catch {return json(res,400,{error:'Invalid JSON'})}
    const isWebhook=req.query?.webhook==='1';
    if(isWebhook&&!safeEqual(req.headers['x-telegram-bot-api-secret-token'],c.secret))return json(res,403,{error:'Forbidden'});
    try {
      const store=makeStore(c), bot=(method,payload)=>callTelegram(c.token,method,payload);
      if(isWebhook) {
        const notifySupport=async(message,user)=>{
          // Never include tokens, initData, or card information; only receipt/support reference.
          await bot('sendMessage',{chat_id:c.support,text:'BlockCraft payment support\nUser: '+String(user).slice(0,32)+'\n'+String(message).slice(0,1500)});
        };
        await handleUpdate(body,{store,telegram:bot,enabled:c.enabled,notifySupport,eligibleRandom,miniAppUrl:c.miniAppUrl});
        return json(res,200,{ok:true});
      }
      const user=verifyInitData(body.initData,c.token,clock());
      if(!user)return json(res,401,{error:'Open BlockCraft again inside Telegram to refresh your session'});
      if(body.action==='setup_status'||body.action==='setup_webhook'){
        if(!c.setupEnabled||c.enabled||!c.gmIds?.has(user))return json(res,403,{error:'Payment setup is not available'});
        if(!await store.rate(user))return json(res,429,{error:'Try again in a minute'});
        const me=await bot('getMe',{});
        if(me?.username?.toLowerCase()!=='blockcraftgame_bot')return json(res,409,{error:'Bot token does not match @BlockCraftGame_bot'});
        const expected=new URL('/api/payments?webhook=1',c.miniAppUrl).href;
        const current=await bot('getWebhookInfo',{});
        if(typeof current?.url!=='string')return json(res,503,{error:'Could not check the current bot webhook'});
        const status=current.url===expected?'connected':current.url?'other_handler':'not_connected';
        if(body.action==='setup_status')return json(res,200,{botVerified:true,webhook:status});
        if(status==='other_handler')return json(res,409,{error:'Another webhook is active. It was not changed.'});
        if(body.confirmNoOtherHandler!==true)return json(res,400,{error:'Confirm no other polling process or handler is active'});
        await bot('sendMessage',{chat_id:c.support,text:'BlockCraft payment support setup: support delivery check. No Stars charged.'});
        // Read again before installing. Never drop queued updates or replace a different webhook.
        const fresh=await bot('getWebhookInfo',{});
        if(typeof fresh?.url!=='string'||(fresh.url&&fresh.url!==expected))return json(res,409,{error:'The bot handler changed. No webhook was replaced.'});
        if(await bot('setWebhook',{url:expected,secret_token:c.secret,allowed_updates:['message','pre_checkout_query'],drop_pending_updates:false})!==true)
          return json(res,503,{error:'Telegram did not accept the webhook'});
        const verified=await bot('getWebhookInfo',{});
        if(verified?.url!==expected)return json(res,503,{error:'Webhook verification failed'});
        return json(res,200,{botVerified:true,webhook:'connected',supportVerified:true});
      }
      if(body.action==='sync'){
        const receipts=await store.list(user);
        let pending=null;
        if(ID.test(body.orderId||'')){
          const order=await store.getOrder(body.orderId);
          if(order&&order.user===user) pending={id:order.id,state:order.state};
          else pending={id:body.orderId,state:'expired'};
        }
        return json(res,200,{enabled:c.enabled,randomEnabled:eligibleRandom(user)&&await store.randomAvailable(user),receipts,pending});
      }
      if(body.action==='cancel'){
        if(!ID.test(body.orderId||''))return json(res,400,{error:'Invalid order'});
        const result=await store.cancel(user,body.orderId);
        if(result!=='cancelled'&&result!=='expired')return json(res,409,{error:'Payment already approved. Please check Telegram payment history or /paysupport.'});
        return json(res,200,{cancelled:true});
      }
      if(body.action!=='invoice')return json(res,400,{error:'Unsupported action'});
      if(!c.enabled)return json(res,503,{error:'Stars checkout is temporarily unavailable'});
      if(typeof body.sku!=='string'||!Object.hasOwn(CATALOG,body.sku))return json(res,400,{error:'Unknown product'});
      const item=CATALOG[body.sku];
      if(item.random&&(!eligibleRandom(user)||!await store.randomAvailable(user)))return json(res,403,{error:'Lucky chest is unavailable; free chests remain available.'});
      if(!await store.rate(user))return json(res,429,{error:'Too many invoice requests; please wait a minute'});
      // Never create a live invoice if the configured bot is delivering updates elsewhere.
      const webhook=await bot('getWebhookInfo',{});
      const expectedWebhook=new URL('/api/payments?webhook=1',c.miniAppUrl).href;
      if(webhook?.url!==expectedWebhook)return json(res,503,{error:'Payment webhook is not yet connected'});
      if(item.permanent&&await store.owns(user,item.id))return json(res,409,{error:'Already owned — restore purchases'});
      const order=createOrder(user,item.id,clock());
      if(!await store.putOrder(order))return json(res,503,{error:'Could not create order'});
      const link=await bot('createInvoiceLink',{title:item.name,description:item.desc,payload:order.id,provider_token:'',currency:'XTR',prices:[{label:item.name,amount:item.stars}]});
      if(typeof link!=='string'||!link.startsWith('https://t.me/'))throw Error('Invalid invoice link');
      return json(res,200,{invoice:link,orderId:order.id,stars:item.stars});
    } catch(e) {
      // Do not log request data, Telegram tokens, or remote response bodies.
      console.error('BlockCraft payment operation failed',e?.name||'Error');
      return json(res,503,{error:'Payment service temporarily unavailable. Please try restore purchases later.'});
    }
  };
}
module.exports=makeHandler();
module.exports.makeHandler=makeHandler;
