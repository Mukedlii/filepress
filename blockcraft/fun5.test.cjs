// fun5 (2026-12-28): Mark's phone playtest asks — easier building
// (reach 7, softer common blocks), calmer monsters (aggro radius,
// longer hurt cooldown, spawn distance), bigger world (160x160, v3).
const assert = require('node:assert/strict');
const L = require('./logic.js');

// ---------- 1. reach 7, and targeting actually uses it ----------
{
  assert.equal(L.REACH, 7);
  // flat floor at y=10, a stone block standing at x=20 (face at 20)
  const data = new Uint8Array(L.W * L.D * L.H);
  const get = (x, y, z) => L.inBounds(x, y, z) ? data[L.idx(x, y, z)] : 0;
  for (let x = 0; x < 40; x++) for (let z = 0; z < 40; z++) data[L.idx(x, 10, z)] = 2;
  data[L.idx(20, 12, 20)] = 3;
  const eye = { x: 13.5, y: 12.62, z: 20.5 };           // 6.5 blocks from the face
  const dir = { x: 1, y: 0, z: 0 };
  const hit = L.targetBlockAt(get, eye, eye, dir, false);
  assert.ok(hit && hit.x === 20 && hit.y === 12 && hit.z === 20, 'FP target at 6.5 blocks');
  const cell = L.placementFor(hit, get, { x: eye.x, y: 11, z: eye.z }, 3);
  assert.ok(cell.ok && cell.x === 19 && cell.y === 12, 'placement lands against the far face');
  const eyeFar = { x: 12.4, y: 12.62, z: 20.5 };        // 7.6 blocks: out of reach
  assert.equal(L.targetBlockAt(get, eyeFar, eyeFar, dir, false), null, 'no target beyond reach');
  console.log('PASS fun5 reach 7 targeting + placement');
}

// ---------- 2. softer common blocks: exact hand-hit counts ----------
// game swing math: each impact adds speedMul/hard * swingPeriod, so
// hits = ceil(hard / (speedMul * swingPeriod(speedMul))).
function hitsByHand(id) {
  const hard = L.BLOCKS[id].hard;
  return Math.ceil(hard / (1 * L.swingPeriod(1)));
}
{
  assert.equal(hitsByHand(2), 1, 'Dirt 1 hit by hand');
  assert.equal(hitsByHand(4), 1, 'Sand 1 hit by hand');
  assert.equal(hitsByHand(1), 1, 'Grass 1 hit by hand');
  assert.equal(hitsByHand(19), 1, 'Snow 1 hit by hand');
  assert.equal(hitsByHand(5), 2, 'Log 2 hits by hand');
  assert.equal(hitsByHand(7), 2, 'Planks 2 hits by hand');
  assert.equal(hitsByHand(3), 3, 'Stone 3 hits by hand');
  // mining balance untouched: ores / crafted masonry / crystal keep hardness
  assert.equal(L.BLOCKS[10].hard, 1.8, 'Coal Ore unchanged');
  assert.equal(L.BLOCKS[11].hard, 2.2, 'Iron Ore unchanged');
  assert.equal(L.BLOCKS[12].hard, 2.6, 'Gold Ore unchanged');
  assert.equal(L.BLOCKS[13].hard, 3.2, 'Diamond Ore unchanged');
  assert.equal(L.BLOCKS[9].hard, 1.6, 'Brick unchanged');
  assert.equal(L.BLOCKS[29].hard, 1.8, 'Stone Brick unchanged');
  assert.equal(L.BLOCKS[20].hard, 1.0, 'Crystal unchanged');
  console.log('PASS fun5 softer building blocks, ores untouched');
}

// ---------- 3. calmer monsters: aggro / leash / cooldown / spawn ----------
{
  assert.equal(L.AGGRO_R, 15);
  assert.equal(L.LEASH_R, 20);
  assert.equal(L.HOSTILE_HURT_CD, 1.05); // 0.7 * 1.5
  assert.equal(L.SPAWN_MIN_DIST, 12);
  // sticky band: approach inside 15 starts the hunt, retreat past 20 ends it
  assert.equal(L.chaseDecision(14.9, false), true);
  assert.equal(L.chaseDecision(15, false), true);
  assert.equal(L.chaseDecision(15.1, false), false);
  assert.equal(L.chaseDecision(18, false), false, 'no fresh aggro in the band');
  assert.equal(L.chaseDecision(18, true), true, 'aggro sticks inside the leash');
  assert.equal(L.chaseDecision(20, true), true);
  assert.equal(L.chaseDecision(20.1, true), false, 'leash breaks the hunt');
  assert.equal(L.chaseDecision(60, true), false, 'far away is always calm');
  console.log('PASS fun5 aggro/leash/cooldown/spawn constants');
}

// ---------- 4. bigger world: 160x160 v3, everything placed ----------
{
  assert.equal(L.W, 160); assert.equal(L.D, 160); assert.equal(L.H, 36);
  assert.equal(L.WORLD_VERSION, 3);
  assert.equal(L.defaultState().worldVersion, 3, 'new saves are world v3');
  const w = L.generateWorld(20261220, 'meadow'); // the live seed
  assert.equal(w.data.length, 160 * 160 * 36);
  const get = (x, y, z) => L.inBounds(x, y, z) ? w.data[L.idx(x, y, z)] : 0;
  // spawn pad: sealed, standing surface, centre-ish
  const top = L.surfaceY(w.data, Math.floor(w.spawn.x), Math.floor(w.spawn.z));
  assert.ok(top >= 0 && w.spawn.y === top + 1, 'spawn stands on the sealed pad');
  assert.ok(Math.abs(w.spawn.x - 80) < 45 && Math.abs(w.spawn.z - 80) < 45, 'spawn near centre');
  // landmarks all placed on the bigger map
  assert.ok(w.cave && w.cave.chamber, 'crystal cave placed');
  assert.ok(w.village, 'village placed');
  assert.ok(w.waterfall, 'waterfall placed');
  assert.ok(w.chests.length >= 9, 'chests placed: ' + w.chests.length);
  // 3 shrines, each a real destination (>=36 from spawn)
  assert.equal(w.secrets.length, 3, 'three shrines on the live seed');
  assert.deepEqual(w.secrets.map(s => s.name).sort(), ['Frost Shrine', 'Moss Shrine', 'Sun Shrine']);
  for (const s of w.secrets) {
    const d = Math.hypot(s.x + 0.5 - w.spawn.x, s.z + 0.5 - w.spawn.z);
    assert.ok(d >= 36, s.name + ' is ' + d.toFixed(1) + ' from spawn (>= 36)');
    assert.equal(get(s.x, s.y, s.z), 24, s.name + ' chest sits on its platform');
  }
  // biomes survive the resize: sand (desert SW) + snow (NE / high) present
  let sand = 0, snow = 0;
  for (let z = 0; z < L.D; z++) for (let x = 0; x < L.W; x++) {
    const h = L.surfaceY(w.data, x, z);
    if (h < 0) continue;
    if (get(x, h, z) === 4) sand++;
    if (get(x, h, z) === 19) snow++;
  }
  assert.ok(sand > 200, 'desert surface present: ' + sand);
  assert.ok(snow > 200, 'snow surface present (Frost Shrine biome): ' + snow);
  // bedrock floor everywhere sampled + border wraps the NEW edge
  for (let x = 0; x < L.W; x += 17) for (let z = 0; z < L.D; z += 17)
    assert.equal(get(x, 0, z), 18, 'bedrock at ' + x + ',' + z);
  const bg = L.borderGet(get);
  assert.equal(bg(L.W, 12, 80), 3, 'east edge solid outside');
  assert.equal(bg(80, 12, L.D), 3, 'south edge solid outside');
  assert.equal(bg(159, 12, 159) !== undefined, true);
  console.log('PASS fun5 160x160 world gen (live seed): shrines/cave/village/biomes/border');
}

// ---------- 5. other seeds still generate a playable world ----------
{
  for (const seed of [1, 555, 777, 424242]) {
    const w = L.generateWorld(seed, 'meadow');
    const top = L.surfaceY(w.data, Math.floor(w.spawn.x), Math.floor(w.spawn.z));
    assert.ok(top >= 0 && w.spawn.y === top + 1, 'seed ' + seed + ' spawn stands');
    assert.ok(w.secrets.length >= 2, 'seed ' + seed + ' shrines: ' + w.secrets.length);
  }
  const sky = L.generateWorld(777, 'sky');
  assert.ok(sky.data.length === 160 * 160 * 36, 'sky world at new size');
  console.log('PASS fun5 other seeds + sky generate cleanly');
}

// ---------- 6. MP identity: per-device, never a shared constant ----------
{
  const mkStorage = () => { const m = new Map(); return {
    getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
  const s1 = mkStorage(), s2 = mkStorage();
  const a = L.installId(s1), b = L.installId(s2);
  assert.ok(a && b && a !== b, 'two devices get distinct ids');
  assert.equal(L.installId(s1), a, 'id persists per device');
  assert.ok(/^[A-Za-z0-9]{1,48}$/.test(a), 'id passes the presence from-filter');
  const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const g1 = L.installId(throwing), g2 = L.installId(throwing);
  assert.ok(g1 !== 'guest' && g2 !== 'guest', 'no shared-constant fallback');
  assert.notEqual(g1, g2, 'storage-less clients still get distinct session ids');
  assert.notEqual(L.installId(null), L.installId(null), 'null storage: distinct ids');
  console.log('PASS fun5 installId uniqueness (incl. storage-throwing fallback)');
}

console.log('fun5.test.cjs: all sections passed');
