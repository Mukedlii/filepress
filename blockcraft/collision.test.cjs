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

// swing-sync-v1: period from mining speed multiplier, monotonic per tier
{
  const tiers = L.TOOLS.map(t => [t.id, L.swingPeriod(t.speed)]);
  for (let i = 1; i < tiers.length; i++)
    ok(tiers[i][1] < tiers[i - 1][1], `swing faster ${tiers[i-1][0]}->${tiers[i][0]}: ${tiers[i-1][1]} -> ${tiers[i][1]}`);
  near(L.swingPeriod(1), 0.55, 0.001, 'hand period');
  ok(L.swingPeriod(10 * 1.25 * 1.15) >= 0.09, 'diamond+buffs capped readable');
  ok(L.swingPeriod(10 * 1.25) < L.swingPeriod(10), 'pulse +25% visibly faster');
  ok(L.swingPeriod(10 * 1.15) < L.swingPeriod(10), 'outfit +15% visibly faster');
  ok(L.SWING_IMPACT === 0.5, 'impact at swing peak');
  // hits per block: chunk = rate*period, total time unchanged
  for (const t of L.TOOLS) {
    const period = L.swingPeriod(t.speed), hard = 1.4;
    const hits = Math.ceil(hard / (t.speed * period));
    const total = hits * period;
    ok(total >= hard / t.speed && total < hard / t.speed + period,
       `break time preserved ${t.id}: ${total.toFixed(2)}s`);
  }
}


// pose-fix-v2: bent elbow, hand in front, head up (Mark reference)
{
  ok(L.ELBOW_Y === -0.32 && L.FORE_GRIP_Y === -0.28, 'elbow/forearm grip geometry');
  ok(L.PICK_GRIP_FRAC > 0 && L.PICK_GRIP_FRAC < 1 / 3, 'grip on lower third of handle');
  for (const walk of [-1, -0.5, 0, 0.5, 1]) for (const chop of [0, 0.25, 0.5, 0.75, 1]) {
    const a = L.poseAngles(walk, chop);
    const d = L.toolHandleDir(a.armX + a.elbowX, a.gripX, a.gripZ);
    near(Math.hypot(d.x, d.y, d.z), 1, 1e-9, `handle dir unit walk=${walk} chop=${chop}`);
    ok(a.elbowX < 0, `elbow bent/extends only at impact walk=${walk} chop=${chop}`);
  }
  const a0 = L.poseAngles(0, 0), rest = L.toolHandleDir(a0.armX + a0.elbowX, a0.gripX, a0.gripZ);
  const ang = Math.acos(rest.y) * 180 / Math.PI;
  ok(ang > 40 && ang < 50, `rest handle diagonal 40-50deg: ${ang.toFixed(1)}`);
  ok(rest.y > 0.65 && rest.z > 0.4, `head UP above hand, forward: ${JSON.stringify(rest)}`);
  const hand = L.handPos(0, 0);
  ok(hand.z > 0.22, `hand in front of torso (front z=0.14): z=${hand.z.toFixed(2)}`);
  ok(hand.y > 0.75 && hand.y < 0.98, `hand at hip height: y=${hand.y.toFixed(2)}`);
  ok(a0.elbowX < -0.6, `forearm clearly bent forward: elbow=${a0.elbowX}`);
  const a1 = L.poseAngles(0, 1), impact = L.toolHandleDir(a1.armX + a1.elbowX, a1.gripX, a1.gripZ);
  ok(impact.z > 0.7 && impact.y < 0.1, `chop impact head down-forward: ${JSON.stringify(impact)}`);
  // FP: hand lower-right, head up-left of hand, both on-screen any aspect
  for (const aspect of [390 / 844, 430 / 932, 0.75, 4 / 3, 16 / 9]) {
    const p = L.heldPlacement(aspect);
    ok(Math.abs(p.x) < p.halfW && Math.abs(p.y) < p.halfH,
       `hand on-screen aspect=${aspect.toFixed(2)}`);
    const hx = p.x - 0.27 * p.scale, hy = p.y + 0.32 * p.scale;
    ok(Math.abs(hx) < p.halfW && Math.abs(hy) < p.halfH,
       `pick head on-screen aspect=${aspect.toFixed(2)} head=(${hx.toFixed(3)},${hy.toFixed(3)})`);
    ok(p.x > 0 && p.y < 0 && hx < p.x && hy > p.y, `lower-right hand, head up toward centre aspect=${aspect.toFixed(2)}`);
  }
  const portrait = L.heldPlacement(390 / 844);
  ok(portrait.x < 0.15 && portrait.scale < 0.62, 'portrait placement inside frustum');
}

// chop-fix-v3: right hand both views + realistic chop arc
{
  const hand = L.handPos(0, 0);
  ok(hand.x < 0, `tool hand anatomical right (model faces +z, right=-x): x=${hand.x}`);
  ok(-hand.x > 0, 'behind-view screen side: rotY(PI) maps hand to world +x = screen right');
  const headAt = ph => { const a = L.chopPose(ph), h = L.handPos(0, 0, ph),
    d = L.toolHandleDir(a.armX + a.elbowX, a.gripX, a.gripZ);
    return { x: h.x + d.x * 0.55, y: h.y + d.y * 0.55, z: h.z + d.z * 0.55, a, h, d }; };
  const idle = headAt(0), wind = headAt(0.35), imp = headAt(0.5), fol = headAt(0.62), rec = headAt(1);
  ok(wind.y > idle.y + 0.15, `wind-up raises head: idle y=${idle.y.toFixed(2)} wind y=${wind.y.toFixed(2)}`);
  ok(wind.z < imp.z - 0.5, `wind-up back, impact forward: wind z=${wind.z.toFixed(2)} imp z=${imp.z.toFixed(2)}`);
  ok(imp.y < wind.y - 0.6, `strike drops head: wind y=${wind.y.toFixed(2)} imp y=${imp.y.toFixed(2)}`);
  ok(imp.d.z > 0.7 && imp.d.y < 0.1, 'impact head down-forward at phase 0.5');
  ok(fol.y < imp.y - 0.2, 'follow-through continues down past impact');
  near(rec.y, idle.y, 1e-9, 'recover returns to idle pose');
  ok(wind.a.twist < -0.1 && imp.a.twist > 0.05, 'torso twists back then through');
  ok(wind.a.fpRotX > 0.3 && imp.a.fpRotX < -0.7, 'FP wind-up back, strike down');
  // strike segment faster than wind-up segment (head travel per phase)
  const dist = (A, B) => Math.hypot(A.x-B.x, A.y-B.y, A.z-B.z);
  ok(dist(wind, imp) / 0.15 > dist(idle, wind) / 0.35, 'strike faster than wind-up');
  for (let ph = 0; ph <= 1.001; ph += 0.05) {
    const a = L.chopPose(Math.min(1, ph));
    const d = L.toolHandleDir(a.armX + a.elbowX, a.gripX, a.gripZ);
    near(Math.hypot(d.x, d.y, d.z), 1, 1e-9, `chop handle unit phase=${ph.toFixed(2)}`);
  }
}
console.log(`collision.test.cjs: ${n} assertions passed`);
