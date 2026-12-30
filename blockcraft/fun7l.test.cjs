'use strict';
// fun7l (2026-12-30, Mark, three reports in one round):
//   (A) "Kard nem olyan pixeles mint a Minecraft ban" — the held
//       sword was a smooth glossy blade. Held weapons/tools are now
//       PIXEL models: our own 16x16 drawings (L.pixelModel) extruded
//       thin, built by game.js pixelMesh on the FP / hero / peer hand
//       surfaces. No external sprite or texture anywhere.
//   (B) "Nincsenek a itemeknek képessége... kellene keppeseg, mondjuk
//       a gold axe-val csak aranyat lehet törni stb. Mint a rendes
//       Minecraft" — tool abilities + harvest levels: block tool
//       classes (axe/shovel/pickaxe), pickaxe levels (wood 1, stone 2,
//       gold 3-fastest since fun7p, iron 3, diamond 4), ores gated (below the
//       level: slow break, NO drop, NO coins), one speed source
//       (L.toolSpeedFor) shared by the swing and the target label.
//   (C) Missing icons: the Wood/Stone shovel (and axe, and every
//       .rec-art portrait) rendered as an EMPTY box on craft cards.
//       Root cause: .rec-art had no !important and no size, so the
//       .card .ic background shorthand (higher specificity) wiped its
//       atlas image. The class is hardened like .craft-art, and this
//       test enforces icon coverage for every item x surface.
// Run: node fun7l.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('./logic.js');
const gameSrc = fs.readFileSync(__dirname + '/game.js', 'utf8');
const indexSrc = fs.readFileSync(__dirname + '/index.html', 'utf8');
const cssSrc = fs.readFileSync(__dirname + '/turbo.css', 'utf8');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const eq = (a, b, msg) => { assert.equal(a, b, msg); n++; };
const near = (a, b, msg) => { assert.ok(Math.abs(a - b) < 1e-9, msg + ' (' + a + ' vs ' + b + ')'); n++; };

// ================= A. pixel models (logic data) ====================
const KINDS = {
  sword: ['Wood sword', 'Stone sword', 'Iron sword', 'Crystal sword', 'Gold sword', 'Diamond sword'],
  pickaxe: ['wood', 'stone', 'iron', 'gold', 'diamond', 'aurora'],
  axe: ['Wood axe', 'Stone axe', 'Iron axe'],
  shovel: ['Wood shovel', 'Stone shovel', 'Iron shovel'],
  bow: ['Longbow'],
  stick: ['stick'],
};
for (const [kind, tiers] of Object.entries(KINDS)) {
  let shape = null;
  for (const tier of tiers) {
    const m = L.pixelModel(kind, tier);
    ok(m, kind + '/' + tier + ' has a pixel model');
    eq(m.w, 16, kind + ' grid width'); eq(m.h, 16, kind + ' grid height');
    eq(m.depth, L.PIXEL_DEPTHS[kind], kind + ' extrusion is its fun7m per-kind depth (3px bladed tools, 2px bow/stick)');
    ok(m.depth >= 2 && m.depth <= 3, kind + ' extrusion stays a thin flat drawing, never a slab');
    ok(m.boxes.length >= 12 && m.boxes.length <= 120,
       kind + '/' + tier + ' box count is phone-sane (' + m.boxes.length + ')');
    ok(m.grip[0] >= 0 && m.grip[0] <= 16 && m.grip[1] >= 0 && m.grip[1] <= 16, kind + ' grip inside the grid');
    const pal = new Set(Object.values(L.PIXEL_PALETTES[kind][tier]));
    for (const b of m.boxes) {
      ok(b[0] >= 0 && b[2] <= 16 && b[1] >= 0 && b[3] <= 16, kind + '/' + tier + ' box inside the grid');
      ok(pal.has(b[4]), kind + '/' + tier + ' box colour comes from its own palette');
    }
    // merged runs never overlap
    for (let i = 0; i < m.boxes.length; i++) for (let j = i + 1; j < m.boxes.length; j++) {
      const a = m.boxes[i], b = m.boxes[j];
      ok(!(a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]), kind + '/' + tier + ' boxes do not overlap');
    }
    const coords = JSON.stringify(m.boxes.map(b => b.slice(0, 4)));
    if (shape === null) shape = coords;
    else eq(coords, shape, kind + ': every tier shares the one silhouette');
    eq(L.pixelModel(kind, tier), m, kind + '/' + tier + ' model is cached (same object)');
  }
  // tiers actually differ in colour (a wood sword is not a diamond sword)
  if (tiers.length > 1) {
    const first = L.pixelModel(kind, tiers[0]).boxes.map(b => b[4]).join(',');
    const last = L.pixelModel(kind, tiers[tiers.length - 1]).boxes.map(b => b[4]).join(',');
    ok(first !== last, kind + ': tier palettes differ');
  }
}
eq(L.pixelModel('sword', 'No such sword'), null, 'unknown tier -> null, no silent fallback in logic');
eq(L.pixelModel('nope', 'wood'), null, 'unknown kind -> null');
// the bow's FP limb variant: string/arrow/fletching/tip cells excluded
{
  const limb = L.pixelModel('bow', 'Longbow', ['S', 'A', 'F', 'T']);
  ok(limb.boxes.length > 0 && limb.boxes.every(b => b[4] === 0xa06a30), 'bow limb-only variant is pure limb wood (fun7m palette)');
  const full = L.pixelModel('bow', 'Longbow');
  ok(full.boxes.length > limb.boxes.length, 'full bow has more than the limb');
  eq(full.anchors.stringX, 6.5, 'bow string anchor'); eq(full.anchors.arrowY, 8.5, 'bow arrow anchor');
}
eq(L.pixelKindFor(101), 'stick', 'the Stick item maps to the pixel stick');
eq(L.pixelKindFor(105), null, 'other items keep their form model');

// ================= A2. game.js builds the pixel meshes ==============
for (const fn of ['makeSword', 'makePickaxe', 'makeToolFP', 'makeGearToolTP', 'makeBowTP']) {
  const i = gameSrc.indexOf('function ' + fn + '(');
  ok(i >= 0, fn + ' exists');
  const body = gameSrc.slice(i, gameSrc.indexOf('\n}', i));
  ok(body.includes('pixelMesh('), fn + ' builds from pixelMesh');
  ok(!body.includes('CylinderGeometry'), fn + ' has no smooth cylinder parts left');
}
ok(gameSrc.includes('function pixelMesh(kind, tier, opts)'), 'pixelMesh builder exists');
ok(gameSrc.includes('a.add(makeGearToolTP(c.weapon))'), 'hero loadout uses the tier tool builder for every axe/shovel');
ok(gameSrc.includes('a.add(makeBowTP())'), 'hero loadout uses the pixel bow');
ok(gameSrc.includes('L.pixelKindFor(id)'), 'heldFormMesh routes pixel items');
// real code path: run the extracted builders under a THREE stub
{
  function vec3(x = 0, y = 0, z = 0) {
    return { x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; },
             setScalar(s) { this.x = this.y = this.z = s; return this; } };
  }
  class TGroup {
    constructor() { this.children = []; this.position = vec3(); this.rotation = vec3();
      this.scale = vec3(1, 1, 1); this.userData = {}; this.visible = true; this.parent = null; }
    add(...cs) { for (const c of cs) { c.parent = this; this.children.push(c); } return this; }
    remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); if (c) c.parent = null; return this; }
  }
  class TMesh extends TGroup { constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; } }
  const THREE = { Group: TGroup, Mesh: TMesh,
    BoxGeometry: class { constructor(w, h, d) { this.w = w; this.h = h; this.d = d; } },
    MeshLambertMaterial: class { constructor(o) { Object.assign(this, o || {}); } } };
  const extract = name => {
    const i = gameSrc.indexOf('function ' + name + '(');
    ok(i >= 0, 'extractable: ' + name);
    let d = 0; const j = gameSrc.indexOf('{', i); let k = j;
    for (; k < gameSrc.length; k++) { if (gameSrc[k] === '{') d++; else if (gameSrc[k] === '}') { d--; if (!d) break; } }
    return gameSrc.slice(i, k + 1);
  };
  const parts = ['pixelMesh', 'makeSword', 'makePickaxe', 'makeToolFP', 'makeGearToolTP', 'makeBowTP'].map(extract).join('\n');
  const sb = new Function('THREE', 'L', `
    const S = { camp: null, owned: {} };
    ${parts}
    return { pixelMesh, makeSword, makePickaxe, makeToolFP, makeGearToolTP, makeBowTP };`)(THREE, L);
  const PX = 1.22 / 16; // fun7m: PIXEL_WORLD_H in game.js (was 1.06 in fun7l)
  const sword = sb.makeSword('Diamond sword');
  const sm = L.pixelModel('sword', 'Diamond sword');
  eq(sword.userData.pixel, 'sword', 'FP/TP sword group is the pixel model');
  eq(sword.children.length, sm.boxes.length, 'sword mesh = one box per merged pixel run');
  {
    const b = sm.boxes[0], mesh = sword.children[0];
    near(mesh.geometry.w, (b[2] - b[0]) * PX, 'sword box width = pixel run x PX');
    near(mesh.geometry.d, sm.depth * PX, 'sword depth = thin extrusion');
    near(mesh.position.x, ((b[0] + b[2]) / 2 - sm.grip[0]) * PX, 'sword box sits grip-relative');
    eq(mesh.material.color, b[4], 'sword box colour = palette colour');
  }
  const pick = sb.makePickaxe('wood');
  eq(pick.children.length, L.pixelModel('pickaxe', 'wood').boxes.length, 'pickaxe mesh = pixel boxes');
  eq(pick.userData.tier, 'wood', 'pickaxe keeps its tier tag');
  const axe = sb.makeToolFP('Wood axe');
  eq(axe.userData.pixel, 'axe', 'FP wood axe is the pixel axe');
  const shovelTP = sb.makeGearToolTP('Stone shovel');
  eq(shovelTP.userData.pixel, 'shovel', 'TP stone shovel is the pixel shovel');
  const bow = sb.makeBowTP();
  eq(bow.userData.pixel, 'bow', 'TP bow is the pixel bow');
  eq(bow.children.length, L.pixelModel('bow', 'Longbow').boxes.length, 'TP bow = full drawing incl. string + arrow');
}

// ================= B. tool abilities + harvest levels ================
{
  const levels = Object.fromEntries(L.TOOLS.map(t => [t.id, t.level]));
  assert.deepEqual(levels, { hand: 0, wood: 1, stone: 2, iron: 3, gold: 3, diamond: 4 }); // fun7p: gold rose to iron's level (Mark: the gold pickaxe must mine gold)
  n++;
}
const CLS = [[5, 'axe'], [7, 'axe'], [30, 'axe'], [24, 'axe'], [152, 'axe'], [131, 'axe'], [139, 'axe'],
             [149, 'axe'], [151, 'axe'], [79, 'axe'], [111, 'axe'],
             [1, 'shovel'], [2, 'shovel'], [4, 'shovel'], [19, 'shovel'], [23, 'shovel'],
             [3, 'pick'], [10, 'pick'], [11, 'pick'], [12, 'pick'], [13, 'pick'], [20, 'pick'],
             [26, 'pick'], [29, 'pick'], [153, 'pick'], [80, 'pick'], [115, 'pick'], [8, 'pick'], [31, 'pick'],
             [17, 'none'], [18, 'none'], [27, 'none']];
for (const [id, cls] of CLS) eq(L.blockToolClass(id), cls, 'tool class of ' + L.itemName(id));
const HARVEST = [
  ['hand', 10, false], ['hand', 3, true], ['hand', 11, false],
  ['wood', 10, true], ['wood', 11, false], ['wood', 12, false],
  ['stone', 11, true], ['stone', 12, false], ['stone', 13, false], ['stone', 20, true],
  ['gold', 11, true], ['gold', 12, true], ['gold', 13, true], // fun7p: gold (level 3) harvests gold + diamond ore
  ['iron', 12, true], ['iron', 13, true], ['iron', 20, true],
  ['diamond', 10, true], ['diamond', 11, true], ['diamond', 12, true], ['diamond', 13, true],
];
for (const [tool, id, want] of HARVEST)
  eq(L.canHarvest(tool, id), want, tool + ' pickaxe harvests ' + L.itemName(id) + ' = ' + want);
eq(L.requiredTool(10).name, 'Wood Pickaxe', 'coal needs a wood pickaxe');
eq(L.requiredTool(11).name, 'Stone Pickaxe', 'iron ore needs a stone pickaxe');
eq(L.requiredTool(12).name, 'Iron Pickaxe', 'gold ore needs an iron pickaxe');
eq(L.requiredTool(13).name, 'Iron Pickaxe', 'diamond ore needs an iron pickaxe');
eq(L.requiredTool(20).name, 'Stone Pickaxe', 'crystal needs a stone pickaxe');
eq(L.requiredTool(3), null, 'plain stone has no gate');
const SPEED = [
  // [tool, weapon, block, expected]
  ['hand', '', 3, 1], ['wood', '', 3, 2], ['diamond', '', 3, 10],       // pick class, pick in hand
  ['hand', '', 5, 1], ['wood', '', 5, 1], ['diamond', '', 5, 2.5],      // axe class, no axe: capped
  ['diamond', 'Iron axe', 5, 30], ['hand', 'Wood axe', 5, 1.7],         // the right axe in hand
  ['stone', 'Stone axe', 7, 3.2 * 2.3],
  ['hand', '', 2, 1], ['wood', '', 2, 1], ['iron', 'Iron shovel', 2, 15], // shovel class
  ['wood', '', 11, 0.6], ['stone', '', 11, 3.2],                        // gate: slow grind below level
  ['gold', '', 12, 7], ['iron', '', 12, 5], ['diamond', '', 13, 10], ['hand', '', 10, 0.3], // fun7p: gold on gold ore is ungated now — full speed 7
  ['diamond', 'Iron axe', 3, 3.5],                                      // wrong tool in hand: 0.35x
  ['diamond', 'Iron sword', 3, 5],                                      // weapon in hand: 0.5x
  ['diamond', 'Longbow', 5, 0.8], ['diamond', 'Iron shovel', 5, 0.8],   // non-matching gear on wood
  ['diamond', '', 18, 0],                                               // bedrock never breaks
  ['wood', '', 9999, 2],                                                // unknown block: neutral pick speed
  ['stone', '', undefined, 3.2],                                        // no target yet: neutral pick speed
];
for (const [tool, wpn, id, want] of SPEED)
  near(L.toolSpeedFor(tool, wpn, id), want, 'speed ' + tool + '/' + (wpn || 'pick') + ' on ' + id);
{
  const gated = L.mineHint('wood', '', 12);
  eq(gated.gated, true, 'wood pickaxe is gated from gold ore');
  eq(gated.needName, 'Iron Pickaxe', 'hint names the needed pickaxe');
  eq(gated.name, 'Gold Ore', 'hint names the block');
  near(gated.speed, L.toolSpeedFor('wood', '', 12), 'hint speed = the swing speed (one source)');
  const open = L.mineHint('iron', '', 12);
  eq(open.gated, false, 'iron pickaxe is not gated from gold ore');
  eq(L.mineHint('hand', '', 9999), null, 'hint is null for unknown blocks');
}
// the beginner ladder can never soft-lock: each rung is reachable
{
  const tool = id => L.TOOLS.find(t => t.id === id);
  ok(L.toolSpeedFor('hand', '', 5) >= 1, 'bare hands still break logs at full base speed');
  ok(Object.keys(tool('wood').craft).every(id => L.canHarvest('hand', +id)), 'wood pickaxe is craftable from hand-gathered material');
  ok(L.canHarvest('wood', 3) && L.canHarvest('wood', 10), 'wood pickaxe opens stone + coal');
  ok(Object.keys(tool('stone').craft).every(id => L.canHarvest('wood', +id)), 'stone pickaxe craftable with a wood pickaxe');
  ok(L.canHarvest('stone', 11), 'stone pickaxe harvests the iron ore the iron pickaxe is crafted from');
  ok(Object.keys(tool('iron').craft).every(id => L.canHarvest('stone', +id)), 'iron pickaxe craftable with a stone pickaxe');
  ok(L.canHarvest('iron', 12) && L.canHarvest('iron', 13), 'iron pickaxe opens gold + diamond ore');
  ok(Object.keys(tool('diamond').craft).every(id => L.canHarvest('iron', +id)), 'diamond pickaxe craftable with an iron pickaxe');
}
// game.js wiring: one speed source, the gate in breakBlock (fun7q: the label is gone)
ok(gameSrc.includes('L.toolSpeedFor(S.tool, camp().weapon, blockId)'), 'miningSpeedMul reads L.toolSpeedFor');
ok(gameSrc.includes('const harvest = L.dropFor(S.tool, hit.id);'), 'breakBlock computes the drop rule (fun7p: L.dropFor)');
ok(gameSrc.includes('if (harvest) spawnPickup('), 'gated ore spawns no drop');
/* fun7q (Mark 2026-12-30 23:03): the world no longer narrates —
   the target label and the explanatory no-drop toast are REMOVED.
   The drop RULE (dropFor/mineHint as logic) stays; only the
   on-screen text went away. Descriptions live in the craft cards. */
ok(!gameSrc.includes("no drop: drop needs "), 'fun7q: no explanatory no-drop toast after a gated break');
ok(!gameSrc.includes("hint.name + ' — drop: ' + hint.needName + ' or better'"), 'fun7q: no target label states the drop condition');
ok(!gameSrc.includes("L.mineHint(S.tool, camp().weapon, hit.id)"), 'fun7q: the frame loop no longer labels the target from mineHint');
ok(!gameSrc.includes('targetlabel'), 'fun7q: game.js never touches a target label element');
ok(!indexSrc.includes('id="targetlabel"'), 'fun7q: index.html has no target label element');
ok(!indexSrc.includes('#targetlabel'), 'fun7q: no target label styles remain');
// sword damage / bow / shield abilities were already real — pin them
ok(L.gearDamage('Diamond sword') === 8 && L.gearDamage('Wood sword') === 2, 'swords keep their damage ladder');
ok(L.GEAR.find(g => g.id === 'Longbow').damage === 3, 'the longbow keeps its ranged damage');
ok(L.GEAR.find(g => g.id === 'Shield').effect.includes('block'), 'the shield keeps its block effect');

// ================= C. icon coverage ==================================
{
  // the root cause, pinned structurally: both atlas classes must carry
  // their image with !important + an explicit size, like .craft-art
  const rule = cls => {
    const i = cssSrc.indexOf('.' + cls + '{');
    ok(i >= 0, '.' + cls + ' rule exists');
    return cssSrc.slice(i, cssSrc.indexOf('}', i));
  };
  for (const cls of ['rec-art', 'craft-art']) {
    const r = rule(cls);
    ok(/background-image:url\([^)]*\)!important/.test(r), '.' + cls + ' background-image is !important (the fun7l root-cause fix)');
    ok(r.includes('background-size:400% 400%!important'), '.' + cls + ' background-size is !important');
    ok(r.includes('width:64px') && r.includes('height:64px'), '.' + cls + ' has an explicit 64px box');
  }
  // both embedded atlases are intact WebP payloads
  for (const cls of ['rec-art', 'craft-art']) {
    const m = cssSrc.match(new RegExp('\\.' + cls + '\\{background-image:url\\(["\']?data:image/webp;base64,([A-Za-z0-9+/=]+)'));
    ok(!!m, '.' + cls + ' embeds a WebP atlas');
    const buf = Buffer.from(m[1], 'base64');
    ok(buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP', '.' + cls + ' atlas is a real WebP');
    eq(buf.readUInt32LE(4) + 8, buf.length, '.' + cls + ' atlas RIFF size matches the payload');
    ok(buf.length > 10000, '.' + cls + ' atlas is a real image payload (' + buf.length + ' B)');
  }
  // filled-cell manifests, verified by decoding the shipped atlases
  // on 2026-12-30: beginner atlas cells 0-10 hold portraits (11-15
  // are the unused dark tail), craft atlas cells 0-15 all hold art.
  const REC_FILLED = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const CRAFT_FILLED = new Set([...Array(16).keys()]);
  const grab = name => {
    const m = gameSrc.match(new RegExp('const ' + name + '\\s*=\\s*(\\{[^}]*\\})'));
    ok(!!m, name + ' table exists in game.js');
    return Function('return ' + m[1])();
  };
  const RECIPE_ART2 = grab('RECIPE_ART2'), SMELT_ART = grab('SMELT_ART'), RECIPE_ART = grab('RECIPE_ART');
  for (const [k, v] of Object.entries(RECIPE_ART2)) ok(REC_FILLED.has(v), 'recipe portrait ' + k + ' -> filled beginner cell ' + v);
  for (const [k, v] of Object.entries(SMELT_ART)) ok(REC_FILLED.has(v), 'smelt portrait ' + k + ' -> filled beginner cell ' + v);
  for (const [k, v] of Object.entries(RECIPE_ART)) ok(CRAFT_FILLED.has(v), 'recipe art ' + k + ' -> filled craft cell ' + v);
  // every gear item: exactly one art source, pointing at a filled cell
  for (const g of L.GEAR) {
    ok((g.art != null) !== (g.art2 != null), g.id + ' has exactly one art source');
    if (g.art != null) ok(CRAFT_FILLED.has(g.art), g.id + ' craft cell ' + g.art + ' is filled');
    if (g.art2 != null) ok(REC_FILLED.has(g.art2), g.id + ' beginner cell ' + g.art2 + ' is filled');
  }
  ok(gameSrc.includes("g.art2!=null?beginnerArt(g.art2):craftArt(g.art)"), 'gear cards render art2 via beginnerArt');
  // the form-icon channel: every item id resolves a real icon
  let iconCount = 0;
  for (const id of [...Object.keys(L.BLOCKS), ...Object.keys(L.ITEMS)]) {
    ok(L.itemIcon(+id) !== null, 'itemIcon resolves for ' + L.itemName(+id));
    iconCount++;
  }
  ok(iconCount >= 146, 'icon audit covered the full set (' + iconCount + ' ids)');
  // pickaxe cards use ITEM_ART cells inside the 4x4 frontier atlas
  const ITEM_ART = grab('ITEM_ART');
  for (const [k, v] of Object.entries(ITEM_ART))
    ok(Number.isInteger(v) && v >= 0 && v <= 15, 'ITEM_ART ' + k + ' is a valid 4x4 cell');
}

console.log('fun7l.test.cjs: ' + n + ' assertions passed');
