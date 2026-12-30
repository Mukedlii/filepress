'use strict';
// fun7c (2026-12-28, Mark 23:44-23:55 reports): inventory/item round —
//  A. crafted fun7 items missing from the bag on the phone: the REAL
//     renderInventory/renderHotbar code (extracted verbatim from
//     game.js) is executed against a fake DOM with a craft-all state,
//     and the rendered cells are counted ID by ID — data-structure
//     checks alone were NOT enough last time. Plus the persistence
//     root-cause fix: stale-cloud rollback + inv snapshot merge.
//  B. (fun7d REVERT) the bag is ONE scrollable list again — Mark
//     wanted everything in one place; the paging is gone and the
//     sideways swipe moved to the main-screen quick bar (fun7d.test).
//  C. drop rest: a dropped pickup is not magnet-collected by its own
//     dropper for 3 s / until 2.5 blocks away (L.pickupResting is the
//     exact gate the game loop uses); peers collect at once.
//  D. ITEM ids (stick) can be taken into the hotbar/hand: inventory
//     tap selects them, the hotbar renders their icon, buildHeld uses
//     L.itemForm for the selection.
//  E. form coverage: every recipe output resolves to a specific
//     L.itemForm (items: explicit ITEM_FORMS entry; blocks: their own
//     def boxes) — no silent generic fallback; proportions checked.
// Run: node fun7c.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('./logic.js');
const src = fs.readFileSync(__dirname + '/game.js', 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

// ================= fake DOM + verbatim extraction =====================
class El {
  constructor(tag) {
    this.tagName = (tag || 'div').toUpperCase();
    this.children = []; this.className = ''; this._innerHTML = '';
    this.textContent = ''; this.style = {}; this.onclick = null;
    this.scrollTop = 0; this.dataset = {}; this.disabled = false;
    this._listeners = {};
  }
  set innerHTML(v) { this._innerHTML = String(v); if (v === '') this.children = []; }
  get innerHTML() { return this._innerHTML; }
  appendChild(c) { this.children.push(c); return c; }
  addEventListener(t, fn) { this._listeners[t] = fn; }
  querySelector() { return new El('span'); }
  setAttribute() {}
  get classList() { return { add() {}, remove() {}, toggle() {} }; }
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
function extract(name) {
  const i = src.indexOf('function ' + name + '(');
  ok(i >= 0, 'extract: ' + name + ' found in game.js');
  let d = 0; const start = src.indexOf('{', i);
  for (let j = start; j < src.length; j++) {
    if (src[j] === '{') d++;
    else if (src[j] === '}') { d--; if (!d) return src.slice(i, j + 1); }
  }
  throw new Error('unbalanced ' + name);
}
function extractConst(name) {
  const i = src.indexOf('const ' + name + ' =');
  ok(i >= 0, 'extractConst: ' + name);
  let d = 0;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (c === '{' || c === '[') d++;
    else if (c === '}' || c === ']') { d--; if (!d) return src.slice(i, j + 1) + ';'; }
  }
  throw new Error('unbalanced const ' + name);
}
function buildWorld(S) {
  const code = [
    'const TILE = 32, ATLAS_COLS = 8;',
    'const tileCache = new Map();',
    'const atlas = { canvas: {} };',
    'const formTexCache = new Map();',
    'const HOTBAR_BASE = [2,3,7,5,8,9,14,16]; let HOTBAR = HOTBAR_BASE.slice();',
    'let selSlot = 0; let selId = HOTBAR[0]; let hotbarScroll = 0, hotbarReveal = false, hbDrag = null; const room = null;',
    'const sfx = { pop(){} };',
    'const THREE = { Group: class { constructor(){ this.children=[]; } add(c){ this.children.push(c); } },',
    '  Mesh: class { constructor(g,m){ this.geometry=g; this.material=m; this.position={ set(){} }; } },',
    '  BoxGeometry: class { constructor(w,h,d){ this.w=w; this.h=h; this.d=d; } },',
    '  MeshLambertMaterial: class { constructor(o){ Object.assign(this,o||{}); this.color={ setRGB(){} }; } },',
    '  MeshBasicMaterial: class { constructor(o){ Object.assign(this,o||{}); } } };',
    'const scene = { add(){} };',
    'function $(id){ return document.getElementById(id); }',
    'function toast(){} function eatFood(){} function setActionMode(){}',
    'function dropFromInventory(){ return false; }',
    'const BLOCK_COLOR = {};',
    extractConst('ITEM_ART'),
    extract('artStyle'), extract('itemArt'),
    extract('scrollKeep'), extract('scrollRestore'),
    extract('tileDataURL'), extract('invIcon'), extract('toolDef'), extract('durBarHtml'),
    extract('formTileMat'), extract('formMesh'),
    extract('hotbarEligible'), extract('hotbarIds'), extract('syncHotbar'), extract('selectHotbarId'),
    extract('renderHotbar'), extract('renderInventory'),
    'return { renderInventory, renderHotbar, formMesh, HOTBAR,',
    '  body: () => document.getElementById("inv-body"),',
    '  hb: () => document.getElementById("hotbar"),',
    '  selId: () => selId, sel: () => selSlot };',
  ].join('\n');
  return new Function('L', 'S', 'document', code)(L, S, documentStub);
}
function findByClass(el, cls) {
  if (el.className === cls) return el;
  for (const c of el.children) { const r = findByClass(c, cls); if (r) return r; }
  return null;
}
function findButton(el, text) {
  if (el.tagName === 'BUTTON' && el.textContent === text) return el;
  for (const c of el.children) { const r = findButton(c, text); if (r) return r; }
  return null;
}
function renderedIds(W) {
  const grid = findByClass(W.body(), 'invgrid');
  ok(!!grid, 'invgrid rendered');
  return grid.children.map(c => Number(c.dataset.invId));
}
function craftAll() {
  const s = L.defaultState();
  for (const r of L.RECIPES) for (const [id, c] of Object.entries(r.needs)) s.inv[id] = (s.inv[id] || 0) + c * 2;
  for (const r of L.RECIPES) ok(L.doCraft(s, r), 'craft-all: ' + r.id);
  return s;
}

// ================= A. real render path, craft-all state ===============
{
  const S = craftAll();
  const W = buildWorld(S);
  W.renderInventory();
  // fun7d: ONE render, ONE list — every owned id is right there
  const seen = new Set();
  for (const id of renderedIds(W)) { ok(!seen.has(id), 'id rendered once: ' + id); seen.add(id); }
  const invIds = Object.keys(S.inv).map(Number).filter(id => S.inv[id] > 0);
  ok(seen.size === invIds.length, 'single list renders all ' + invIds.length + ' ids in one render');
  ok(!findButton(W.body(), 'Next ›') && !findButton(W.body(), '‹ Prev'), 'no pager arrows in the bag (fun7d revert)');
  ok(!findByClass(W.body(), 'invpager'), 'no pager element in the bag');
  for (const id of invIds) ok(seen.has(id), 'RENDERED in bag: ' + id + ' (' + L.itemName(id) + ')');
  // every recipe output specifically (the fun7 ones Mark missed first)
  for (const r of L.RECIPES) for (const id of Object.keys(r.gives).map(Number))
    ok(seen.has(id), 'recipe ' + r.id + ' output rendered: ' + id + ' (' + L.itemName(id) + ')');
  for (const id of [79, 83, 111, 127, 131, 139, 140, 144, 148, 149, 151])
    ok(seen.has(id), 'fun7 id rendered: ' + id + ' (' + L.itemName(id) + ')');

  // ---- B. (fun7d) one list, stable across an action re-render --------
  const W2 = buildWorld(craftAll());
  W2.renderInventory();
  const firstIds = renderedIds(W2);
  W2.renderInventory(); // an action re-render (craft/tap does this)
  ok(JSON.stringify(renderedIds(W2)) === JSON.stringify(firstIds), 'single list identical across re-render');

  // ---- D. stick: tap in bag -> selected in quick bar -> shown --------
  const W3 = buildWorld(craftAll());
  W3.renderInventory();
  const grid = findByClass(W3.body(), 'invgrid');
  const stickCell = grid.children.find(c => Number(c.dataset.invId) === 101) || null;
  ok(!!stickCell, 'stick cell found in bag');
  stickCell.onclick();
  ok(W3.selId() === 101 && W3.HOTBAR[W3.sel()] === 101, 'tap SELECTED the stick in the quick bar (id-based)');
  W3.renderHotbar();
  const slot = W3.hb().children[W3.sel()];
  ok(!!slot && slot.innerHTML.includes('🥢') && slot.innerHTML.includes('Stick'),
     'hotbar slot renders the stick icon + name (no BLOCKS tile read)');
}

// ================= A2. persistence: snapshot beats stale main =========
{
  // the reported pattern: main state = old (bread+torch only), snapshot
  // = the later session where the fun7 things were crafted
  const main = L.defaultState(); main.saveAt = 1000;
  main.inv = { 103: 2, 28: 4, 7: 30, 5: 12 };
  const later = L.defaultState(); later.saveAt = 2000;
  later.inv = { 103: 2, 28: 4, 7: 6, 144: 3, 131: 2, 79: 6, 148: 1, 149: 1, 151: 3 };
  later.coins = 321; later.tool = 'stone'; later.xp = 55;
  const snap = L.invSnapshot(later);
  ok(JSON.stringify(snap).length < 4000, 'snapshot always fits the cloud limit');
  ok(L.applyInvSnapshot(main, snap) === true, 'newer snapshot applies over stale main');
  ok(main.inv[144] === 3 && main.inv[131] === 2 && main.inv[148] === 1, 'fun7 items restored by snapshot');
  ok(main.coins === 321 && main.tool === 'stone', 'coins/tool restored too');
  ok(L.applyInvSnapshot(main, snap) === false, 'same-age snapshot does not re-apply');
  ok(L.applyInvSnapshot(main, { saveAt: 500, inv: { 144: 99 } }) === false, 'older snapshot never rolls back');
  ok(L.applyInvSnapshot(main, null) === false && L.applyInvSnapshot(main, { inv: null }) === false, 'malformed snapshot ignored');
  // and the merged state renders the ladder through the REAL render path
  const W = buildWorld(main); W.renderInventory();
  const seen = new Set(renderedIds(W));
  for (const id of [144, 131, 148, 149, 151]) ok(seen.has(id), 'merged state renders fun7 id ' + id);
  // game.js wiring: snapshot written on save, merged on load + cloud adopt
  ok(src.includes("localStorage.setItem('blockcraft_inv1', snap)"), 'saveNow writes local inv snapshot');
  ok(src.includes("tg.CloudStorage.setItem('blockcraft_inv1', snap"), 'saveNow writes cloud inv snapshot');
  ok(src.includes("tg.CloudStorage.getItem('blockcraft_inv1'"), 'load fetches cloud inv snapshot');
  ok(src.includes('applyLocalInvSnapshot(); // fun7c-A'), 'cloud main adopt re-applies local snapshot');
}

// ================= C. drop rest ========================================
{
  ok(L.DROP_REST_S === 3 && L.DROP_REST_DIST === 2.5, 'rest rule: 3 s / 2.5 blocks');
  ok(L.pickupResting(0, 0) === true, 'just dropped, standing on it: resting');
  ok(L.pickupResting(2.99, 0.4) === true, 'still resting at 2.99 s');
  ok(L.pickupResting(3, 0) === false, 'rest over at 3 s — dropper may collect');
  ok(L.pickupResting(0.5, 2.5) === false, 'walked 2.5 blocks away: rest over');
  ok(L.pickupResting(0.5, 2.49) === true, 'still near: resting');
  // simulated game loop with the REAL gate: dropper stands still ->
  // never collected during rest; steps away -> collectible; a peer's
  // pickup (rest=false) is collectible from the first frame
  function simLoop(rest, distAt) {
    const p = { t: 0, rest };
    let collectedAt = null;
    for (let step = 0; step <= 80; step++) {
      p.t += 0.1;
      if (p.rest) {
        if (L.pickupResting(p.t, distAt(step * 0.1))) continue;
        p.rest = false;
      }
      collectedAt = p.t; break; // magnet phase reached -> would collect
    }
    return collectedAt;
  }
  ok(simLoop(true, () => 0) >= 3, 'dropper standing still: not re-collected before 3 s (was: instant −1/+1)');
  ok(simLoop(true, t => t * 2) <= 1.45, 'dropper walks away: collectible once 2.5 blocks off');
  ok(simLoop(false, () => 0) <= 0.11, 'peer pickup (no rest): collectible immediately');
  // wiring: own drop rests locally, MQTT carries the flag, peers spawn unrested
  ok(src.includes("spawnPickup(x, y, z, id, 1, { rest: true })"), 'own drop spawns resting');
  ok(src.includes('rest: 1,'), 'MQTT drop message carries the rest flag');
  ok(src.includes('L.pickupResting(p.t, pdist)'), 'pickup loop gates on L.pickupResting');
  ok(src.includes('String(m.from) === String(mpMyId)'), 'rest applies only to the dropper\u2019s own echo');
}

// ================= D + E. forms: held & ground, coverage ==============
{
  // the hand viewmodel and the hero hand both build from L.itemForm
  ok(src.includes('L.itemForm(selId)') && src.includes('heldFormMesh(selId, 0.34'), 'first-person hand uses the form mesh of the selection (fun7k: heldFormMesh = formMesh + hand detail layer)');
  ok(src.includes('heldFormMesh(selId, 0.38)'), 'third-person hand uses the form mesh of the selection (fun7k: heldFormMesh)');
  ok(src.includes('formMesh(id,0.55)') || src.includes('formMesh(id, 0.55)'), 'ground pickup uses formMesh(id)');
  ok(src.includes('if (L.ITEMS[id]) return false;'), 'placeBlock refuses ITEM ids silently (fun7f: no error toast — the PLACE button shows IN HAND)');
  ok(!src.includes('is in your hand — it is a hand item, not a block'), 'the old hand-item error toast is gone (fun7f)');
  // stick form: thin rod (D's exact complaint)
  const stick = L.itemForm(101);
  ok(!!stick && stick.boxes.length >= 1, 'stick has a form');
  const sx = stick.boxes[0];
  ok((sx[3] - sx[0]) <= 0.12 && (sx[5] - sx[2]) <= 0.12 && (sx[4] - sx[1]) >= 0.9,
     'stick form is a thin long rod, not a cube');
  // coverage: EVERY recipe output resolves to a specific form
  let covered = 0; const sigs = new Set();
  for (const r of L.RECIPES) for (const id of Object.keys(r.gives).map(Number)) {
    const f = L.itemForm(id);
    ok(!!f && Array.isArray(f.boxes) && f.boxes.length > 0, 'form covers recipe ' + r.id + ' -> ' + id + ' (' + L.itemName(id) + ')');
    if (L.ITEMS[id]) ok(!!L.ITEM_FORMS[id], 'item ' + id + ' has an EXPLICIT form (no generic fallback)');
    else ok(!!L.BLOCKS[id], 'block ' + id + ' form derives from its own def');
    covered++; sigs.add(JSON.stringify(f.boxes));
  }
  ok(sigs.size >= 12, 'forms are not all the same shape (' + sigs.size + ' distinct box layouts)');
  // named exceptions: pickaxe crafts are tool upgrades (no bag output),
  // gear crafts equip — each gear piece has its generated art + any
  // `gives` it produces still resolve to forms
  for (const t of L.TOOLS.slice(1)) ok(!!t.craft && !t.gives, 'exception (tool upgrade): ' + t.id);
  for (const g of L.GEAR) {
    ok(Number.isInteger(g.art) || Number.isInteger(g.art2), 'gear has generated art: ' + g.id); // fun7j: new tiers carry art2 (beginner atlas)
    if (g.gives) for (const id of Object.keys(g.gives).map(Number))
      ok(!!L.itemForm(id), 'gear ' + g.id + ' gives form-covered id ' + id);
  }
  // proportions (unit space): slab half, bread low, door thin, bed low,
  // stairs stepped, ladder thin, chest full-ish
  const hgt = id => { const f = L.itemForm(id); return Math.max(...f.boxes.map(b => b[4])) - Math.min(...f.boxes.map(b => b[1])); };
  const thin = id => { const f = L.itemForm(id); return Math.min(Math.max(...f.boxes.map(b => b[3])) - Math.min(...f.boxes.map(b => b[0])), Math.max(...f.boxes.map(b => b[5])) - Math.min(...f.boxes.map(b => b[2]))); };
  ok(Math.abs(hgt(79) - 0.5) < 1e-9, 'slab form is half height');
  ok(hgt(103) <= 0.38, 'bread form is small/low');
  ok(Math.abs(thin(131) - 0.19) < 1e-9, 'door form is a panel (fun7r: 0.19 thick, was 0.12 in fun7c)');
  ok(thin(144) <= 0.13, 'ladder form is a thin panel');
  ok(hgt(149) <= 0.4, 'bed form is low');
  ok(L.itemForm(111).boxes.length >= 2, 'stairs form is stepped (2+ boxes)');
  ok(hgt(102) <= 0.55 && hgt(105) <= 0.21, 'apple small, iron bar flat');
  console.log('fun7c: recipe outputs with own form: ' + covered + ', distinct layouts: ' + sigs.size);
}

console.log('fun7c.test.cjs: ' + n + ' assertions passed');
