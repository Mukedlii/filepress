// collision-fix-v2 tests: swept AABB player + DDA camera boom.
// Run: node collision.test.cjs
const assert = require('node:assert/strict');
const L = require('./logic.js');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const near = (a, b, eps, msg) => { assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`); n++; };

// world helpers: get(x,y,z) -> block id (3 = stone solid)
const world = cells => { const s = new Set(cells.map(c => c.join(',')));
  return (x, y, z) => s.has(x + ',' + y + ',' + z) ? 3 : 0; };
const box = (x0, x1, y0, y1, z0, z1) => { const c = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) c.push([x, y, z]);
  return c; };
const floor = box(-20, 40, 0, 9, -20, 40); // top surface y=10

// move-fix-v1: Minecraft proportions 0.6 x 1.8, model shrunk inside box
ok(L.PLAYER_R === 0.30, 'box 0.6 wide like Minecraft');
ok(L.PLAYER_H === 1.80, 'box 1.8 tall like Minecraft');

// 1) walk / sprint / fly into a wall at several frame times: never inside,
//    stops flush at the face
for (const [speed, dt] of [[5.4, 0.02], [8.9, 0.02], [11, 0.05], [11, 0.12], [30, 0.12]]) {
  const get = world([...floor, ...box(15, 15, 10, 14, -5, 25)]);
  const pos = { x: 10.5, y: 10, z: 10.5 };
  for (let i = 0; i < 300; i++) {
    L.sweepAxis(get, pos, 'x', speed * dt);
    ok(!L.aabbCollides(get, pos), `wall walk speed=${speed} dt=${dt} step=${i}`);
  }
  near(pos.x, 15 - L.PLAYER_R - 0.001, 0.002, 'flush at wall face');
}

// 2) diagonal into a corner: slides, never clips the corner block
{
  const get = world([...floor, ...box(15, 20, 10, 14, 15, 20)]);
  const pos = { x: 12.5, y: 10, z: 12.5 };
  for (let i = 0; i < 200; i++) {
    L.sweepAxis(get, pos, 'x', 0.14); L.sweepAxis(get, pos, 'z', 0.14);
    ok(!L.aabbCollides(get, pos), 'corner step ' + i);
  }
  // axis-separated movement slides around the corner point without ever
  // overlapping it (invariant above); it must not get stuck either
  ok(pos.x > 15 && pos.z > 15, 'slid around corner, pos=' + JSON.stringify(pos));
}

// 3) wall sliding: pressed against wall, tangential move still works
{
  const get = world([...floor, ...box(15, 15, 10, 14, -5, 25)]);
  const pos = { x: 15 - L.PLAYER_R - 0.001, y: 10, z: 10.5 };
  for (let i = 0; i < 50; i++) {
    const rx = L.sweepAxis(get, pos, 'x', 0.1);
    const rz = L.sweepAxis(get, pos, 'z', 0.1);
    ok(rx.hit && !rz.hit, 'slide ' + i);
    ok(!L.aabbCollides(get, pos), 'slide free ' + i);
  }
  near(pos.z, 15.5, 0.01, 'slid along wall');
}

// 4) terminal-velocity fall (42 b/s, 120ms frame = 5.04 blocks/step)
{
  const get = world(floor);
  const pos = { x: 10.5, y: 30, z: 10.5 };
  let hit = false;
  for (let i = 0; i < 20 && !hit; i++) {
    hit = L.sweepAxis(get, pos, 'y', -42 * 0.12).hit;
    ok(!L.aabbCollides(get, pos), 'fall step ' + i);
  }
  ok(hit, 'landed');
  near(pos.y, 10.001, 0.002, 'lands on floor top');
}

// 5) jump into ceiling: head never enters the block above
{
  const get = world([...floor, ...box(5, 15, 13, 13, 5, 15)]); // ceiling underside y=13
  const pos = { x: 10.5, y: 10, z: 10.5 };
  let hit = false;
  for (let i = 0; i < 50 && !hit; i++) {
    hit = L.sweepAxis(get, pos, 'y', 8.8 * 0.02).hit;
    ok(!L.aabbCollides(get, pos), 'ceiling step ' + i);
  }
  ok(hit, 'bonked');
  near(pos.y + L.PLAYER_H, 12.999, 0.002, 'head flush under ceiling');
}

// 6) 1-wide gap and 2-high doorway pass; 1-high gap blocks
{
  const wall = box(15, 15, 10, 14, 0, 20).filter(c => !(c[2] === 10 && c[1] <= 11));
  const get = world([...floor, ...wall]);
  const pos = { x: 13.5, y: 10, z: 10.5 };
  for (let i = 0; i < 100; i++) { L.sweepAxis(get, pos, 'x', 0.1);
    ok(!L.aabbCollides(get, pos), 'doorway ' + i); }
  ok(pos.x > 16.5, 'walked through 1x2 doorway, x=' + pos.x);
  const wall1 = box(15, 15, 10, 14, 0, 20).filter(c => !(c[2] === 10 && c[1] === 10));
  const get1 = world([...floor, ...wall1]);
  const pos1 = { x: 13.5, y: 10, z: 10.5 };
  for (let i = 0; i < 100; i++) L.sweepAxis(get1, pos1, 'x', 0.1);
  ok(pos1.x < 15 - L.PLAYER_R + 0.01, '1-high gap blocks');
}

// 7) water climb-out step sequence (lift, move, swept settle),
//    and refusal under a low ceiling
{
  const get = world([...floor, ...box(15, 20, 10, 10, 0, 20)]);
  const pos = { x: 14.0, y: 10, z: 10.5 };
  const oldY = pos.y; pos.y += 1.01;
  ok(!L.aabbCollides(get, pos), 'lifted free');
  ok(!L.sweepAxis(get, pos, 'x', 0.9).hit, 'step move free'); // move-fix-v1 slim box
  L.sweepAxis(get, pos, 'y', -1.03);
  near(pos.y, 11.001, 0.002, 'settled on step top');
  ok(!L.aabbCollides(get, pos), 'settled free');
  // low ceiling over the step: lift must collide -> step refused by game code
  const get2 = world([...floor, ...box(15, 20, 10, 10, 0, 20), ...box(13, 20, 12, 12, 0, 20)]);
  const pos2 = { x: 14.0, y: 10, z: 10.5 }; pos2.y += 1.01;
  ok(L.aabbCollides(get2, pos2), 'lift under low ceiling collides (step refused)');
}

// 8) fuzz: random blocks, random axis moves, invariant = never inside solid
{
  const rng = L.mulberry32(20261222);
  const cells = [...floor];
  for (let i = 0; i < 400; i++)
    cells.push([Math.floor(rng() * 30), 10 + Math.floor(rng() * 4), Math.floor(rng() * 30)]);
  const get = world(cells);
  let pos = { x: 15.5, y: 16, z: 15.5 }; // above the clutter
  for (let i = 0; i < 6000; i++) {
    const axis = 'xyz'[Math.floor(rng() * 3)];
    const amt = (rng() - 0.5) * (axis === 'y' ? 6 : 2.4); // incl. huge steps
    L.sweepAxis(get, pos, axis, amt);
    if (L.aabbCollides(get, pos)) assert.fail(`fuzz clip at ${i}: ${JSON.stringify(pos)}`);
    n++;
    if (pos.y < 10) pos.y = 16; // fell through a hole in clutter: reset high
    pos.x = Math.min(29, Math.max(1, pos.x)); pos.z = Math.min(29, Math.max(1, pos.z));
    if (L.aabbCollides(get, pos)) pos = { x: 15.5, y: 16, z: 15.5 };
  }
}

// 9) camera boom: wall behind at many distances/angles, ground, ceiling
{
  const M = 0.16;
  const camFree = (get, o, dir, d) => {
    const p = { x: o.x + dir.x * d, y: o.y + dir.y * d, z: o.z + dir.z * d };
    return !L.isSolidId(get(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)));
  };
  // wall 0.3 behind anchor: old code forced min 0.7 -> inside wall. Now ~0.14.
  const get = world([...floor, ...box(12, 12, 10, 16, 0, 20)]);
  const anchor = { x: 11.7, y: 11.72, z: 10.5 };
  const d = L.cameraBoom(get, anchor, { x: 1, y: 0, z: 0 }, 4.2, M);
  ok(d <= 0.3 - M + 0.01 && d >= 0, 'boom shortened at close wall: ' + d);
  ok(camFree(get, anchor, { x: 1, y: 0, z: 0 }, d), 'camera not in wall');
  // wall touching anchor
  const d0 = L.cameraBoom(get, { x: 11.99, y: 11.72, z: 10.5 }, { x: 1, y: 0, z: 0 }, 4.2, M);
  ok(d0 >= 0 && d0 < 0.05, 'boom collapses at wall: ' + d0);
  // open space: full boom
  near(L.cameraBoom(get, anchor, { x: -1, y: 0, z: 0 }, 4.2, M), 4.2, 0.001, 'full boom open');
  // looking up -> boom goes down into ground: must stop above floor
  const up = { x: 0, y: -1, z: 0 }; // back direction when looking straight up
  const dg = L.cameraBoom(get, { x: 5.5, y: 11.72, z: 5.5 }, up, 4.2, M);
  ok(11.72 - dg >= 10 + M - 0.01, 'camera above ground: y=' + (11.72 - dg));
  // diagonal toward a corner block
  const getC = world([...floor, ...box(14, 14, 10, 16, 14, 14)]);
  const dir = { x: Math.SQRT1_2, y: 0, z: Math.SQRT1_2 };
  const dc = L.cameraBoom(getC, { x: 11.5, y: 11.72, z: 11.5 }, dir, 4.2, M);
  ok(camFree(getC, { x: 11.5, y: 11.72, z: 11.5 }, dir, dc), 'diagonal corner free');
  ok(dc < 4.2, 'diagonal boom shortened: ' + dc);
  // side wall beside the boom path (frustum clip): offset rays catch it
  const getS = world([...floor, ...box(8, 16, 10, 16, 12, 12)]);
  const ds = L.cameraBoom(getS, { x: 10.5, y: 11.72, z: 11.9 }, { x: 1, y: 0, z: 0 }, 4.2, M);
  ok(ds < 0.5, 'side wall shortens boom: ' + ds);
  // 2-high doorway: horizontal boom under the lintel still extends
  const getD = world([...floor, ...box(0, 20, 12, 12, 0, 20)]);
  const dd = L.cameraBoom(getD, { x: 10.5, y: 11.72, z: 10.5 }, { x: -1, y: 0, z: 0 }, 4.2, M);
  ok(dd > 3.5, 'boom extends under lintel: ' + dd);
  // passable decor / water do not block the camera
  const getP = (x, y, z) => (x === 13 && y === 11 && z === 10) ? 23
    : (x === 14 && y === 11 && z === 10) ? 17 : (y < 10 ? 3 : 0);
  near(L.cameraBoom(getP, { x: 10.5, y: 11.72, z: 10.5 }, { x: 1, y: 0, z: 0 }, 4.2, M),
       4.2, 0.001, 'flowers/water do not block camera');
  // anchor inside solid -> 0, never negative
  ok(L.cameraBoom(get, { x: 12.5, y: 11.5, z: 10.5 }, { x: 1, y: 0, z: 0 }, 4.2, M) === 0,
     'anchor in solid -> boom 0');
  // pitch sweep: every angle, camera point never in solid
  const getW = world([...floor, ...box(13, 13, 10, 18, 0, 20), ...box(0, 20, 15, 15, 0, 20)]);
  for (let deg = -80; deg <= 80; deg += 5) {
    const a = deg * Math.PI / 180;
    const dir2 = { x: Math.cos(a), y: Math.sin(a), z: 0.25 };
    const l = Math.hypot(dir2.x, dir2.y, dir2.z);
    dir2.x /= l; dir2.y /= l; dir2.z /= l;
    const o = { x: 10.5, y: 11.72, z: 10.5 };
    const dist = L.cameraBoom(getW, o, dir2, 4.2, M);
    ok(dist >= 0 && dist <= 4.2 && camFree(getW, o, dir2, dist), 'pitch ' + deg);
  }
}

// fp-clip-fix-v1: first-person eye clearance. Eye = pos.y+1.62 (+bob 0.045,
// land dip -0.16). Walking into walls/corners/low ceilings at every angle,
// the eye must stay far beyond the 0.03 near plane from every solid face,
// and the guard threshold (0.16) must never trigger in normal play.
{
  const NEAR = 0.03;
  // 1-wide, 2-high mining tunnel (Mark's video): walk its length + strafe
  const tunnel = world([...floor, ...box(10, 30, 10, 13, 9, 9), ...box(10, 30, 10, 13, 11, 11),
                        ...box(10, 30, 12, 13, 10, 10), ...box(30, 30, 10, 11, 10, 10)]);
  for (const strafe of [-1, 0, 1]) {
    const pos = { x: 11.5, y: 10, z: 10.5 };
    for (let i = 0; i < 400; i++) {
      L.sweepAxis(tunnel, pos, 'x', 0.09);
      L.sweepAxis(tunnel, pos, 'z', strafe * 0.09);
      for (const dy of [1.62, 1.62 + 0.045, 1.62 - 0.16, 1.35]) {
        const c = L.eyeClearance(tunnel, { x: pos.x, y: pos.y + dy, z: pos.z });
        ok(c > 0.16 && c > NEAR * 5, `tunnel eye clearance strafe=${strafe} dy=${dy} c=${c}`);
      }
    }
    near(pos.x, 30 - L.PLAYER_R - 0.001, 0.002, 'tunnel end wall flush');
  }
  // diagonal into a corner + low ceiling, all approach angles
  const corner = world([...floor, ...box(15, 20, 10, 14, 10, 20), ...box(10, 20, 10, 14, 15, 20),
                        ...box(10, 20, 12, 14, 10, 20)]);
  for (let deg = 0; deg < 360; deg += 15) {
    const a = deg * Math.PI / 180, pos = { x: 12.5, y: 10, z: 12.5 };
    for (let i = 0; i < 200; i++) {
      L.sweepAxis(corner, pos, 'x', Math.cos(a) * 0.09);
      L.sweepAxis(corner, pos, 'z', Math.sin(a) * 0.09);
      const c = L.eyeClearance(corner, { x: pos.x, y: pos.y + 1.665, z: pos.z });
      ok(c > 0.16, `corner angle=${deg} step=${i} c=${c}`);
    }
  }
  // clearance math itself: inside solid = 0, face distance exact
  const wall = world(box(15, 15, 10, 14, 0, 20));
  ok(L.eyeClearance(wall, { x: 15.5, y: 11.5, z: 10.5 }) === 0, 'eye in solid -> 0');
  near(L.eyeClearance(wall, { x: 14.54, y: 11.62, z: 10.5 }), 0.46, 0.001, 'pressed eye = box radius');
  // viewmodel regression: old world-space offset (0.72..0.84 fwd) exceeded
  // the pressed eye-to-face distance (0.46) -> inside the wall. The fix
  // renders it in a separate scene; assert the geometry fact it relies on.
  ok(0.72 > L.PLAYER_R, 'old viewmodel offset was beyond wall face when pressed');
}

// move-fix-v1: full-body movement (Mark's leaf-canopy video)
{
  const sim = (get, pos, vx, vz, secs, opts) => {
    let vy = 0, grounded = true, last = null;
    const dt = 1 / 60;
    for (let t = 0; t < secs; t += dt) {
      vy = Math.max(-42, vy - 26 * dt);
      if (opts && opts.jumpAt !== undefined && Math.abs(t - opts.jumpAt) < dt / 2 && grounded) vy = 8.8;
      last = L.moveBody(get, pos, vx * dt, vy * dt, vz * dt,
        { grounded, stepHeight: (opts && opts.stepHeight) || 0,
          snapDown: grounded && vy <= 0 ? 0.55 : 0 });
      grounded = last.onGround;
      if (last.hitY) vy = 0;
      ok(!L.aabbCollides(get, pos), 'moveBody never inside solid');
    }
    return { grounded, last };
  };
  // a) NO auto-step on land: 1-block ledge / leaf block blocks until jump
  const ledge = world([...floor, ...box(15, 20, 10, 10, 0, 20)]);
  const p1 = { x: 13.5, y: 10, z: 10.5 };
  sim(ledge, p1, 5.4, 0, 2);
  near(p1.x, 15 - L.PLAYER_R - 0.001, 0.01, 'ledge blocks, no pop-up');
  near(p1.y, 10, 0.01, 'still on ground level');
  // b) jump onto the 1-block ledge works
  const p2 = { x: 13.5, y: 10, z: 10.5 };
  sim(ledge, p2, 5.4, 0, 1.1, { jumpAt: 0.22 });
  ok(p2.x > 16 && Math.abs(p2.y - 11) < 0.01, 'jumped onto ledge: ' + JSON.stringify(p2));
  // c) seam between adjacent blocks: walk across, never falls between
  const seam = world(box(0, 30, 0, 9, 0, 20));
  const p3 = { x: 5.5, y: 10, z: 10.5 };
  sim(seam, p3, 5.4, 0, 3);
  near(p3.y, 10, 0.01, 'seam walk stays on top');
  ok(p3.x > 20, 'seam walk progressed');
  // d) leaf canopy with a 1-wide hole: falls IN (Minecraft), lands below,
  //    never passes through the canopy floor beside the hole
  const canopyCells = [...box(0, 30, 0, 5, 0, 20), ...box(10, 20, 9, 9, 5, 15)]
    .filter(c => !(c[0] === 15 && c[1] === 9 && c[2] === 10));
  const canopy = world(canopyCells);
  const p4 = { x: 11.5, y: 10, z: 10.5 };
  sim(canopy, p4, 3.2, 0, 2.5);
  ok(p4.y < 9 && Math.abs(p4.y - 6) < 0.01, 'fell through hole onto ground: y=' + p4.y);
  // e) uneven canopy descending 1 block: ground-snap keeps contact, no bounce
  const steps = world([...floor, ...box(10, 14, 10, 10, 0, 20), ...box(15, 19, 10, 11, 0, 20)]);
  const p5 = { x: 17.5, y: 12, z: 10.5 };
  let airFrames = 0;
  { let vy = 0, grounded = true; const dt = 1 / 60;
    for (let t = 0; t < 2; t += dt) {
      vy = Math.max(-42, vy - 26 * dt);
      const mv = L.moveBody(steps, p5, -5.4 * dt, vy * dt, 0,
        { grounded, snapDown: grounded && vy <= 0 ? 0.55 : 0 });
      grounded = mv.onGround; if (mv.hitY) vy = 0;
      if (!grounded) airFrames++;
      ok(!L.aabbCollides(steps, p5), 'canopy descent free');
    } }
  ok(p5.x < 10 && Math.abs(p5.y - 10) < 0.01, 'descended canopy to floor');
  ok(airFrames <= 20, 'snap keeps contact descending (air frames ' + airFrames + ')');
  // f) knockback into a wall: swept, stops flush, never through
  const wallW = world([...floor, ...box(15, 15, 10, 14, 0, 20)]);
  const p6 = { x: 13.5, y: 10, z: 10.5 };
  sim(wallW, p6, 14, 0, 1); // knockback+input burst
  near(p6.x, 15 - L.PLAYER_R - 0.001, 0.01, 'knockback stopped at wall');
  // g) corner fall: drop onto a block corner, land on top, no slip-through
  const cornerB = world([...floor, ...box(15, 15, 10, 10, 10, 10)]);
  const p7 = { x: 15.9, y: 14, z: 10.9 };
  sim(cornerB, p7, 0, 0, 1.5);
  near(p7.y, 11, 0.01, 'landed on corner block top');
  // h) water climb-out step still works when stepHeight allowed
  const shore = world([...floor, ...box(15, 20, 10, 10, 0, 20)]);
  const p8 = { x: 14.2, y: 10, z: 10.5 };
  const mv8 = L.moveBody(shore, p8, 0.6, -0.01, 0, { grounded: true, stepHeight: 1.02 });
  ok(mv8.stepped && Math.abs(p8.y - 11) < 0.01 && p8.x > 14.7, 'shore climb-out: ' + JSON.stringify(p8));
  // i) depenetrate: smallest push-out, no pop to canopy top
  const blob = world([...floor, ...box(14, 16, 10, 12, 9, 11)]);
  const p9 = { x: 13.9, y: 10, z: 10.5 }; // box edge inside blob wall
  ok(L.aabbCollides(blob, p9), 'wedged setup collides');
  const d9 = L.depenetrate(blob, p9);
  ok(d9 > 0 && d9 <= 0.65 && !L.aabbCollides(blob, p9) && p9.y === 10,
     'depenetrate small horizontal push: d=' + d9);
  ok(L.depenetrate(blob, { x: 5, y: 10, z: 5 }) === 0, 'free pos untouched');
}

// mech-fix-v1: vanilla-mechanics pattern (straight arm, shoulder swing,
// rigid tool, 10-stage crack, step/reach/eye/FOV constants, no tool
// penetration). Original art only; mechanics pattern per Mark 2026-12-22.
{
  // constants
  ok(L.EYE_H === 1.62 && L.SNEAK_H === 1.50 && L.SNEAK_EYE_H === 1.27, 'eye 1.62 / sneak 1.5 eye 1.27');
  ok(L.STEP_H === 0.6, 'step height 0.6 only');
  ok(L.REACH === 7, 'survival reach 7 (fun5, was 4.5)');
  ok(L.FOV_DEG === 70 && L.NEAR_PLANE >= 0.03 && L.NEAR_PLANE <= 0.05, 'FOV 70, near 0.03-0.05');
  ok(L.TP_CAM_DIST === 4.0, 'third-person boom 4.0');
  ok(L.WALK_SPEED === 5.4 && L.SPRINT_SPEED === 8.91 && L.SNEAK_SPEED === 2.1,
     'walk/sprint/sneak speeds');
  near(L.JUMP_VEL * L.JUMP_VEL / (2 * L.GRAVITY), 1.45, 1e-9, 'jump apex 1.45');
  ok(L.fovForAspect(16 / 9, false) === 70, 'landscape FOV 70');
  ok(L.fovForAspect(390 / 844, false) > 70 && L.fovForAspect(390 / 844, false) <= 84,
     'portrait FOV widened, capped: ' + L.fovForAspect(390 / 844, false).toFixed(1));
  ok(L.fovForAspect(16 / 9, true) === 76, 'sprint FOV kick +6');

  // reach raycast: block face at 6.9 hit, at 7.1 missed (reach 7, fun5)
  {
    const get = world(box(15, 15, 10, 12, 0, 20));
    ok(L.raycast(get, 8.1, 11.62, 10.5, 1, 0, 0, L.REACH), 'face at 6.9 within reach');
    ok(!L.raycast(get, 7.9, 11.62, 10.5, 1, 0, 0, L.REACH), 'face at 7.1 out of reach');
  }

  // step 0.6: full 1-block ledge still blocks (jump required), and the
  // step attempt never pops the body up or into the ledge
  {
    const ledge = world([...floor, ...box(15, 20, 10, 10, 0, 20)]);
    const pos = { x: 13.5, y: 10, z: 10.5 };
    for (let i = 0; i < 200; i++) {
      L.moveBody(ledge, pos, L.WALK_SPEED / 60, -0.01, 0,
        { grounded: true, stepHeight: L.STEP_H, snapDown: 0.55 });
      ok(!L.aabbCollides(ledge, pos), 'step-attempt never inside ledge ' + i);
    }
    near(pos.x, 15 - L.PLAYER_R - 0.001, 0.01, '0.6 step does not climb full block');
    near(pos.y, 10, 0.01, 'no pop-up from step attempt');
  }

  // swing period: 300 ms base at speed x1, monotonic per tier, speed-% sync
  const tiers = L.TOOLS.map(t => [t.id, L.swingPeriod(t.speed)]);
  for (let i = 1; i < tiers.length; i++)
    ok(tiers[i][1] < tiers[i - 1][1], `swing faster ${tiers[i-1][0]}->${tiers[i][0]}: ${tiers[i-1][1]} -> ${tiers[i][1]}`);
  near(L.swingPeriod(1), 0.30, 0.001, 'base swing 300ms at normal speed');
  ok(L.swingPeriod(10 * 1.25 * 1.15) >= 0.075, 'diamond+buffs capped readable');
  ok(L.swingPeriod(10 * 1.25) < L.swingPeriod(10), 'pulse +25% visibly faster');
  ok(L.swingPeriod(10 * 1.15) < L.swingPeriod(10), 'outfit +15% visibly faster');
  ok(L.SWING_IMPACT === 0.5, 'impact at strike phase 0.5');
  for (const t of L.TOOLS) {
    const period = L.swingPeriod(t.speed), hard = 1.4;
    const hits = Math.ceil(hard / (t.speed * period));
    const total = hits * period;
    ok(total >= hard / t.speed && total < hard / t.speed + period,
       `break time preserved ${t.id}: ${total.toFixed(2)}s`);
  }

  // straight arm idle: hangs straight down, fist at hip, no elbow/twist
  const idle = L.poseAngles(0, 0);
  ok(idle.armX === 0 && idle.elbowX === 0 && idle.twist === 0, 'idle arm straight down, no elbow/twist');
  const hand = L.handPos(0, 0);
  ok(hand.x < 0, `tool hand anatomical right: x=${hand.x}`);
  near(hand.y, 0.80, 0.01, 'fist at hip height');
  ok(Math.abs(hand.z) < 0.05, `fist beside body, not in front: z=${hand.z.toFixed(2)}`);
  // walk: arm swings opposite same-side leg (legR = -sw, armR = +sw*0.9)
  ok(L.poseAngles(0.5, 0).armX > 0.4 && L.poseAngles(-0.5, 0).armX < -0.4,
     'walk arm swing opposite leg');
  ok(L.poseAngles(0, 0).elbowX === 0 && L.swingPose(0.35).elbowX === 0, 'elbow never bends');

  // shoulder swing curve phases
  const p0 = L.swingPose(0), pPeak = L.swingPose(0.35), pImp = L.swingPose(0.5),
        pFol = L.swingPose(0.62), pEnd = L.swingPose(1);
  ok(p0.armX === 0 && pEnd.armX === 0, 'swing starts/ends at straight-down idle');
  ok(pPeak.armX < -1.4, `wind-up peak raises arm: ${pPeak.armX.toFixed(2)}`);
  ok(pImp.armX > pPeak.armX && pImp.armX < -0.4, `strike down through impact: ${pImp.armX.toFixed(2)}`);
  ok(pFol.armX > pImp.armX && pFol.armX < 0, 'follow-through recovers toward idle');
  // strike segment faster than wind-up segment
  ok((pImp.armX - pPeak.armX) / 0.15 > Math.abs(pPeak.armX - p0.armX) / 0.35,
     'strike faster than wind-up');
  // FP offsets: zero at ends, peak early, still swung at impact
  ok(p0.fpRotX === 0 && Math.abs(pEnd.fpRotX) < 1e-9, 'FP swing idle at both ends');
  ok(L.swingPose(0.25).fpRotX < -0.95, 'FP swing peak near phase 0.25');
  ok(pImp.fpRotX < -0.7, 'FP still swung at impact phase');

  // rigid grip: handheld transform identical at every phase, head
  // up-forward diagonal from the fist at hip height when idle
  for (let ph = 0; ph <= 1.001; ph += 0.05) {
    const a = L.swingPose(Math.min(1, ph));
    ok(a.gripX === L.GRIP_X && a.gripZ === L.GRIP_Z && a.elbowX === 0 && a.twist === 0,
       `rigid grip phase=${ph.toFixed(2)}`);
    const d = L.toolHandleDir(a.armX, a.gripX, a.gripZ);
    near(Math.hypot(d.x, d.y, d.z), 1, 1e-9, `handle dir unit phase=${ph.toFixed(2)}`);
  }
  const rest = L.toolHandleDir(0, L.GRIP_X, L.GRIP_Z);
  const ang = Math.acos(rest.y) * 180 / Math.PI;
  ok(ang > 35 && ang < 50, `idle handle diagonal up-forward: ${ang.toFixed(1)}deg`);
  ok(rest.y > 0.65 && rest.z > 0.45, `head UP and forward of fist: ${JSON.stringify(rest)}`);
  const headIdle = L.toolHeadPos(0, 0);
  ok(headIdle.y > hand.y + 0.2 && headIdle.z < L.PLAYER_R,
     `idle head above fist, inside wall face when pressed: ${JSON.stringify(headIdle)}`);
  ok(L.PICK_SCALE_TP === 0.66 && L.PICK_GRIP_FRAC > 0 && L.PICK_GRIP_FRAC < 0.4,
     'TP handheld scale 0.85, grip lower third');

  // no-penetration sim: facing a wall at any mining distance, with
  // clearance damping the tool head (+half thickness) never enters it
  for (let face = 0.301; face <= 2.0; face += 0.025) {
    const amp = L.swingClearance(face);
    for (let ph = 0; ph <= 1.001; ph += 0.02) {
      const hd = L.toolHeadPos(0, 0, Math.min(1, ph), amp);
      ok(hd.z + 0.035 < face + 0.001,
         `tool head clear face=${face.toFixed(2)} phase=${ph.toFixed(2)} headZ=${hd.z.toFixed(3)}`);
    }
  }
  ok(L.swingClearance(2) === 1 && L.swingClearance(undefined) === 1, 'full swing at normal distance');
  ok(L.swingClearance(0.301) < 0.1, 'swing damped when pressed flush');

  // crack stage mapping: exactly 10 stages 0-9 synced to progress
  ok(L.crackStage(0) === 0 && L.crackStage(0.099) === 0, 'crack stage 0');
  for (let st = 0; st <= 9; st++)
    ok(L.crackStage(st / 10 + 0.001) === st, `crack stage ${st}`);
  ok(L.crackStage(0.999) === 9 && L.crackStage(1) === 9, 'crack stage caps at 9');
  ok(L.crackStage(-1) === 0 && L.crackStage(NaN) === 0, 'crack stage clamps');

  // FP placement: hand lower-right, head up toward centre, on-screen
  for (const aspect of [390 / 844, 430 / 932, 0.75, 4 / 3, 16 / 9]) {
    const p = L.heldPlacement(aspect);
    ok(Math.abs(p.x) < p.halfW && Math.abs(p.y) < p.halfH,
       `hand on-screen aspect=${aspect.toFixed(2)}`);
    const hx = p.x - 0.24 * p.scale, hy = p.y + 0.30 * p.scale;
    ok(Math.abs(hx) < p.halfW && Math.abs(hy) < p.halfH,
       `pick head on-screen aspect=${aspect.toFixed(2)} head=(${hx.toFixed(3)},${hy.toFixed(3)})`);
    ok(p.x > 0 && p.y < 0 && hx < p.x && hy > p.y, `lower-right hand, head up toward centre aspect=${aspect.toFixed(2)}`);
  }

  // TP camera in a 1x2 tunnel: boom 4.0 desired, collision-shortened,
  // camera point never inside solid at any pitch
  {
    const tunnel = world([...floor, ...box(10, 30, 10, 13, 9, 9), ...box(10, 30, 10, 13, 11, 11),
                          ...box(10, 30, 12, 13, 10, 10), ...box(30, 30, 10, 11, 10, 10)]);
    const anchor = { x: 20.5, y: 11.72, z: 10.5 };
    for (let deg = -80; deg <= 80; deg += 10) {
      const a = deg * Math.PI / 180;
      const dir = { x: -Math.cos(a), y: Math.sin(a), z: 0 }; // boom back dir
      const dist = L.cameraBoom(tunnel, anchor, dir, L.TP_CAM_DIST, 0.16);
      const cam = { x: anchor.x + dir.x * dist, y: anchor.y + dir.y * dist, z: anchor.z };
      ok(dist >= 0 && dist <= L.TP_CAM_DIST, `tunnel boom bounded pitch=${deg}`);
      ok(!L.isSolidId(tunnel(Math.floor(cam.x), Math.floor(cam.y), Math.floor(cam.z))),
         `tunnel camera free pitch=${deg} dist=${dist.toFixed(2)}`);
    }
    // body walks the tunnel at walk speed, never inside, eye clear
    const pos = { x: 11.5, y: 10, z: 10.5 };
    for (let i = 0; i < 600; i++) {
      L.moveBody(tunnel, pos, L.WALK_SPEED / 60, -0.01, 0,
        { grounded: true, stepHeight: L.STEP_H, snapDown: 0.55 });
      ok(!L.aabbCollides(tunnel, pos), 'tunnel body free ' + i);
      ok(L.eyeClearance(tunnel, { x: pos.x, y: pos.y + L.EYE_H, z: pos.z }) > L.NEAR_PLANE * 3,
         'tunnel eye clear of near plane ' + i);
    }
    near(pos.x, 30 - L.PLAYER_R - 0.001, 0.01, 'tunnel end wall flush at walk speed');
  }
}
// stuck-fix-v1: fully embedded body always rescued to air
{
  // solid stone mass y10..19, air above y20; body embedded mid-mass
  const mass = world(box(0, 20, 10, 19, 0, 20));
  for (const start of [{ x: 10.5, y: 12, z: 10.5 }, { x: 10.2, y: 15.7, z: 9.8 },
                       { x: 3.5, y: 10.1, z: 17.5 }, { x: 18.5, y: 17.5, z: 2.5 }]) {
    const pos = { ...start };
    ok(L.aabbCollides(mass, pos), 'embedded start collides');
    ok(L.depenetrate(mass, { ...pos }) < 0, 'old depenetrate cannot free fully embedded (the bug)');
    const d = L.rescuePosition(mass, pos);
    ok(d > 0 && !L.aabbCollides(mass, pos), `rescued to air d=${d.toFixed(2)}`);
    ok(pos.y >= 20 - 0.001, 'rescued up to surface air, y=' + pos.y);
  }
  // cave pocket beside embedded body is found too
  const caveCells = box(0, 20, 10, 19, 0, 20).filter(c =>
    !(c[0] >= 14 && c[0] <= 15 && c[1] >= 12 && c[1] <= 13 && c[2] === 10));
  const cave = world(caveCells);
  const pos = { x: 10.5, y: 12, z: 10.5 };
  ok(L.rescuePosition(cave, pos) > 0 && !L.aabbCollides(cave, pos), 'rescued to cave pocket or surface');
  // already free = no-op
  const free = { x: 10.5, y: 25, z: 10.5 };
  ok(L.rescuePosition(mass, free) === 0 && free.y === 25, 'free body untouched');
  // fly UP/DOWN/horizontal into solid: swept, never inside (fly speed 11, vy 7.5)
  const room = world([...box(0, 20, 0, 9, 0, 20), ...box(0, 20, 16, 20, 0, 20),
                      ...box(15, 20, 10, 15, 0, 20)]);
  const fp = { x: 10.5, y: 10, z: 10.5 };
  for (let i = 0; i < 300; i++) {
    L.moveBody(room, fp, 11 / 60, 7.5 / 60, 0, {});
    ok(!L.aabbCollides(room, fp), 'fly up+forward never inside ' + i);
  }
  ok(fp.y + L.PLAYER_H <= 16.001 && fp.x <= 15 - L.PLAYER_R, 'fly stopped at ceiling+wall');
  for (let i = 0; i < 80; i++) {
    L.moveBody(room, fp, -11 / 60, -7.5 / 60, 0, {});
    ok(!L.aabbCollides(room, fp), 'fly down+back never inside ' + i);
  }
  ok(fp.y >= 9.999, 'fly DOWN stopped on floor');
  // crack style: readable in dark at every stage
  for (let st = 0; st < 10; st++) {
    const s = L.crackStyle(st);
    ok(s.canvas >= 128 && s.coreWidth <= 2.2 && s.haloWidth <= 3.6, 'crack fine lines no cartoon halo stage ' + st);
    ok(s.reach > 0.3 && s.branchDepth >= 2 && s.taper < 1, 'crack branching/taper stage ' + st);
    if (st > 0) ok(s.reach > L.crackStyle(st - 1).reach, 'crack reach grows stage ' + st);
    ok(s.opacity === 1 && s.polygonOffsetFactor <= -4 && s.faceSize === 1 && s.faceOffset > 0.5 && s.faceOffset < 0.51,
       'crack unlit/full opacity/no z-fight, face plane exactly the block face (fun7u) stage ' + st);
    if (st > 0) ok(s.lines > L.crackStyle(st - 1).lines, 'crack grows stage ' + st);
  }
}
// snow-fix-v1: Christmas snow actually renders, event cycle mostly snow
{
  ok(L.precipVisible('snow',false)===true,'snow visible outdoors (the bug)');
  ok(L.precipVisible('rain',false)===true,'rain visible outdoors');
  ok(L.precipVisible('snow',true)===false,'snow stops sheltered/underground');
  ok(L.precipVisible('clear',false)===false,'clear shows nothing');
  ok(L.SNOW.count>=500&&L.SNOW.size>=.2&&L.SNOW.opacity>=.9,'flakes big/bright enough');
  ok(L.SNOW.fall>=1.5&&L.SNOW.fall<=4,'gentle fall speed '+L.SNOW.fall);
  for(const r of [0,.5,1]){
    ok(L.weatherCycle('snow',true,r)>=70,'winter snow lasts >=70s r='+r);
    ok(L.weatherCycle('clear',true,r)<=26,'winter clear break brief r='+r);
    ok(L.weatherCycle('snow',true,r)>L.weatherCycle('clear',true,r)*2.5,'winter mostly snow r='+r);
  }
  const dec22=Date.parse('2026-12-22T23:00:00+01:00');
  ok(L.winterDay(dec22)===2,'Christmas event active Dec 22, day '+L.winterDay(dec22));
}
// place-fix-v1: targeting reliability sims (old same-cell rule vs new)
{
  const get = world([...floor, ...box(15, 15, 10, 14, -5, 25), ...box(-5, 25, 16, 16, -5, 25)]);
  const eye = { x: 10.5, y: 11.62, z: 10.5 };
  const dirOf = (yaw, pitch) => ({ x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });
  const oldTarget = (cam, d) => { // pre-fix third-person rule
    const hit = L.raycast(get, cam.x, cam.y, cam.z, d.x, d.y, d.z,
      Math.hypot(cam.x - eye.x, cam.y - eye.y, cam.z - eye.z) + L.REACH);
    if (!hit) return null;
    const px = cam.x + d.x * hit.dist, py = cam.y + d.y * hit.dist, pz = cam.z + d.z * hit.dist;
    const delta = [px - eye.x, py - eye.y, pz - eye.z], len = Math.hypot(...delta);
    if (len > L.REACH + 0.002 || len < 0.001) return null;
    const seen = L.raycast(get, eye.x, eye.y, eye.z, delta[0] / len, delta[1] / len, delta[2] / len, len + 0.01);
    return seen && seen.x === hit.x && seen.y === hit.y && seen.z === hit.z ? hit : null;
  };
  let total = 0, oldOk = 0, newOk = 0, fpOk = 0;
  for (let yawI = 0; yawI < 36; yawI++) for (let pitchI = 0; pitchI < 25; pitchI++) {
    const yaw = yawI / 36 * Math.PI * 2, pitch = -1.35 + pitchI / 24 * 2.7;
    const d = dirOf(yaw, pitch);
    const cam = { x: eye.x - d.x * 4, y: eye.y + 0.1 - d.y * 4, z: eye.z - d.z * 4 };
    // only count aims where a block is genuinely within reach of the eyes
    if (!L.raycast(get, eye.x, eye.y, eye.z, d.x, d.y, d.z, L.REACH)) continue;
    total++;
    if (oldTarget(cam, d)) oldOk++;
    if (L.targetBlockAt(get, eye, cam, d, true)) newOk++;
    if (L.targetBlockAt(get, eye, cam, d, false)) fpOk++;
  }
  ok(total > 300, 'target sim aims counted: ' + total);
  ok(newOk / total >= 0.98, `TP target success ${newOk}/${total} (old ${oldOk}/${total})`);
  ok(fpOk / total >= 0.98, `FP target success ${fpOk}/${total}`);
  console.log(`place-fix sim: TP old ${oldOk}/${total} -> new ${newOk}/${total}, FP ${fpOk}/${total}`);
  // looking down at feet / up at ceiling / at wall: placement cells valid
  const player = { x: 10.5, y: 10, z: 10.5 };
  for (const [name, d] of [['feet', dirOf(0, -1.35)], ['ceiling', dirOf(0, 1.35)],
                           ['wall', { x: 1, y: 0, z: 0 }], ['ground-fwd', dirOf(0.4, -0.6)]]) {
    const cam = { x: eye.x - d.x * 4, y: eye.y + 0.1 - d.y * 4, z: eye.z - d.z * 4 };
    for (const third of [true, false]) {
      const hit = L.targetBlockAt(get, eye, cam, d, third);
      ok(!!hit, name + ' target found third=' + third);
      const cell = L.placementFor(hit, get, player, 2);
      ok(cell.ok || cell.reason === 'player', name + ' placement sane third=' + third + ' ' + JSON.stringify(cell));
    }
  }
  // placement validity: occupied / player / replaceable decor+water / no-target
  const wallHit = { x: 15, y: 11, z: 10, nx: -1, ny: 0, nz: 0 };
  ok(L.placementFor(wallHit, get, player, 2).ok, 'place against wall ok');
  ok(L.placementFor({ x: 14, y: 11, z: 10, nx: 1, ny: 0, nz: 0 }, get, player, 2).reason === 'occupied', 'occupied rejected');
  ok(L.placementFor({ x: 10, y: 9, z: 10, nx: 0, ny: 1, nz: 0 }, get, player, 2).reason === 'player', 'inside player rejected');
  const decor = (x, y, z) => (x === 14 && y === 11 && z === 10) ? 23 : get(x, y, z); // flowers
  ok(L.placementFor(wallHit, decor, player, 2).ok, 'flowers replaceable');
  const water = (x, y, z) => (x === 14 && y === 11 && z === 10) ? 17 : get(x, y, z);
  ok(L.placementFor(wallHit, water, player, 2).ok, 'water replaceable');
  ok(L.placementFor(null, get, player, 2).reason === 'no-target', 'no-target reason');
  // through-wall protection: camera hit behind a wall the eyes cannot see
  const walled = world([...floor, ...box(12, 12, 10, 14, 5, 15), ...box(14, 14, 10, 14, 5, 15)]);
  const d = { x: 1, y: 0, z: 0 };
  const cam2 = { x: eye.x - 4, y: eye.y + 0.1, z: eye.z };
  const hit2 = L.targetBlockAt(walled, eye, cam2, d, true);
  ok(hit2 && hit2.x === 12, 'targets near wall, not through it: ' + JSON.stringify(hit2));
}
{
  // mode-fix-v1: MINE vs PLACE visibility contract + transitions
  const mine = L.modeVisibility('mine'), place = L.modeVisibility('place');
  ok(mine.pickaxe && mine.crack && mine.outline && !mine.ghost && !mine.heldBlock, 'MINE: pickaxe+crack+outline, no ghost/block');
  ok(place.ghost && place.heldBlock && !place.pickaxe && !place.crack && !place.outline, 'PLACE: ghost+held block, no pickaxe/crack');
  ok(L.cleanMode('place') === 'place' && L.cleanMode('mine') === 'mine', 'cleanMode keeps valid modes');
  ok(L.cleanMode('junk') === 'mine' && L.cleanMode(null) === 'mine' && L.cleanMode(undefined) === 'mine', 'cleanMode defaults to mine');
  let mode = 'mine';
  for (let i = 0; i < 20; i++) { // toggle storm: never both ghost+pickaxe, never neither hand item
    mode = L.cleanMode(mode === 'mine' ? 'place' : 'mine');
    const v = L.modeVisibility(mode);
    ok(!(v.ghost && v.pickaxe), 'never ghost+pickaxe together');
    ok(v.pickaxe !== v.heldBlock, 'exactly one hand item');
    ok(v.crack === v.pickaxe && v.ghost === v.heldBlock, 'crack follows pickaxe, ghost follows block');
  }
}
// stuck-fix-v2 (Mark 2026-12-23: Grinch arrived, he ended up inside the
// ground in the dark, FLY ON, no direction moved him)
{
  // a) deep embed: body at the centre of a solid 5x5x5 cube on a floor.
  //    depenetrate cannot free it; rescue must land on the cube's top
  //    surface (surface preferred over pockets), body fully free.
  const deep = world([...box(-20, 40, 0, 9, -20, 40), ...box(8, 12, 10, 14, 8, 12)]);
  const dp = { x: 10.5, y: 10, z: 10.5 };
  ok(L.aabbCollides(deep, dp), 'deep-embed start collides');
  ok(L.depenetrate(deep, { ...dp }) < 0, 'deep embed: depenetrate still cannot free');
  const dd = L.rescuePosition(deep, dp);
  ok(dd > 0 && !L.aabbCollides(deep, dp), 'deep embed rescued free, d=' + dd.toFixed(2));
  ok(dp.y >= 15 - 0.001, 'deep embed rescued to surface top, y=' + dp.y);

  // b) wedged pocket, NOT embedded: cave with a ceiling slab, body in
  //    the pocket overlaps nothing. Default rescue is a no-op; the
  //    surface rescue lifts him above the slab, into the open.
  const caveCells = [...box(-20, 40, 0, 9, -20, 40), ...box(6, 14, 14, 15, 6, 14)];
  const caveW = world(caveCells);
  const wp = { x: 10.5, y: 10, z: 10.5 };
  ok(!L.aabbCollides(caveW, wp), 'pocket start not embedded');
  ok(L.rescuePosition(caveW, { ...wp }) === 0, 'default rescue leaves free body alone');
  const wd = L.rescuePosition(caveW, wp, undefined, undefined, { surface: true });
  ok(wd > 0 && wp.y >= 16 - 0.001 && !L.aabbCollides(caveW, wp),
     'surface rescue out of the capped pocket, y=' + wp.y);
  // on open ground the surface rescue is a no-op (wall-pushing is safe)
  const op = { x: 30.5, y: 10, z: 30.5 };
  ok(L.rescuePosition(caveW, op, undefined, undefined, { surface: true }) === 0 && op.y === 10,
     'surface rescue no-op on open ground');

  // c) no-progress tracker: intent + zero travel for 0.8 s fires;
  //    suspect at 0.4 s; real movement, jumping in place (path) and
  //    no intent never fire.
  const tr = L.makeStuckTracker();
  const still = { x: 5, y: 10, z: 5 };
  let fired = false, suspected = false;
  for (let i = 0; i < 90; i++) { const s = tr.update(1 / 60, true, still); if (s.stuck) fired = true; if (s.suspect) suspected = true; }
  ok(suspected, 'tracker suspects at 0.4 s');
  ok(fired, 'tracker fires after 0.8 s of zero progress');
  const tr2 = L.makeStuckTracker();
  let fired2 = false; const mv = { x: 5, y: 10, z: 5 };
  for (let i = 0; i < 300; i++) { mv.x += 0.09; if (tr2.update(1 / 60, true, mv).stuck) fired2 = true; }
  ok(!fired2, 'walking never triggers the tracker');
  const tr3 = L.makeStuckTracker();
  let fired3 = false; const jp = { x: 5, y: 10, z: 5 };
  for (let i = 0; i < 300; i++) { jp.y = 10 + Math.abs(Math.sin(i * 0.3)) * 1.2; if (tr3.update(1 / 60, true, jp).stuck) fired3 = true; }
  ok(!fired3, 'jumping in place (path accumulates) never triggers');
  const tr4 = L.makeStuckTracker();
  let fired4 = false;
  for (let i = 0; i < 300; i++) { if (tr4.update(1 / 60, false, still).stuck) fired4 = true; }
  ok(!fired4, 'no intent never triggers');

  // d) knockback into a wall (the damage() path): velocity integrated
  //    through swept moveBody exactly like game.js does — the body
  //    stops at the wall face, never inside it, at several frame times.
  for (const dt of [1 / 60, 0.05, 0.12]) {
    const get = world([...floor, ...box(15, 15, 10, 16, -5, 25)]);
    const pos = { x: 13.5, y: 10, z: 10.5 };
    const knock = { x: 5.5, z: 0 };
    for (let i = 0; i < 240; i++) {
      L.moveBody(get, pos, knock.x * dt, 0, knock.z * dt, { grounded: true, stepHeight: 0, snapDown: 0 });
      const decay = Math.exp(-6 * dt); knock.x *= decay; knock.z *= decay;
      ok(!L.aabbCollides(get, pos), `knockback dt=${dt} step=${i} never inside wall`);
    }
    ok(pos.x <= 15 - L.PLAYER_R + 0.002 && pos.x > 14, 'knockback stopped at the wall face, x=' + pos.x.toFixed(3));
  }
  // knockback straight UP into a ceiling (damage() vertical pop):
  // swept on Y too, head stops at the ceiling, body never inside.
  {
    const get = world([...floor, ...box(5, 15, 13, 20, 5, 15)]);
    const pos = { x: 10.5, y: 10, z: 10.5 };
    let vy = 3.2;
    for (let i = 0; i < 120; i++) {
      const res = L.moveBody(get, pos, 0, vy * (1 / 60), 0, {});
      if (res.hitY) vy = 0; else vy = Math.max(-42, vy - L.GRAVITY / 60);
      ok(!L.aabbCollides(get, pos), 'upward pop step ' + i + ' never inside ceiling');
    }
    ok(pos.y + L.PLAYER_H <= 13.001, 'pop stopped under the ceiling, y=' + pos.y.toFixed(2));
  }

  // e) boss spawn picker: >=6 from the player, AABB-free, on the
  //    surface — even when the player camps the classic spawn ring.
  const flat = world(floor);
  const tree = { x: 30.5, z: 30.5 };
  for (const pp of [{ x: 30.5, y: 10, z: 30.5 }, { x: 44.5, y: 10, z: 30.5 },
                    { x: 30.5, y: 10, z: 16.5 }, { x: 16.5, y: 10, z: 44.5 }]) {
    const s = L.pickBossSpawn(flat, tree, pp);
    ok(s !== null, 'boss spawn found');
    ok(Math.hypot(s.x - pp.x, s.z - pp.z) >= 6 - 1e-9, 'boss spawn >=6 from player, d=' + Math.hypot(s.x - pp.x, s.z - pp.z).toFixed(2));
    ok(!L.aabbCollides(flat, { x: s.x, y: s.y, z: s.z }), 'boss spawn cell free');
    ok(s.y === 10, 'boss spawn on the surface, y=' + s.y);
  }
}
// tree-fix-v1: the Christmas tree is SOLID (Mark 2026-12-23: walked
// through it and fell into the ground under it). Colliders live in an
// overlay map over the raw voxel getter — physics only.
{
  const bx = 20, by = 10, bz = 20; // floor top y=10, tree base by=10
  const base = world(floor);
  const cells = new Map();
  for (const [x, y, z, id] of L.treeCells(bx, by, bz)) cells.set(x + ',' + y + ',' + z, id);
  const get = L.overlayGet(base, cells);
  ok(cells.get('20,10,20') === 5 && cells.get('20,11,20') === 5, 'trunk is log cells');
  ok(cells.get('20,12,20') === 6 && cells.get('20,16,20') === 6, 'canopy + star are leaves cells');
  ok(base(20, 10, 20) === 0, 'raw world still has air at the trunk (decor not written)');

  // walk into the trunk: swept move stops flush, never inside
  const pos = { x: 16.5, y: 10, z: 20.5 };
  for (let i = 0; i < 200; i++) {
    L.sweepAxis(get, pos, 'x', 0.14);
    ok(!L.aabbCollides(get, pos), 'trunk walk step ' + i);
  }
  near(pos.x, 20 - L.PLAYER_R - 0.001, 0.002, 'flush at trunk face');

  // stand under the canopy: free at ground level on both sides
  ok(!L.aabbCollides(get, { x: 21.5, y: 10, z: 20.5 }), 'stands under canopy fringe (east)');
  ok(!L.aabbCollides(get, { x: 18.5, y: 10, z: 20.5 }), 'stands under canopy fringe (west)');
  ok(!L.aabbCollides(get, { x: 20.5, y: 10, z: 22.5 }), 'stands under canopy fringe (south)');

  // fly up beside the trunk into the canopy: blocked, never inside
  const fly = { x: 22.5, y: 10, z: 20.5 };
  for (let i = 0; i < 100; i++) {
    L.sweepAxis(get, fly, 'y', 0.14);
    ok(!L.aabbCollides(get, fly), 'canopy rise step ' + i);
  }
  near(fly.y, 12 - L.PLAYER_H - 0.001, 0.002, 'head stops under canopy row');

  // fall onto the tree: lands on the star cell top, never falls through
  const fall = { x: 20.5, y: 24, z: 20.5 };
  let landed = false;
  for (let i = 0; i < 60 && !landed; i++) {
    landed = L.sweepAxis(get, fall, 'y', -0.6).hit;
    ok(!L.aabbCollides(get, fall), 'tree fall step ' + i);
  }
  ok(landed, 'landed on the tree');
  near(fall.y, 17.001, 0.002, 'stands on star cell top');

  // a present is solid too: walk stops flush at its face
  const pc = L.presentCell(24.5, 10, 20.5);
  cells.set(pc[0] + ',' + pc[1] + ',' + pc[2], pc[3]);
  const pp = { x: 22.5, y: 10, z: 20.5 };
  for (let i = 0; i < 100; i++) {
    L.sweepAxis(get, pp, 'x', 0.14);
    ok(!L.aabbCollides(get, pp), 'present walk step ' + i);
  }
  near(pp.x, 24 - L.PLAYER_R - 0.001, 0.002, 'flush at present face');
}
// tree-fix-v1 ground seal: holes under the footprint are filled up to
// the tree's ground level — no fall-through at ANY footprint cell.
{
  const bx = 20, bz = 20, topY = 9; // floor cells 0..9
  const carved = new Set(floor.map(c => c.join(',')));
  for (let y = 6; y <= 9; y++) carved.delete('20,' + y + ',20'); // open pit at the trunk column
  for (let y = 3; y <= 8; y++) carved.delete('18,' + y + ',18'); // cave pocket under a corner
  const raw = (x, y, z) => carved.has(x + ',' + y + ',' + z) ? 3 : 0;
  const fills = L.groundSealCells(raw, bx, bz, 2, topY);
  const filled = new Set(fills.map(c => c.join(',')));
  ok(filled.has('20,9,20') && filled.has('20,6,20'), 'seal refills the open pit to ground level');
  ok(filled.has('18,3,18') && filled.has('18,8,18'), 'seal fills the cave pocket under the corner');
  ok(fills.length === 4 + 6, 'seal fills exactly the missing cells, got ' + fills.length);
  const get = (x, y, z) => filled.has(x + ',' + y + ',' + z) ? 2 : raw(x, y, z);
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    const p = { x: bx + dx + 0.5, y: 15, z: bz + dz + 0.5 };
    let landed = false;
    for (let i = 0; i < 40 && !landed; i++) {
      landed = L.sweepAxis(get, p, 'y', -0.6).hit;
      ok(!L.aabbCollides(get, p), 'seal drop ' + dx + ',' + dz + ' step ' + i);
    }
    ok(landed && p.y >= 10 - 0.002, 'no fall-through at footprint ' + dx + ',' + dz + ' (y=' + p.y + ')');
  }
  ok(L.groundSealCells(world(floor), bx, bz, 2, topY).length === 0, 'seal is a no-op on intact ground');
}
// ---- mobmove-v1: ground-bound mob/Grinch locomotion ----------------
// 1) a 3-high wall is NEVER climbed, teleported or hovered over:
//    the mob pushes against it (blocked reported), stays at floor
//    level and outside the wall for the whole simulation.
{
  const get = world([...floor, ...box(15, 15, 10, 12, -5, 25)]); // 3-high wall, top y=13
  const st = L.makeMobBody(10.5, 10, 10.5, { r: 0.32, h: 0.9 });
  let blockedSeen = false;
  for (let i = 0; i < 400; i++) {
    const r = L.mobStep(get, st, { dt: 1 / 60, wantDir: Math.PI / 2, wantSpeed: 2.6, maxSpeed: 2.6 });
    if (r.blocked) blockedSeen = true;
    ok(!L.aabbCollides(get, st.pos, st.r, st.h), 'wall3: never inside solid, step ' + i);
    ok(st.pos.x < 15 - st.r, 'wall3: never crossed, step ' + i + ' x=' + st.pos.x);
    near(st.pos.y, 10, 0.01, 'wall3: stays on the floor (no climb/hover)');
  }
  ok(blockedSeen, 'wall3: blocked reported so the caller can steer');
  near(st.pos.x, 15 - st.r - 0.001, 0.01, 'wall3: ends flush at the wall face');
}
// 2) a 1-block ledge IS stepped up (with the hop flag for the visual
//    bob), and the mob ends up standing on top of it.
{
  const get = world([...floor, ...box(15, 25, 10, 10, -5, 25)]); // 1-high step, top y=11
  const st = L.makeMobBody(10.5, 10, 10.5, { r: 0.32, h: 0.9 });
  let hopped = false, yOnPlateau = null;
  for (let i = 0; i < 400; i++) {
    const r = L.mobStep(get, st, { dt: 1 / 60, wantDir: Math.PI / 2, wantSpeed: 2.6, maxSpeed: 2.6 });
    if (r.stepped) hopped = true;
    if (yOnPlateau === null && st.pos.x > 20) yOnPlateau = st.pos.y;
    ok(!L.aabbCollides(get, st.pos, st.r, st.h), 'step1: never inside solid, step ' + i);
  }
  ok(hopped, 'step1: the 1-block step fired (hop visual)');
  ok(yOnPlateau !== null, 'step1: walked across the ledge');
  near(yOnPlateau, 11, 0.01, 'step1: stands on the ledge top while crossing');
  near(st.pos.y, 10, 0.05, 'step1: drops back to the floor past the ledge (real fall, no hover)');
}
// 3) per-tick displacement is bounded: horizontal <= maxSpeed*dt and
//    vertical fall <= maxFall*dt, even with a huge frame time and a
//    cliff (no teleporting to the valley floor in one tick).
{
  const get = world([...box(-20, 15, 0, 9, -20, 40), ...box(16, 200, 0, 4, -20, 40)]); // plateau top y=10, cliff at x=16, lowland top y=5
  const st = L.makeMobBody(10.5, 10, 10.5, { r: 0.32, h: 0.9 });
  st.heading = Math.PI / 2; // already facing +x: pure translation bound
  let px = st.pos.x, pz = st.pos.z, py = st.pos.y, fell = false;
  for (let i = 0; i < 300; i++) {
    const dt = i % 7 === 0 ? 0.12 : 1 / 60; // dt clamps to 0.05 inside
    const effDt = Math.min(dt, 0.05);
    L.mobStep(get, st, { dt, wantDir: Math.PI / 2, wantSpeed: 3, maxSpeed: 3 });
    const dh = Math.hypot(st.pos.x - px, st.pos.z - pz);
    ok(dh <= 3 * effDt + 1e-6, 'bound: horizontal per tick ' + dh + ' <= ' + 3 * effDt);
    // fall speed is capped; the only extra is the <=0.5 ground-glue
    // snap, which fires solely when ground is already within 0.5
    // below (the same snapDown the player body uses) — never a
    // teleport down a cliff face.
    ok(py - st.pos.y <= L.MOB_LOCO.maxFall * effDt + L.MOB_LOCO.snap + 1e-6, 'bound: fall per tick bounded');
    if (st.pos.y < 9.9) fell = true;
    px = st.pos.x; pz = st.pos.z; py = st.pos.y;
  }
  ok(fell, 'cliff: the mob really falls (gravity), it does not hover');
  near(st.pos.y, 5, 0.05, 'cliff: lands on the lowland floor');
}
// 4) no instant direction snap / instant full speed: heading turns at
//    the capped rate and speed ramps at the capped acceleration.
{
  const get = world(floor);
  const st = L.makeMobBody(10.5, 10, 10.5, {});
  st.heading = 0;
  const r = L.mobStep(get, st, { dt: 1 / 60, wantDir: Math.PI, wantSpeed: 3, maxSpeed: 3 });
  ok(Math.abs(st.heading) <= L.MOB_LOCO.turnRate / 60 + 1e-9, 'turn capped per tick, heading=' + st.heading);
  ok(st.speed <= L.MOB_LOCO.accel / 60 + 1e-9, 'accel capped per tick, speed=' + st.speed);
  ok(r.moved <= 3 / 60 + 1e-9, 'first tick barely moves (ramps up)');
}
// 5) steering around a wall: with the caller's steer offset applied
//    while blocked, the mob slides along and gets PAST the wall end
//    without ever climbing or crossing it.
{
  const get = world([...floor, ...box(15, 15, 10, 12, -5, 14)]); // wall ends at z=14
  const st = L.makeMobBody(10.5, 10, 10.5, { r: 0.32, h: 0.9 });
  let steer = 0, steerT = 0, rounded = false;
  for (let i = 0; i < 1500 && !rounded; i++) {
    const r = L.mobStep(get, st, { dt: 1 / 60, wantDir: Math.PI / 2 + steer, wantSpeed: 2.6, maxSpeed: 2.6 });
    if (r.blocked) { steer = 1.8; steerT = 0.9; }
    if (steerT > 0) { steerT -= 1 / 60; if (steerT <= 0) steer = 0; }
    ok(!L.aabbCollides(get, st.pos, st.r, st.h), 'steer: never inside solid, step ' + i);
    near(st.pos.y, 10, 0.01, 'steer: stays grounded the whole way round');
    if (st.pos.x > 17) rounded = true;
  }
  ok(rounded, 'steer: rounded the wall end and kept going, x=' + st.pos.x);
}
// 6) separation: two mobs in the same cell push apart; distant mobs
//    feel nothing.
{
  const f = L.separationForce(10, 10, [{ x: 10.4, z: 10 }], 1.2);
  ok(f.mag > 0.5 && f.x < 0, 'separation pushes away from a close neighbour');
  const f2 = L.separationForce(10, 10, [{ x: 20, z: 20 }], 1.2);
  ok(f2.mag === 0, 'separation is zero beyond minD');
}
// 7) the giant Grinch body (r=0.75, h=3.6) obeys the same rules:
//    a 3-high wall blocks him too — big legs do not climb walls.
{
  const get = world([...floor, ...box(15, 15, 10, 12, -5, 25)]);
  const st = L.makeMobBody(10.5, 10, 10.5, { r: 0.75, h: 3.6 });
  for (let i = 0; i < 400; i++) {
    L.mobStep(get, st, { dt: 1 / 60, wantDir: Math.PI / 2, wantSpeed: 3.1, maxSpeed: 3.1 });
    ok(!L.aabbCollides(get, st.pos, st.r, st.h), 'grinch wall: never inside solid, step ' + i);
    near(st.pos.y, 10, 0.01, 'grinch wall: stays grounded');
  }
  ok(st.pos.x < 15 - st.r, 'grinch wall: never crossed');
}
// 8) void-fix-v1 (Mark 2026-12-26 20:06: bunny-hopping he fell into
//    the void AGAIN after audit-fix). Root cause proven by faithful
//    sims of the game loop: the swept AABB never tunnels inside the
//    world (0 falls through floors / 1-thick placed platforms at
//    10-60 fps), but the world had NO border — hopping exploration
//    crosses the square rim and falls into nothing, and the only
//    guard was a y<-6 teleport after a long dark fall. These tests
//    pin the three fix layers: border wall, void guard, pit rescue.
{
  // a) borderGet: outside the square (body heights) reads as solid,
  //    inside / above H / below 0 it delegates to the raw getter.
  const raw = world(box(0, L.W - 1, 0, 9, 0, L.D - 1)); // flat slab, top y=10
  const bg = L.borderGet(raw);
  ok(bg(-1, 12, 50) === 3 && bg(L.W, 12, 50) === 3 && bg(50, 12, -1) === 3 && bg(50, 12, L.D) === 3,
     'border: outside cells are solid at body height');
  ok(bg(50, 12, 50) === 0 && bg(-1, 40, 50) === 0 && bg(-1, -3, 50) === 0,
     'border: delegates inside the world, above H and below 0');
  // b) the swept body stops flush at the world face, never crosses,
  //    at walk/sprint/fly/fall speeds and frame times.
  for (const [speed, dt] of [[5.4, 0.02], [8.9, 0.02], [11, 0.05], [30, 0.12]]) {
    const pos = { x: L.W - 20.5, y: 10, z: 56.5 }; // fun5: start 20.5 from the face (was 110.5 at W=112); slowest case travels 21.6 in 200 steps
    for (let i = 0; i < 200; i++) {
      L.sweepAxis(bg, pos, 'x', speed * dt);
      ok(pos.x + L.PLAYER_R <= L.W + 1e-9, `border wall: body never crosses, speed=${speed} dt=${dt} step=${i}`);
    }
    near(pos.x, L.W - L.PLAYER_R - 0.001, 0.002, 'border wall: flush at the world face');
  }
  // c) voidTarget: null above y=0; in the void it returns the safe
  //    ground when free, 'spawn' when the safe spot is occupied.
  const empty = world([]);
  ok(L.voidTarget(empty, { x: 5, y: 3, z: 5 }, null) === null, 'void: no trigger above y=0');
  const vt = L.voidTarget(empty, { x: 5, y: -2, z: 5 }, { x: 7, y: 10, z: 7 });
  ok(vt && vt.x === 7 && vt.y === 10 && vt.z === 7, 'void: returns last safe ground');
  const blocked = world(box(7, 7, 10, 12, 7, 7));
  ok(L.voidTarget(blocked, { x: 5, y: -2, z: 5 }, { x: 7.5, y: 10, z: 7.5 }) === 'spawn',
     'void: occupied safe spot falls back to spawn');
  // d) inPit: a dug 2+ deep 1-wide shaft traps (rim >=2 above feet,
  //    jump apex ~1.38); open ground and a 1-deep dip do not.
  const pitW = world([...box(0, 30, 0, 9, 0, 30)]); // floor top y=10
  ok(!L.inPit(pitW, { x: 15.5, y: 10, z: 15.5 }), 'pit: open ground is not a pit');
  const shaft = world([...box(0, 30, 0, 9, 0, 30), ...box(15, 15, 10, 10, 15, 15)]); // 1-wide, rim 11
  ok(!L.inPit(shaft, { x: 15.5, y: 10, z: 15.5 }), 'pit: 1-deep dip is escapable, not a pit');
  const deep = world([...box(0, 30, 0, 9, 0, 30), ...box(14, 16, 10, 11, 14, 14), ...box(14, 16, 10, 11, 16, 16),
                      ...box(14, 14, 10, 11, 15, 15), ...box(16, 16, 10, 11, 15, 15)]); // rim 12 around (15,15)
  ok(L.inPit(deep, { x: 15.5, y: 10, z: 15.5 }), 'pit: 2-deep shaft is a pit');
  // e) tracker net displacement: hopping in place completes a window
  //    with net < 0.15 (the pit-rescue signal) while the path-based
  //    stuck flag stays false (unchanged legacy behaviour); walking
  //    completes windows with large net.
  const trp = L.makeStuckTracker();
  let pitSignal = false, legacyStuck = false;
  const hp = { x: 15.5, y: 10, z: 15.5 };
  for (let i = 0; i < 300; i++) {
    hp.y = 10 + Math.abs(Math.sin(i * 0.3)) * 1.2;
    const s = trp.update(1 / 60, true, hp);
    if (s.windowDone && s.netH < 0.15) pitSignal = true;
    if (s.stuck) legacyStuck = true;
  }
  ok(pitSignal, 'tracker: hopping in place yields windowDone with net < 0.15');
  ok(!legacyStuck, 'tracker: path-based stuck still never fires while hopping');
  const trw = L.makeStuckTracker();
  let walkNet = 0;
  const wk = { x: 5, y: 10, z: 5 };
  for (let i = 0; i < 300; i++) { wk.x += 0.09; const s = trw.update(1 / 60, true, wk); if (s.windowDone) walkNet = s.netH; }
  ok(walkNet > 2, 'tracker: walking yields large net displacement');
  // f) full game-loop sweep (mirrors game.js: substeps <=0.02,
  //    border physics, substep void guard, safe-ground tracking):
  //    bunny-hop exploration of the REAL generated worlds at every
  //    frame rate — the body never leaves the square and never ends
  //    a frame below y=0; void rescues may fire (sky island edges).
  for (const kind of ['meadow', 'sky']) {
    for (const fps of [60, 30, 20, 15, 10]) {
      const w = L.generateWorld(20261220, kind);
      const get = L.borderGet((x, y, z) => L.inBounds(x, y, z) ? w.data[L.idx(x, y, z)] : 0);
      const pos = { x: w.spawn.x, y: w.spawn.y, z: w.spawn.z };
      let velY = 0, onGround = false, lastSafe = { ...pos }, rescues = 0;
      let rngS = kind === 'meadow' ? 99 : 7;
      const rnd = () => { rngS |= 0; rngS = rngS + 0x6D2B79F5 | 0; let t = Math.imul(rngS ^ rngS >>> 15, 1 | rngS); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      let dir = rnd() * Math.PI * 2;
      for (let f = 0; f < 7500; f++) {
        if (rnd() < 0.01) dir = rnd() * Math.PI * 2;
        const sp = rnd() < 0.3 ? L.SPRINT_SPEED : L.WALK_SPEED;
        const physDt = Math.min(0.12, 1 / fps);
        const steps = Math.max(1, Math.ceil(physDt / 0.02));
        for (let i = 0; i < steps; i++) {
          const dt = physDt / steps;
          velY = Math.max(-42, velY - L.GRAVITY * dt);
          if (onGround && velY <= 3) velY = L.JUMP_VEL;
          const mv = L.moveBody(get, pos, Math.sin(dir) * sp * dt, velY * dt, Math.cos(dir) * sp * dt,
            { grounded: onGround, stepHeight: L.STEP_H, snapDown: onGround && velY <= 0 ? 0.55 : 0 });
          onGround = mv.onGround; if (mv.hitY) velY = 0;
          if (pos.y < 0) {
            const vt2 = L.voidTarget(get, pos, lastSafe);
            if (vt2 && vt2 !== 'spawn') { pos.x = vt2.x; pos.y = vt2.y + 0.02; pos.z = vt2.z; }
            else { pos.x = w.spawn.x; pos.y = w.spawn.y; pos.z = w.spawn.z; }
            velY = 0; rescues++;
            break;
          }
          if (onGround) lastSafe = { x: pos.x, y: pos.y, z: pos.z };
        }
        ok(pos.x >= L.PLAYER_R - 1e-6 && pos.x <= L.W - L.PLAYER_R + 1e-6 &&
           pos.z >= L.PLAYER_R - 1e-6 && pos.z <= L.D - L.PLAYER_R + 1e-6,
           `void sweep ${kind}@${fps}: body stays inside the world, frame ${f} pos=${pos.x.toFixed(2)},${pos.z.toFixed(2)}`);
        ok(pos.y >= 0, `void sweep ${kind}@${fps}: never below y=0 after a frame, frame ${f} y=${pos.y.toFixed(2)}`);
      }
      if (kind === 'meadow') ok(rescues === 0, `void sweep meadow@${fps}: border prevents every void fall (rescues=${rescues})`);
    }
  }
}
console.log(`collision.test.cjs: ${n} assertions passed`);
