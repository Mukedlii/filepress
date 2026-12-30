// fun7r (2026-12-30 23:19, Mark): three fixes in one round.
//  (1) "az ajtó irreálisan kicsi" — the door now fills its 1x2
//      opening with a realistic 0.19 panel, and the OPEN door is a
//      full-length panel on the hinge edge instead of a 0.56 stub.
//  (2) One press, one block: a held MINE button no longer chains
//      into the block behind the one that just broke (L.mineLatchStep).
//  (3) Chest system: placed chests have an owner; other players can
//      rob a level-scaled share (level x 5 items) per robbery, then
//      a 4-hour cooldown locks the chest; the owner gets an optional
//      HUD marker to his own nearest chest (never to others').
// Run: node fun7r.test.cjs
const fs = require('fs');
const path = require('path');
const L = require('./logic.js');
const { cleanMetaEntry } = require('./api/world.js');

let n = 0;
function ok(cond, msg) { n++; if (!cond) { console.error('FAIL: ' + msg); process.exit(1); } }
function eq(a, b, msg) { ok(JSON.stringify(a) === JSON.stringify(b), msg + ' (got ' + JSON.stringify(a) + ')'); }

const gameSrc = fs.readFileSync(path.join(__dirname, 'game.js'), 'utf8');
const indexSrc = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const sheetSrc = fs.readFileSync(path.join(__dirname, 'icon-sheet.html'), 'utf8');

/* ---------- 1. doors fill the opening ------------------------------ */
for (const base of [131, 135]) { // x- and z-plane door bottoms
  const f = L.itemForm(base);
  eq(f.boxes, base === 131 ? [[0, 0, 0.405, 1, 1, 0.595]] : [[0.405, 0, 0, 0.595, 1, 1]],
    'closed door ' + base + ': one full-cell panel per half, 0.19 thick, centred');
  const b = f.boxes[0];
  ok(b[3] - b[0] >= 0.99 || b[5] - b[2] >= 0.99, 'closed door ' + base + ' spans the full cell width');
  ok(Math.abs(Math.min(b[3] - b[0], b[5] - b[2]) - 0.19) < 1e-9, 'door ' + base + ' panel thickness is 0.19');
  ok(b[4] - b[1] === 1, 'door ' + base + ' half is a full block tall (two halves = the 1x2 opening)');
  // the ghost shows exactly the world form (single source since fun7f/g)
  eq(L.ghostGeometry([{ x: 0, y: 0, z: 0, id: base }]), f.boxes, 'door ' + base + ': ghost geometry === world form');
}
for (const open of [132, 136]) { // open doors: FULL-length panel on the hinge edge
  const b = L.itemForm(open).boxes[0];
  const thin = Math.min(b[3] - b[0], b[5] - b[2]), long = Math.max(b[3] - b[0], b[5] - b[2]);
  ok(Math.abs(thin - 0.19) < 1e-9 && Math.abs(long - 1) < 1e-9 && b[4] - b[1] === 1,
    'open door ' + open + ': full-length (1.00) panel, 0.19 thick, full height (got ' + JSON.stringify(b) + ')');
  ok(1 - thin >= 0.8, 'open door ' + open + ' leaves at least 80% of the doorway width walkable');
  eq(L.ghostGeometry([{ x: 0, y: 0, z: 0, id: open }]), L.itemForm(open).boxes, 'open door ' + open + ': ghost === world');
}
for (const [closed, open] of [[140, 141], [142, 143]]) { // gates, same treatment
  const cb = L.itemForm(closed).boxes[0];
  ok(Math.abs((cb[5] - cb[2]) - 0.19) < 1e-9 || Math.abs((cb[3] - cb[0]) - 0.19) < 1e-9, 'closed gate ' + closed + ' is 0.19 thick');
  const ob = L.itemForm(open).boxes[0];
  const thin = Math.min(ob[3] - ob[0], ob[5] - ob[2]), long = Math.max(ob[3] - ob[0], ob[5] - ob[2]);
  ok(Math.abs(thin - 0.19) < 1e-9 && Math.abs(long - 1) < 1e-9, 'open gate ' + open + ' is a full-length panel');
}
// icon detail marks sit ON the new panel face (0.595), not in mid-air
for (const id of [131, 140]) {
  const ic = L.itemIcon(id);
  ok(ic.marks.length >= 2 && ic.marks.every(m => Math.abs(m.at - 0.595) < 1e-9),
    'itemIcon(' + id + '): detail marks lie on the 0.19 panel face (0.595)');
}
// the placement plan is still two stacked cells (the opening itself was never wrong)
{
  const world = new Map(); const get = (x, y, z) => world.get(x + ',' + y + ',' + z) || 0;
  const plan = L.placementPlan({ x: 0, y: 0, z: 1, nx: 0, ny: 0, nz: -1, id: 1 }, get, { x: 0.5, y: 0, z: 3.5 }, 0, -1, 131);
  ok(plan.ok && plan.cells.length === 2 && !!L.doorInfo(plan.cells[0].id) && plan.cells[1].id === plan.cells[0].id + 2 &&
     plan.cells[0].x === plan.cells[1].x && plan.cells[1].y === plan.cells[0].y + 1 && plan.cells[0].z === plan.cells[1].z,
    'door placement still fills exactly the two opening cells (got ' + JSON.stringify(plan.cells) + ')');
}

/* ---------- 2. one press, one block -------------------------------- */
// pure rule: latch sets on the break frame, holds while pressed, clears on release
{
  let latch = false;
  latch = L.mineLatchStep(latch, true, false); ok(latch === false, 'latch: cracking in progress does not latch');
  latch = L.mineLatchStep(latch, true, true);  ok(latch === true,  'latch: the break frame latches mining off');
  latch = L.mineLatchStep(latch, true, false); ok(latch === true,  'latch: still held after the break stays latched');
  latch = L.mineLatchStep(latch, true, false); ok(latch === true,  'latch: held frames never re-arm');
  latch = L.mineLatchStep(latch, false, false); ok(latch === false, 'latch: releasing the button re-arms');
  latch = L.mineLatchStep(latch, true, false); ok(latch === false, 'latch: a fresh press mines again');
  ok(L.mineLatchStep(true, false, true) === false, 'latch: release wins even on a break frame');
}
// full scenario through the same rule the frame loop runs: two blocks
// in a row, MINE held down the whole time -> exactly ONE breaks; the
// block behind it stays whole; release + press -> the second breaks.
{
  const blocks = ['A', 'B']; const broken = [];
  let latch = false, progress = 0;
  function frame(held) {
    let broke = false;
    if (held && !latch && blocks.length) {
      progress += 0.34; // ~3 frames per block, like a fast pick
      if (progress >= 1) { broken.push(blocks.shift()); progress = 0; broke = true; }
    } else progress = 0;
    latch = L.mineLatchStep(latch, held, broke);
  }
  for (let i = 0; i < 30; i++) frame(true);            // MINE held for 30 frames
  eq(broken, ['A'], 'held MINE breaks exactly ONE block; the block behind it is untouched');
  for (let i = 0; i < 5; i++) frame(false);           // release
  for (let i = 0; i < 30; i++) frame(true);           // press again
  eq(broken, ['A', 'B'], 'after release + a fresh press, the next block mines normally');
}
// game.js wiring pins
ok(gameSrc.includes('let mineLatch = false'), 'game.js declares the mine latch');
ok(gameSrc.includes('!mineLatch'), 'game.js: the crack block is gated by the latch');
ok(gameSrc.includes('brokeNow = true'), 'game.js: the break frame reports into the latch');
ok(gameSrc.includes('mineLatch = L.mineLatchStep(mineLatch, wantBreak, brokeNow)'), 'game.js steps the latch through the logic rule every frame');

/* ---------- 3. chests: ownership, robbery, cooldown, marker -------- */
const ME = 'gme111', OTHER = 'gother22', NOW = 1798200000000;
// meta cleaning: owner + robbery stamp survive, junk is dropped
{
  const m = L.cleanMeta({ t: 'chest', inv: { 7: 3 }, own: ME, robAt: NOW, robBy: OTHER });
  eq(m, { t: 'chest', inv: { 7: 3 }, own: ME, robAt: NOW, robBy: OTHER }, 'cleanMeta keeps own/robAt/robBy');
  eq(L.cleanMeta({ t: 'chest', inv: {}, own: { evil: 1 } }), { t: 'chest', inv: {} }, 'cleanMeta drops a non-string owner');
  eq(L.cleanMeta({ t: 'chest', inv: {}, own: 'has space!' }), { t: 'chest', inv: {} }, 'cleanMeta drops an owner with illegal characters');
  eq(L.cleanMeta({ t: 'chest', inv: {}, robAt: -5, robBy: OTHER }), { t: 'chest', inv: {} }, 'cleanMeta drops an invalid robAt (and its robBy)');
  eq(L.cleanMeta({ t: 'chest', inv: { 7: 1 } }), { t: 'chest', inv: { 7: 1 } }, 'legacy chest meta (no owner) cleans exactly as before');
}
// the SERVER-side cleaner (api/world.js) accepts the same fields —
// the robbery really travels through the shared meta store
{
  const e = cleanMetaEntry({ x: 3, y: 10, z: 4, m: { t: 'chest', inv: { 7: 3 }, own: ME, robAt: NOW, robBy: OTHER }, ts: NOW });
  ok(e && e.m.own === ME && e.m.robAt === NOW && e.m.robBy === OTHER && e.m.inv[7] === 3,
    'server cleanMetaEntry preserves own/robAt/robBy (robbery state is shared, not local)');
}
// robbery formula: level x 5 items
eq(L.CHEST_ROB_PER_LEVEL, 5, 'robbery unit: 5 items per level');
eq(L.chestRobLimit(1), 5, 'Lv1 robber takes at most 5 items');
eq(L.chestRobLimit(10), 50, 'Lv10 robber takes at most 50 items');
eq(L.chestRobLimit(34), 170, 'Lv34 robber takes at most 170 items');
eq(L.chestRobLimit(0), 5, 'level is clamped to at least 1');
eq(L.CHEST_ROB_COOLDOWN_MS, 4 * 3600 * 1000, 'robbery cooldown is 4 hours');
// access matrix
{
  const legacy = L.chestAccess({ t: 'chest', inv: {} }, ME, 5, NOW);
  ok(legacy.unclaimed && !legacy.owner && !legacy.protectedChest && !legacy.canRob, 'unclaimed chest: claimable, not protected, not robbable');
  ok(L.chestAccess(null, ME, 5, NOW).unclaimed, 'no meta at all = unclaimed chest');
  const mine = L.chestAccess({ t: 'chest', inv: {}, own: ME }, ME, 5, NOW);
  ok(mine.owner && !mine.protectedChest && !mine.canRob, 'own chest: owner, unlimited, never robbable by the owner path');
  const fresh = L.chestAccess({ t: 'chest', inv: {}, own: OTHER }, ME, 10, NOW);
  ok(!fresh.owner && fresh.protectedChest && fresh.canRob && fresh.robLimit === 50 && fresh.cooldownLeft === 0,
    'another player\'s fresh chest: protected from mining, robbable up to the level limit');
  const robbed = L.chestAccess({ t: 'chest', inv: {}, own: OTHER, robAt: NOW - 3600000, robBy: ME }, ME, 10, NOW);
  ok(!robbed.canRob && robbed.cooldownLeft === 3 * 3600000 && robbed.robBy === ME,
    'robbed 1h ago: still locked, 3h of cooldown left, robber recorded');
  const cooled = L.chestAccess({ t: 'chest', inv: {}, own: OTHER, robAt: NOW - 5 * 3600000, robBy: ME }, ME, 10, NOW);
  ok(cooled.canRob && cooled.cooldownLeft === 0, 'robbed 5h ago: cooldown over, robbable again');
  const ownersView = L.chestAccess({ t: 'chest', inv: {}, own: ME, robAt: NOW - 60000, robBy: OTHER }, ME, 10, NOW);
  ok(ownersView.owner && ownersView.cooldownLeft > 0, 'the owner sees the cooldown stamp but is never locked out himself');
}
// a full two-player robbery through the real transfer: Lv10 vs a
// stocked chest — capped at 50 items TOTAL across stacks, the rest
// stays; a second robbery inside the cooldown takes nothing.
{
  const chest = { 7: 64, 5: 10 }; const robberBag = {};
  const acc = L.chestAccess({ t: 'chest', inv: chest, own: OTHER }, ME, 10, NOW);
  let taken = 0;
  let n = L.chestRobTake(acc, taken, chest[7]);
  taken += L.chestTransfer(robberBag, chest, 7, n, 'out');
  ok(taken === 50 && chest[7] === 14 && robberBag[7] === 50, 'robbery: Lv10 takes exactly 50 of a 64-stack');
  n = L.chestRobTake(acc, taken, chest[5]);
  ok(n === 0, 'robbery: the share is per-robbery, not per-stack — nothing more from the next stack');
  const duringCd = L.chestAccess({ t: 'chest', inv: chest, own: OTHER, robAt: NOW, robBy: ME }, ME, 10, NOW + 60000);
  ok(L.chestRobTake(duringCd, 0, chest[7]) === 0, 'robbery: inside the cooldown the take is 0');
  // the owner, meanwhile, moves whole stacks freely (owner path)
  const ownerBag = {};
  const movedAll = L.chestTransfer(ownerBag, chest, 5, chest[5], 'out');
  ok(movedAll === 10 && ownerBag[5] === 10, 'owner: takes a whole stack with no level cap');
}
// marker: nearest OWN chest only
{
  const entries = [
    { x: 100, y: 5, z: 100, meta: { t: 'chest', inv: {}, own: OTHER } },  // closer, but NOT mine
    { x: 10, y: 5, z: 0, meta: { t: 'chest', inv: {}, own: ME } },
    { x: 4, y: 5, z: 0, meta: { t: 'chest', inv: {}, own: ME } },          // nearest mine
    { x: 1, y: 5, z: 0, meta: { t: 'sign', text: 'hi' } },                  // not a chest
    { x: 2, y: 5, z: 0, meta: { t: 'chest', inv: {} } },                    // unclaimed: not mine yet
  ];
  const near = L.nearestOwnChest(entries, ME, { x: 0.5, z: 0.5 });
  ok(near && near.x === 4 && Math.abs(near.dist - 4) < 1e-9, 'marker targets the nearest OWN chest (never another player\'s, even when closer)');
  ok(L.nearestOwnChest(entries, 'gnobody99', { x: 0.5, z: 0.5 }) === null, 'marker: a player with no chests gets no target');
  ok(L.nearestOwnChest([], ME, { x: 0, z: 0 }) === null, 'marker: no chests at all -> null');
}
// game.js / index.html wiring pins
ok(gameSrc.includes("own: mpMyId"), 'game.js stamps the placer as chest owner at placement');
ok(gameSrc.includes('fun7ChestWrite'), 'game.js writes chest meta through the merge-preserving helper');
ok(!gameSrc.includes("fun7MetaSet(x, y, z, { t: 'chest', inv: ch })"), 'game.js: no bare chest write can wipe the owner any more');
ok(gameSrc.includes('protectedChest'), 'game.js gates mining on protected chests');
ok(gameSrc.includes("'🔒 Another player\\'s chest"), 'game.js explains the mining refusal once, as an event message');
ok(gameSrc.includes('L.chestRobTake'), 'game.js caps rob takes through the logic rule');
ok(gameSrc.includes('robAt: Date.now(), robBy: mpMyId'), 'game.js stamps the robbery (start of the cooldown) on the first take');
ok(gameSrc.includes('unclaimed'), 'game.js claims legacy chests on first open');
ok(!gameSrc.includes('there is no lock'), 'game.js: the old "shared, no lock" chest note is gone');
ok(gameSrc.includes('My-chest marker'), 'game.js: the marker toggle lives in the chest sheet');
ok(indexSrc.includes('id="chestmark"'), 'index.html carries the chest marker HUD pill');
ok(gameSrc.includes('function updateChestMark()') && gameSrc.includes('L.nearestOwnChest'), 'game.js updates the marker from the logic helper');
ok(gameSrc.includes('S.chestMark !== false'), 'game.js: the marker defaults ON and is toggleable');
// cache-bust
ok(indexSrc.includes('logic.js?v=fun7r') && indexSrc.includes('game.js?v=fun7r') &&
   indexSrc.includes('itemicons.js?v=fun7r') && indexSrc.includes('turbo.css?v=fun7r'),
   'index.html cache-bust is fun7r');
ok(sheetSrc.includes('logic.js?v=fun7r'), 'icon-sheet cache-bust is fun7r');

console.log('fun7r: ' + n + ' assertions passed');
