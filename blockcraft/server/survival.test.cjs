'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),L=require('../logic.js'),api=require('../api/realms.js');
test('crafting catalog and new fixed goods',()=>{
 assert.equal(L.RECIPES.length,74); // fun7: +17 shaped-block recipes (slabs/stairs/door/fence/gate/ladder/chest/bed/sign)
 assert.equal(new Set(L.RECIPES.map(x=>x.id)).size,74);
 for(const recipe of L.RECIPES){
  const s=L.defaultState();s.inv={...recipe.needs};
  assert.ok(L.doCraft(s,recipe));
  for(const [id,n] of Object.entries(recipe.gives)){assert.ok(L.BLOCKS[id]||L.ITEMS[id]);assert.equal(s.inv[id],n)}
 }
 for(const sku of ['sky_wings','dusk_cape','vip_aura','pet_regal','skin_solstice','second_realm','cinder_pass','aurora_pick','skin_comet','glacier_set']){
 const s=L.defaultState(),r={sku,id:'a'.repeat(32)};
 assert.ok(L.applyEventReceipt(s,r));assert.equal(L.applyEventReceipt(s,r),false);
 }
});
test('realm rejects unsigned access and out-of-bounds blocks',async()=>{
 for(const v of [[31,12,42,7],[32,11,45,7],[33,12,43,16],[33,12,41,999],[33,12.5,42,3]])assert.equal(api.valid(v),false);
 assert.ok(api.valid([32,12,38,78]));
 const res={setHeader(){},status(n){this.n=n;return this},json(){}};
 await api({method:'POST',body:{action:'host'}},res);assert.equal(res.n,401);
});

test('team messages require authenticated Telegram data', async()=>{
 const res={setHeader(){},status(n){this.n=n;return this},json(){}};
 await api({method:'POST',body:{action:'chat',message:'test',code:'a'.repeat(20)}},res);
 assert.equal(res.n,401);
});
