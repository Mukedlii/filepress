const assert=require('node:assert/strict');
for(const folder of ['visual/blockcraft']){
  const L=require('./logic.js');
  assert.equal(L.RARITIES.reduce((a,r)=>a+r.chance,0),100);
  assert.equal(L.cleanName('  <Márk> 👾 !!  __ '),'Márk __');
  assert.equal(L.cleanName('abcdefghijklmnopqrstuvwxyz'),'abcdefghijklmnop');
  assert.equal(L.cleanAppearance('constructor'),'default');
  for(const [roll,tier] of [[0,'common'],[.6199,'common'],[.62,'rare'],[.9199,'rare'],[.92,'epic'],[.9899,'epic'],[.99,'legendary'],[.9999,'legendary']]){
    const s=L.defaultState();let calls=0;
    const r=L.rollOutfit(s,()=>calls++===0?roll:.1);
    assert.equal(r.rarity.id,tier);assert.ok(L.ownsOutfit(s,r.outfit.id));assert.equal(L.rollOutfit(s),null);
    s.stats.mined=99;assert.equal(L.rollOutfit(s),null);
    s.stats.mined=100;assert.ok(L.rollOutfit(s,()=>0));assert.equal(L.rollOutfit(s),null);
  }
  const s=L.defaultState();s.skin='sunforged';assert.equal(L.outfitBonus(s).mining,1);
  const a=L.rollOutfit(s,()=>.99);assert.equal(a.outfit.id,'astral_monarch');s.skin=a.outfit.id;
  assert.equal(L.outfitBonus(s).mining,1.15);assert.equal(L.outfitBonus(s).speed,1.1);
  s.stats.mined+=100;L.rollOutfit(s,()=>.99);s.stats.mined+=100;const coins=s.coins;
  assert.equal(L.rollOutfit(s,()=>.99).duplicate,true);assert.equal(s.coins,coins+50);
  assert.equal(L.WARDROBE_OFFERS.length,8);assert.ok(L.WARDROBE_OFFERS.every(o=>o.grant.skin&&o.desc.includes('no random contents')));
  if(folder==='blockcraft'){
    assert.equal(L.SHOP.filter(o=>o.id.startsWith('outfit_')).length,8);
    const v=L.defaultState(),sku='outfit_sunforged',orderId='bc1_'+'a'.repeat(32);
    assert.ok(L.applyReceipt(v,{orderId,sku,stars:350,status:'paid'}));assert.ok(L.ownsOutfit(v,'sunforged'));
    assert.equal(L.applyReceipt(v,{orderId,sku,stars:350,status:'paid'}),false);
    assert.ok(L.applyReceipt(v,{orderId,sku,stars:350,status:'refunded'}));assert.equal(L.ownsOutfit(v,'sunforged'),false);
    assert.equal(v.skin,'default');
  } else assert.equal(L.SHOP.some(o=>o.id.startsWith('outfit_')),false);
  console.log('PASS',folder,'name sanitization, 4 tier boundaries, chest limits, duplicates, ownership, bonuses, fixed offers');
}
