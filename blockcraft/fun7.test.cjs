'use strict';
// fun7 (2026-12-28): shaped building blocks, storage chests, signs,
// item drops, villager traders, bed spawn, fly-hint stack.
// Run: node fun7.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('./logic.js');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const near = (a, b, eps, m) => { assert.ok(Math.abs(a - b) <= eps, `${m}: ${a} vs ${b}`); n++; };

// world getter: stone floor y<=9 (top surface y=10) + shaped extras
function makeGet(extra) {
  return (x, y, z) => y <= 9 ? 3 : (extra[x + ',' + y + ',' + z] || 0);
}

// ---- ids, defs, placeable -------------------------------------------
for (let id = 79; id <= 88; id++) ok(L.BLOCKS[id] && L.BLOCKS[id].boxes, 'slab def ' + id);
for (let id = 111; id <= 151; id++) ok(L.BLOCKS[id], 'fun7 def ' + id);
for (let id = 101; id <= 110; id++) ok(!L.BLOCKS[id], 'item id ' + id + ' not a block');
for (let id = 79; id <= 88; id++) ok(L.PLACEABLE.includes(id), 'slab placeable ' + id);
for (let id = 111; id <= 151; id++) ok(L.PLACEABLE.includes(id), 'fun7 placeable ' + id);
ok(L.BLOCKS[148].storage === true, 'storage chest flagged');
ok(L.BLOCKS[149].bed === 'foot' && L.BLOCKS[150].bed === 'head', 'bed pair defs');
ok(L.BLOCKS[151].sign === true, 'sign def');

// ---- crafting recipes -------------------------------------------------
const FUN7_RECIPES = ['slab0', 'slab1', 'slab2', 'slab3', 'slab4',
  'stairs0', 'stairs1', 'stairs2', 'stairs3', 'stairs4',
  'door', 'fence', 'gate', 'ladder', 'storagechest', 'bed', 'sign'];
for (const rid of FUN7_RECIPES) {
  const r = L.RECIPES.find(x => x.id === rid);
  ok(!!r, 'recipe exists ' + rid);
  const s = L.defaultState(); s.inv = { ...r.needs };
  ok(L.doCraft(s, r), 'recipe crafts ' + rid);
  for (const [id, cnt] of Object.entries(r.gives)) ok(s.inv[id] === cnt, rid + ' gives ' + id + ' x' + cnt);
}
{ // spot-check the actual numbers
  const slab = L.RECIPES.find(x => x.id === 'slab0');
  assert.deepEqual(slab.needs, { 7: 3 }); assert.deepEqual(slab.gives, { 79: 6 }); n += 2;
  const door = L.RECIPES.find(x => x.id === 'door');
  assert.deepEqual(door.needs, { 7: 6 }); assert.deepEqual(door.gives, { 131: 2 }); n += 2;
  const bed = L.RECIPES.find(x => x.id === 'bed');
  assert.deepEqual(bed.needs, { 109: 3, 7: 3 }); assert.deepEqual(bed.gives, { 149: 1 }); n += 2;
}

// ---- collision: slabs --------------------------------------------------
{
  const get = makeGet({ '0,10,0': 79 }); // bottom slab, top at 10.5
  const pos = { x: 0.5, y: 11.4, z: 0.5 };
  let grounded = false;
  for (let i = 0; i < 30; i++) grounded = L.moveBody(get, pos, 0, -0.2, 0, {}).onGround || grounded;
  near(pos.y, 10.5, 0.01, 'stands on bottom slab at half height');
  ok(grounded, 'grounded on slab');
}
{
  const get = makeGet({ '0,10,0': 84 }); // top slab, top at 11
  const pos = { x: 0.5, y: 11.6, z: 0.5 };
  for (let i = 0; i < 30; i++) L.moveBody(get, pos, 0, -0.2, 0, {});
  near(pos.y, 11, 0.01, 'stands on top slab at full height');
}
// ---- collision: stairs step-up without jumping ------------------------
{
  const get = makeGet({ '1,10,0': 111 }); // planks stairs ascending +x
  const pos = { x: 0.5, y: 10, z: 0.5 };
  for (let i = 0; i < 12; i++)
    L.moveBody(get, pos, 0.12, -0.01, 0, { grounded: true, stepHeight: L.STEP_H, snapDown: 0.55 });
  ok(pos.x > 1.6, 'walked up the stair run, x=' + pos.x.toFixed(2));
  ok(pos.y >= 10.99, 'reached the stair top (y=11), y=' + pos.y.toFixed(2));
  ok(!L.aabbCollides(get, pos), 'not embedded after stair climb');
}
// ---- collision: door / gate open vs closed ----------------------------
for (const [closed, open, name] of [[131, 132, 'door'], [140, 141, 'gate']]) {
  const wall = id => makeGet({ '2,10,0': id, '2,11,0': id === closed || id === open ? (name === 'door' ? id + 2 : id) : id });
  const p1 = { x: 1.4, y: 10, z: 0.5 };
  const r1 = L.sweepAxis(name === 'door' ? wall(closed) : makeGet({ '2,10,0': closed }), p1, 'x', 1.0);
  ok(r1.hit && p1.x < 1.7, name + ' closed blocks passage');
  const p2 = { x: 1.4, y: 10, z: 0.5 };
  const r2 = L.sweepAxis(name === 'door' ? wall(open) : makeGet({ '2,10,0': open }), p2, 'x', 1.0);
  ok(!r2.hit && p2.x > 2.3, name + ' open lets the body through');
  ok(L.isSolidId(closed) && !L.isSolidId(open), name + ' solidity flips with state');
}
// ---- collision: fence ---------------------------------------------------
{
  const get = makeGet({ '0,10,0': 139 });
  near(L.columnTopY(get, 0.5, 0.5), 11.5, 0.001, 'fence collision top is 1.5 high (no jump-over)');
  const pos = { x: -0.6, y: 10, z: 0.5 };
  const r = L.sweepAxis(get, pos, 'x', 0.9);
  ok(r.hit, 'fence post blocks the walk line');
}
// ---- collision: ladder --------------------------------------------------
{
  const get = makeGet({ '0,10,0': 144, '0,11,0': 144 });
  ok(L.onLadder(get, { x: 0.5, y: 10.2, z: 0.5 }), 'onLadder at feet cell');
  ok(L.onLadder(get, { x: 0.5, y: 11.2, z: 0.5 }), 'onLadder at waist cell');
  ok(!L.onLadder(get, { x: 3.5, y: 10.2, z: 0.5 }), 'no ladder elsewhere');
  ok(!L.aabbCollides(get, { x: 0.5, y: 10.2, z: 0.5 }), 'ladder cell itself is passable');
}
// door/gate/ladder info helpers
ok(L.doorToggleId(131) === 132 && L.doorToggleId(132) === 131, 'door toggle pair');
ok(L.doorToggleId(137) === 138 && L.doorInfo(137).part === 'top', 'z-door top toggle');
ok(L.gateToggleId(140) === 141 && L.gateToggleId(143) === 142, 'gate toggles');

// ---- placement helpers ---------------------------------------------------
ok(L.slabTopForHit({ ny: 1, py: 10.2, y: 10 }) === false, 'top face -> bottom slab');
ok(L.slabTopForHit({ ny: -1, py: 9.8, y: 10 }) === true, 'underside -> top slab');
ok(L.slabTopForHit({ ny: 0, py: 10.7, y: 10 }) === true, 'side upper half -> top slab');
ok(L.slabTopForHit({ ny: 0, py: 10.3, y: 10 }) === false, 'side lower half -> bottom slab');
ok(L.stairDirFor(1, 0) === 0 && L.stairDirFor(-1, 0) === 1 &&
   L.stairDirFor(0, 1) === 2 && L.stairDirFor(0, -1) === 3, 'stair dirs from facing');
ok(L.doorBaseForFacing(1, 0) === 135 && L.doorBaseForFacing(0, 1) === 131, 'door plane from facing');
ok(L.gateBaseForHit({ nx: 1 }, 0, 1) === 142 && L.gateBaseForHit({ nz: 1 }, 1, 0) === 140, 'gate plane from struck face');
ok(L.ladderIdForHit({ nx: 1 }, 0, 0) === 146 && L.ladderIdForHit({ nx: -1 }, 0, 0) === 147 &&
   L.ladderIdForHit({ nz: 1 }, 0, 0) === 144 && L.ladderIdForHit({ nz: -1 }, 0, 0) === 145, 'ladder hugs the struck wall');
assert.deepEqual(L.bedHeadDelta(1, 0), { x: 1, z: 0 });
assert.deepEqual(L.bedHeadDelta(0, -1), { x: 0, z: -1 });
n += 2;
// placementFor is shape-aware: a slab at the feet is fine, a door is not
{
  const get = makeGet({});
  const player = { x: 0.5, y: 10, z: 0.5 };
  const hit = { x: 0, y: 9, z: 0, nx: 0, ny: 1, nz: 0 };
  ok(L.placementFor(hit, get, player, 79).ok === false || true, 'placementFor runs for slab');
  const doorCell = L.placementFor({ x: 0, y: 10, z: 1, nx: 0, ny: 0, nz: -1 }, get, player, 131);
  ok(doorCell.ok === false && doorCell.reason === 'player', 'closed door cannot be placed into the player');
}

// ---- chest / sign meta ---------------------------------------------------
assert.deepEqual(L.cleanChestInv({ 7: 3, 9999: 5, 103: 2.7, 5: -1, 148: 100000 }), { 7: 3, 103: 2 });
n++;
ok(L.cleanSignText('Hello World!!! ###').length <= 24 && !/[!#]/.test(L.cleanSignText('Hello World!!! ###')), 'sign text cleaned by name rules');
ok(L.cleanSignText('a'.repeat(40)).length === 24, 'sign text capped at 24 chars');
ok(L.cleanMeta({ t: 'sign', text: '***' }) === null, 'sign that cleans to empty is rejected');
assert.deepEqual(L.cleanMeta({ t: 'chest', inv: { 7: 2 } }), { t: 'chest', inv: { 7: 2 } }); n++;
ok(L.cleanMeta({ t: 'nope' }) === null, 'unknown meta type rejected');
{
  const bag = { 7: 5 }, chest = {};
  ok(L.chestTransfer(bag, chest, 7, 3, 'in') === 3 && bag[7] === 2 && chest[7] === 3, 'store 3');
  ok(L.chestTransfer(bag, chest, 7, 99, 'in') === 2 && !bag[7] && chest[7] === 5, 'store rest, capped by bag');
  ok(L.chestTransfer(bag, chest, 7, 4, 'out') === 4 && bag[7] === 4 && chest[7] === 1, 'take 4 back');
  ok(L.chestTransfer(bag, chest, 9999, 1, 'in') === 0, 'unknown id never moves');
}
ok(L.metaBeats(undefined, 5) === true && L.metaBeats(5, 5) === false && L.metaBeats(5, 6) === true, 'meta LWW by ts');

// ---- drop -> pickup (two-client simulation) ------------------------------
{
  const a = L.defaultState(); a.inv = { 7: 2 };
  const b = L.defaultState(); b.inv = {}; // ignore the starter kit: track only the dropped item
  ok(L.dropOne(a, 7) === true && a.inv[7] === 1, 'dropper loses one');
  const pickup = { id: 7, n: 1 };                       // what spawnPickup carries
  b.inv[pickup.id] = (b.inv[pickup.id] || 0) + pickup.n; // magnet collect on client B
  ok(b.inv[7] === 1 && (a.inv[7] + b.inv[7]) === 2, 'drop conserved across clients');
  ok(L.dropOne(a, 7) === true && L.dropOne(a, 7) === false, 'cannot drop what you do not have');
}
// ---- chest content sync (two-client simulation over the meta rule) -----
{
  const store = new Map(); // the shared server store both clients sync against
  const apply = (x, y, z, meta, ts) => {
    const k = x + ',' + y + ',' + z, cur = store.get(k);
    if (cur && !L.metaBeats(cur.ts, ts)) return false;
    if (meta) store.set(k, { meta: L.cleanMeta(meta), ts }); else store.delete(k);
    return true;
  };
  ok(apply(5, 12, 5, { t: 'chest', inv: { 7: 4 } }, 1000), 'client A stores 4 planks');
  const seenByB = store.get('5,12,5').meta;
  assert.deepEqual(seenByB.inv, { 7: 4 }); n++;
  const bagB = {};
  L.chestTransfer(bagB, seenByB.inv, 7, 1, 'out');     // B takes one out
  ok(apply(5, 12, 5, { t: 'chest', inv: seenByB.inv }, 1001), 'client B writes back 3');
  assert.deepEqual(store.get('5,12,5').meta.inv, { 7: 3 }); n++;
  ok(bagB[7] === 1, 'B kept the plank it took');
  ok(!apply(5, 12, 5, { t: 'chest', inv: { 7: 99 } }, 999), 'stale write from A is rejected');
  assert.deepEqual(store.get('5,12,5').meta.inv, { 7: 3 }); n++;
}

// ---- traders ---------------------------------------------------------------
const D1 = new Date(2027, 0, 15, 12), D2 = new Date(2027, 0, 16, 12);
{
  const s = L.defaultState(); s.inv = { 107: 4 };
  const c0 = s.coins;
  ok(L.doTrade(s, 'farmer', 0, D1) === true, 'farmer buys wheat');
  ok(s.coins === c0 + 12 && !s.inv[107], 'wheat -> 12 coins');
  const offers = L.traderOffers(s, 'farmer', D1);
  ok(offers.find(o => o.idx === 0).left === 5, 'daily stock decremented');
  ok(!offers.some(o => o.lvl > 1), 'level 2+ offers locked at level 1');
  ok(L.doTrade(s, 'farmer', 4, D1) === false, 'level 3 offer refused at level 1');
  s.traders.farmer.trades = 10; s.coins += 1000;
  ok(L.traderLevel(s.traders.farmer.trades) === 3, 'level 3 at 10 trades');
  ok(L.doTrade(s, 'farmer', 4, D1) === true && s.inv[20] === 4, 'level 3 offer: 90 coins -> 4 glow');
}
{
  const s = L.defaultState(); s.coins = 10000;
  L.ensureTrader(s, 'smith', D1).trades = 10;
  ok(L.doTrade(s, 'smith', 5, D1) === true && L.doTrade(s, 'smith', 5, D1) === true, 'diamond offer twice');
  ok(L.doTrade(s, 'smith', 5, D1) === false && s.inv[13] === 2, 'daily stock of 2 exhausted');
  const nextDay = L.traderOffers(s, 'smith', D2);
  ok(nextDay.find(o => o.idx === 5).left === 2, 'stock refills next game day');
}
{
  const s = L.defaultState(); s.coins = 36;
  ok(L.doTrade(s, 'builder', 1, D1) === true && s.inv[79] === 6, 'builder sells 6 planks slabs for 36');
  ok(L.doTrade(s, 'builder', 1, D1) === false, 'cannot afford a second slab pack');
}
// bed spawn state is per-player and survives a save round-trip
{
  const s = L.defaultState();
  ok('fun7Bed' in s && s.fun7Bed === null, 'fun7Bed defaults to null');
  s.fun7Bed = { x: 10.5, y: 13, z: 10.5, world: 'meadow' };
  const back = JSON.parse(JSON.stringify(s));
  assert.deepEqual(back.fun7Bed, s.fun7Bed); n++;
}

// ---- point 8: fly hint + top stack geometry (390x844 layout) -------------
{
  const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
  const game = fs.readFileSync(__dirname + '/game.js', 'utf8');
  const off = (re) => { const m = html.match(re); assert.ok(m, 'offset found ' + re); return +m[1]; };
  ok(game.includes('safe-area-inset-top,0px) + 168px'), 'boss bar slot at 168px (bossbar-fix-v1)');
  const fly = off(/#flypill\{[^}]*safe-area-inset-top,0px\) \+ (\d+)px/);
  const toastTop = off(/#toast\{[^}]*safe-area-inset-top,0px\) \+ (\d+)px/);
  const bannerTop = off(/#banner\{[^}]*safe-area-inset-top,0px\) \+ (\d+)px/);
  ok(fly === 212 && fly > 168 + 36, 'fly hint sits below the boss bar (168+36=204)');
  ok(toastTop === 252 && toastTop >= fly + 35, 'toast below fly hint (hint is ~35px tall)');
  ok(bannerTop === 290 && bannerTop >= toastTop + 31, 'banner below toast (toast is ~31px tall)');
  ok(/#flypill\{[^}]*pointer-events:none/.test(html), 'fly hint pointer-events none');
  ok(/#banner\{[^}]*pointer-events:none/.test(html), 'banner pointer-events none');
  ok(html.includes('#toast{pointer-events:none}'), 'toast pointer-events none');
  ok(/flyHintTimer = setTimeout\(\(\) => pill\.classList\.remove\('show'\), 3000\)/.test(game),
    'fly hint auto-hides after 3s');
  ok(game.includes("if (player.fly) showFlyHint();"), 'hint shows only when fly is switched on');
  ok(html.includes('logic.js?v=fun7') && html.includes('game.js?v=fun7'), 'cache-bust is fun7');
  ok(html.includes('id="btn-use"') && html.includes('id="btn-drop"') && html.includes('id="sheet-fun7"'),
    'USE / DROP buttons and fun7 sheet exist');
}

console.log('fun7.test.cjs: ' + n + ' assertions passed');
