'use strict';
/* fun7u.test.cjs — the 2026-12-31 video-fix round (Mark's 25 s clip):
   A. the infinite gold-ore farm — breakBlock paid coins/XP/drop on
      every mining cycle while setB silently refused the removal
      (spawn-pad column check ignored y). Atomicity now: removal and
      reward happen together exactly once, or neither does. Tested on
      the REAL extracted code path (setB/getB/padRefused/breakBlock/
      fun7BreakBlock from game.js) over a simulated mining loop for
      every ore, with fitting and unfit pickaxes, inside the pad band,
      below it and far away.
   B. visuals — the crack overlay is a plane exactly the struck
      face (L.crackFace geometry, real three.js), and the FP held
      fit (computeHeldFit, extracted) keeps every gear model's
      projected box inside the screen across the whole swing cycle;
      the UNfitted chain is asserted to violate the region, so the
      test would have caught the old magenta-planes bug.
      fun7v: the fit's target region moved to the bottom-right
      corner (the fun7u fit centred the model at the crosshair —
      Mark's photo) — B2 now pins the corner placement, the
      resting-pose size and the crosshair keep-out square for gear,
      place-mode items and the bow alike.
   C. hotbar — the pickup pop keeps the centring translate, the
      document touchmove handler exempts #hotbar (native pan-x can
      live again), renderHotbar computes its intended scroll offset
      and re-applies it next frame (iOS dropped-assignment guard).
   D. the full-image jump / bottom darkening — the proven parts are
      the C pop-transform and the B viewmodel strobing; pins here
      keep the pop fixed and the toasts layout-free (position:fixed).
   Run: node fun7u.test.cjs */
const fs = require('fs'), path = require('path'), vm = require('vm');
let n = 0;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); n++; };
const eq = (a, b, m) => ok(a === b, m + ' (' + a + ' vs ' + b + ')');
const gameSrc = fs.readFileSync(path.join(__dirname, 'game.js'), 'utf8');
const indexSrc = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const L = require('./logic.js');

/* real three.js, like the fun7k harness */
const threeCtx = { console };
threeCtx.window = threeCtx; threeCtx.self = threeCtx; threeCtx.global = threeCtx;
vm.createContext(threeCtx);
vm.runInContext(fs.readFileSync(path.join(__dirname, 'vendor', 'three.min.js'), 'utf8'), threeCtx);
const THREE = threeCtx.THREE;
ok(!!THREE && !!THREE.Scene, 'real three.min.js loaded');

function extract(name, src) {
  src = src || gameSrc;
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('missing function ' + name);
  let d = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) {
    if (src[j] === '{') d++;
    else if (src[j] === '}') { d--; if (!d) return src.slice(i, j + 1); }
  }
  throw new Error('unbalanced ' + name);
}

/* ================= A. mining atomicity, real code path ============ */
const PAD = { x: 20, z: 20, h: 12, r: 2 }; // band: y in [10, 16]
function makeWorld() {
  return { data: new Uint8Array(L.W * L.D * L.H), spawn: { pad: { x: PAD.x, z: PAD.z, h: PAD.h, r: PAD.r } } };
}
const minePrelude = `
  const room = null, raidModel = null, mpApplying = false, tg = null, mpMyId = 'me';
  const player = { pos: { x: -999, y: 0, z: -999, distanceTo: () => 99 } };
  const BLOCK_COLOR = {};
  const sfx = { break(){}, chest(){}, rare(){}, coin(){} };
  function roomEdit(){ return true; }
  function fun7MetaGet(x,y,z){ return META[x+','+y+','+z] || null; }
  function fun7MetaSet(x,y,z,m){ if (m) META[x+','+y+','+z] = m; else delete META[x+','+y+','+z]; }
  function fun7MetaForget(x,y,z){ delete META[x+','+y+','+z]; }
  function cleanChestInv(inv){ return inv || {}; }
  function levelNow(){ return 36; }
  function addInv(id, n2){ S.inv[id] = (S.inv[id]||0) + n2; }
  function burst(){} function banner(){} function toast(){}
  function refreshAll(){} function save(){} function checkQuests(){}
  function maybeDiscoverSecret(){} function explode(){}
  function spawnPop(){} function matOf(){ return 'stone'; }
  function triggerSwing(){} function refreshHUD(){} function referralCheck(){}
  function wearMine(){ C.wear++; }
  function oreYield(){ return 1; }
  function spawnPickup(x,y,z,id,n2){ C.pickups.push([id, n2]); }
  function addXp(n2){ C.xp += n2; }
  function chainEvent(){} function first60Event(){}
  function mpSendEdit(){} function rebuildChunkAt(){} function collides(){ return false; }
`;
const mineCode = [extract('padRefused'), extract('setB'), extract('getB'),
                  extract('fun7BreakBlock'), extract('breakBlock')].join('\n');
const mineFactory = new Function('L', 'S', 'world', 'C', 'META',
  minePrelude + mineCode + '; return { setB, getB, padRefused, breakBlock };');

function makeMiner(tool) {
  const world = makeWorld();
  const S = { tool, coins: 0, worldKind: 'wild', worlds: { wild: { edits: {} } },
              stats: { mined: 0, chests: 0, diamonds: 0, gold: 0, logs: 0 }, inv: {} };
  const C = { xp: 0, wear: 0, pickups: [] };
  const META = {};
  const api = mineFactory(L, S, world, C, META);
  return { world, S, C, META, ...api };
}
/* one honest mining loop: every cycle re-reads the cell (the raycast
   would skip air), calls breakBlock on the current content, and
   counts payouts — exactly what the frame loop drives. */
function mineLoop(m, x, y, z, cycles) {
  for (let i = 0; i < cycles; i++) {
    const id = m.getB(x, y, z);
    if (!id) break;
    m.breakBlock({ x, y, z, id });
  }
}

/* A1: the video's exact case — gold ore (12) in the pad COLUMN but
   BELOW the sealed band (a cave under spawn). Old code: refused at
   every height -> +12 coins/XP per cycle forever, block never gone.
   Now: exactly one payout, block gone. */
{
  const m = makeMiner('diamond');
  m.world.data[L.idx(20, 2, 20)] = 12; // y=2, band is [10,16]
  eq(m.padRefused(20, 2, 20), false, 'below-band cave cell is NOT pad-refused');
  mineLoop(m, 20, 2, 20, 30);
  eq(m.S.coins, 12, 'gold ore below the pad pays exactly once (+12)');
  eq(m.getB(20, 2, 20), 0, 'gold ore below the pad is gone after one break');
  eq(m.C.pickups.length, 1, 'exactly one drop spawned');
  eq(m.C.wear, 1, 'tool worn exactly once');
  eq(m.S.stats.mined, 1, 'mined stat counted exactly once');
  ok(m.C.xp > 0 && m.C.xp < 30, 'XP paid once, not per cycle (xp=' + m.C.xp + ')');
}
/* A2: gold ore INSIDE the sealed band — the pad surface itself.
   Unbreakable in the frame loop (padRefused) AND breakBlock pays
   nothing even when called directly, 30 times over. */
{
  const m = makeMiner('diamond');
  m.world.data[L.idx(20, 12, 20)] = 12; // y=12 == pad.h, in the band
  eq(m.padRefused(20, 12, 20), true, 'pad surface cell is pad-refused');
  eq(m.setB(20, 12, 20, 0), false, 'setB reports the pad refusal');
  mineLoop(m, 20, 12, 20, 30);
  eq(m.S.coins, 0, 'pad-band gold ore pays NO coins, ever');
  eq(m.C.xp, 0, 'pad-band gold ore pays NO XP');
  eq(m.C.pickups.length, 0, 'pad-band gold ore spawns NO drop');
  eq(m.C.wear, 0, 'pad-band gold ore wears NO tool');
  eq(m.getB(20, 12, 20), 12, 'pad-band block stays put');
  eq(m.S.stats.mined, 0, 'nothing counted as mined');
}
/* A3: every ore + stone, far from the pad, fitting pickaxe — one
   payout each, block gone. (The task: not just gold.) */
for (const [id, name] of [[10, 'coal'], [11, 'iron'], [12, 'gold'], [13, 'diamond ore'], [20, 'crystal'], [3, 'stone']]) {
  const m = makeMiner('diamond');
  m.world.data[L.idx(60, 5, 60)] = id;
  mineLoop(m, 60, 5, 60, 30);
  eq(m.getB(60, 5, 60), 0, name + ' is removed by mining');
  eq(m.S.stats.mined, 1, name + ' counted exactly once');
  eq(m.C.pickups.length, 1, name + ' drops exactly once');
  eq(m.C.wear, 1, name + ' wears the tool exactly once');
  if (L.BLOCKS[id].coins) eq(m.S.coins, L.BLOCKS[id].coins, name + ' pays its coins exactly once');
}
/* A4: unfit pickaxe on gold (fun7p gate) — the block still breaks
   (no soft-lock) but pays nothing, and crucially the loop ENDS:
   one empty break, not an infinite anything. */
{
  const m = makeMiner('stone'); // gold needs pick level >= 3
  m.world.data[L.idx(60, 5, 60)] = 12;
  mineLoop(m, 60, 5, 60, 30);
  eq(m.getB(60, 5, 60), 0, 'unfit pick still removes the gold ore');
  eq(m.S.coins, 0, 'unfit pick pays no coins');
  eq(m.C.pickups.length, 0, 'unfit pick spawns no drop');
  eq(m.S.stats.mined, 1, 'the empty break is still exactly one break');
}
/* A5: the treasure chest (24) and a placed chest (148) inside the
   band — no loot, no spill, block and meta untouched. */
{
  const m = makeMiner('diamond');
  m.world.data[L.idx(21, 12, 21)] = 24;
  const before = m.S.coins;
  mineLoop(m, 21, 12, 21, 5);
  eq(m.S.coins, before, 'treasure chest in the pad band pays no loot');
  eq(m.getB(21, 12, 21), 24, 'treasure chest in the pad band stays');
  m.world.data[L.idx(19, 12, 19)] = 148;
  m.META['19,12,19'] = { t: 'chest', inv: { 12: 3 }, own: 'me' };
  mineLoop(m, 19, 12, 19, 5);
  eq(m.getB(19, 12, 19), 148, 'placed chest in the pad band stays');
  ok(m.META['19,12,19'] && m.META['19,12,19'].inv[12] === 3, 'pad-band chest contents are NOT spilled');
  eq(m.C.pickups.length, 0, 'no spill pickups from the pad-band chest');
}
/* A6: placing is atomic too — setB into the band refuses (placeBlock
   gates on it), below the band it lands. */
{
  const m = makeMiner('diamond');
  eq(m.setB(20, 12, 20, 3), false, 'placing into the pad band is refused');
  eq(m.getB(20, 12, 20), 0, 'refused placement left no block');
  eq(m.setB(20, 2, 20, 3), true, 'placing below the band lands');
  eq(m.getB(20, 2, 20), 3, 'placed block is there');
  ok(gameSrc.includes("if (!setB(x, y, z, id)) return placeFail('occupied', cell);"),
     'placeBlock consumes nothing when setB refuses (source)');
  ok(gameSrc.includes('if (!landed) return placeFail(\'occupied\', plan);'),
     'shaped placement consumes nothing when no cell lands (source)');
  ok(gameSrc.includes("if (!setB(cell.x, cell.y, cell.z, 17)) return placeFail('occupied', cell);"),
     'bucket pour consumes nothing when setB refuses (source)');
  ok(/padBlocked[\s\S]{0,200}spawn area is protected/.test(gameSrc),
     'frame loop treats pad-band cells as unbreakable with the shield toast (source)');
}

/* ================= B1. crack face plane =========================== */
{
  const st = L.crackStyle(5);
  eq(st.faceSize, 1, 'crack overlay is exactly the block face size');
  eq(st.faceOffset, 0.502, 'crack plane sits a hair off the face');
  const normals = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  for (const [nx, ny, nz] of normals) {
    const cf = L.crackFace(nx, ny, nz);
    /* offset: exactly along the normal, faceOffset long */
    eq(cf.ox, nx * 0.502, 'crackFace x offset for normal ' + [nx,ny,nz]);
    eq(cf.oy, ny * 0.502, 'crackFace y offset for normal ' + [nx,ny,nz]);
    eq(cf.oz, nz * 0.502, 'crackFace z offset for normal ' + [nx,ny,nz]);
    /* orientation: a real plane rotated by (rx, ry) must face the
       normal, and its corners must stay inside the 1x1 face square */
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
    mesh.position.set(10.5 + cf.ox, 5.5 + cf.oy, 10.5 + cf.oz);
    mesh.rotation.set(cf.rx, cf.ry, 0);
    mesh.updateMatrixWorld(true);
    const facing = new THREE.Vector3(0, 0, 1).transformDirection(mesh.matrixWorld);
    ok(Math.abs(facing.x - nx) < 1e-6 && Math.abs(facing.y - ny) < 1e-6 && Math.abs(facing.z - nz) < 1e-6,
       'crack plane faces the struck-face normal ' + [nx,ny,nz]);
    const g = mesh.geometry; g.computeBoundingBox();
    const bb = g.boundingBox, v = new THREE.Vector3();
    for (const cx of [bb.min.x, bb.max.x]) for (const cy of [bb.min.y, bb.max.y]) {
      v.set(cx, cy, 0).applyMatrix4(mesh.matrixWorld);
      const du = (v.x - 10.5) * nx + (v.y - 5.5) * ny + (v.z - 10.5) * nz;
      ok(Math.abs(du - 0.502) < 1e-6, 'crack corner lies IN the face plane (no overshoot)');
      const off = [v.x - 10.5 - cf.ox, v.y - 5.5 - cf.oy, v.z - 10.5 - cf.oz];
      ok(Math.max(Math.abs(off[0]), Math.abs(off[1]), Math.abs(off[2])) <= 0.5 + 1e-6,
         'crack corner stays within the 1x1 face (never bigger than the block)');
    }
  }
  ok(gameSrc.includes('new THREE.PlaneGeometry(1, 1), crackMaterial(0)'),
     'player crack mesh is a 1x1 plane (source)');
  ok(!/BoxGeometry\(1\.012/.test(gameSrc), 'no 1.012 crack box remains anywhere (source)');
  ok(gameSrc.includes('const cf = L.crackFace(hit.nx, hit.ny, hit.nz);'),
     'frame loop places the crack via L.crackFace (source)');
}

/* ================= B2. FP held fit ================================ */
/* fun7v: the fit's target is the BOTTOM-RIGHT corner now (the fun7u
   fit centred the swept box mid-screen — Mark's photo: the pickaxe
   sat at the crosshair). Assertions below pin, per model: the swept
   union stays on screen and in the bottom-right region, the RESTING
   pose sits in the corner at a quarter-to-third-of-screen height,
   and the crosshair keep-out square (|x| < 0.25 and |y| < 0.25,
   stricter than the fit's own 0.27) stays empty at every sampled
   phase on a FINER phase grid than the fit itself uses. */
{
  const fitRegionDecl = (gameSrc.match(/const FP_FIT_REGION = \{[^}]*\};/) || [])[0];
  ok(!!fitRegionDecl, 'FP_FIT_REGION declared in game.js');
  ok(fitRegionDecl.includes('keepOut') && fitRegionDecl.includes('restH'),
     'FP_FIT_REGION carries the fun7v keep-out + rest-height cap');
  const fitRegion = new Function('return ' + fitRegionDecl.replace('const FP_FIT_REGION =', ''))();
  ok(fitRegion.minX >= 0.1 && fitRegion.maxY <= 0,
     'FP_FIT_REGION is the bottom-right corner (minX ' + fitRegion.minX + ', maxY ' + fitRegion.maxY + ')');
  const fitPrelude = `
    const S = { camp: {}, owned: {} };
    const ATLAS_COLS = 16;
    const atlas = { tex: new THREE.Texture() };
    const formTexCache = new Map();
    let heldMesh = null;
    const heldCamera = new THREE.PerspectiveCamera(58, 720 / 1558, 0.01, 8);
    let heldFit = { scale: 1, dx: 0 }, heldFitAspect = -1;
    ${fitRegionDecl}
  `;
  const fitCode = [extract('box'), extract('pixelMesh'), extract('makePickaxe'), extract('makeSword'),
                   extract('makeToolFP'), extract('formTileMat'), extract('formMesh'),
                   extract('heldFormMesh'), extract('computeHeldFit')].join('\n');
  const fitFactory = new Function('THREE', 'L', fitPrelude + fitCode + `
    ; return {
      setMesh(g) { heldMesh = g; computeHeldFit(); return heldFit; },
      getFit() { return heldFit; },
      build(name) {
        /* assembled exactly like buildHeld: sleeve + hand boxes at
           their real offsets, then the gear/item at its pose */
        const g = new THREE.Group();
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.42));
        arm.position.set(0.02, -0.09, 0.14); arm.rotation.x = 0.35; g.add(arm);
        const hand = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.13, 0.13));
        hand.position.set(0, -0.02, -0.1); g.add(hand);
        const pose = (m, pp) => { m.scale.setScalar(pp.scale); m.position.set(pp.pos[0], pp.pos[1], pp.pos[2]); m.rotation.set(pp.rot[0], pp.rot[1], pp.rot[2]); };
        if (name === 'pick') { const p = makePickaxe('diamond'); pose(p, L.fpGearPose('pickaxe')); g.add(p); }
        else if (name === 'pickA') { S.owned.aurora_pick = true; const p = makePickaxe('diamond'); pose(p, L.fpGearPose('pickaxe')); g.add(p); S.owned.aurora_pick = false; }
        else if (name === 'sword') { const sw = makeSword('Diamond sword'); pose(sw, L.fpGearPose('Diamond sword')); g.add(sw); }
        else if (name === 'block' || name === 'door') {
          const id = name === 'block' ? 3 : 131;
          const hp2 = L.heldPose(id);
          const held = heldFormMesh(id, 0.34 * (hp2 ? hp2.scale : 1));
          if (hp2) { held.position.set(hp2.pos[0], hp2.pos[1], hp2.pos[2]); held.rotation.set(hp2.rot[0], hp2.rot[1], hp2.rot[2]); }
          else { held.position.set(0, 0.06, -0.30); held.rotation.set(0.4, 0.6, 0); }
          g.add(held);
        }
        else if (name === 'bow') {
          const bowG = new THREE.Group();
          for (let i = -4; i <= 4; i++) bowG.add(box(.045,.1,.05,0xa06a30,0,i*.085,-.23+.008*i*i));
          bowG.add(box(.009,.7,.009,0xffe6bc,0,0,-.10));
          bowG.add(box(.02,.02,.58,0xffd989,0,0,-.26));
          g.add(bowG);
        }
        else { g.add(makeToolFP(name)); }
        return g;
      } };`);
  const fit = fitFactory(THREE, L);
  const hp = L.heldPlacement(720 / 1558);
  /* project a held mesh with the updateHeldItem transform (fit or
     raw) over the full swing/pitch/bob/sway envelope; returns the
     swept union box, the resting-pose box and the number of sampled
     corners inside the crosshair keep-out square (K = 0.25) */
  function bounds(mesh, f, dx, dy) {
    const grp = new THREE.Group(); grp.add(mesh);
    const cam = new THREE.PerspectiveCamera(58, 720 / 1558, 0.01, 8);
    cam.updateMatrixWorld();
    const v = new THREE.Vector3(); let r = null, rest = null, viol = 0;
    const run = (cp, pitch, bob, sway, isRest) => {
      grp.scale.setScalar(hp.scale * f);
      grp.position.set(hp.x + dx, hp.y + (dy || 0) + bob, hp.z);
      grp.rotation.set(0, 0, 0);
      grp.rotateY(-0.12 + cp.fpRotY);
      grp.rotateX(pitch * 0.18 + cp.fpRotX);
      grp.rotateZ(cp.fpRotZ + sway);
      grp.updateMatrixWorld(true);
      mesh.traverse(o => {
        if (!o.isMesh || !o.geometry) return;
        const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
        const bb = g.boundingBox; if (!bb) return;
        for (const cx of [bb.min.x, bb.max.x]) for (const cy of [bb.min.y, bb.max.y]) for (const cz of [bb.min.z, bb.max.z]) {
          v.set(cx, cy, cz).applyMatrix4(o.matrixWorld).project(cam);
          if (!r) r = { minX: v.x, maxX: v.x, minY: v.y, maxY: v.y };
          else { r.minX = Math.min(r.minX, v.x); r.maxX = Math.max(r.maxX, v.x); r.minY = Math.min(r.minY, v.y); r.maxY = Math.max(r.maxY, v.y); }
          if (isRest) {
            if (!rest) rest = { minX: v.x, maxX: v.x, minY: v.y, maxY: v.y };
            else { rest.minX = Math.min(rest.minX, v.x); rest.maxX = Math.max(rest.maxX, v.x); rest.minY = Math.min(rest.minY, v.y); rest.maxY = Math.max(rest.maxY, v.y); }
          }
          if (Math.abs(v.x) < 0.25 && Math.abs(v.y) < 0.25) viol++;
        }
      });
    };
    run(L.swingPose(0), 0, 0, 0, true);
    for (let pi = 0; pi <= 40; pi++) {
      const cp = L.swingPose(pi / 40);
      for (const pitch of [-1.3, 0, 1.3]) for (const bob of [0, 0.018]) for (const sway of [-0.03, 0.03]) {
        run(cp, pitch, bob, sway, false);
      }
    }
    r.rest = rest; r.viol = viol;
    return r;
  }
  for (const name of ['pick', 'pickA', 'sword', 'Iron axe', 'Iron shovel', 'block', 'door', 'bow']) {
    const raw = bounds(fit.build(name), 1, 0, 0);
    if (name === 'pick') ok(raw.maxX - raw.minX > 2.0,
      'UNfitted pickaxe spans ' + (raw.maxX - raw.minX).toFixed(2) + ' NDC (>2 = the old off-screen bug, test sensitivity)');
    const f = fit.setMesh(fit.build(name));
    ok(f.scale <= 1 && f.scale > 0.25, name + ': fit scale sane (' + f.scale.toFixed(3) + ')');
    const b = bounds(fit.build(name), f.scale, f.dx, f.dy);
    ok(b.minX >= -1.0 && b.maxX <= 1.0 && b.minY >= -1.0 && b.maxY <= 1.0,
       name + ': fitted model stays on screen [' + b.minX.toFixed(2) + ', ' + b.maxX.toFixed(2) + '] x [' + b.minY.toFixed(2) + ', ' + b.maxY.toFixed(2) + ']');
    ok(b.minX >= 0.10 && b.maxY <= -0.05,
       name + ': swept volume lives in the bottom-right region [minX ' + b.minX.toFixed(2) + ', maxY ' + b.maxY.toFixed(2) + ']');
    ok(b.viol === 0, name + ': crosshair keep-out square stays empty at every phase (' + b.viol + ' intrusions)');
    const R = b.rest;
    ok(R && R.minX >= 0.10 && R.maxY <= -0.15,
       name + ': resting pose sits in the bottom-right corner [minX ' + (R && R.minX.toFixed(2)) + ', maxY ' + (R && R.maxY.toFixed(2)) + ']');
    const restH = R ? R.maxY - R.minY : 0;
    ok(restH >= 0.35 && restH <= 0.80,
       name + ': resting height ' + restH.toFixed(2) + ' NDC (~a quarter to a third of the screen)');
  }
  ok(gameSrc.includes('hp.scale * heldFit.scale') && gameSrc.includes('hp.x + heldFit.dx'),
     'updateHeldItem applies the measured fit every frame (source)');
  ok(gameSrc.includes('computeHeldFit(); // fun7v'), 'buildHeld recomputes the fit per held item (source)');
}

/* ================= C. hotbar stability + swipe ==================== */
{
  ok(gameSrc.includes("hb.style.transform='translateX(-50%) scale(1.06)'"),
     'pickup pop keeps the centring translateX(-50%) (source)');
  ok(!gameSrc.includes("hb.style.transform='scale(1.06)'"),
     'the centring-dropping pop transform is gone (source)');
  const handlerAt = gameSrc.indexOf("document.addEventListener('touchmove'");
  ok(handlerAt > 0, 'document touchmove handler present');
  const swipeBlock = gameSrc.slice(handlerAt, handlerAt + 400);
  ok(swipeBlock.indexOf("closest('#hotbar')") >= 0 &&
     swipeBlock.indexOf("closest('#hotbar')") < swipeBlock.indexOf('preventDefault'),
     'touchmove handler exempts #hotbar BEFORE any preventDefault (pan-x lives)');
  ok(gameSrc.includes('let intendedScroll = keepScroll;'),
     'renderHotbar computes the intended scroll offset (source)');
  ok(gameSrc.includes('requestAnimationFrame(() => {') && gameSrc.includes('hb.scrollLeft = intendedScroll;'),
     'renderHotbar re-applies the intended scroll next frame (source)');
  const turboSrc = fs.readFileSync(path.join(__dirname, 'turbo.css'), 'utf8');
  ok(/#hotbar\{[^}]*overflow-x:auto/.test(turboSrc) && /#hotbar\{[^}]*touch-action:pan-x/.test(turboSrc),
     'hotbar strip itself is pan-x scrollable (turbo.css)');
}

/* ================= D. layout stability ============================ */
{
  /* toasts/banners are fixed-position: they can never push layout */
  ok(/#toast\{[^}]*position:fixed/.test(indexSrc), 'toast is position:fixed (no layout push)');
  ok(/#banner\{[^}]*position:fixed/.test(indexSrc), 'banner is position:fixed (no layout push)');
  /* the only hotbar transform writes are the centred pop and its reset */
  const hbTransforms = gameSrc.match(/hb\.style\.transform='[^']*'/g) || [];
  ok(hbTransforms.every(t => t.includes('translateX(-50%)') || t === "hb.style.transform=''"),
     'every hotbar transform write preserves centring: ' + hbTransforms.join(' | '));
}

/* cache-bust */
eq((indexSrc.match(/v=fun7v/g) || []).length, 4, 'index.html references ?v=fun7v x4');

console.log('fun7u.test.cjs: ' + n + ' assertions passed');
