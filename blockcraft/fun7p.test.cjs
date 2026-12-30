'use strict';
// fun7p (2026-12-30, Mark, one thread of decisions 19:19-19:23):
//   - "Gold csákány és nem engedi..." — gold pickaxe in hand, gold
//     ore refused him ("needs Iron Pickaxe"). His rule: the gold
//     pickaxe mines gold. Gold is now harvest level 3, level with
//     iron, still the fastest (speed 7).
//   - "És mindennel lehet mindent mint Minecraftban" — mining is
//     NEVER hard-blocked: anything breaks with anything, the tool
//     only decides speed and the DROP. The target label states the
//     drop condition ("Gold Ore — drop: Iron Pickaxe or better"),
//     never a ban, no lock icon.
//   - "Csak ha mással csináljuk akkor gyorsabban tönkre megy és
//     lassabban sikerül" — wrong tool = slower (fun7l) AND wears
//     faster (3x off-category wear).
//   - "Ha tönkre megy újra kell craftolni" — DURABILITY: tools wear
//     on the actual break/hit event and BREAK at 0; breaking is the
//     only way to lose one.
//   - Earlier complaint the same day: crafting a Diamond pickaxe
//     OVERWROTE his Gold one. Crafted tools are now OWNED (S.picks /
//     camp gear) and switchable for free until they break.
// Run: node fun7p.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('./logic.js');
const gameSrc = fs.readFileSync(__dirname + '/game.js', 'utf8');
const indexSrc = fs.readFileSync(__dirname + '/index.html', 'utf8');
const cssSrc = fs.readFileSync(__dirname + '/turbo.css', 'utf8');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const eq = (a, b, msg) => { assert.equal(a, b, msg); n++; };

// ================= levels + drop rule ===============================
eq(L.toolLevel('gold'), 3, 'gold pickaxe is harvest level 3 (with iron)');
eq(L.toolLevel('iron'), 3, 'iron stays level 3');
ok(L.pickSpeed('gold') > L.pickSpeed('iron'), 'gold is still the fastest at its level');
const DROP = [
  // [tool, block, want] — block ids: 3 stone, 5 log, 2 dirt, 28 torch,
  // 10 coal, 11 iron ore, 12 gold ore, 13 diamond ore, 20 crystal, 153 furnace
  ['gold', 12, true], ['gold', 13, true], ['gold', 11, true],       // Mark's case: gold takes gold
  ['iron', 12, true], ['iron', 13, true],
  ['stone', 12, false], ['stone', 13, false], ['wood', 12, false],
  ['hand', 10, false], ['wood', 10, true], ['stone', 20, true], ['wood', 20, false],
  ['hand', 3, false], ['wood', 3, true], ['gold', 3, true],         // stone-like: any pickaxe for the drop
  ['hand', 153, false], ['wood', 153, true],                        // furnace likewise
  ['hand', 5, true], ['hand', 2, true], ['hand', 28, true],         // soft + passable always drop
  ['diamond', 12, true], ['diamond', 13, true], ['hand', 18, false], // bedrock never
];
for (const [tool, id, want] of DROP)
  eq(L.dropFor(tool, id), want, 'drop ' + tool + ' on ' + L.itemName(id) + ' = ' + want);
{
  const hGold = L.mineHint('gold', '', 12);
  eq(hGold.gated, false, 'gold pickaxe is NOT gated from gold ore any more');
  const hWood = L.mineHint('wood', '', 12);
  eq(hWood.gated, true, 'wood pickaxe gets no gold-ore drop');
  eq(hWood.needName, 'Iron Pickaxe', 'hint names the cheapest qualifying pickaxe');
  const hHand = L.mineHint('hand', '', 3);
  eq(hHand.gated, true, 'bare hands get no stone drop');
  eq(hHand.needName, 'Wood Pickaxe', 'stone by hand: the condition is any pickaxe');
  const hLog = L.mineHint('hand', '', 5);
  eq(hLog.gated, false, 'logs drop by hand — no hint needed');
}

// ================= durability tables ================================
assert.deepEqual(L.PICK_DURABILITY, { wood: 60, stone: 130, iron: 250, gold: 32, diamond: 1250 });
n++;
eq(Math.min(...Object.values(L.PICK_DURABILITY)), L.PICK_DURABILITY.gold, 'gold is the most fragile pickaxe');
eq(Math.max(...Object.values(L.PICK_DURABILITY)), L.PICK_DURABILITY.diamond, 'diamond is the toughest pickaxe');
eq(L.gearDurability('Diamond sword'), 1250, 'diamond sword durability');
eq(L.gearDurability('Gold sword'), 32, 'gold sword is fragile like the gold pickaxe');
eq(L.gearDurability('Longbow'), 380, 'longbow durability');
eq(L.gearDurability('Shield'), 330, 'shield durability');
eq(L.gearDurability('Iron axe'), 250, 'iron axe durability');
eq(L.gearDurability('Arrows'), 0, 'consumable crafts have no durability');
eq(L.gearDurability('Armour'), 0, 'armour tiers have no durability');
eq(L.gearDurability('Torches'), 0, 'torch craft has no durability');

// ================= wear tables ====================================
const MWEAR = [
  // [tool, weapon, block, slot, n]
  ['wood', '', 3, 'pick', 1], ['wood', '', 5, 'pick', 3], ['wood', '', 2, 'pick', 3],
  ['gold', '', 12, 'pick', 1], ['diamond', '', 13, 'pick', 1],
  ['hand', '', 3, null, 0],
  ['wood', 'Iron axe', 5, 'gear', 1], ['wood', 'Iron axe', 3, 'gear', 3], ['wood', 'Iron axe', 2, 'gear', 3],
  ['wood', 'Wood shovel', 2, 'gear', 1], ['wood', 'Wood shovel', 3, 'gear', 3],
  ['wood', 'Diamond sword', 3, 'gear', 2], ['wood', 'Diamond sword', 5, 'gear', 2],
  ['gold', 'Longbow', 12, 'pick', 1], // the bow does not mine — the pickaxe in hand does
  ['wood', '', 18, null, 0],          // bedrock: no class, no wear
];
for (const [tool, wpn, id, slot, want] of MWEAR) {
  const w = L.mineWear(tool, wpn, id);
  if (slot === null) eq(w, null, 'no wear: ' + tool + '/' + (wpn || 'pick') + ' on ' + id);
  else { eq(w.slot, slot, 'wear slot ' + tool + '/' + wpn + ' on ' + id); eq(w.n, want, 'wear amount ' + tool + '/' + wpn + ' on ' + id); }
}
eq(L.strikeWear('wood', 'Iron sword', false).n, 1, 'a sword wears 1 per mob hit');
eq(L.strikeWear('wood', 'Longbow', true).n, 1, 'the longbow wears 1 per shot fired');
eq(L.strikeWear('wood', 'Longbow', false), null, 'no arrow, no shot, no bow wear');
eq(L.strikeWear('gold', '', false).n, 2, 'a pickaxe used as the weapon wears 2 per mob hit');
eq(L.strikeWear('hand', '', false), null, 'bare hands never wear');

// ================= ownership + breaking ===========================
{
  const S = L.defaultState();
  eq(L.ownsPick(S, 'gold'), false, 'nothing owned at birth');
  L.ownPick(S, 'gold');
  eq(L.ownsPick(S, 'gold'), true, 'crafted gold pickaxe is owned');
  eq(S.picks.gold, 32, 'a fresh gold pickaxe starts at full durability');
  S.tool = 'gold';
  eq(L.applyWear(S, { slot: 'pick', n: 3 }), null, 'ordinary wear does not break');
  eq(S.picks.gold, 29, 'wear lands on the equipped pickaxe');
  L.ownPick(S, 'gold');
  eq(S.picks.gold, 29, 're-owning (equip click) never resets durability');
  const broke = L.applyWear(S, { slot: 'pick', n: 29 });
  eq(broke, 'Gold Pickaxe', 'at 0 the pickaxe breaks and says its name');
  eq(L.ownsPick(S, 'gold'), false, 'a broken pickaxe leaves the owned set');
  eq(S.tool, 'hand', 'the equip slot falls back to hand when nothing else is owned');
}
{
  // fallback: the best remaining owned pickaxe takes over
  const S = L.defaultState();
  L.ownPick(S, 'wood'); L.ownPick(S, 'gold'); L.ownPick(S, 'iron');
  S.tool = 'gold'; S.picks.gold = 1;
  eq(L.applyWear(S, { slot: 'pick', n: 1 }), 'Gold Pickaxe', 'gold breaks');
  eq(S.tool, 'iron', 'the slot falls back to the best remaining pickaxe (iron over wood)');
  eq(L.ownsPick(S, 'wood'), true, 'the wood pickaxe survived untouched');
}
{
  // gear: craft, wear, break, re-craft
  const S = L.defaultState(); const c = S.camp ?? (S.camp = { gear: {} });
  L.ownGear(S, 'Wood sword');
  eq(c.gear['Wood sword'], true, 'a crafted sword is owned');
  eq(c.gdur['Wood sword'], 60, 'at full durability');
  c.weapon = 'Wood sword'; c.gdur['Wood sword'] = 2;
  eq(L.applyWear(S, L.mineWear('hand', 'Wood sword', 3)), 'Wood sword', 'sword swung at stone (2 wear) breaks at 0');
  eq(c.gear['Wood sword'], undefined, 'broken sword leaves the owned set');
  eq(c.weapon, '', 'the weapon slot empties on a break');
  L.ownGear(S, 'Wood sword'); c.weapon = 'Wood sword'; // crafting equips, as in the craft UI
  eq(c.gdur['Wood sword'], 60, 're-crafting after a break restores full durability');
  eq(L.applyWear(S, { slot: 'gear', n: 1 }), null, 'gear wear with a weapon equipped does not break early');
  eq(c.gdur['Wood sword'], 59, 'and lands on the equipped weapon');
}
{
  // shield: blocks wear it, breaking removes the guard item
  const S = L.defaultState(); const c = S.camp ?? (S.camp = { gear: {} });
  L.ownGear(S, 'Shield');
  eq(c.shield, true, 'shield owned');
  eq(c.gdur['Shield'], 330, 'shield at full durability');
  c.gdur['Shield'] = 1;
  eq(L.applyWear(S, { slot: 'shield', n: 1 }), 'Shield', 'the last block breaks the shield');
  eq(c.shield, false, 'a broken shield no longer guards');
  eq(L.applyWear(S, { slot: 'shield', n: 1 }), null, 'no shield, no shield wear');
  eq(L.applyWear(S, { slot: 'gear', n: 5 }), null, 'gear wear with empty hands is a no-op');
}

// ================= migration from a pre-fun7p save ==================
{
  const S = L.defaultState();
  delete S.picks; // an old save has no ownership map at all
  S.tool = 'gold'; // Mark's actual state: gold equipped, diamond lost to the overwrite bug
  S.camp = { plots: [], flock: 2, gear: { 'Iron axe': true }, harvest: 0, depth: 0, shield: true };
  L.ensureDurability(S);
  eq(S.picks.gold, 32, 'migration: the equipped gold pickaxe becomes owned at full durability');
  eq(S.camp.gdur['Iron axe'], 250, 'migration: owned gear enters at full durability');
  eq(S.camp.gdur['Shield'], 330, 'migration: an owned shield enters at full durability');
  eq(L.ownsPick(S, 'diamond'), false, 'the overwritten diamond pickaxe is NOT resurrected — it is not in the save');
}

// ================= save / snapshot round trips ======================
{
  const S = L.defaultState();
  L.ownPick(S, 'iron'); S.tool = 'iron';
  L.applyWear(S, { slot: 'pick', n: 50 });
  L.ownGear(S, 'Stone axe'); L.ownGear(S, 'Shield');
  const c = S.camp; c.gdur['Stone axe'] = 100; c.weapon = 'Stone axe';
  const revived = JSON.parse(JSON.stringify(S)); // the real save format
  L.ensureDurability(revived);
  eq(revived.picks.iron, 200, 'pickaxe durability survives a save/load round trip');
  eq(revived.camp.gdur['Stone axe'], 100, 'gear durability survives the round trip');
  eq(revived.camp.shield, true, 'the shield survives the round trip');
  // the compact cloud snapshot (fun7c) carries ownership + durability too
  S.saveAt = 2000;
  const snap = L.invSnapshot(S);
  ok(JSON.stringify(snap).length < 4000, 'the snapshot still fits the cloud limit');
  const older = L.defaultState(); older.saveAt = 1000; older.tool = 'gold';
  eq(L.applyInvSnapshot(older, snap), true, 'a newer snapshot applies');
  eq(older.picks.iron, 200, 'the snapshot restores pickaxe ownership + durability');
  eq(older.camp.gdur['Stone axe'], 100, 'the snapshot restores gear durability');
  eq(older.camp.shield, true, 'the snapshot restores the shield');
  eq(older.tool, 'iron', 'the snapshot restores the equipped pickaxe');
}

// ================= beginner ladder with durability ==================
{
  // hand -> wood -> stone -> iron -> gold -> diamond, paying only the
  // material each next rung needs, wearing the current pick on the way
  const S = L.defaultState();
  const mine = (id, times) => {
    for (let i = 0; i < times; i++) {
      ok(L.dropFor(S.tool, id), 'ladder: ' + S.tool + ' gets the drop from ' + L.itemName(id));
      const w = L.mineWear(S.tool, '', id);
      eq(L.applyWear(S, w), null, 'ladder: the ' + S.tool + ' pickaxe survives mining ' + L.itemName(id));
    }
  };
  mine(5, 3);                       // 3 logs by hand (hands do not wear)
  L.ownPick(S, 'wood'); S.tool = 'wood';
  mine(3, 8); mine(5, 2);           // stone pickaxe materials: 8 stone + 2 logs
  L.ownPick(S, 'stone'); S.tool = 'stone';
  mine(11, 6); mine(5, 2);          // iron pickaxe materials: 6 iron ore + 2 logs
  L.ownPick(S, 'iron'); S.tool = 'iron';
  mine(12, 6); mine(5, 2);          // gold pickaxe materials: 6 gold ore + 2 logs
  L.ownPick(S, 'gold'); S.tool = 'gold';
  mine(13, 4); mine(5, 2);          // diamond pickaxe materials: 4 diamond ore + 2 logs
  L.ownPick(S, 'diamond'); S.tool = 'diamond';
  ok(S.picks.wood > 0 && S.picks.stone > 0 && S.picks.iron > 0 && S.picks.gold > 0,
     'every rung of the ladder still owns its pickaxe at the top — nothing wore out on the way');
}

// ================= durability fraction (HUD bars) ===================
{
  const S = L.defaultState();
  eq(L.durabilityFrac('pick', 'hand', S), null, 'no bar for bare hands');
  eq(L.durabilityFrac('pick', 'iron', S), null, 'no bar for an unowned pickaxe');
  L.ownPick(S, 'iron'); S.picks.iron = 125;
  eq(L.durabilityFrac('pick', 'iron', S), 0.5, 'half-worn iron pickaxe reads 0.5');
  L.ownGear(S, 'Shield');
  eq(L.durabilityFrac('gear', 'Shield', S), 1, 'a fresh shield reads full');
}

// ================= game.js / index / css wiring =====================
ok(gameSrc.includes('const harvest = L.dropFor(S.tool, hit.id);'), 'breakBlock pays out on L.dropFor');
ok(gameSrc.includes('wearMine(hit.id)'), 'breakBlock wears the tool on the break');
ok(gameSrc.includes('wearMine(id); // fun7p: doors/beds/chests/signs'), 'fun7BreakBlock wears the tool too');
ok(gameSrc.includes('L.strikeWear(S.tool, camp().weapon, shot)'), 'landed hits wear the weapon (strikePower path)');
ok(gameSrc.includes("applyWear(S,{slot:'shield',n:1})"), 'a blocked hit wears the shield');
/* fun7r: the target label that stated the drop condition is REMOVED
   (Mark 2026-12-30 23:03) — the drop rule above is unchanged, only
   the on-screen narration went away. */
ok(!gameSrc.includes("hint.name + ' — drop: ' + hint.needName + ' or better'"), 'fun7r: no target label states the drop condition');
ok(!gameSrc.includes("'🔒 ' + hint.name"), 'no lock/ban wording anywhere');
ok(gameSrc.includes('💔 Your '), 'a break announces itself');
ok(gameSrc.includes('L.ensureDurability(S); // fun7p'), 'adoptState migrates old saves');
ok(gameSrc.includes('L.ownPick(S, g.tool)'), 'a granted (shop) pickaxe becomes owned');
{
  // the pickaxe craft button may only spend inside the not-owned branch
  const guard = gameSrc.indexOf('if (!ownedPick) {');
  const spend = gameSrc.indexOf('for (const id in t.craft) S.inv[id] -= t.craft[id];');
  const own = gameSrc.indexOf('L.ownPick(S, t.id)');
  ok(guard >= 0 && spend > guard && own > spend, 'pickaxe materials are spent only when not already owned');
  ok(gameSrc.includes("ownedPick ? 'Equip' : 'Craft & equip'"), 'owned pickaxes get a free Equip button');
}
ok(gameSrc.includes('L.ownGear(S,g.id)') && gameSrc.includes("L.ownGear(S,'Shield')"), 'gear crafts register ownership + durability');
ok(gameSrc.includes("L.ownGear(S,name);c.weapon=name"), 'the field forge registers ownership too');
ok(indexSrc.includes('id="toolpill-dur"'), 'the tool pill carries a durability bar element');
ok(gameSrc.includes("$('toolpill-dur')"), 'refreshHUD drives the tool pill durability bar');
ok(cssSrc.includes('.durbar'), 'turbo.css styles the durability bars');
ok(gameSrc.includes('Durability '), 'craft/profile cards show durability numbers');

console.log('fun7p.test.cjs: ' + n + ' assertions passed');
