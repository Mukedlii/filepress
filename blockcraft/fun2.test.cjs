// fun2 (2026-12-27): combat depth, Crystal Golem chain stage,
// exploration secrets + compass, weekly leaderboard math.
const assert = require('node:assert/strict');
const L = require('./logic.js');

// ---------- 1. weapon tier line: exact damages, strictly ascending ----------
{
  const line = ['Wood sword', 'Stone sword', 'Iron sword', 'Crystal sword', 'Gold sword', 'Diamond sword'];
  const dmg = line.map(id => L.gearDamage(id));
  assert.deepEqual(dmg, [2, 3, 4, 5, 6, 8]);
  for (let i = 1; i < dmg.length; i++) assert.ok(dmg[i] > dmg[i - 1], 'tiers ascend');
  assert.equal(L.gearDamage(''), 1); // bare pickaxe / hands
  for (const id of line) {
    const g = L.GEAR.find(x => x.id === id);
    assert.ok(g && Object.keys(g.needs).length >= 2, id + ' is craftable with a real recipe');
  }
  // armour tiers: named, same numbers as the classic -16%/level
  assert.deepEqual(L.ARMOR_TIERS.map(a => a.name), ['Padded Armour', 'Iron Mail', 'Diamond Plate']);
  assert.deepEqual(L.ARMOR_TIERS.map(a => a.reduction), [0.16, 0.32, 0.48]);
  assert.equal(L.armorTier(2).name, 'Iron Mail');
  assert.equal(L.armorTier(9), null);
  console.log('PASS fun2 weapon tiers + named armour');
}

// ---------- 2. hostiles: roster, menace, scaling ----------
{
  assert.deepEqual(Object.keys(L.HOSTILES), ['Slime', 'Zombie', 'Spider', 'Skeleton', 'Runner', 'Brute']);
  const R = L.hostileDef('Runner'), B = L.hostileDef('Brute');
  assert.equal(R.name, 'Dusk Runner'); assert.equal(B.name, 'Stone Brute');
  assert.ok(R.speed > L.hostileDef('Spider').speed, 'Runner is the fastest hunter');
  assert.ok(R.hp < L.hostileDef('Slime').hp, 'Runner is fragile');
  assert.ok(B.hp > L.hostileDef('Zombie').hp * 2, 'Brute is the tank');
  assert.equal(B.kb, 0.25); assert.ok(R.kb > 1, 'Runner flies when bonked');
  // day cycle: dayT 0.32 = morning (day), 0.55 early night, 0.75 deep night, 0.97 late night
  assert.equal(L.nightMenace(0.32), 0);
  assert.equal(L.nightMenace(0.55), 1);
  assert.equal(L.nightMenace(0.75), 2);
  assert.equal(L.nightMenace(0.97), 1);
  assert.equal(L.nightMenace(0.05), 0);
  // hp: unchanged early night, +50% (rounded) in deep night
  assert.equal(L.hostileHp('Brute', 1), 14);
  assert.equal(L.hostileHp('Brute', 2), 21);
  assert.equal(L.hostileHp('Slime', 2), 5); // round(3*1.5)=5 (banker's? no: Math.round(4.5)=5)
  assert.equal(L.hostileHp('Runner', 2), 3);
  // damage: +1 only in deep night
  assert.equal(L.hostileDamage('Zombie', 1), 4);
  assert.equal(L.hostileDamage('Zombie', 2), 5);
  assert.equal(L.hostileDamage('Brute', 2), 7);
  console.log('PASS fun2 hostiles + night menace');
}

// ---------- 3. Crystal Golem def + enrage math ----------
{
  assert.equal(L.GOLEM.hp, 40);
  assert.ok(L.GOLEM.slamDmg > L.GOLEM.meleeDmg, 'the slam is the scary hit');
  assert.equal(L.golemEnraged(21, 40), false);
  assert.equal(L.golemEnraged(20, 40), true);
  assert.equal(L.golemSlamInterval(40, 40), 6);
  assert.ok(Math.abs(L.golemSlamInterval(20, 40) - 3.6) < 1e-9, 'enraged slam is 40% faster');
  assert.deepEqual(L.GOLEM.reward, { coins: 500, crystals: 10, glow: 12 });
  console.log('PASS fun2 golem def');
}

// ---------- 4. chain stage 11 + veteran migration (no double final) ----------
{
  // a fresh player sees golem as the last stage, reachable via the stats fact
  const s = L.defaultState();
  s.stats.golems = 1;
  assert.equal(L.chainReqProgress(s, { type: 'golem', n: 1 }), 1);
  // veteran: finished the OLD 10-stage chain before fun2 existed
  const v = L.defaultState();
  v.chain = { step: 10, counts: {}, done: true };
  v.coins = 1385; v.xp = 280; // exactly what the old chain paid out in total
  const c = L.ensureChain(v);
  assert.equal(c.done, false, 'veteran chain reopens for stage 11');
  assert.equal(c.step, 10);
  assert.equal(c.finalPaid, true, 'final bonus marked already paid');
  assert.equal(L.chainCurrent(v).stage.id, 'golem');
  const doneStages = L.chainOnEvent(v, 'golem');
  assert.deepEqual(doneStages.map(x => x.id), ['golem']);
  assert.equal(v.chain.done, true);
  assert.equal(v.coins, 1385 + 400, 'stage reward paid, final NOT paid twice');
  assert.equal(v.xp, 280 + 80);
  // a save that already finished all 11 is untouched by the migration
  const w = L.defaultState();
  w.chain = { step: 11, counts: {}, done: true, finalPaid: true };
  L.ensureChain(w);
  assert.equal(w.chain.done, true); assert.equal(w.chain.step, 11);
  console.log('PASS fun2 chain stage 11 + veteran migration');
}

// ---------- 5. secrets in world generation ----------
{
  for (const seed of [20261220, 777, 42, 987654]) {
    const w = L.generateWorld(seed, 'meadow');
    assert.equal(w.secrets.length, 3, 'seed ' + seed + ' has 3 shrines');
    assert.deepEqual(w.secrets.map(s2 => s2.name).sort(), ['Frost Shrine', 'Moss Shrine', 'Sun Shrine']);
    for (const sc of w.secrets) {
      const dist = Math.hypot(sc.x + 0.5 - w.spawn.x, sc.z + 0.5 - w.spawn.z);
      assert.ok(dist >= 36, 'shrine ' + sc.name + ' is far from spawn (' + dist.toFixed(1) + ')');
      assert.equal(w.data[L.idx(sc.x, sc.y, sc.z)], 24, 'chest block sits on the shrine');
      assert.ok(L.isSolidId(w.data[L.idx(sc.x, sc.y - 1, sc.z)]), 'solid platform under the chest');
      assert.ok(w.chests.some(c2 => c2.x === sc.x && c2.y === sc.y && c2.z === sc.z), 'shrine chest respawns with the daily chests');
    }
  }
  // discovery bookkeeping: once only, pays out, compass moves on
  const w = L.generateWorld(20261220, 'meadow');
  const s = L.defaultState();
  const pos = { x: w.spawn.x, y: w.spawn.y, z: w.spawn.z };
  const first = L.nearestSecret(s, w.secrets, pos);
  assert.ok(first && first.dist >= 36);
  const idx = L.secretIndexAt(w.secrets, first.secret.x, first.secret.y, first.secret.z);
  assert.equal(idx, first.index);
  assert.equal(L.secretIndexAt(w.secrets, 1, 1, 1), -1);
  const before = s.coins;
  const d = L.discoverSecret(s, idx);
  assert.deepEqual([d.coins, d.xp], [150, 40]);
  assert.equal(s.coins, before + 150);
  assert.equal(L.discoverSecret(s, idx), null, 'second discovery pays nothing');
  const next = L.nearestSecret(s, w.secrets, pos);
  assert.ok(next && next.index !== idx, 'compass target moves to the next secret');
  L.discoverSecret(s, 0); L.discoverSecret(s, 1); L.discoverSecret(s, 2);
  assert.equal(L.nearestSecret(s, w.secrets, pos), null, 'all found: no target');
  console.log('PASS fun2 secrets worldgen + discovery');
}

// ---------- 6. compass arrows (camera-verified sign convention) ----------
{
  // facing -z is heading PI in atan2(dx,dz) space (the boot view)
  assert.equal(L.compassArrow(0), '⬆');
  assert.equal(L.compassArrow(-Math.PI / 2), '➡'); // screen-right
  assert.equal(L.compassArrow(Math.PI), '⬇');
  assert.equal(L.compassArrow(Math.PI / 2), '⬅'); // screen-left
  assert.equal(L.compassArrow(-Math.PI / 4), '↗');
  assert.equal(L.compassArrow(Math.PI / 4), '↖');
  const s = L.defaultState();
  const pos = { x: 0.5, y: 12, z: 0.5 };
  const ahead = L.compassFor(s, [{ x: 0, y: 12, z: -10, name: 'A' }], pos, Math.PI);
  assert.equal(ahead.arrow, '⬆'); assert.equal(Math.round(ahead.dist), 10);
  const right = L.compassFor(s, [{ x: 10, y: 12, z: 0, name: 'B' }], pos, Math.PI);
  assert.equal(right.arrow, '➡');
  const behind = L.compassFor(s, [{ x: 0, y: 12, z: 10, name: 'C' }], pos, Math.PI);
  assert.equal(behind.arrow, '⬇');
  // the compass itself is craftable through the normal recipe system
  const cs = L.defaultState(); cs.inv = { 105: 2, 20: 1 };
  const recipe = L.RECIPES.find(r => r.id === 'compass');
  assert.ok(L.canCraft(cs, recipe));
  assert.ok(L.doCraft(cs, recipe));
  assert.equal(cs.inv[110], 1);
  assert.equal(L.ITEMS[110].name, 'Secret Compass');
  console.log('PASS fun2 compass');
}

// ---------- 7. weekly leaderboard math (ISO week, baseline pattern) ----------
{
  assert.equal(L.weekKey(new Date(Date.UTC(2026, 11, 27))), '2026-W52'); // Sunday
  assert.equal(L.weekKey(new Date(Date.UTC(2026, 11, 28))), '2026-W53'); // Monday
  assert.equal(L.weekKey(new Date(Date.UTC(2027, 0, 4))), '2027-W01');
  assert.equal(L.weekKey(new Date(Date.UTC(2026, 11, 21))), L.weekKey(new Date(Date.UTC(2026, 11, 27))), 'same week, same key');
  const s = L.defaultState(); s.stats.mined = 500;
  const mon = new Date(Date.UTC(2026, 11, 21));
  assert.equal(L.weekProgress(s, mon), 0, 'baseline starts at the lifetime count');
  s.stats.mined += 37;
  assert.equal(L.weekProgress(s, mon), 37);
  const nextMon = new Date(Date.UTC(2026, 11, 28));
  assert.equal(L.weekProgress(s, nextMon), 0, 'new week resets the baseline');
  s.stats.mined += 5;
  assert.equal(L.weekProgress(s, nextMon), 5);
  assert.equal(L.weekProgress(s, mon), 5, 'a backwards clock never rolls the week back');
  console.log('PASS fun2 weekly math');
}

// ---------- 8. new-player combat simulation (progression is real) ----------
{
  // A fresh player follows the intended path: punch trees, craft the
  // Wood sword in the Forge, then climb the tier line. Hits-to-kill
  // is computed exactly the way game.js applies it (hp - gearDamage
  // per bonk) and damage taken uses the damage() armour formula.
  const hits = (hp, weapon) => Math.ceil(hp / L.gearDamage(weapon));
  const taken = (dmg, tier) => Math.ceil(dmg * (1 - L.armourReduction(tier)));
  // day-one, bare hands vs the night roster (early night numbers)
  assert.equal(hits(L.hostileHp('Brute', 1), ''), 14);
  assert.equal(hits(L.hostileHp('Runner', 1), ''), 2);
  // first crafted weapon already changes the Runner fight to one bonk
  const s = L.defaultState(); s.inv = { 5: 4, 101: 2, 3: 8 };
  const wood = L.GEAR.find(g => g.id === 'Wood sword');
  assert.ok(L.canCraft(s, { needs: wood.needs }));
  assert.equal(hits(L.hostileHp('Runner', 1), 'Wood sword'), 1);
  assert.equal(hits(L.hostileHp('Zombie', 1), 'Wood sword'), 3);
  // deep night is survivable BECAUSE of the climb: Brute at menace 2
  assert.equal(hits(L.hostileHp('Brute', 2), 'Wood sword'), 11, 'wood vs deep-night Brute is a slog');
  assert.equal(hits(L.hostileHp('Brute', 2), 'Diamond sword'), 3, 'diamond ends it fast');
  assert.equal(hits(L.hostileHp('Brute', 2), 'Iron sword'), 6);
  // armour turns the Brute's 6-damage hit into 4, the Runner's into 2
  assert.equal(taken(L.hostileDamage('Brute', 1), 0), 6);
  assert.equal(taken(L.hostileDamage('Brute', 1), 3), 4);
  assert.equal(taken(L.hostileDamage('Runner', 2), 3), 2);
  // the Golem fight length per tier: a real boss, not a sponge —
  // 20 bonks with the first sword, 5 with the best, slam always avoidable by jumping (checked in game wiring)
  assert.equal(hits(L.GOLEM.hp, 'Wood sword'), 20);
  assert.equal(hits(L.GOLEM.hp, 'Diamond sword'), 5);
  console.log('PASS fun2 new-player combat simulation');
}
console.log('fun2.test.cjs: all sections passed');
