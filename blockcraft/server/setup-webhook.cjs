'use strict';
// Run only after production env is configured, and the operator confirms the bot
// has no other long-polling process or webhook to preserve. No token is printed.
const required=['BLOCKCRAFT_BOT_TOKEN','BLOCKCRAFT_WEBHOOK_SECRET','BLOCKCRAFT_MINI_APP_URL','BLOCKCRAFT_SUPPORT_CHAT_ID'];
for(const name of required)if(!process.env[name])throw Error('Missing '+name);
const token=process.env.BLOCKCRAFT_BOT_TOKEN,secret=process.env.BLOCKCRAFT_WEBHOOK_SECRET;
const expectedBot='BlockCraftGame_bot';
const support=process.env.BLOCKCRAFT_SUPPORT_CHAT_ID;
async function api(method,body={}){
 const response=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 const result=await response.json();if(!response.ok||!result.ok)throw Error(method+' failed');
 return result.result;
}
(async()=>{
 const bot=await api('getMe');
 if(bot.username?.toLowerCase()!==expectedBot.toLowerCase())throw Error('Refusing to configure a different Telegram bot');
 const url=new URL('/api/payments?webhook=1',process.env.BLOCKCRAFT_MINI_APP_URL).href;
 const current=await api('getWebhookInfo');
 console.log('Bot:',bot.username,'Current webhook:',current.url||'(none)','Queued updates:',current.pending_update_count);
 if(current.url&&current.url!==url)throw Error('Existing webhook differs; integrate the current bot rather than replace it.');
 if(!process.argv.includes('--activate')) {
   console.log('Dry run. To install, verify no existing polling process, then run with --activate.');
   return;
 }
 if(!process.argv.includes('--confirmed-no-other-handler'))throw Error('Explicit confirmation required: no other bot handler is active.');
 // Validate support route before accepting real payments; send one operational confirmation.
 await api('sendMessage',{chat_id:support,text:'BlockCraft payment support setup: this is a configuration check, not a payment.'});
 await api('setWebhook',{url,secret_token:secret,allowed_updates:['message','pre_checkout_query'],drop_pending_updates:false});
 const check=await api('getWebhookInfo');if(check.url!==url)throw Error('Webhook verification failed');
 console.log('Verified webhook URL:',check.url);
})().catch(err=>{console.error(err.message);process.exitCode=1});
