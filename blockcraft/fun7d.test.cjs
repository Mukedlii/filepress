'use strict';
// fun7d (2026-12-29, Mark 00:09 with a hotbar screenshot): the swipe
// he asked for belongs to the MAIN-SCREEN quick bar, not the bag.
//  1. the bag is ONE scrollable list again (fun7c paging reverted) —
//     asserted in fun7c.test.cjs section A/B; a light check repeats here.
//  2. the quick-bar strip holds EVERY owned placeable block + hand
//     item: base order first, then owned ids ascending; icon + name +
//     count per cell; selection is ID-based; tap selects, drag
//     scrolls (and a drag neither selects nor fires a game action);
//     the strip's scroll position survives action re-renders.
//  3. a freshly crafted item shows up in the strip right away, and
//     the craft handler toasts "+<n> <name>".
// The REAL renderHotbar/renderInventory code is extracted verbatim
// from game.js and run on a fake DOM (fun7c pattern).
// Run: node fun7d.test.cjs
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
    this.scrollTop = 0; this.scrollLeft = 0; this.dataset = {}; this.disabled = false;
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
    'let asmCalls = 0; function setActionMode(){ asmCalls++; }',
    'let lastToast = ""; function toast(m){ lastToast = m; }',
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
    'return { renderInventory, renderHotbar, HOTBAR,',
    '  body: () => document.getElementById("inv-body"),',
    '  hb: () => document.getElementById("hotbar"),',
    '  selId: () => selId, sel: () => selSlot, asm: () => asmCalls, toast: () => lastToast };',
  ].join('\n');
  return new Function('L', 'S', 'document', code)(L, S, documentStub);
}
function craftAll() {
  const s = L.defaultState();
  for (const r of L.RECIPES) for (const [id, c] of Object.entries(r.needs)) s.inv[id] = (s.inv[id] || 0) + c * 2;
  for (const r of L.RECIPES) ok(L.doCraft(s, r), 'craft-all: ' + r.id);
  return s;
}
const eligible = id => (L.BLOCKS[id] && L.PLACEABLE.includes(id)) || (L.ITEMS[id] && !L.ITEMS[id].food);
const BASE = [2, 3, 7, 5, 8, 9, 14, 16];
function expectedStrip(S) {
  const extras = Object.keys(S.inv).map(Number)
    .filter(id => S.inv[id] > 0 && eligible(id) && !BASE.includes(id)).sort((a, b) => a - b);
  return [...BASE, ...extras];
}
const stripIds = W => W.hb().children.map(c => Number(c.dataset.hbId));

// ================= 2. strip: contents, order, counts ==================
{
  const S = craftAll();
  const W = buildWorld(S);
  W.renderHotbar();
  const exp = expectedStrip(S);
  ok(JSON.stringify(stripIds(W)) === JSON.stringify(exp),
     'strip = base order + every owned eligible id ascending (' + exp.length + ' cells)');
  ok(exp.length > 20, 'strip holds far more than the old fixed 8 (' + exp.length + ')');
  for (const id of [79, 111, 131, 139, 144, 148, 149, 151, 101])
    ok(stripIds(W).includes(id), 'strip contains fun7/hand id ' + id + ' (' + L.itemName(id) + ')');
  // counts ride on the cells
  for (const cell of W.hb().children) {
    const id = Number(cell.dataset.hbId);
    ok(cell.innerHTML.includes('>' + (S.inv[id] || 0) + '<'), 'cell shows count for ' + id);
  }
  // selection starts on the base head and is marked by ID
  ok(W.selId() === 2 && W.hb().children[W.sel()].className.includes('sel'), 'selection marked on Dirt (id 2)');
  // order stability: a re-render changes nothing
  W.renderHotbar();
  ok(JSON.stringify(stripIds(W)) === JSON.stringify(exp), 'strip order identical across re-render');
  // a NEW owned id appends at the end, prefix untouched
  const S2 = craftAll(); delete S2.inv[151];
  const W2 = buildWorld(S2); W2.renderHotbar();
  const before = stripIds(W2);
  ok(!before.includes(151), 'sign absent before it is owned');
  S2.inv[151] = 2; W2.renderHotbar();
  const after = stripIds(W2);
  ok(after[after.length - 1] === 151 && JSON.stringify(after.slice(0, -1)) === JSON.stringify(before),
     'newly owned id appends at the end, existing order untouched');
}

// ================= 3. craft -> strip + toast ============================
{
  const r = L.RECIPES.find(x => x.id === 'ladder');
  ok(!!r && r.gives[144] > 0, 'ladder recipe exists');
  const S = L.defaultState();
  for (const [id, c] of Object.entries(r.needs)) S.inv[id] = c;
  ok(L.doCraft(S, r), 'ladder crafted');
  ok(S.inv[144] === r.gives[144], 'ladder credited: ' + S.inv[144]);
  const W = buildWorld(S);
  W.renderHotbar();
  const cell = W.hb().children.find(c => Number(c.dataset.hbId) === 144);
  ok(!!cell, 'crafted ladder is IN the quick bar immediately');
  ok(cell.innerHTML.includes('>' + r.gives[144] + '<'), 'ladder cell shows its count');
  // the craft button handler toasts exactly "+<n> <name>"
  ok(src.includes("toast('+' + gcnt + ' ' + L.itemName(+gid))"), 'craft handler toasts "+<n> <name>"');
  ok('+' + r.gives[144] + ' ' + L.itemName(144) === '+' + r.gives[144] + ' Ladder', 'toast text for the ladder craft');
}

// ================= 2b. swipe vs tap on the strip ======================
{
  const S = craftAll();
  const W = buildWorld(S);
  W.renderHotbar();
  const hb = W.hb();
  const slot0 = hb.children[0];
  // mouse drag: scrolls the strip, does NOT select, fires no game action
  slot0._listeners.pointerdown({ clientX: 200, clientY: 10, pointerType: 'mouse' });
  slot0._listeners.pointermove({ clientX: 130, clientY: 10, pointerType: 'mouse' });
  ok(hb.scrollLeft === 70, 'mouse drag scrolls the strip (scrollLeft 0 -> 70)');
  slot0._listeners.pointerup({ clientX: 130, clientY: 10, pointerType: 'mouse' });
  ok(W.selId() === 2, 'drag did not change the selection');
  ok(W.asm() === 0, 'drag fired no setActionMode / game action');
  // touch swipe: native pan-x ends in pointercancel — no selection either
  slot0._listeners.pointerdown({ clientX: 200, clientY: 10, pointerType: 'touch' });
  slot0._listeners.pointermove({ clientX: 120, clientY: 10, pointerType: 'touch' });
  slot0._listeners.pointercancel({ clientX: 120, clientY: 10, pointerType: 'touch' });
  ok(W.selId() === 2 && W.asm() === 0, 'touch swipe selects nothing, fires nothing');
  // plain tap on the ladder slot: selects BY ID
  const ladder = hb.children.find(c => Number(c.dataset.hbId) === 144);
  ladder._listeners.pointerdown({ clientX: 60, clientY: 10, pointerType: 'touch' });
  ladder._listeners.pointerup({ clientX: 62, clientY: 10, pointerType: 'touch' });
  ok(W.selId() === 144 && W.HOTBAR[W.sel()] === 144, 'tap selected the ladder by id');
  ok(W.asm() === 1, 'tap switched to place mode exactly once');
  // strip scroll survives an action re-render (browser clamps to 0 on
  // innerHTML=''; the snapshot in renderHotbar must put it back)
  hb.scrollLeft = 140; W.renderHotbar();          // renderHotbar ends by storing 140
  hb.scrollLeft = 0;                               // simulate the browser clamp
  W.renderHotbar();
  ok(hb.scrollLeft === 140, 'strip scroll restored after re-render (no jump to start)');
  ok(W.selId() === 144, 'selection by id survives re-renders');
}

// ================= 1. bag: one list (light re-check) ==================
{
  const S = craftAll();
  const W = buildWorld(S);
  W.renderInventory();
  const grid = W.body().children.find(c => c.className === 'invgrid');
  ok(!!grid, 'invgrid rendered');
  const invIds = Object.keys(S.inv).map(Number).filter(id => S.inv[id] > 0);
  ok(grid.children.length === invIds.length, 'bag shows all ' + invIds.length + ' ids in ONE list');
  ok(!src.slice(src.indexOf('function renderInventory('), src.indexOf('function renderCraft(')).includes('invpager'),
     'renderInventory has no pager (fun7d revert)');
  ok(!src.includes('INV_PAGE_SIZE'), 'paging constants gone from game.js');
  // CSS: the strip really is a sideways scroller
  const css = fs.readFileSync(__dirname + '/turbo.css', 'utf8');
  ok(css.includes('#hotbar{overflow-x:auto') && css.includes('touch-action:pan-x'), 'turbo.css: hotbar scrolls sideways with pan-x');
  const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
  ok(html.includes('game.js?v=fun7s'), 'cache-bust is fun7l (bumped by the fun7k held-model round)');
}

console.log('fun7d.test.cjs: ' + n + ' assertions passed');
