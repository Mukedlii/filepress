'use strict';
// fun7g (2026-12-29, napi javítási kör 1. backlog-tétel, Mark
// 10:31-es jóváhagyásával): the PLACE-mode ghost must show the
// item's EXACT footprint — the fun7f audit's one named leftover was
// that the ghost stayed a full-cube outline for slabs, stairs,
// plants, doors, fences, ladders and signs while the placed block
// landed in its real shape.
// Fix under test:
//  - logic.js L.placementPlan(hit, get, pos, fx, fz, id): the ONE
//    plan shared by placeBlock (via the game.js fun7Plan wrapper)
//    and the ghost — variant derivation (slab half from the struck
//    face, stair direction, door plane + top cell, gate/ladder side,
//    bed head) is the placement logic's own, moved here verbatim.
//  - logic.js L.ghostGeometry(cells): world-space boxes = each
//    planned cell's itemForm boxes offset into the world — the very
//    boxes buildGeometry emits for the placed block.
//  - game.js: placeGhost is a Group rebuilt from ghostGeometry ONLY
//    when the plan key changes; green = plan ok, red = cannot
//    place; no ghost in MINE mode or for a held hand item.
// Run: node fun7g.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('./logic.js');
const gameSrc = fs.readFileSync(__dirname + '/game.js', 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const geoKey = boxes => boxes.map(b => b.map(v => Math.round(v * 1000)).join(',')).sort().join('|');
const formBoxesAt = (id, x, y, z) =>
  L.itemForm(id).boxes.map(b => [x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5]]);
const ghostOf = plan => L.ghostGeometry(plan.cells);
const planGhostKey = plan => geoKey(ghostOf(plan));
const cellsGhostKey = cells =>
  geoKey(cells.flatMap(c => formBoxesAt(c.id, c.x, c.y, c.z)));

// ---- a small world: stone floor at y=9, air above -----------------
function makeWorld() {
  const w = new Map();
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) w.set(x + ',9,' + z, 3);
  return { w, get: (x, y, z) => w.get(x + ',' + y + ',' + z) || 0 };
}
const FAR = { x: 40.5, y: 20, z: 40.5 }; // player, well clear of the target
const topHit = (x, y, z) => ({ x, y, z, nx: 0, ny: 1, nz: 0, px: x + 0.5, py: y + 1, pz: z + 0.5, id: 3 });

// ================= A. slabs: the ghost is the half that lands ======
{
  const { get } = makeWorld();
  const bot = L.placementPlan(topHit(5, 9, 5), get, FAR, 1, 0, 79);
  ok(bot.ok && bot.cells.length === 1 && bot.cells[0].id === 79, 'slab: top face -> bottom slab plan');
  ok(planGhostKey(bot) === geoKey([[5, 10, 5, 6, 10.5, 6]]), 'slab: ghost is the BOTTOM half box, not a cube');
  const under = L.placementPlan({ x: 5, y: 11, z: 5, nx: 0, ny: -1, nz: 0, py: 11, id: 3 }, get, FAR, 1, 0, 79);
  ok(under.ok && under.cells[0].id === 84, 'slab: underside -> top slab plan');
  ok(planGhostKey(under) === geoKey([[5, 10.5, 5, 6, 11, 6]]), 'slab: ghost is the TOP half box');
  const sideHi = L.placementPlan({ x: 5, y: 10, z: 5, nx: 1, ny: 0, nz: 0, py: 10.7, id: 3 }, get, FAR, 1, 0, 79);
  ok(sideHi.ok && sideHi.cells[0].id === 84 && sideHi.cells[0].x === 6, 'slab: side hit, upper half struck -> top slab beside');
  const sideLo = L.placementPlan({ x: 5, y: 10, z: 5, nx: 1, ny: 0, nz: 0, py: 10.2, id: 3 }, get, FAR, 1, 0, 79);
  ok(sideLo.ok && sideLo.cells[0].id === 79, 'slab: side hit, lower half struck -> bottom slab');
  const heldTop = L.placementPlan(topHit(5, 9, 5), get, FAR, 1, 0, 86);
  ok(heldTop.ok && heldTop.cells[0].id === 86, 'slab: a held TOP slab stays top on any face');
}

// ================= B. stairs: 4 directions, 4 ghosts ===============
{
  const { get } = makeWorld();
  const seen = new Set();
  const facings = [[1, 0, 0], [-1, 0, 1], [0, 1, 2], [0, -1, 3]];
  for (const [fx, fz, dir] of facings) {
    const plan = L.placementPlan(topHit(5, 9, 5), get, FAR, fx, fz, 111);
    const wantId = L.stairId(0, dir);
    ok(plan.ok && plan.cells[0].id === wantId, 'stairs: facing dir ' + dir + ' plans variant ' + wantId);
    ok(planGhostKey(plan) === cellsGhostKey(plan.cells), 'stairs dir ' + dir + ': ghost == placed form boxes');
    ok(planGhostKey(plan) !== geoKey([[5, 10, 5, 6, 11, 6]]), 'stairs dir ' + dir + ': ghost is NOT a full cube');
    seen.add(planGhostKey(plan));
  }
  ok(seen.size === 4, 'stairs: the 4 directions give 4 different ghost shapes');
}

// ================= C. door / gate / ladder / bed / fence / sign ====
{
  const { get } = makeWorld();
  const doorX = L.placementPlan(topHit(5, 9, 5), get, FAR, 0, 1, 131);
  ok(doorX.ok && doorX.cells.length === 2 && doorX.cells[0].id === 131 && doorX.cells[1].id === 133,
     'door: facing z -> x-plane door, bottom + top cells');
  ok(planGhostKey(doorX) === cellsGhostKey(doorX.cells), 'door: ghost == both placed cells\' forms');
  ok(Math.max(...ghostOf(doorX).map(b => b[4])) === 12, 'door: ghost spans the full 2-cell height');
  const doorZ = L.placementPlan(topHit(5, 9, 5), get, FAR, 1, 0, 131);
  ok(doorZ.ok && doorZ.cells[0].id === 135 && doorZ.cells[1].id === 137, 'door: facing x -> z-plane door');
  ok(planGhostKey(doorZ) !== planGhostKey(doorX), 'door: the two planes give different ghosts');

  const gateNx = L.placementPlan({ x: 5, y: 10, z: 5, nx: 1, ny: 0, nz: 0, py: 10.5, id: 3 }, get, FAR, 1, 0, 140);
  ok(gateNx.ok && gateNx.cells[0].id === 142, 'gate: struck x-face -> z-plane gate');
  const gateNz = L.placementPlan({ x: 5, y: 10, z: 5, nx: 0, ny: 0, nz: 1, py: 10.5, id: 3 }, get, FAR, 1, 0, 140);
  ok(gateNz.ok && gateNz.cells[0].id === 140, 'gate: struck z-face -> x-plane gate');
  ok(planGhostKey(gateNx) === cellsGhostKey(gateNx.cells) && planGhostKey(gateNz) === cellsGhostKey(gateNz.cells),
     'gate: ghosts == placed forms');

  const ladCases = [
    [{ nx: 1, nz: 0 }, 146], [{ nx: -1, nz: 0 }, 147], [{ nx: 0, nz: 1 }, 144], [{ nx: 0, nz: -1 }, 145]];
  for (const [nn, want] of ladCases) {
    const hit = { x: 5, y: 10, z: 5, nx: nn.nx, ny: 0, nz: nn.nz, py: 10.5, id: 3 };
    const plan = L.placementPlan(hit, get, FAR, 1, 0, 144);
    ok(plan.ok && plan.cells[0].id === want, 'ladder: hit normal ' + nn.nx + ',' + nn.nz + ' -> side ' + want);
    ok(ghostOf(plan).length === 6, 'ladder ' + want + ': ghost is 2 rails + 4 rungs (6 boxes)');
    ok(planGhostKey(plan) === cellsGhostKey(plan.cells), 'ladder ' + want + ': ghost == placed form');
  }

  const bed = L.placementPlan(topHit(5, 9, 5), get, FAR, 1, 0, 149);
  ok(bed.ok && bed.cells.length === 2 && bed.cells[0].id === 149 && bed.cells[1].id === 150 &&
     bed.cells[1].x === 6, 'bed: foot at target, head one cell toward facing');
  ok(planGhostKey(bed) === cellsGhostKey(bed.cells) && ghostOf(bed).length === 3,
     'bed: ghost = foot slab + head slab + pillow boxes');

  const fence = L.placementPlan(topHit(5, 9, 5), get, FAR, 1, 0, 139);
  ok(fence.ok && ghostOf(fence).length === 5 && planGhostKey(fence) === cellsGhostKey(fence.cells),
     'fence: ghost is post + 4 rails (5 boxes)');
  const sign = L.placementPlan(topHit(5, 9, 5), get, FAR, 1, 0, 151);
  ok(sign.ok && ghostOf(sign).length === 2 && planGhostKey(sign) === cellsGhostKey(sign.cells),
     'sign: ghost is post + board (2 boxes)');
  const chest = L.placementPlan(topHit(5, 9, 5), get, FAR, 1, 0, 148);
  ok(chest.ok && planGhostKey(chest) === geoKey([[5, 10, 5, 6, 11, 6]]),
     'storage chest: a true full cube keeps the full-cube ghost');
}

// ================= D. plain blocks + plants through the plan =======
{
  const { get } = makeWorld();
  const stone = L.placementPlan(topHit(5, 9, 5), get, FAR, 1, 0, 3);
  ok(stone.ok && planGhostKey(stone) === geoKey([[5, 10, 5, 6, 11, 6]]), 'stone: ghost stays a full cube');
  const flower = L.placementPlan(topHit(5, 9, 5), get, FAR, 1, 0, 23);
  ok(flower.ok && ghostOf(flower).length === 4 && planGhostKey(flower) === cellsGhostKey(flower.cells),
     'flower: ghost is the 4-box plant, not a cube');
  const torch = L.placementPlan(topHit(5, 9, 5), get, FAR, 1, 0, 28);
  ok(torch.ok && ghostOf(torch).length === 3 && planGhostKey(torch) === cellsGhostKey(torch.cells),
     'torch: ghost is stick + flame + core (3 boxes)');
  const cactus = L.placementPlan(topHit(5, 9, 5), get, FAR, 1, 0, 25);
  ok(cactus.ok && ghostOf(cactus).length === 3 && planGhostKey(cactus) === cellsGhostKey(cactus.cells),
     'cactus: ghost is the slim body + arm (3 boxes)');
}

// ================= E. EVERY held placeable: ghost == placed ========
{
  const { get } = makeWorld();
  const held = new Set(L.PLACEABLE);
  held.add(23); held.add(25); // flower + cactus: collectable, placeable via the quick bar
  for (const r of L.RECIPES) for (const id of Object.keys(r.gives).map(Number))
    if (L.BLOCKS[id]) held.add(id);
  for (const id of [...held].sort((a, b) => a - b)) {
    const plan = L.placementPlan(topHit(5, 9, 5), get, FAR, 1, 0, id);
    ok(!!plan && plan.ok === true, 'plan: held ' + id + ' (' + L.itemName(id) + ') plans ok on open ground');
    if (!plan || !plan.ok) continue;
    ok(planGhostKey(plan) === cellsGhostKey(plan.cells),
       'ghost == placed: held ' + id + ' (' + L.itemName(id) + ') -> ' + plan.cells.map(c => c.id).join('+'));
    const isCube = plan.cells.every(c => geoKey(formBoxesAt(c.id, 0, 0, 0)) === geoKey([[0, 0, 0, 1, 1, 1]]));
    ok(isCube || planGhostKey(plan) !== geoKey(plan.cells.map(c => [c.x, c.y, c.z, c.x + 1, c.y + 1, c.z + 1])),
       'ghost is not a plain cube outline for shaped ' + id + ' (' + L.itemName(id) + ')');
  }
}

// ================= F. failure plans (the red ghost) ================
{
  const { w, get } = makeWorld();
  w.set('5,10,5', 3);
  const occ = L.placementPlan(topHit(5, 9, 5), get, FAR, 1, 0, 3);
  ok(occ.ok === false && occ.reason === 'occupied', 'fail: plain block on occupied cell');
  const occDoor = L.placementPlan(topHit(5, 9, 5), get, FAR, 0, 1, 131);
  ok(occDoor.ok === false && occDoor.reason === 'occupied' && occDoor.cells.length === 2,
     'fail: door plan still carries BOTH attempted cells for the red ghost');
  w.delete('5,10,5'); w.set('5,11,5', 3);
  const occTop = L.placementPlan(topHit(5, 9, 5), get, FAR, 0, 1, 131);
  ok(occTop.ok === false && occTop.reason === 'occupied', 'fail: door with only its TOP cell blocked');
  w.delete('5,11,5');
  const inPlayer = L.placementPlan(topHit(5, 9, 5), get, { x: 5.5, y: 10, z: 5.5 }, 1, 0, 3);
  ok(inPlayer.ok === false && inPlayer.reason === 'player', 'fail: cannot place inside the player');
  const noHit = L.placementPlan(null, get, FAR, 1, 0, 3);
  ok(noHit.ok === false && noHit.reason === 'no-target' && L.ghostGeometry(noHit.cells).length === 0,
     'fail: no target -> no ghost geometry');
  ok(L.placementPlan(topHit(5, 9, 5), get, FAR, 1, 0, 106) === null,
     'hand item (gold bar): plan is null — no ghost, no placement');
  const oob = L.placementPlan({ x: 5, y: 500, z: 5, nx: 0, ny: 1, nz: 0, py: 501, id: 3 }, get, FAR, 1, 0, 79);
  ok(oob.ok === false && oob.reason === 'bounds', 'fail: slab plan out of bounds');
  // determinism: the ghost and PLACE read the same plan, twice
  const p1 = L.placementPlan(topHit(5, 9, 5), get, FAR, 0, 1, 131);
  const p2 = L.placementPlan(topHit(5, 9, 5), get, FAR, 0, 1, 131);
  ok(JSON.stringify(p1) === JSON.stringify(p2), 'plan is deterministic for identical input');
}

// ================= G. game.js wiring (real code path) ==============
{
  ok(gameSrc.includes('return L.placementPlan(hit, getB, player.pos, fx, fz, id);'),
     'game.js: fun7Plan delegates to L.placementPlan (ONE plan for placeBlock + ghost)');
  ok(!gameSrc.includes('BoxGeometry(0.98, 0.98, 0.98)'), 'game.js: the old full-cube ghost mesh is gone');
  ok(/const plan = fun7Plan\(hit, HOTBAR\[selSlot\]\);/.test(gameSrc),
     'game.js: the frame-loop ghost is driven by the placement plan');
  ok(gameSrc.includes('if (plan && plan.cells) setGhost(plan.cells, plan.ok);'),
     'game.js: ghost shows the plan cells, coloured by plan.ok');
  ok(gameSrc.includes("if (actionMode !== 'place') hideGhost();"), 'game.js: no ghost in MINE mode');
  ok(gameSrc.includes('cell.cells ? cell.cells'), 'game.js: placeFail flashes the attempted shape, not a cube');

  // extract the REAL setGhost/hideGhost and drive them with a THREE stub
  function extract(name) {
    const i = gameSrc.indexOf('function ' + name + '(');
    ok(i >= 0, 'extract: ' + name + ' found in game.js');
    let d = 0; const start = gameSrc.indexOf('{', i);
    for (let j = start; j < gameSrc.length; j++) {
      if (gameSrc[j] === '{') d++;
      else if (gameSrc[j] === '}') { d--; if (!d) return gameSrc.slice(i, j + 1); }
    }
    throw new Error('unbalanced ' + name);
  }
  const THREE = {
    Group: class { constructor() { this.children = []; this.visible = false; }
      add(c) { this.children.push(c); } remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); } },
    Mesh: class { constructor(g, m) { this.geometry = g; this.material = m; this.position = { set(x, y, z) { this.p = [x, y, z]; } }; } },
    BoxGeometry: class { constructor(w, h, d) { this.w = w; this.h = h; this.d = d; this.disposed = false; } dispose() { this.disposed = true; } },
  };
  const code = [
    'const ghostMat = { color: { hex: 0, setHex(h) { this.hex = h; } }, opacity: 0 };',
    'const placeGhost = new THREE.Group();',
    'let ghostKey = null;',
    extract('setGhost'), extract('hideGhost'),
    'return { setGhost, hideGhost, placeGhost, ghostMat };',
  ].join('\n');
  const G = new Function('L', 'THREE', code)(L, THREE);
  const slabCells = [{ x: 5, y: 10, z: 5, id: 79 }];
  G.setGhost(slabCells, true);
  ok(G.placeGhost.visible === true && G.placeGhost.children.length === 1, 'setGhost: slab ghost = 1 mesh');
  const g0 = G.placeGhost.children[0].geometry;
  ok(g0.w === 1 && g0.h === 0.5 && g0.d === 1, 'setGhost: slab mesh is half-height (1 x 0.5 x 1)');
  ok(G.placeGhost.children[0].position.p.join(',') === '5.5,10.25,5.5', 'setGhost: mesh centred in the form box');
  ok(G.ghostMat.color.hex === 0x69f0ae && G.ghostMat.opacity === 0.35, 'setGhost: ok -> green, opacity 0.35');
  G.setGhost(slabCells, true);
  ok(G.placeGhost.children[0].geometry === g0, 'setGhost: same plan key -> NO rebuild (perf: no per-frame geometry churn)');
  const doorCells = [{ x: 5, y: 10, z: 5, id: 131 }, { x: 5, y: 11, z: 5, id: 133 }];
  G.setGhost(doorCells, false);
  ok(G.placeGhost.children.length === 2 && g0.disposed === true, 'setGhost: changed plan rebuilds, old geometry disposed');
  ok(G.ghostMat.color.hex === 0xff5252 && G.ghostMat.opacity === 0.22, 'setGhost: not ok -> red, opacity 0.22');
  const dims = G.placeGhost.children.map(m => [m.geometry.w, m.geometry.h, m.geometry.d].map(v => v.toFixed(2)).join('x')).sort();
  ok(dims.join('|') === '1.00x1.00x0.19|1.00x1.00x0.19', 'setGhost: door ghost meshes are the door panels (fun7r: 0.19 thick; got ' + dims.join('|') + ')');
  G.hideGhost();
  ok(G.placeGhost.visible === false, 'hideGhost hides the group');
}

console.log('fun7g.test.cjs: ' + n + ' assertions passed');
