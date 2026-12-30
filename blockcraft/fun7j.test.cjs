'use strict';
// fun7j (2026-12-30, Mark: "Nézd meg Minecraft itemeket és bővítsd a
// tutorial videóból amik vannak" + "Képeket is generálj hozzá"): the
// beginner-loop delta from Mark's tutorial video. Built this round:
//   - Crafting Table (block 152, 4 planks) — USE opens the craft sheet
//   - Furnace (block 153, 8 stone) — USE opens the smelt sheet;
//     smelting: sand->glass, iron/gold ore block->bar, log->charcoal,
//     raw meat->cooked meat; fuel tank: charcoal/coal-ore = 4 smelts,
//     log = 1
//   - Charcoal (154), Raw Meat (155, Zombie/Brute drop), Cooked Meat
//     (156, food 8), Bucket (157, 3 iron bars), Bucket of Water (158)
//   - Wood/Stone axe + shovel gear tiers (1.7x / 2.3x; iron stays 3x)
//   - charcoal torch recipe variant; smelt1 quest (stat 'smelted')
//   - generated portraits atlas (embedded in turbo.css) wired to
//     the new craft cards, the new gear cards and the smelt sheet
// NOT built (not beginner-loop): hoe (no farming system), fishing rod,
// boat, Nether/late-game content, a separate Coal item (the Coal Ore
// block already fills the coal role; charcoal is the renewable twin).
// Run: node fun7j.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('./logic.js');
const gameSrc = fs.readFileSync(__dirname + '/game.js', 'utf8');
const cssSrc = fs.readFileSync(__dirname + '/turbo.css', 'utf8');
const indexSrc = fs.readFileSync(__dirname + '/index.html', 'utf8');
const sheetSrc = fs.readFileSync(__dirname + '/icon-sheet.html', 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const recipe = id => L.RECIPES.find(r => r.id === id);
const smelt = id => L.SMELTS.find(r => r.id === id);

// ---- A. the new definitions exist, with the game's own ratios -----
{
  ok(L.BLOCKS[152] && L.BLOCKS[152].name === 'Crafting Table' && L.BLOCKS[152].craftStation, 'Crafting Table block 152');
  ok(L.BLOCKS[153] && L.BLOCKS[153].name === 'Furnace' && L.BLOCKS[153].furnace, 'Furnace block 153');
  ok(L.PLACEABLE.includes(152) && L.PLACEABLE.includes(153), 'both stations are placeable');
  ok(L.ITEMS[154].name === 'Charcoal' && L.ITEMS[155].name === 'Raw Meat', 'charcoal + raw meat items');
  ok(L.ITEMS[156].name === 'Cooked Meat' && L.ITEMS[156].food === 8, 'Cooked Meat is food 8 (best meat, above Bread 6)');
  ok(L.ITEMS[157].name === 'Bucket' && L.ITEMS[158].name === 'Bucket of Water', 'bucket pair');
  ok(!L.ITEMS[155].food, 'Raw Meat is an ingredient, not food (mirrors Wheat)');
}

// ---- B. recipes craft end-to-end on the real doCraft path ---------
{
  const s = L.defaultState(); s.inv = { 7: 4 };
  ok(L.canCraft(s, recipe('craftingtable')) && L.doCraft(s, recipe('craftingtable')), 'crafting table crafts');
  ok(s.inv[152] === 1 && !s.inv[7], '4 planks in, 1 table out');
  const s2 = L.defaultState(); s2.inv = { 3: 8 };
  ok(L.doCraft(s2, recipe('furnace')) && s2.inv[153] === 1 && !s2.inv[3], 'furnace: 8 stone in, 1 out');
  const s3 = L.defaultState(); s3.inv = { 105: 3 };
  ok(L.doCraft(s3, recipe('bucket')) && s3.inv[157] === 1 && !s3.inv[105], 'bucket: 3 iron bars in, 1 out');
  const s4 = L.defaultState(); s4.inv = { 101: 1, 154: 1 };
  ok(L.doCraft(s4, recipe('torches2')) && s4.inv[28] === 4, 'charcoal torches: stick + charcoal -> 4 torches');
  const s5 = L.defaultState(); s5.inv = { 101: 1, 10: 1 };
  ok(L.doCraft(s5, recipe('torches')) && s5.inv[28] === 4, 'the original coal torch recipe still works');
  const s6 = L.defaultState(); s6.inv = {};
  ok(!L.doCraft(s6, recipe('furnace')), 'no materials, no furnace');
}

// ---- C. the furnace state machine ---------------------------------
{
  ok(L.FUELS[154] === 4 && L.FUELS[10] === 4 && L.FUELS[5] === 1, 'fuel values: charcoal 4, coal ore 4, log 1');
  const s = L.defaultState(); s.inv = { 5: 3, 11: 2, 4: 1 };
  ok(L.ensureFurnace(s).fuel === 0, 'fresh state starts with an empty tank');
  ok(L.addFuel(s, 5) === 1 && s.furnace.fuel === 1 && s.inv[5] === 2, 'a log adds 1 fuel and is consumed');
  ok(L.addFuel(s, 7) === 0 && s.inv[5] === 2, 'planks are not fuel');
  ok(L.canSmelt(s, smelt('ironbar')), 'iron ore + fuel -> smeltable');
  ok(L.doSmelt(s, smelt('ironbar')) && s.inv[105] === 1 && s.inv[11] === 1 && s.furnace.fuel === 0,
     'smelt: ore in, Iron Bar out, 1 fuel burned');
  ok(!L.doSmelt(s, smelt('ironbar')), 'no fuel, no smelt');
  ok(L.addFuel(s, 5) === 1 && L.doSmelt(s, smelt('charcoal')) && s.inv[154] === 1 && s.inv[5] === 0,
     'log -> charcoal burns the last log as its own fuel');
  ok(L.addFuel(s, 154) === 4 && s.furnace.fuel === 4, 'charcoal refuels 4');
  ok(L.doSmelt(s, smelt('glass')) && s.inv[8] === 1 && !s.inv[4], 'sand -> glass');
  ok(!L.canSmelt(s, smelt('goldbar')), 'no gold ore, no gold bar');
  s.inv[155] = 1;
  ok(L.doSmelt(s, smelt('cookedmeat')) && s.inv[156] === 1 && !s.inv[155], 'raw meat -> cooked meat');
  const s9 = L.defaultState(); s9.inv = { 10: 1 };
  ok(L.addFuel(s9, 10) === 4 && s9.furnace.fuel === 4, 'a Coal Ore block fuels 4 smelts');
  const broken = { inv: {}, furnace: 'junk' };
  ok(L.ensureFurnace(broken).fuel === 0 && typeof broken.furnace === 'object', 'corrupt furnace state heals');
}

// ---- D. gear tiers: the new tools really speed their blocks up ----
{
  const names = L.GEAR.map(g => g.id);
  for (const g of ['Wood axe', 'Stone axe', 'Wood shovel', 'Stone shovel']) ok(names.includes(g), 'gear exists: ' + g);
  ok(L.gearSpeedMul('Wood axe', 5) === 1.7 && L.gearSpeedMul('Stone axe', 5) === 2.3, 'wood/stone axe on log');
  ok(L.gearSpeedMul('Iron axe', 5) === 3, 'iron axe unchanged at 3x');
  ok(L.gearSpeedMul('Wood shovel', 2) === 1.7 && L.gearSpeedMul('Stone shovel', 4) === 2.3, 'wood/stone shovel on dirt/sand');
  ok(L.gearSpeedMul('Iron shovel', 19) === 3, 'iron shovel unchanged at 3x');
  ok(L.gearSpeedMul('Wood axe', 3) === 1 && L.gearSpeedMul('Stone shovel', 5) === 1, 'wrong block class -> no bonus');
  ok(L.gearSpeedMul('Wood sword', 5) === 1, 'swords unchanged');
  const wg = L.GEAR.find(g => g.id === 'Wood axe');
  ok(wg && wg.needs[7] === 3 && wg.needs[101] === 2 && wg.art2 === 7, 'wood axe: 3 planks + 2 sticks, portrait cell 7');
  const ss = L.GEAR.find(g => g.id === 'Stone shovel');
  ok(ss && ss.needs[3] === 1 && ss.needs[101] === 2 && ss.art2 === 10, 'stone shovel: 1 stone + 2 sticks, portrait cell 10');
}

// ---- E. every new id has ONE form, used by icon + hand + ground ---
{
  for (const id of [154, 155, 156, 157, 158, 152, 153]) {
    const f = L.itemForm(id);
    ok(f && f.boxes && f.boxes.length >= 1, 'itemForm covers ' + id);
    ok(L.itemIcon(id) && L.itemIcon(id).boxes.length >= 1, 'itemIcon covers ' + id);
  }
  ok(L.itemIcon(153).marks.some(m => m.color === '#ff7b24'), 'furnace icon carries the ember-glow detail');
  ok(L.itemIcon(152).marks.length >= 8, 'crafting table icon carries the grid detail on both faces');
  ok(JSON.stringify(L.itemForm(157).boxes) !== JSON.stringify(L.itemForm(158).boxes), 'empty and full bucket forms differ');
  ok(L.itemForm(158).boxes.some(b => b[6] === 0x2196f3), 'water bucket form has the blue water top');
}

// ---- F. icon uniqueness over the EXPANDED set (fun7e audit) -------
{
  // same method as fun7e: canonical (drop-collapsed) items must be
  // pairwise distinct; raw ids may only share inside the known
  // same-item variant groups.
  const ALLOWED = [[131, 133], [132, 134], [135, 137], [136, 138], [144, 145, 146, 147]];
  const allowedSet = new Set(ALLOWED.map(g => g.slice().sort((a, b) => a - b).join(',')));
  const allIds = [...Object.keys(L.BLOCKS).map(Number), ...Object.keys(L.ITEMS).map(Number)].sort((a, b) => a - b);
  const sig = id => JSON.stringify(L.itemIcon(id));
  const groups = new Map();
  for (const id of allIds) { const k = sig(id); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(id); }
  for (const g of groups.values())
    if (g.length > 1) ok(allowedSet.has(g.slice().sort((a, b) => a - b).join(',')), 'shared icon only within a variant group, got: ' + g.join(','));
  const canon = [...new Set(allIds.map(id => L.BLOCKS[id] ? (L.BLOCKS[id].drop || id) : id))].sort((a, b) => a - b);
  ok(new Set(canon.map(sig)).size === canon.length, 'all ' + canon.length + ' canonical items have distinct icons');
  ok(canon.length === 109, 'canonical set grew 102 -> 109 with the beginner delta (got ' + canon.length + ')');
  ok(allIds.length === 146, 'full id set grew 139 -> 146 (got ' + allIds.length + ')');
}

// ---- G. placed forms of the stations match the ghost (fun7f/g) ----
{
  const hit = { x: 0, y: 1, z: 0, nx: 0, ny: 1, nz: 0 };
  const far = { x: 5.5, y: 2, z: 5.5 };
  for (const id of [152, 153]) {
    const plan = L.placementPlan(hit, () => 0, far, 1, 0, id);
    ok(plan && plan.ok && plan.cells && plan.cells.length === 1 && plan.cells[0].id === id, 'station ' + id + ' places as one cell');
    const ghost = L.ghostGeometry(plan.cells);
    ok(ghost.length === 1 && ghost[0][3] - ghost[0][0] === 1 && ghost[0][4] - ghost[0][1] === 1 && ghost[0][5] - ghost[0][2] === 1,
       'station ' + id + ' ghost is the full cube');
    const form = L.itemForm(id);
    ok(form.boxes.length === 1 && form.boxes[0][3] === 1 && form.boxes[0][4] === 1, 'station ' + id + ' world form is the full cube');
  }
}

// ---- H. quest + game.js wiring ------------------------------------
{
  const q = L.QUESTS.find(x => x.id === 'smelt1');
  ok(q && q.stat === 'smelted' && q.goal === 1 && q.reward === 80, 'smelt1 quest exists (stat smelted)');
  ok(gameSrc.includes("id === 152") && gameSrc.includes("kind: 'crafttable'"), 'USE targets the crafting table');
  ok(gameSrc.includes("id === 153") && gameSrc.includes('renderFun7Furnace'), 'USE on the furnace opens its sheet');
  ok(gameSrc.includes('function renderFun7Furnace') && gameSrc.includes('L.doSmelt(S, sm)') && gameSrc.includes('S.stats.smelted'), 'furnace sheet smelts via L.doSmelt and counts the quest stat');
  ok(gameSrc.includes('function waterInReach') && gameSrc.includes("'fillbucket'"), 'bucket fill action exists');
  ok(gameSrc.includes('id === 158') && gameSrc.includes('placementFor(hit, getB, player.pos, 17)'), 'pour places a water cell via placementFor');
  ok(gameSrc.includes("'POUR 💧'"), 'PLACE button honestly reads POUR for the water bucket');
  ok(gameSrc.includes('spawnPickup(m.g.position.x') && gameSrc.includes('155, 1'), 'meaty hunters drop Raw Meat');
  ok(gameSrc.includes("species !== 'Slime' && Math.random() < 0.6"), 'raw meat drop is 60% and slime-exempt');
}

// ---- I. generated portraits: atlas + wiring ------------------------
{
  // the atlas travels embedded in turbo.css as a base64 data URI —
  // the gear atlas's own channel, because the push channel is UTF-8
  // text only. Decode it back and verify it is the real WebP.
  const m = cssSrc.match(/\.rec-art\{background-image:url\("data:image\/webp;base64,([A-Za-z0-9+/=]+)"\)/);
  ok(!!m, 'turbo.css embeds the beginner atlas via .rec-art (data URI, like the gear atlas)');
  const buf = Buffer.from(m[1], 'base64');
  ok(buf.length > 20000 && buf.length < 400000 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP',
     'embedded atlas decodes to a real WebP (' + buf.length + ' bytes)');
  ok(gameSrc.includes('function beginnerArt') && gameSrc.includes('RECIPE_ART2'), 'beginnerArt helper + recipe portrait map');
  ok(gameSrc.includes('g.art2!=null?beginnerArt(g.art2):craftArt(g.art)'), 'gear cards prefer the beginner portrait when art2 is set');
  for (const g of L.GEAR) if (g.art2 != null) ok(g.art2 >= 7 && g.art2 <= 10, 'gear ' + g.id + ' points at a tools cell (' + g.art2 + ')');
  ok(sheetSrc.includes('rec-art') && sheetSrc.includes('PORTRAITS') && sheetSrc.includes('turbo.css'), 'contact sheet shows the generated portraits by name (via the .rec-art atlas class)');
  ok(indexSrc.includes('logic.js?v=fun7s') && indexSrc.includes('game.js?v=fun7s'), 'cache-bust is fun7l');
}

console.log('fun7j.test.cjs: ' + n + ' assertions passed');
