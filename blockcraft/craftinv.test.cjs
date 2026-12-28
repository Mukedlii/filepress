'use strict';
// craft->inventory chain audit (2026-12-28 23:44, Mark: "crafted everything,
// nothing in the inventory"). Verifies end to end, on the real logic:
//  1. every recipe's gives actually land in state.inv (all 74 recipes,
//     incl. every fun7 category),
//  2. the inventory sheet's own data pipeline (the exact id expression
//     renderInventory uses in game.js) lists the crafted ids,
//  3. every listed id resolves the way invIcon()/itemName() need
//     (ITEMS entry, or BLOCKS entry with a numeric tile) — an unresolvable
//     id would throw mid-render and blank the grid,
//  4. a JSON save/load round-trip preserves every crafted count.
// By design (asserted, not a bug): pickaxe crafts upgrade state.tool and
// gear crafts set camp gear/equipped flags — those never enter state.inv;
// they surface as the inventory's bottom tool card and the Craft sheet's
// Gear section. Recipe products are the ones that belong in the bag.
// Run: node craftinv.test.cjs
const assert = require('node:assert/strict');
const L = require('./logic.js');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

// ---- 1. every recipe credits its gives --------------------------------
const FUN7_GIVES = { slab0: 79, slab4: 83, stairs0: 111, stairs4: 127, door: 131, fence: 139,
                     gate: 140, ladder: 144, storagechest: 148, bed: 149, sign: 151 };
for (const r of L.RECIPES) {
  const s = L.defaultState(); s.inv = { ...r.needs };
  ok(L.doCraft(s, r), 'crafts: ' + r.id);
  for (const [id, cnt] of Object.entries(r.gives))
    ok(s.inv[id] === cnt, r.id + ' credits inv[' + id + '] x' + cnt);
}
for (const [rid, id] of Object.entries(FUN7_GIVES)) {
  const r = L.RECIPES.find(x => x.id === rid);
  ok(r && r.gives[id] > 0, 'fun7 recipe ' + rid + ' gives id ' + id);
}

// ---- 2+3. craft-all state through renderInventory's pipeline ----------
const s = L.defaultState();
for (const r of L.RECIPES) { for (const [id, c] of Object.entries(r.needs)) s.inv[id] = (s.inv[id] || 0) + c * 2; }
for (const r of L.RECIPES) ok(L.doCraft(s, r), 'craft-all: ' + r.id);
// exact expression from renderInventory (non-realm branch)
const ids = Object.keys(s.inv).map(Number).filter(id => s.inv[id] > 0).sort((a, b) => a - b);
for (const id of [79, 83, 111, 127, 131, 139, 140, 144, 148, 149, 151])
  ok(ids.includes(id), 'inventory pipeline lists fun7 id ' + id + ' (' + L.itemName(id) + ')');
// every fun7 id (incl. top slabs 84-88, which only arise from placement,
// never from a recipe) would still render if it ever reached the bag
for (let id = 79; id <= 88; id++) ok(!!L.BLOCKS[id] && typeof L.BLOCKS[id].tile === 'number', 'slab id ' + id + ' resolvable');
for (let id = 111; id <= 151; id++) ok(!!L.BLOCKS[id] && typeof L.BLOCKS[id].tile === 'number', 'fun7 id ' + id + ' resolvable');
for (const id of ids) {
  if (L.ITEMS[id]) { ok(!!L.ITEMS[id].icon, 'item icon resolves ' + id); }
  else {
    ok(!!L.BLOCKS[id], 'invIcon: BLOCKS[' + id + '] exists (no mid-render throw)');
    ok(typeof L.BLOCKS[id].tile === 'number', 'invIcon: BLOCKS[' + id + '].tile is a number');
  }
  ok(!L.itemName(id).startsWith('Item '), 'itemName resolves ' + id);
}

// ---- 4. save/load round-trip ------------------------------------------
const s2 = JSON.parse(JSON.stringify(s));
for (const id of ids) ok(s2.inv[id] === s.inv[id], 'round-trip keeps inv[' + id + ']');

// ---- by-design exceptions ----------------------------------------------
for (const t of L.TOOLS.slice(1)) ok(!!t.craft && !t.gives, 'pickaxe ' + t.id + ' is a tool upgrade, not a bag item');
for (const g of L.GEAR) if (g.gives) for (const id of Object.keys(g.gives))
  ok(!!L.BLOCKS[id] || !!L.ITEMS[id], 'gear ' + g.id + ' gives resolvable id ' + id);

// ---- 5. fun7c extension: the REAL render-path proof -------------------
// Mark's items were still missing on the phone after the data checks
// above passed, so this suite now also runs fun7c.test.cjs, which
// executes the verbatim renderInventory/renderHotbar extracted from
// game.js on a fake DOM and counts the actually-created cells per ID
// (plus the inv-snapshot persistence fix; fun7d: the bag is a single
// list again and the swipe lives on the main-screen quick bar).
require('./fun7c.test.cjs');

console.log('craftinv.test.cjs: ' + n + ' assertions passed');
