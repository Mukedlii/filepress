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

// model coverage: arms reach 0.44, hat/trim+bob reach ~1.94
ok(L.PLAYER_R >= 0.44 && L.PLAYER_R < 0.5, 'radius covers arms, fits 1-wide gap');
ok(L.PLAYER_H >= 1.94 && L.PLAYER_H < 2, 'height covers hat+bob, fits 2-high door');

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

// 7) auto-step sequence (lift 1.01, move, swept settle) onto a 1-block step,
//    and refusal under a low ceiling
{
  const get = world([...floor, ...box(15, 20, 10, 10, 0, 20)]);
  const pos = { x: 14.0, y: 10, z: 10.5 };
  const oldY = pos.y; pos.y += 1.01;
  ok(!L.aabbCollides(get, pos), 'lifted free');
  ok(!L.sweepAxis(get, pos, 'x', 0.6).hit, 'step move free');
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

console.log(`collision.test.cjs: ${n} assertions passed`);
