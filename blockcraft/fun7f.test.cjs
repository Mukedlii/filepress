'use strict';
// fun7f (2026-12-29, Mark 00:43–00:51 with photos + Minecraft
// reference videos): a full FORM-MATCH audit — icon = hand = ground
// = PLACED shape — plus the three photographed bugs:
//  1. quick-bar cells showed stairs/slabs as plain material cubes
//     and truncated every label to its first word ("Planks" for
//     Planks Stairs, two different stairs both "Stone").
//  2. selecting the Gold bar and pressing PLACE produced an
//     error-style toast ("it is a hand item, not a block") that sat
//     ON the Grinch boss bar — root cause: turbo.css (loaded after
//     the inline style) overrode #toast to top:171px on phones,
//     exactly the boss bar's 168–204px band.
//  3. the Flowers icon showed a flower, but placing it produced a
//     flower-patterned FULL CUBE.
// Audit method: for every block/item id compare (i) the icon
// descriptor boxes, (ii) the itemForm boxes (hand + pickup), (iii)
// the world-render boxes (BLOCKS[id].boxes, what buildGeometry
// emits). Plus a renderer-level audit that found a fourth bug:
// a full cube's face was culled against ANY non-transparent
// neighbour, so floors/walls lost a whole 1×1 face around every
// thin placed shape (door, sign, ladder — and the new flower).
// Run: node fun7f.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('./logic.js');
const gameSrc = fs.readFileSync(__dirname + '/game.js', 'utf8');
const htmlSrc = fs.readFileSync(__dirname + '/index.html', 'utf8');
const cssSrc = fs.readFileSync(__dirname + '/turbo.css', 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const FULL = [[0, 0, 0, 1, 1, 1]];
const geo = boxes => boxes.map(b => b.slice(0, 6).join(',')).sort().join('|');

// ================= A. the form-match audit ==========================
const allIds = [...Object.keys(L.BLOCKS).map(Number), ...Object.keys(L.ITEMS).map(Number)].sort((a, b) => a - b);
const worldBoxesOf = id => L.BLOCKS[id] ? (L.BLOCKS[id].boxes || FULL) : L.itemForm(id).boxes;
for (const id of allIds) {
  const form = L.itemForm(id);
  ok(!!form && form.boxes.length > 0, 'audit: form exists for ' + id + ' (' + L.itemName(id) + ')');
  ok(geo(worldBoxesOf(id)) === geo(form.boxes),
     'audit: world render boxes == hand/ground form boxes for ' + id + ' (' + L.itemName(id) + ')');
  const icon = L.itemIcon(id);
  ok(!!icon, 'audit: icon exists for ' + id);
  if (id === 149) {
    // named exception: the bed icon adds ONE pillow box — the placed
    // bed is a 149+150 pair and the pillow sits on the head cell
    // (150), whose own icon geometry matches its form exactly.
    const extra = icon.boxes.map(b => b.b.join(',')).filter(k => !geo(form.boxes).split('|').includes(k));
    ok(icon.boxes.length === form.boxes.length + 1 && extra.length === 1,
       'audit: bed icon = form + the one pillow box of the placed pair');
  } else {
    ok(geo(icon.boxes.map(b => b.b)) === geo(form.boxes),
       'audit: icon geometry == form geometry for ' + id + ' (' + L.itemName(id) + ')');
  }
}
// the photographed mismatches, one by one
ok(geo(worldBoxesOf(23)) !== geo(FULL) && L.itemForm(23).boxes.length === 4,
   'flowers: placed form is a 4-box plant (stem + 3 heads), not a cube');
ok(L.BLOCKS[23].passable === true && Array.isArray(L.shapeBoxes(23)) && L.shapeBoxes(23).length === 0,
   'flowers: walk-through, no collision (plant rules)');
ok(geo(worldBoxesOf(28)) !== geo(FULL) && L.itemForm(28).boxes.length === 3 &&
   Array.isArray(L.shapeBoxes(28)) && L.shapeBoxes(28).length === 0,
   'torch: placed form is stick + flame + core, still passable');
ok(L.itemForm(25).boxes.length === 3 && L.itemForm(25).boxes.every(b => (b[3] - b[0]) < 1 || (b[5] - b[2]) < 1),
   'cactus: slimmer body + arm boxes, no full-width box');
ok(L.shapeBoxes(25).length === 3, 'cactus: its slim boxes are its collision');
for (const lad of [144, 145, 146, 147])
  ok(L.itemForm(lad).boxes.length === 6, 'ladder ' + lad + ': 2 rails + 4 rungs in the world form');
// flowers still mine in one tap and drop themselves; the mining ray
// is cell-based, so a plant with no collision stays hittable
{
  const w = new Map();
  const get = (x, y, z) => w.get(x + ',' + y + ',' + z) || 0;
  w.set('5,10,5', 23); w.set('5,9,5', 1);
  const hit = L.raycast(get, 5.5, 12.5, 5.5, 0, -1, 0, 5);
  ok(!!hit && hit.id === 23, 'flowers: mining ray still hits the plant cell');
  ok(L.BLOCKS[23].drop === 23 && L.BLOCKS[23].hard <= 0.1, 'flowers: drops itself, breaks instantly');
  ok(L.aabbCollides(get, { x: 5.5, y: 10, z: 5.5 }) === false, 'flowers: the player walks through the plant');
  w.set('7,10,5', 25);
  ok(L.aabbCollides(get, { x: 7.5, y: 10, z: 5.5 }) === true, 'cactus: the player still bumps into the cactus');
}
// stair icons carry the step profile marks, on the profile face
for (let m = 0; m < 5; m++) {
  const d0 = L.itemIcon(L.stairId(m, 0)), d2 = L.itemIcon(L.stairId(m, 2));
  ok(d0.marks.length >= 2 && d0.marks.every(mk => mk.axis === 'z'), 'stairs dir0 (' + L.itemName(L.stairId(m, 0)) + '): step marks on the front face');
  ok(d2.marks.length >= 2 && d2.marks.every(mk => mk.axis === 'x'), 'stairs dir2: step marks on the side face');
}

// ================= B. renderer face-coverage ========================
function extract(name) {
  const i = gameSrc.indexOf('function ' + name + '(');
  ok(i >= 0, 'extract: ' + name);
  let d = 0; const start = gameSrc.indexOf('{', i);
  for (let j = start; j < gameSrc.length; j++) {
    if (gameSrc[j] === '{') d++;
    else if (gameSrc[j] === '}') { d--; if (!d) return gameSrc.slice(i, j + 1); }
  }
  throw new Error('unbalanced ' + name);
}
const facesCode = gameSrc.slice(gameSrc.indexOf('const FACES'), gameSrc.indexOf('];', gameSrc.indexOf('const FACES')) + 2);
{
  const data = new Uint8Array(L.W * L.H * L.D);
  const world = { data };
  const getB = (x, y, z) => L.inBounds(x, y, z) ? data[L.idx(x, y, z)] : 0;
  class BG { constructor() { this.attrs = {}; } setAttribute(nm, a) { this.attrs[nm] = a.array; } setIndex(a) { this.index = a; } }
  const THREE = { BufferGeometry: BG, Float32BufferAttribute: class { constructor(a) { this.array = a; } } };
  const { buildGeometry } = new Function('L', 'world', 'getB', 'ATLAS_COLS', 'THREE',
    [facesCode, extract('buildGeometry'), 'return { buildGeometry };'].join('\n'))(L, world, getB, 8, THREE);
  const set = (x, y, z, id) => { data[L.idx(x, y, z)] = id; };
  function faceQuads(x, y, z, axis, plane) {
    // count FULL 1×1 faces at the plane over this cell — the four
    // corners must span the whole cell, so a thin decor box's own
    // little bottom face can never pose as the ground's top face
    const g = buildGeometry(false, x - 1, z - 1, x + 2, z + 2);
    const pos = g.attrs.position, ia = g.index; let found = 0;
    const others = [0, 1, 2].filter(a => a !== axis), base = [x, y, z];
    for (let q = 0; q < ia.length; q += 6) {
      const pts = [ia[q], ia[q + 1], ia[q + 2], ia[q + 4]].map(v => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]);
      if (!pts.every(p => p[axis] === plane)) continue;
      const spans = others.every(a => {
        const vs = pts.map(p => p[a]);
        return Math.min(...vs) === base[a] && Math.max(...vs) === base[a] + 1;
      });
      if (spans) found++;
    }
    return found;
  }
  for (let x = 20; x < 26; x++) for (let z = 20; z < 26; z++) set(x, 10, z, 1);
  const topOf = id => { set(22, 11, 22, id); const r = faceQuads(22, 10, 22, 1, 11); set(22, 11, 22, 0); return r; };
  ok(topOf(0) === 1, 'renderer: ground top face drawn under air');
  ok(topOf(23) === 1, 'renderer: ground top face survives under the flower plant');
  ok(topOf(28) === 1, 'renderer: ground top face survives under a torch');
  ok(topOf(151) === 1, 'renderer: ground top face survives under a sign');
  ok(topOf(131) === 1, 'renderer: ground top face survives beside a door leaf');
  ok(topOf(79) === 0, 'renderer: ground top face still culled under a bottom slab (full coverage)');
  ok(topOf(6) === 0, 'renderer: ground top face still culled under a full cube (leaves)');
  for (let x = 20; x < 26; x++) for (let y = 9; y < 14; y++) set(x, y, 30, 3);
  const frontOf = id => { set(22, 11, 31, id); const r = faceQuads(22, 11, 30, 2, 31); set(22, 11, 31, 0); return r; };
  ok(frontOf(144) === 1, 'renderer: wall face survives behind a ladder');
  ok(frontOf(3) === 0, 'renderer: wall face still culled against a full stone cube');
  ok(frontOf(8) === 1, 'renderer: wall face still drawn against glass (transparent rule kept)');
}

// ================= C. quick-bar labels + PLACE state ================
class El {
  constructor(tag) {
    this.tagName = (tag || 'div').toUpperCase();
    this.children = []; this.className = ''; this._innerHTML = '';
    this.textContent = ''; this.style = {}; this.onclick = null;
    this.scrollTop = 0; this.scrollLeft = 0; this.dataset = {}; this.disabled = false;
    this._listeners = {}; this._toggles = []; this._small = { textContent: '' };
  }
  set innerHTML(v) { this._innerHTML = String(v); if (v === '') this.children = []; }
  get innerHTML() { return this._innerHTML; }
  appendChild(c) { this.children.push(c); return c; }
  addEventListener(t, fn) { this._listeners[t] = fn; }
  querySelector(sel) { return sel === 'small' ? this._small : new El('span'); }
  setAttribute() {}
  get classList() { const self = this; return { add() {}, remove() {}, toggle(c, on) { self._toggles.push([c, on]); } }; }
}
const bodies = {};
const documentStub = {
  createElement(tag) {
    if (tag === 'canvas') return { width: 0, height: 0, getContext: () => ({ drawImage() {} }), toDataURL: () => 'data:stub' };
    return new El(tag);
  },
  getElementById(id) { return bodies[id] || (bodies[id] = new El('div')); },
  addEventListener() {}, querySelectorAll() { return []; },
};
function extractConst(nm) {
  const i = gameSrc.indexOf('const ' + nm + ' =');
  ok(i >= 0, 'extractConst: ' + nm);
  let d = 0;
  for (let j = i; j < gameSrc.length; j++) {
    const c = gameSrc[j];
    if (c === '{' || c === '[') d++;
    else if (c === '}' || c === ']') { d--; if (!d) return gameSrc.slice(i, j + 1) + ';'; }
  }
  throw new Error('unbalanced const ' + nm);
}
function buildStrip(S) {
  const code = [
    'const TILE = 32, ATLAS_COLS = 8;',
    'const tileCache = new Map();',
    'const atlas = { canvas: {} };',
    'const formTexCache = new Map();',
    'const HOTBAR_BASE = [2,3,7,5,8,9,14,16]; let HOTBAR = HOTBAR_BASE.slice();',
    'let selSlot = 0; let selId = HOTBAR[0]; let hotbarScroll = 0, hotbarReveal = false, hbDrag = null; const room = null;',
    'const sfx = { pop(){} };',
    'function setActionMode(){}',
    'function toast(){}',
    'const THREE = { Group: class { constructor(){ this.children=[]; } add(c){ this.children.push(c); } },',
    '  Mesh: class { constructor(g,m){ this.geometry=g; this.material=m; this.position={ set(){} }; } },',
    '  BoxGeometry: class { constructor(w,h,d){ this.w=w; this.h=h; this.d=d; } },',
    '  MeshLambertMaterial: class { constructor(o){ Object.assign(this,o||{}); this.color={ setRGB(){} }; } },',
    '  MeshBasicMaterial: class { constructor(o){ Object.assign(this,o||{}); } } };',
    'const scene = { add(){} };',
    'function $(id){ return document.getElementById(id); }',
    'function eatFood(){}',
    'const BLOCK_COLOR = {};',
    extractConst('ITEM_ART'),
    extract('artStyle'), extract('itemArt'),
    extract('scrollKeep'), extract('scrollRestore'),
    extract('tileDataURL'), extract('invIcon'), extract('toolDef'), extract('durBarHtml'),
    extract('formTileMat'), extract('formMesh'),
    extract('hotbarEligible'), extract('hotbarIds'), extract('syncHotbar'), extract('selectHotbarId'),
    extract('renderHotbar'), extract('renderInventory'),
    'return { renderHotbar, selectHotbarId,',
    '  hb: () => document.getElementById("hotbar"),',
    '  bp: () => document.getElementById("btn-place"),',
    '  selId: () => selId };',
  ].join('\n');
  return new Function('L', 'S', 'document', code)(L, S, documentStub);
}
{
  const S = L.defaultState();
  for (const r of L.RECIPES) for (const [id, c] of Object.entries(r.needs)) S.inv[id] = (S.inv[id] || 0) + c * 2;
  for (const r of L.RECIPES) L.doCraft(S, r);
  S.inv[26] = 5; S.inv[106] = 1; // sandstone block + a gold bar in the bag
  const W = buildStrip(S);
  W.selectHotbarId(26); // sandstone is not PLACEABLE-listed; it enters
  // the strip exactly the way it did on Mark's phone — a bag tap
  W.renderHotbar();
  const labelOf = new Map();
  for (const cell of W.hb().children) {
    const m = /<div class="nm" style="font-size:(\d+)px">([^<]*)<\/div>/.exec(cell.innerHTML);
    ok(!!m, 'quick bar: cell ' + cell.dataset.hbId + ' carries a sized full-name label');
    if (m) labelOf.set(Number(cell.dataset.hbId), { fs: Number(m[1]), text: m[2] });
  }
  for (const [id, lb] of labelOf)
    ok(lb.text === L.itemName(id), 'quick bar: label of ' + id + ' is the FULL name ("' + lb.text + '")');
  for (let m = 0; m < 5; m++) {
    const slab = labelOf.get(L.slabId(m, false)), stair = labelOf.get(L.stairId(m, 0));
    ok(!!slab && slab.text.includes('Slab'), 'quick bar: slab label says Slab (' + (slab && slab.text) + ')');
    ok(!!stair && stair.text.includes('Stairs'), 'quick bar: stairs label says Stairs (' + (stair && stair.text) + ')');
    const matId = L.FUN7_MATS[m];
    const block = labelOf.get(matId);
    ok(!!block && block.text !== slab.text && block.text !== stair.text && slab.text !== stair.text,
       'quick bar: block / slab / stairs of ' + L.itemName(matId) + ' are three different labels');
  }
  // PLACE button mirrors the selection: hand item -> IN HAND + dimmed
  W.selectHotbarId(106); W.renderHotbar();
  const bp = W.bp();
  ok(bp._toggles.some(([c, on]) => c === 'handitem' && on === true), 'PLACE button: handitem state ON for the gold bar');
  ok(bp._small.textContent === 'IN HAND', 'PLACE button: label reads IN HAND for the gold bar');
  W.selectHotbarId(3); W.renderHotbar();
  ok(bp._toggles.some(([c, on]) => c === 'handitem' && on === false), 'PLACE button: handitem state OFF for a block');
  ok(bp._small.textContent === 'PLACE', 'PLACE button: label reads PLACE for a block');
}

// ================= D. placeBlock: hand items stay quiet =============
{
  const code = [
    'const room = null;',
    'let selSlot = 0; const HOTBAR = [106];',
    'const S = STATE;',
    'function targetBlock(){ return null; }',
    'function getB(){ return 0; }',
    'const player = { pos: { x: 0, y: 0, z: 0 } };',
    'function toast(){ toasts++; }',
    'function placeFail(){ return false; }',
    'function fun7Plan(){ return null; }',
    'function roomEdit(){ return false; }',
    'function setB(){}',
    'function matOf(){ return 0; }',
    'function triggerSwing(){}',
    'function refreshHUD(){}',
    'function renderHotbar(){}',
    'function save(){}',
    'function checkQuests(){}',
    'const sfx = { place(){} };',
    'let first60 = 0; function first60Event(){ first60++; }',
    extract('fun7IsShaped'),
    extract('placeBlock'),
    'return { placeBlock, setSel(id){ HOTBAR[0] = id; } };',
  ].join('\n');
  const holder = { n: 0 };
  const code2 = code.replace('function toast(){ toasts++; }', 'function toast(){ HOLDER.n++; }');
  const build = () => {
    const S = L.defaultState();
    const api = new Function('L', 'STATE', 'HOLDER', code2)(L, S, holder);
    return { api, S };
  };
  const a = build();
  ok(a.api.placeBlock() === false && holder.n === 0, 'placeBlock: gold bar in hand -> quiet no-op, NO toast');
  const b = build();
  b.api.setSel(3); delete b.S.inv[3]; // stone selected but none in the bag
  ok(b.api.placeBlock() === false && holder.n === 1, 'placeBlock: a genuine problem (no stone left) still toasts');
  ok(!gameSrc.includes('is in your hand — it is a hand item, not a block'),
     'the old hand-item error toast text is gone from game.js');
  ok(/pressBtn\('btn-place',\s*\n?\s*\(\) => \{ if \(L\.ITEMS\[HOTBAR\[selSlot\]\] && HOTBAR\[selSlot\] !== 158\) return;/.test(gameSrc),
     'the PLACE button handler itself refuses hand items before any placement work (fun7j: sole exception 158, the water bucket, which pours)');
}

// ================= E. overlay stack =================================
{
  const tops = (srcTxt, sel) => [...srcTxt.matchAll(new RegExp(sel.replace('#', '#') + '\\{[^}]*?top:calc\\(env\\(safe-area-inset-top,0px\\) \\+ (\\d+)px\\)', 'g'))].map(m => Number(m[1]));
  const toastTops = [...tops(htmlSrc, '#toast'), ...tops(cssSrc, '#toast')];
  const bannerTops = [...tops(htmlSrc, '#banner'), ...tops(cssSrc, '#banner')];
  ok(toastTops.length >= 2 && toastTops.every(v => v >= 252), 'overlay: every #toast top in the cascade is >= 252px (got ' + toastTops.join(',') + ')');
  ok(bannerTops.length >= 2 && bannerTops.every(v => v >= 290), 'overlay: every #banner top in the cascade is >= 290px (got ' + bannerTops.join(',') + ')');
  ok(!cssSrc.includes('+ 145px);max-width:90vw') && !cssSrc.includes('#toast{top:calc(env(safe-area-inset-top,0px) + 171px)'),
     'overlay: the old turbo.css toast overrides (145px / 171px) are gone');
  const bossTop = Number(/BOSSBAR_CSS = '[^']*?top:calc\(env\(safe-area-inset-top,0px\) \+ (\d+)px\)/.exec(gameSrc)[1]);
  const flyTop = Number(/#flypill\{[^}]*?top:calc\(env\(safe-area-inset-top,0px\) \+ (\d+)px\)/.exec(htmlSrc)[1]);
  ok(bossTop + 36 <= flyTop && flyTop + 30 <= 252 && 252 + 34 <= 290,
     'overlay stack: boss ' + bossTop + '–' + (bossTop + 36) + ' < flypill ' + flyTop + ' < toast 252 < banner 290 — nothing overlaps');
}

// ================= F. icon fit (real BCIcons, recording canvas) =====
{
  const BCIcons = require('./itemicons.js');
  function recCtx() {
    const pts = [];
    return { pts,
      globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: '', strokeStyle: '', lineWidth: 1,
      beginPath() {}, moveTo(x, y) { pts.push([x, y]); }, lineTo(x, y) { pts.push([x, y]); },
      closePath() {}, fill() {}, stroke() {}, save() {}, restore() {}, clip() {},
      drawImage() {}, fillRect() {} };
  }
  const extent = id => {
    const ctx = recCtx();
    ok(BCIcons.drawIcon(ctx, id, null, 96) === true, 'icon renders for ' + id);
    const xs = ctx.pts.map(p => p[0]), ys = ctx.pts.map(p => p[1]);
    return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  };
  const cube = extent(7), slab = extent(L.slabId(0, false)), stair = extent(L.stairId(0, 0)), flower = extent(23);
  ok(slab.h < cube.h * 0.92, 'icon fit: slab reads flatter than a cube (h ' + slab.h.toFixed(1) + ' vs ' + cube.h.toFixed(1) + ')');
  ok(slab.w >= cube.w * 0.9, 'icon fit: slab fills the frame width like a cube');
  ok(stair.h >= cube.h * 0.9 && stair.w >= cube.w * 0.9, 'icon fit: stairs fill the frame (step at full size)');
  ok(flower.h >= cube.h * 0.7, 'icon fit: the flower plant fills its frame instead of sitting tiny in the middle');
}

console.log('fun7f.test.cjs: ' + n + ' assertions passed');
