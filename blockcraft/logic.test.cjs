const assert = require('node:assert/strict');
const L = require('./logic.js');
const s = L.defaultState();
const day = new Date('2026-12-20T23:00:00Z');
const next = new Date('2026-12-21T01:00:00Z');
s.stats.mined = 900;
L.ensureExpeditions(s, day);
assert.equal(L.expeditionProgress(s,L.EXPEDITIONS[0],day),0);
s.stats.mined += 20;
assert.equal(L.expeditionProgress(s,L.EXPEDITIONS[0],day),20);
assert.equal(L.claimExpedition(s,'mine',day),true);
assert.equal(L.claimExpedition(s,'mine',day),false);
assert.equal(s.coins,90);
assert.equal(L.buyMarket(s,'rations'),true);
assert.equal(s.coins,45);
assert.equal(s.inv[102],6);
assert.equal(L.buyMarket(s,'lanterns'),false);
assert.equal(L.buyMarket(s,'invalid'),false);
assert.deepEqual(L.claimDaily(s,day),{coins:100,streak:1,items:{14:16}});
assert.equal(L.claimDaily(s,day),null);
assert.deepEqual(L.claimDaily(s,next),{coins:115,streak:2,items:{14:16}});
assert.equal(L.claimDaily(s,day),null);
assert.equal(L.expeditionProgress(s,L.EXPEDITIONS[0],next),0);
assert.equal(L.claimExpedition(s,'mine',next),false);
s.stats.mined+=20;
assert.equal(L.claimExpedition(s,'mine',next),true);
assert.equal(L.claimExpedition(s,'mine',day),false);
assert.deepEqual(L.claimDaily(s,new Date('2026-12-24T00:00:00Z')),{coins:100,streak:1,items:{14:16}});
assert.ok(L.generateWorld(20261220,'meadow').data.length>0);
console.log('PASS: progression, day rollover, duplicate claims, market, streak, world generation');

// gameplay-v1: first60 chain, magnet, daily escalation
{ const st=L.defaultState(); assert.equal(L.first60Next(st).id,'log');
  assert.equal(L.advanceFirst60(st,'stone'),null);
  assert.ok(L.advanceFirst60(st,'log')); assert.equal(L.first60Next(st).id,'planks');
  L.advanceFirst60(st,'planks'); L.advanceFirst60(st,'pickaxe');
  L.advanceFirst60(st,'stone'); L.advanceFirst60(st,'stone');
  assert.equal(L.first60Next(st).id,'stone');
  L.advanceFirst60(st,'stone'); assert.equal(L.first60Next(st).id,'shelter');
  for(let i=0;i<5;i++) L.advanceFirst60(st,'placed');
  assert.equal(L.first60Next(st),null); assert.equal(st.coins,10+15+25+25+40);
  const vet=L.defaultState(); vet.stats.mined=999; assert.equal(L.first60Next(vet),null);
  const sk=L.defaultState(); L.skipFirst60(sk); assert.equal(L.first60Next(sk),null); }
{ let pos={x:0,y:0,z:0}; const tgt={x:3,y:1,z:0}; let arrived=false;
  for(let i=0;i<200&&!arrived;i++){ const r=L.magnetStep(pos,tgt,1/60); pos=r; arrived=r.arrived; }
  assert.ok(arrived); }
{ const st=L.defaultState(); let r;
  for(let d=22;d<=28;d++) r=L.claimDaily(st,new Date(`2026-12-${d}T00:00:00Z`));
  assert.equal(r.streak,7); assert.equal(r.coins,190); assert.equal(r.items[20],4); assert.ok(st.inv[102]>=2); }
console.log('PASS gameplay-v1 first60/magnet/daily-escalation');
// craft-items-v1 gear
{ assert.equal(L.GEAR.length,17); // fun2: + Wood / Gold / Diamond swords; fun7j: + Wood/Stone axe + shovel
  for(const g of L.GEAR){ assert.ok(g.effect.length>5); assert.ok(Number.isInteger(g.art) || Number.isInteger(g.art2)); assert.ok(Object.keys(g.needs).length); }
  assert.equal(L.gearDamage('Stone sword'),3); assert.equal(L.gearDamage('Crystal sword'),5); assert.equal(L.gearDamage(''),1); // fun2: Stone 2->3 in the full tier line
  assert.equal(L.gearSpeedMul('Iron axe',5),3); assert.equal(L.gearSpeedMul('Iron axe',3),1);
  assert.equal(L.gearSpeedMul('Iron shovel',2),3); assert.equal(L.gearSpeedMul('Iron shovel',5),1);
  assert.equal(L.armourReduction(3),0.48); assert.equal(L.armourReduction(9),0.48); }
console.log('PASS craft-items-v1 gear');
// grinch-raid-v1 boss rules
{ const G=L.GRINCH;
  assert.equal(G.hp,60); assert.equal(G.presents,8);
  assert.equal(L.grinchEnraged(60,60),false); assert.equal(L.grinchEnraged(19,60),false);
  assert.equal(L.grinchEnraged(18,60),true); assert.equal(L.grinchEnraged(0,60),false);
  assert.equal(L.grinchSpeedMul(60,60),1); assert.ok(L.grinchSpeedMul(10,60)>1.3);
  assert.equal(L.grinchCdMul(60,60),1); assert.equal(L.grinchCdMul(10,60),0.7);
  assert.deepEqual(L.grinchReward(8,8),{coins:470,crystals:4,glow:16});
  assert.deepEqual(L.grinchReward(0,8),{coins:150,crystals:0,glow:0});
  assert.equal(L.grinchReward(99,8).coins,470); // clamped
  assert.equal(L.grinchOutcome(8,8),'lost'); assert.equal(L.grinchOutcome(3,8),'partial'); assert.equal(L.grinchOutcome(0,8),'safe');
  assert.ok(G.meleeDmg>0&&G.snowDmg>0&&G.chargeDmg>G.meleeDmg); assert.ok(G.telegraph>=0.5); }
console.log('PASS grinch-raid-v1 boss rules');

// spawn-fix-v1 (2026-12-26): spawn pad flat/sealed/dry, ring <=1 step,
// spawn.y from final data, saved-edit pit resealed
{ const seeds=[1,42,777,123,2026,7,99,12345,555,31337,20261220,8];
  for(const seed of seeds){
    for(const kind of ['meadow','sky']){
      const w=L.generateWorld(seed,kind);
      assert.ok(w.spawn.pad, `pad exists seed=${seed} ${kind}`);
      const {x:cx,z:cz,h:padH,r}=w.spawn.pad;
      assert.equal(w.spawn.y, padH+1, `spawn.y on surface seed=${seed} ${kind}`);
      assert.ok(L.isSolidId(w.data[L.idx(cx,padH,cz)]), `spawn ground solid seed=${seed} ${kind}`);
      assert.equal(w.data[L.idx(cx,padH+1,cz)],0); assert.equal(w.data[L.idx(cx,padH+2,cz)],0);
      for(let dz=-r;dz<=r;dz++)for(let dx=-r;dx<=r;dx++){
        const px=cx+dx,pz=cz+dz;
        assert.equal(w.heights[pz*L.W+px], padH, `pad flat seed=${seed} ${kind} at ${px},${pz}`);
        for(let y=padH-2;y<=padH;y++) assert.ok(L.isSolidId(w.data[L.idx(px,y,pz)]), `pad sealed seed=${seed} ${kind}`);
        for(let y=padH+1;y<=padH+4;y++) assert.equal(w.data[L.idx(px,y,pz)],0, `pad clear seed=${seed} ${kind}`);
      }
      // ring r=3: surface within 1 block of pad height (or water at/below sea is out of pad zone by construction in meadow; sky edge may drop)
      if(kind==='meadow') for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){
        if(Math.max(Math.abs(dx),Math.abs(dz))<=r) continue;
        const px=cx+dx,pz=cz+dz, sy=w.heights[pz*L.W+px];
        assert.ok(Math.abs(sy-padH)<=1, `ring step seed=${seed} at ${px},${pz}: ${sy} vs pad ${padH}`);
      }
    }
  }
  // saved edit digs a pit in the pad -> sealSpawnPad restores it
  const w=L.generateWorld(20261220,'meadow'); const {x:cx,z:cz,h:padH}=w.spawn.pad;
  const edits={}; for(let dz=-2;dz<=2;dz++)for(let dx=-2;dx<=2;dx++)for(let y=padH-2;y<=padH;y++) edits[`${cx+dx},${y},${cz+dz}`]=0;
  L.applyEdits(w.data, edits);
  assert.notEqual(L.surfaceY(w.data,cx,cz), padH);
  L.sealSpawnPad(w.data, w.spawn);
  assert.equal(L.surfaceY(w.data,cx,cz), padH);
  assert.equal(w.spawn.y, padH+1);
  console.log('PASS spawn-fix-v1 pad/seal/reseal (12 seeds x meadow+sky)');
}

// pit-fill-v1 (audit 2026-12-26): no 1-wide dry trap shafts in generated
// meadow worlds — every dry column is at most 1 below its lowest neighbour
{ for(const seed of [20261220,777,42,1,12345,9,2026,31337]){
    const w=L.generateWorld(seed,'meadow'); let traps=0;
    for(let z=4;z<L.D-4;z++)for(let x=4;x<L.W-4;x++){
      const h=w.heights[z*L.W+x]; if(h<=11) continue; // dry land only (SEA=10)
      const minN=Math.min(w.heights[z*L.W+x-1],w.heights[z*L.W+x+1],w.heights[(z-1)*L.W+x],w.heights[(z+1)*L.W+x]);
      if(minN-h>=2) traps++;
    }
    assert.equal(traps,0,`trap shafts seed=${seed}`);
  }
  console.log('PASS pit-fill-v1 no trap shafts (8 seeds)');
}
