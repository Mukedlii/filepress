'use strict';
const crypto = require('node:crypto');
const { SHOP, OUTFITS, RARITIES, LUCKY_OFFER } = require('../logic.js');
const CATALOG = Object.freeze(Object.fromEntries(SHOP.map(({id,name,desc,stars,grant}) => [id, Object.freeze({id,name,desc,stars,permanent:!grant.blocks&&!grant.coins&&!grant.randomOutfit,random:!!grant.randomOutfit})])));
const ID = /^bc1_[0-9a-f]{32}$/;
const USER = /^[1-9][0-9]{0,15}$/;
const cleanUser = id => Number.isSafeInteger(id) && USER.test(String(id)) ? String(id) : null;
const safeEqual = (a,b) => typeof a==='string' && typeof b==='string' &&
  Buffer.byteLength(a)===Buffer.byteLength(b) && crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
function verifyInitData(data, token, now=Date.now()) {
  if(typeof data!=='string'||data.length>12000||!token) return null;
  try {
    const p=new URLSearchParams(data), keys=[...p.keys()];
    if(new Set(keys).size!==keys.length) return null;
    const hash=p.get('hash');
    if(!/^[a-f0-9]{64}$/.test(hash||'')) return null;
    p.delete('hash');
    const check=[...p.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
    const key=crypto.createHmac('sha256','WebAppData').update(token).digest();
    const expected=crypto.createHmac('sha256',key).update(check).digest('hex');
    if(!safeEqual(hash,expected)) return null;
    const date=Number(p.get('auth_date'));
    // Session expires; reopening Telegram provides fresh signed init data.
    if(!Number.isSafeInteger(date)||now/1000-date>3600||date-now/1000>60) return null;
    return cleanUser(JSON.parse(p.get('user')).id);
  } catch { return null; }
}
const createOrder = (user,sku, now=Date.now(),id='bc1_'+crypto.randomBytes(16).toString('hex')) => {
  const item=CATALOG[sku];
  if(!Object.hasOwn(CATALOG,sku)||!item||!USER.test(user)||!ID.test(id)) return null;
  return {id,user,sku,stars:item.stars,permanent:item.permanent,random:item.random,state:'pending',createdAt:now};
};
function paymentFields(value,user) {
  if(!value||!ID.test(value.invoice_payload||'')||value.currency!=='XTR'||!Number.isSafeInteger(value.total_amount)||value.total_amount<=0||!user) return null;
  return {id:value.invoice_payload,user,stars:value.total_amount};
}
function drawPaidOutfit(randomInt=crypto.randomInt){
  const n=randomInt(10000);let sum=0;
  const tier=RARITIES.find(t=>{sum+=t.chance*100;return n<sum;});
  if(!tier)throw Error('Invalid random draw');
  const pool=OUTFITS.filter(o=>o.rarity===tier.id);
  return pool[randomInt(pool.length)].id;
}
async function handleUpdate(update,deps) {
  const {store,telegram,enabled,notifySupport}=deps;
  const q=update?.pre_checkout_query;
  if(q) {
    // Ignore unknown legacy payloads rather than approving an untracked payment.
    const fields=paymentFields(q,cleanUser(q.from?.id));
    let ok=false;
    if(enabled&&fields&&typeof q.id==='string'&&q.id.length<=256) {
      try { const o=await store.getOrder(fields.id);if(o&&(!o.random||deps.eligibleRandom?.(fields.user)))ok=(await store.approve(fields,q.id))==='ok'; } catch { /* fail closed */ }
    }
    await telegram('answerPreCheckoutQuery', {pre_checkout_query_id:q.id,ok,...(!ok?{error_message:'Order unavailable or already paid. Re-open BlockCraft and try again.'}:{})});
    return 'pre_checkout';
  }
  const msg=update?.message;
  const p=msg?.successful_payment;
  if(p) {
    const fields=paymentFields(p,cleanUser(msg.from?.id));
    if(!fields||typeof p.telegram_payment_charge_id!=='string'||p.telegram_payment_charge_id.length>512||!p.telegram_payment_charge_id) {
      await notifySupport('Unrecognized payment receipt; manual review required.',msg.from?.id);
      return 'unknown';
    }
    const order=await store.getOrder(fields.id);
    const result=await store.record(fields,p.telegram_payment_charge_id,order?.random?drawPaidOutfit():undefined);
    if(result==='duplicate_order'||result==='invalid_order') await notifySupport('Payment requires manual review/refund: '+fields.id, msg.from?.id);
    return result;
  }
  // Bot API service message for a refunded Stars payment.
  const refund=msg?.refunded_payment;
  if(refund) {
    const user=cleanUser(msg.chat?.id)||cleanUser(msg.from?.id);
    const fields=paymentFields(refund,user);
    if(!fields||typeof refund.telegram_payment_charge_id!=='string'||!refund.telegram_payment_charge_id||refund.telegram_payment_charge_id.length>512){
      await notifySupport('Unrecognized refund receipt; manual review required.', user||'unknown');
      return 'unknown_refund';
    }
    const result=await store.refund(fields,refund.telegram_payment_charge_id);
    if(result==='invalid_refund') await notifySupport('Refund requires reconciliation: '+fields.id,user);
    return result;
  }
  if(msg?.chat?.type==='private'&&typeof msg.text==='string') {
    if(/^\/paysupport(?:@\w+)?(?:\s|$)/i.test(msg.text)){
      const message=msg.text.replace(/^\/paysupport(?:@\w+)?\s*/i,'').trim().slice(0,1000);
      if(message) {
        await notifySupport('Payment support request: '+message, msg.from?.id);
        await telegram('sendMessage',{chat_id:msg.chat.id,text:'Payment support request received. Keep your Telegram invoice receipt; never share passwords or bot tokens.'});
      } else {
        await telegram('sendMessage',{chat_id:msg.chat.id,text:'Tell us about your payment using /paysupport followed by the issue and the receipt identifier. We will review the receipt and help you. Never share passwords or bot tokens.'});
      }
      return 'support';
    }
    if(/^\/start(?:@\w+)?(?:\s|$)/i.test(msg.text)) {
      const url=deps.miniAppUrl;
      await telegram('sendMessage',{chat_id:msg.chat.id,text:'Welcome to BlockCraft Frontier! Mine, build, explore, and discover rare gear. Payment support: /paysupport.',
        ...(url?{reply_markup:{inline_keyboard:[[{text:'Play BlockCraft',web_app:{url}}]]}}:{})});
      return 'start';
    }
  }
  return 'ignored';
}
module.exports={CATALOG,drawPaidOutfit,ID,USER,safeEqual,verifyInitData,createOrder,paymentFields,handleUpdate};
