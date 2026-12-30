'use strict';
// fun7m (2026-12-30, Mark on the fun7l pixel held models: "Alakul
// alakul de meg nem az igazi, finomitsd" — shaping up, not quite the
// real thing yet, refine it). The refinement, four directions:
//   1. Proportions/size: the sprite renders larger (PIXEL_WORLD_H
//      1.06 -> 1.22) and every FP/TP scale grew, so the held item
//      fills the lower-right of the view like the reference.
//   2. Silhouettes redrawn bolder: 5px sword blade with a dark
//      outline side, 10px crossguard, two-row pickaxe head band,
//      bigger axe head, 8px shovel blade, two-pixel bow limbs.
//   3. Tier palettes re-spread: bigger light/mid/dark distance per
//      material, diamond brightest, wood mattest.
//   4. Grip: per-kind extrusion depth (3px bladed tools) and grip
//      points re-seated on the handle pixels of the new drawings —
//      the model origin IS the grip, so swing rotation pivots there.
// All drawings and palettes remain our own; no external asset.
// Run: node fun7m.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('./logic.js');
const gameSrc = fs.readFileSync(__dirname + '/game.js', 'utf8');
const indexSrc = fs.readFileSync(__dirname + '/index.html', 'utf8');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const eq = (a, b, msg) => { assert.equal(a, b, msg); n++; };
const near = (a, b, msg) => { assert.ok(Math.abs(a - b) < 1e-9, msg + ' (' + a + ' vs ' + b + ')'); n++; };

// ================= 1. size: sprite + scales =======================
const wh = gameSrc.match(/const PIXEL_WORLD_H = ([\d.]+);/);
ok(!!wh, 'game.js declares PIXEL_WORLD_H');
const WORLD_H = parseFloat(wh[1]);
near(WORLD_H, 1.22, 'pixel sprite renders 1.22 world units tall (fun7l: 1.06)');
{
  const px = gameSrc.match(/const PX = ([\d.]+) \/ 16;/);
  ok(!!px && Math.abs(parseFloat(px[1]) - WORLD_H) < 1e-9, 'pixelMesh pixel size equals PIXEL_WORLD_H / 16 (one size, two spellings)');
}
ok(gameSrc.includes('fit / 1.22'), 'the stick fit scaling uses the same sprite height (no stale 1.06)');
ok(!gameSrc.includes('1.06 / 16') && !gameSrc.includes('fit / 1.06'), 'no fun7l sprite size left in game.js');
// effective FP heights in the portrait view (heldPlacement scale 0.52):
// fun7l sword was 1.06*0.78*0.52 = 0.43 — the refinement must clear 0.58.
const fpScale = L.heldPlacement(0.46).scale;
near(fpScale, 0.52, 'portrait held-group scale unchanged');
ok(WORLD_H * L.fpGearPose('Diamond sword').scale * fpScale >= 0.58,
   'FP sword effective height >= 0.58 (fun7l: 0.43)');
ok(WORLD_H * L.fpGearPose('pickaxe').scale * fpScale >= 0.46,
   'FP pickaxe effective height >= 0.46 (fun7l: 0.33)');
// TP scales in the builders — fun7n RE-SIZED these down (Mark's photo:
// the TP held sprite loomed in front of the character); the fun7m
// values live on in FP only. Current TP pins are asserted here so this
// file stays the scale ledger; fun7n.test.cjs measures the geometry.
ok(gameSrc.includes('sw.scale.setScalar(.74);a.add(sw)'), 'hero sword TP scale is .74 (fun7m: .95, fun7n re-size)');
ok(gameSrc.includes('model = makeSword(p.wpn); sc = 0.74;'), 'peer sword TP scale is 0.74 (fun7m: 0.95, fun7n re-size)');
{
  const toolFP = gameSrc.slice(gameSrc.indexOf('function makeToolFP('), gameSrc.indexOf('function makeBowTP('));
  ok(toolFP.includes('setScalar(0.88)'), 'FP axe/shovel scale is 0.88 (fun7l: 0.72)');
  const gearTP = gameSrc.slice(gameSrc.indexOf('function makeGearToolTP('), gameSrc.indexOf('function makeShieldFP('));
  ok(gearTP.includes('setScalar(0.74)'), 'TP axe/shovel scale is 0.74 (fun7m: 0.95, fun7n re-size)');
  const bowTP = gameSrc.slice(gameSrc.indexOf('function makeBowTP('), gameSrc.indexOf('function makeGearToolTP('));
  ok(bowTP.includes('setScalar(0.78)'), 'TP bow scale is 0.78 (fun7m: 1.02, fun7n re-size)');
}
// TP sword world length: sprite x scale. fun7m pushed this to
// 1.22*0.95 = 1.16 (65% of the avatar) — fun7n pulled TP back to the
// reference band: 1.22*0.74 = 0.90, ~50% of avatar height.
ok(WORLD_H * 0.74 >= 0.85 && WORLD_H * 0.74 <= 0.95, 'TP sword renders ~0.90 world units long (fun7n band; fun7m: 1.16)');

// ================= 2. bolder silhouettes ===========================
const G = L.PIXEL_GRIDS;
const span = (row, keys) => {
  let lo = 99, hi = -1;
  for (let c = 0; c < 16; c++) if (keys.includes(row[c])) { lo = Math.min(lo, c); hi = Math.max(hi, c); }
  return hi < 0 ? 0 : hi - lo + 1;
};
// sword: 5px blade, 10px crossguard, pointed stepped tip
eq(span(G.sword[5], 'EBFD'), 5, 'sword blade is 5px wide (fun7l: 4)');
eq(span(G.sword[10], 'GJ'), 10, 'sword crossguard spans 10px (fun7l: 6)');
ok(span(G.sword[0], 'EB') < span(G.sword[1], 'EBF') && span(G.sword[1], 'EBF') < span(G.sword[2], 'EBFD'),
   'sword tip steps wider row by row (a point, not a flat top)');
ok(G.sword.slice(2, 10).every(r => r.includes('D')), 'every full blade row carries the dark outline side');
// pickaxe: two-row head band, head spans 10px, prongs end in dark tips
eq(span(G.pickaxe[1], 'LM'), 10, 'pickaxe head band spans 10px');
ok(G.pickaxe[5].includes('D'), 'pickaxe prong tips are drawn (dark D row)');
eq(span(G.pickaxe[10], 'HW'), 2, 'pickaxe handle is 2px thick (fun7l: 2px neck, 1px visual weight)');
// axe: the head spans 9px on its wide rows, edge column present
eq(span(G.axe[2], 'PME'), 9, 'axe head spans 9px on the wide rows (fun7l: 8, set back from the edge)');
ok(G.axe.slice(1, 6).every(r => { const last = Math.max(r.lastIndexOf('E'), r.lastIndexOf('M'), r.lastIndexOf('P')); return r[last] === 'E' && last >= 13; }),
   'axe cutting edge is the outermost filled pixel of every head row');
// shovel: 8px blade
eq(span(G.shovel[1], 'LMD'), 8, 'shovel blade spans 8px (fun7l: 6)');
// bow: two-pixel limbs
ok(G.bow.some(r => r.includes('WW')), 'bow limbs are two pixels thick');
// merged box counts after the redraw (phone-sane, chunkier sword)
eq(L.pixelModel('sword', 'Diamond sword').boxes.length, 59, 'sword is 59 merged boxes (fun7l: 43)');
for (const [kind, tier] of [['pickaxe', 'wood'], ['axe', 'Wood axe'], ['shovel', 'Wood shovel'], ['bow', 'Longbow'], ['stick', 'stick']]) {
  const c = L.pixelModel(kind, tier).boxes.length;
  ok(c >= 12 && c <= 120, kind + ' box count stays phone-sane (' + c + ')');
}

// ================= 3. tier palette spread ==========================
const lum = hex => {
  const r = (hex >> 16 & 255) / 255, g = (hex >> 8 & 255) / 255, b = (hex & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
for (const [kind, lightKey, darkKey] of [['sword', 'E', 'D'], ['pickaxe', 'L', 'D']]) {
  for (const [tier, pal] of Object.entries(L.PIXEL_PALETTES[kind])) {
    ok(lum(pal[lightKey]) - lum(pal[darkKey]) >= 0.45,
       kind + '/' + tier + ' light-to-dark spread >= 0.45 (fun7l wood sword: ~0.29)');
  }
}
// diamond is the brightest blade, wood the mattest
ok(lum(L.PIXEL_PALETTES.sword['Diamond sword'].E) > lum(L.PIXEL_PALETTES.sword['Iron sword'].E) - 0.02 &&
   lum(L.PIXEL_PALETTES.sword['Diamond sword'].B) > lum(L.PIXEL_PALETTES.sword['Wood sword'].B),
   'diamond blade out-brightens the lower tiers');
ok(lum(L.PIXEL_PALETTES.sword['Wood sword'].B) < lum(L.PIXEL_PALETTES.sword['Stone sword'].B),
   'wood is the mattest sword blade');
// no two sword tiers share a blade colour set (the tier reads at a glance)
{
  const sets = Object.entries(L.PIXEL_PALETTES.sword).map(([t, p]) => [t, [p.E, p.B, p.F, p.D].join(',')]);
  for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++)
    ok(sets[i][1] !== sets[j][1], 'sword tiers ' + sets[i][0] + ' / ' + sets[j][0] + ' have distinct blade colours');
}

// ================= 4. depth + grip seating =========================
eq(L.PIXEL_DEPTHS.sword, 3, 'sword extrudes 3px (fun7l: 2)');
eq(L.PIXEL_DEPTHS.pickaxe, 3, 'pickaxe extrudes 3px');
eq(L.PIXEL_DEPTHS.axe, 3, 'axe extrudes 3px');
eq(L.PIXEL_DEPTHS.shovel, 3, 'shovel extrudes 3px');
eq(L.PIXEL_DEPTHS.bow, 2, 'bow stays at the slim 2px');
eq(L.PIXEL_DEPTHS.stick, 2, 'stick stays at the slim 2px');
for (const kind of Object.keys(G)) {
  const m = L.pixelModel(kind, Object.keys(L.PIXEL_PALETTES[kind])[0]);
  eq(m.depth, L.PIXEL_DEPTHS[kind], kind + ' model depth comes from PIXEL_DEPTHS');
  // the grip point (the model's origin, the swing pivot) sits ON a
  // filled handle pixel of the drawing — the fist wraps a real part
  // of the tool, the blade never floats ahead of the hand.
  const col = Math.floor(m.grip[0]), row = 15 - Math.floor(m.grip[1]);
  ok(G[kind][row][col] !== '.', kind + ' grip point sits on a filled pixel (' + G[kind][row][col] + ')');
}
// sword grip is on the handle BELOW the crossguard (rows 12-14)
{
  const m = L.pixelModel('sword', 'Wood sword');
  const row = 15 - Math.floor(m.grip[1]);
  ok(row >= 12 && row <= 14, 'sword grip row is the handle, below the guard');
}

// ================= cache-bust ======================================
ok(indexSrc.includes('logic.js?v=fun7r') && indexSrc.includes('game.js?v=fun7r'), 'cache-bust is fun7m');

console.log('fun7m.test.cjs: ' + n + ' assertions passed');
