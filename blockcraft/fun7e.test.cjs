'use strict';
// fun7e (2026-12-29, Mark 00:21 with screenshots): the craft list
// showed stock emoji from the recipe defs (every stair recipe the
// ladder emoji — the same as the Ladders recipe; every slab the same
// white bar; Fence a log, Fence Gate a road barrier, Storage Chest a
// toolbox), while the bag drew the raw material tile (Door/Fence/
// Fence Gate/Sign all the same planks cube, stairs plain material
// cubes). Two surfaces, two wrong pictures, neither the item's shape.
//
// Fix under test: ONE icon source. L.itemIcon(id) (logic.js) is a
// pure descriptor built from L.itemForm(id) — the item's own form
// boxes in its own tile/tint/colours, plus a detail layer (door
// handle, gate brace, chest latch, sign lines, ladder rails+rungs,
// torch flame…). BCIcons (itemicons.js) renders it; game.js routes
// the bag, quick bar, craft list, chest, trader and trade window
// through itemIconURL/invIcon.
//  A. coverage: every block/item id resolves to a real descriptor.
//  B. uniqueness: two items differing in form or material never
//     share an icon — incl. every collision on Mark's screenshots.
//     (Door top/bottom halves and the 4 ladder orientations are the
//     same item with the same form+material: shared icon allowed.)
//  C. the real BCIcons renderer runs (recording canvas): atlas
//     builds, icons draw tiles/colours/marks, unknown id refuses.
//  D. consistency: the extracted REAL invIcon/renderHotbar run with
//     a BCIcons present and produce the unified icon URL on both
//     surfaces for the same id; static checks pin every surface to
//     the shared helpers.
// Run: node fun7e.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('./logic.js');
const src = fs.readFileSync(__dirname + '/game.js', 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const sig = id => JSON.stringify(L.itemIcon(id));

// ================= A. coverage =======================================
const allIds = [...Object.keys(L.BLOCKS).map(Number), ...Object.keys(L.ITEMS).map(Number)].sort((a, b) => a - b);
for (const id of allIds) {
  const d = L.itemIcon(id);
  ok(!!d && Array.isArray(d.boxes) && d.boxes.length > 0, 'icon descriptor covers ' + id + ' (' + L.itemName(id) + ')');
  for (const bx of d.boxes) ok(bx.tile != null || bx.color != null, 'icon box of ' + id + ' has a tile or a colour');
}
ok(L.itemIcon(9999) === null, 'unknown id -> null (no silent generic icon)');
let givesEntries = 0;
for (const r of L.RECIPES) for (const id of Object.keys(r.gives).map(Number)) {
  givesEntries++;
  ok(!!L.itemIcon(id), 'recipe ' + r.id + ' product ' + id + ' (' + L.itemName(id) + ') has an icon');
}
ok(givesEntries === 78, 'all 78 recipe outputs covered (got ' + givesEntries + ')'); // 74 -> 78: fun7j added 4 recipes

// ================= B. uniqueness =====================================
// allowed shared-icon groups: the SAME item in the same form+material
const ALLOWED = [[131, 133], [132, 134], [135, 137], [136, 138], [144, 145, 146, 147]];
const allowedKey = g => g.slice().sort((a, b) => a - b).join(',');
const allowedSet = new Set(ALLOWED.map(allowedKey));
const groups = new Map();
for (const id of allIds) { const k = sig(id); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(id); }
for (const g of groups.values())
  if (g.length > 1) ok(allowedSet.has(allowedKey(g)), 'shared icon only within a same-item variant group, got: ' + g.join(','));
// canonical items (drop-collapsed: what a player actually holds) are
// pairwise distinct — no exceptions
const canon = [...new Set(allIds.map(id => L.BLOCKS[id] ? (L.BLOCKS[id].drop || id) : id))].sort((a, b) => a - b);
ok(new Set(canon.map(sig)).size === canon.length, 'all ' + canon.length + ' canonical items have distinct icons');
// the exact collisions from Mark's screenshots
const neq = (a, b, why) => ok(sig(a) !== sig(b), why + ': ' + a + ' (' + L.itemName(a) + ') != ' + b + ' (' + L.itemName(b) + ')');
for (let m = 0; m < 5; m++) neq(L.stairId(m, 0), 144, 'stairs are not the ladder');
for (let m = 0; m < 5; m++) for (let m2 = m + 1; m2 < 5; m2++) neq(L.slabId(m, false), L.slabId(m2, false), 'slabs differ by material');
for (let m = 0; m < 5; m++) neq(L.slabId(m, false), L.stairId(m, 0), 'slab != stairs of the same material');
for (const [a, b] of [[131, 139], [131, 140], [131, 151], [139, 140], [139, 151], [140, 151]])
  neq(a, b, 'the planks-tile four are told apart');
neq(105, 106, 'iron bar != gold bar');
neq(24, 148, 'treasure chest != storage chest');
neq(28, 101, 'torch != stick');
neq(149, 19, 'bed != snow (tint counts)');
neq(7, 131, 'planks cube != door (form counts)');
// detail layer is really there
ok(L.itemIcon(131).marks.some(m => m.color === '#4a2f14'), 'door icon carries a handle mark');
ok(L.itemIcon(148).marks.some(m => m.color === '#ffd740'), 'storage chest icon carries a gold latch mark');
ok(L.itemIcon(151).marks.length >= 2, 'sign icon carries text lines');
ok(L.itemIcon(144).boxes.length >= 6, 'ladder icon is rails + rungs, not one panel');
ok(L.itemIcon(28).boxes.length >= 3, 'torch icon is stick + flame boxes');
console.log('fun7e: ' + canon.length + ' canonical items, all icons distinct; ' + givesEntries + ' recipe outputs covered');

// ================= C. the real renderer (recording canvas) ==========
function fakeCtx(ops) {
  return {
    fillRect() { ops.push('fillRect'); }, strokeRect() {}, beginPath() { ops.push('path'); },
    moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, fill() { ops.push('fill'); },
    fillText() {}, save() {}, restore() {}, clip() {},
    drawImage(src, sx, sy) { ops.push('tile:' + (Math.floor(sy / 32) * 8 + Math.floor(sx / 32))); },
    set fillStyle(v) {}, set strokeStyle(v) {}, set lineWidth(v) {}, set font(v) {},
    set textAlign(v) {}, set globalAlpha(v) {}, set globalCompositeOperation(v) {},
  };
}
global.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx([]), toDataURL: () => 'data:stub' }),
};
const I = require('./itemicons.js');
ok(typeof I.buildAtlasCanvas === 'function' && typeof I.drawIcon === 'function' && typeof I.iconURL === 'function',
   'BCIcons exports the renderer');
const atlasOps = [];
const atlasCanvas = (() => {
  const c = { width: 0, height: 0, getContext: () => fakeCtx(atlasOps), toDataURL: () => 'data:atlas' };
  global.document = { createElement: () => c };
  return I.buildAtlasCanvas();
})();
ok(atlasCanvas.width === 256 && atlasCanvas.height === 128, 'atlas canvas is 256x128 (8x4 tiles of 32)');
ok(atlasOps.filter(o => o === 'fillRect').length > 1000, 'atlas builder really paints the tiles');
{
  const ops = [];
  ok(I.drawIcon(fakeCtx(ops), 111, atlasCanvas, 96) === true, 'drawIcon(planks stairs) runs');
  ok(ops.filter(o => o === 'tile:8').length >= 6, 'stairs icon draws the planks tile on 2 boxes x 3 faces');
  const ops2 = [];
  ok(I.drawIcon(fakeCtx(ops2), 131, atlasCanvas, 96) === true, 'drawIcon(door) runs');
  ok(ops2.filter(o => o === 'tile:8').length >= 3 && ops2.filter(o => o === 'fill').length >= 3,
     'door icon = planks tile faces + handle/groove marks');
  const ops3 = [];
  ok(I.drawIcon(fakeCtx(ops3), 101, atlasCanvas, 96) === true, 'drawIcon(stick) runs');
  ok(ops3.filter(o => o === 'fill').length >= 3 && !ops3.some(o => o.startsWith('tile:')), 'stick icon = its own colours, no tile');
  ok(I.drawIcon(fakeCtx([]), 9999, atlasCanvas, 96) === false, 'drawIcon refuses an unknown id');
  const u144 = I.iconURL(144, atlasCanvas);
  ok(typeof u144 === 'string' && u144.startsWith('data:'), 'iconURL renders + caches a data URL');
  ok(I.iconURL(144, atlasCanvas) === u144, 'iconURL cache returns the same URL');
}

// ================= D. consistency on the real render path ============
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
  const semi = src.indexOf(';', i);
  return src.slice(i, semi + 1);
}
{
  const S = L.defaultState();
  S.inv[131] = 2; S.inv[144] = 3; S.inv[101] = 5; S.inv[79] = 6;
  const code = [
    'const TILE = 32, ATLAS_COLS = 8;',
    'const tileCache = new Map();',
    'const atlas = { canvas: {} };',
    'const itemIconCache = new Map();',
    'const HOTBAR_BASE = [2,3,7,5,8,9,14,16]; let HOTBAR = HOTBAR_BASE.slice();',
    'let selSlot = 0; let selId = HOTBAR[0]; let hotbarScroll = 0, hotbarReveal = false, hbDrag = null; const room = null;',
    'const sfx = { pop(){} };',
    'function setActionMode(){}',
    'function toast(){}',
    'function $(id){ return document.getElementById(id); }',
    extract('tileDataURL'), extract('itemIconURL'), extract('invIcon'),
    extract('hotbarEligible'), extract('hotbarIds'), extract('syncHotbar'), extract('selectHotbarId'),
    extract('renderHotbar'),
    'return { invIcon, renderHotbar, hb: () => document.getElementById("hotbar") };',
  ].join('\n');
  const BCIconsStub = { iconURL: id => 'data:icon' + id };
  const W = new Function('L', 'S', 'document', 'BCIcons', code)(L, S, documentStub, BCIconsStub);
  // the bag and the quick bar produce the SAME icon for the same id
  for (const id of [131, 144, 101, 79]) {
    ok(W.invIcon(id).includes('data:icon' + id), 'bag icon for ' + id + ' is the unified icon');
  }
  W.renderHotbar();
  for (const id of [131, 144, 101, 79]) {
    const cell = W.hb().children.find(c => Number(c.dataset.hbId) === id);
    ok(!!cell, 'quick bar holds ' + id);
    ok(cell.style.backgroundImage === 'url(data:icon' + id + ')', 'quick bar icon for ' + id + ' is the unified icon');
  }
}
// static: every surface routes through the shared helpers
ok(src.includes("invIcon(+gid0)"), 'craft list shows the product icon via invIcon');
ok(!src.includes('RECIPE_ART[r.id]'), 'craft list no longer reads the recipe emoji/art table');
ok(src.slice(src.indexOf('function renderHotbar('), src.indexOf('function renderHotbar(') + 4000).includes('itemIconURL'),
   'renderHotbar uses itemIconURL');
ok(src.slice(src.indexOf('function offerEditor('), src.indexOf('function offerEditor(') + 2600).includes('itemIconURL'),
   'trade/duel offer editor uses itemIconURL');
ok(src.slice(src.indexOf('function renderFun7Chest('), src.indexOf('function renderFun7Chest(') + 2600).includes('invIcon('),
   'chest view uses invIcon');
ok(src.slice(src.indexOf('function renderFun7Trader('), src.indexOf('function renderFun7Trader(') + 2600).includes('invIcon('),
   'trader sheet uses invIcon');
ok(src.includes('invIcon(151)'), 'sign sheet uses invIcon');
ok(src.includes('BCIcons.buildAtlasCanvas()'), 'game atlas comes from the shared builder');
const idx = fs.readFileSync(__dirname + '/index.html', 'utf8');
ok(idx.includes('./itemicons.js?v=fun7j'), 'index.html loads itemicons.js (fun7j)');
ok(idx.includes('./logic.js?v=fun7j') && idx.includes('./game.js?v=fun7j'), 'cache-bust is fun7j (bumped by the fun7j beginner-items/jump round)');

console.log('fun7e.test.cjs: ' + n + ' assertions passed');
