
/* BlockCraft — pure game logic (world gen, blocks, shop, quests).
   UMD: works in browser (window.BCLogic) and Node tests.
   Original procedural game; no third-party assets. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BCLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---- seeded RNG -------------------------------------------------------
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash2(x, z, seed) {
    let h = (x * 374761393 + z * 668265263 + seed * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function smooth(t) { return t * t * (3 - 2 * t); }
  function valueNoise(x, z, seed) {
    const xi = Math.floor(x), zi = Math.floor(z);
    const xf = x - xi, zf = z - zi;
    const a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed);
    const c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed);
    const u = smooth(xf), v = smooth(zf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, z, seed) {
    return valueNoise(x, z, seed) * 0.55 +
           valueNoise(x * 2.1, z * 2.1, seed + 7) * 0.3 +
           valueNoise(x * 4.3, z * 4.3, seed + 13) * 0.15;
  }

  // ---- blocks -----------------------------------------------------------
  // tile = index into the procedural texture atlas (see index.html)
  const BLOCKS = {
    /* fun5 (2026-12-28, Mark: "az építés kicsit nehezen megy"): the
       common building blocks are ~40% softer — by hand (speed 1, swing
       0.30s) Dirt/Sand now break in 1 hit, Grass/Snow in 1, Log/Planks
       in 2, Stone in 3 (was 2/2/2/3/3/5). Ores, Brick, Stone Brick and
       Crystal keep their hardness: mining balance is unchanged. */
    1:  { name: 'Grass',   tile: 0,  top: 1,  bottom: 2, hard: 0.28, drop: 2 },
    2:  { name: 'Dirt',    tile: 2,  hard: 0.25 },
    3:  { name: 'Stone',   tile: 3,  hard: 0.9 },
    4:  { name: 'Sand',    tile: 4,  hard: 0.25 },
    5:  { name: 'Log',     tile: 5,  top: 6, bottom: 6, hard: 0.55 },
    6:  { name: 'Leaves',  tile: 7,  hard: 0.18 },
    7:  { name: 'Planks',  tile: 8,  hard: 0.5 },
    8:  { name: 'Glass',   tile: 9,  hard: 0.25, transparent: true },
    9:  { name: 'Brick',   tile: 10, hard: 1.6 },
    10: { name: 'Coal Ore',    tile: 11, hard: 1.8, coins: 2 },
    11: { name: 'Iron Ore',    tile: 12, hard: 2.2, coins: 5 },
    12: { name: 'Gold Ore',    tile: 13, hard: 2.6, coins: 12 },
    13: { name: 'Diamond Ore', tile: 14, hard: 3.2, coins: 30 },
    14: { name: 'Glow Block',  tile: 15, hard: 0.6, glow: true },
    15: { name: 'Rainbow Block', tile: 16, hard: 0.6, rainbow: true },
    16: { name: 'Boom Block',  tile: 17, hard: 0.5, boom: true },
    17: { name: 'Water',   tile: 18, hard: Infinity, liquid: true, transparent: true },
    18: { name: 'Bedrock', tile: 19, hard: Infinity },
    19: { name: 'Snow',    tile: 20, hard: 0.22 },
    20: { name: 'Crystal', tile: 21, hard: 1.0, glow: true, coins: 8 },
    21: { name: 'Pink Leaves', tile: 22, hard: 0.18, drop: 6 },
    22: { name: 'Autumn Leaves', tile: 23, hard: 0.18, drop: 6 },
    /* fun7f: flowers are a small PLANT (stem + heads — the boxes the
       icon has drawn since fun7e), not a flower-patterned full cube.
       hit:[] keeps them walk-through like any plant; the mining ray is
       cell-based, so they still break in one tap (hard 0.08). */
    23: { name: 'Flowers', tile: 24, hard: 0.08, passable: true, hit: [], drop: 23,
          boxes: [[0.46, 0, 0.46, 0.54, 0.55, 0.54], [0.28, 0.55, 0.28, 0.52, 0.78, 0.52],
                  [0.55, 0.60, 0.50, 0.74, 0.84, 0.69], [0.40, 0.68, 0.18, 0.60, 0.90, 0.38]] },
    24: { name: 'Treasure Chest', tile: 25, top: 25, hard: 0.7, chest: true },
    /* fun7f: cactus world form = the icon's form (slimmer body + one
       arm) instead of a full cube; the boxes are also its collision. */
    25: { name: 'Cactus', tile: 26, hard: 0.3,
          boxes: [[0.22, 0, 0.22, 0.78, 1, 0.78], [0.02, 0.42, 0.36, 0.22, 0.58, 0.64],
                  [0.02, 0.42, 0.36, 0.22, 0.80, 0.64]] },
    26: { name: 'Sandstone', tile: 27, hard: 0.8 },
    27: { name: 'Lava', tile: 28, hard: Infinity, liquid: true, glow: true, transparent: true },
    /* fun7f: a placed torch is a stick + flame (the icon's boxes), not
       a full cube wearing a torch picture; hit:[] keeps it passable. */
    28: { name: 'Torch', tile: 29, hard: 0.1, passable: true, hit: [], glow: true,
          boxes: [[0.44, 0, 0.44, 0.56, 0.55, 0.56], [0.36, 0.55, 0.36, 0.64, 0.92, 0.64],
                  [0.42, 0.62, 0.42, 0.58, 1, 0.58]] },
    29: { name: 'Stone Brick', tile: 30, hard: 1.8 },
    30: { name: 'Bookshelf', tile: 31, hard: 0.9 },
  };
  // non-block inventory items (crafting / food)
  const ITEMS = {
    101: { name: 'Stick', icon: '🥢' },
    102: { name: 'Apple', icon: '🍎', food: 4 },
    103: { name: 'Bread', icon: '🍞', food: 6 },
    104: { name: 'Slime Gel', icon: '🟢', food: 2 },
  };
  function itemName(id) {
    return (BLOCKS[id] && BLOCKS[id].name) || (ITEMS[id] && ITEMS[id].name) || ('Item ' + id);
  }
  // crafting recipes: needs -> gives (block/item ids), or tool upgrade
  const RECIPES = [
    { id: 'planks', icon: '🟫', name: 'Planks ×4', needs: { 5: 1 }, gives: { 7: 4 } },
    { id: 'sticks', icon: '🥢', name: 'Sticks ×4', needs: { 7: 2 }, gives: { 101: 4 } },
    { id: 'torches', icon: '🔦', name: 'Torches ×4', needs: { 101: 1, 10: 1 }, gives: { 28: 4 } },
    { id: 'bread', icon: '🍞', name: 'Bread', needs: { 23: 3 }, gives: { 103: 1 } },
    { id: 'stonebrick', icon: '🧱', name: 'Stone Bricks ×4', needs: { 3: 4 }, gives: { 29: 4 } },
    { id: 'bookshelf', icon: '📚', name: 'Bookshelf', needs: { 7: 6, 23: 2 }, gives: { 30: 1 } },
    { id: 'glass', icon: '🪟', name: 'Glass ×2', needs: { 4: 2 }, gives: { 8: 2 } },
  ];
  for(const [id,name,icon] of [[105,'Iron bar','⚙️'],[106,'Gold bar','🟨'],[107,'Wheat','🌾'],[108,'Arrow','🏹'],[109,'Wool','🧶']])ITEMS[id]={name,icon};
 ITEMS[110]={name:'Secret Compass',icon:'🧭'};
 const dyes=[['Coral',[1,.29,.26]],['Honey',[1,.68,.12]],['Mint',[.21,1,.6]],['Sky',[.23,.7,1]],['Indigo',[.3,.28,1]],['Orchid',[.85,.32,1]],['Rose',[1,.44,.68]],['Slate',[.28,.36,.44]],['Lime',[.6,1,.2]],['Teal',[.1,.76,.82]],['Copper',[.86,.39,.2]],['Ice',[.7,.92,1]]];
 for(const [i,[name,tint]] of dyes.entries())for(const [j,[kind,tile,base]] of [['mosaic',31,30],['brick',30,29],['panel',20,7],['glass',9,8]].entries()){
  const id=31+i*4+j;
  BLOCKS[id]={name:name+' '+kind,tile,tint,hard:1,transparent:j===3};
  RECIPES.push({id:'decor'+id,name:BLOCKS[id].name+' ×4',icon:['🟥','🟨','🟩','🟦','🟪','🟣','🩷','⬛','🟢','🔹','🟧','⬜'][i],needs:{[base]:4,[ [23,12,6,20,104,21,22,10,25,109,11,19][i] ]:1},gives:{[id]:4}});
 }
 RECIPES.push({id:'wheatbread',name:'Wheat loaf',icon:'🍞',needs:{107:2},gives:{103:1}});
 RECIPES.push({id:'compass',name:'Secret Compass',icon:'🧭',needs:{105:2,20:1},gives:{110:1}});
 /* fun7j (2026-12-30, Mark: "Nézd meg Minecraft itemeket és bővítsd a
    tutorial videóból amik vannak"): the beginner-loop delta. The starter
    set from Mark's tutorial video that the game was missing: a Charcoal
    item (the renewable torch fuel, smelted from logs), Raw Meat (dropped
    by the meaty hunters) + Cooked Meat (the furnace food), and the
    Bucket pair (fill at water, pour to place a water cell). The two
    stations (Crafting Table 152, Furnace 153) are blocks below. */
 ITEMS[154]={name:'Charcoal',icon:'⚫'};
 ITEMS[155]={name:'Raw Meat',icon:'🥩'};
 ITEMS[156]={name:'Cooked Meat',icon:'🍖',food:8};
 ITEMS[157]={name:'Bucket',icon:'🪣'};
 ITEMS[158]={name:'Bucket of Water',icon:'💧'};
  function canCraft(state, recipe) {
    return Object.keys(recipe.needs).every(id => (state.inv[id] || 0) >= recipe.needs[id]);
  }
  function doCraft(state, recipe) {
    if (!canCraft(state, recipe)) return false;
    spendPaid(state, 0, recipe.needs); // fun6: crafting burns Stars-taint first
    for (const id in recipe.needs) state.inv[id] -= recipe.needs[id];
    for (const id in recipe.gives) state.inv[id] = (state.inv[id] || 0) + recipe.gives[id];
    return true;
  }
  /* fun7j: SMELTING — the Furnace (block 153) is the second station.
     Pure state machine on the player state, same shape as crafting:
     a shared fuel tank (state.furnace.fuel, counted in smelts) is
     filled from fuel items at the furnace sheet, and each smelt burns
     1 input + 1 fuel unit. Fuel values follow the reference ratios in
     the game's compressed proportions: a coal-class fuel (Charcoal or
     a Coal Ore block) smelts 4, a raw Log only 1. Smelting is also the
     first real source of Iron/Gold bars — until now they were
     trader-only, which broke the beginner loop the tutorial video
     teaches (mine ore -> smelt bar -> craft iron gear). */
  const FUELS = { 154: 4, 10: 4, 5: 1 };
  const SMELTS = [
    { id: 'glass',       in: 4,   out: 8,   n: 1 },
    { id: 'ironbar',     in: 11,  out: 105, n: 1 },
    { id: 'goldbar',     in: 12,  out: 106, n: 1 },
    { id: 'charcoal',    in: 5,   out: 154, n: 1 },
    { id: 'cookedmeat',  in: 155, out: 156, n: 1 },
  ];
  function ensureFurnace(state) {
    if (!state.furnace || typeof state.furnace !== 'object' || Array.isArray(state.furnace)) state.furnace = { fuel: 0 };
    if (!Number.isFinite(state.furnace.fuel) || state.furnace.fuel < 0) state.furnace.fuel = 0;
    state.furnace.fuel = Math.floor(state.furnace.fuel);
    return state.furnace;
  }
  function addFuel(state, id) {
    const v = FUELS[id];
    if (!v || (state.inv[id] || 0) < 1) return 0;
    spendPaid(state, 0, { [id]: 1 });
    state.inv[id] -= 1;
    ensureFurnace(state).fuel += v;
    return v;
  }
  function canSmelt(state, smelt) {
    return !!smelt && ensureFurnace(state).fuel >= 1 && (state.inv[smelt.in] || 0) >= 1;
  }
  function doSmelt(state, smelt) {
    if (!canSmelt(state, smelt)) return false;
    spendPaid(state, 0, { [smelt.in]: 1 }); // same taint rule as crafting
    state.inv[smelt.in] -= 1;
    ensureFurnace(state).fuel -= 1;
    state.inv[smelt.out] = (state.inv[smelt.out] || 0) + smelt.n;
    return true;
  }
  // XP / levels: level n needs 40*n xp cumulative-ish curve
  function levelForXp(xp) {
    let lvl = 1, need = 40, acc = 0;
    while (xp >= acc + need && lvl < 50) { acc += need; lvl++; need = 40 + (lvl - 1) * 25; }
    return { level: lvl, into: xp - acc, need };
  }
  const PLACEABLE = [2, 3, 4, 5, 7, 8, 9, 14, 15, 16, 19, 20, 28, 29, 30];

  for(let id=31;id<=78;id++)PLACEABLE.push(id);

  /* ---- fun7 (2026-12-28, Mark: "kicsit több építési lehetőséget,
     mint a rendes Minecraftban + seftelés"): shaped building blocks.
     All art is original (existing procedural tiles + tints); only the
     MECHANICS follow the reference pattern. The world stores one byte
     per cell, so every variant is its own block id (the classic
     flattening trick):
       slabs   79-83 bottom / 84-88 top   (mats: planks, stone,
               stone brick, brick, sandstone)
       stairs  111-130 = 111 + mat*4 + dir, dir 0:+x 1:-x 2:+z 3:-z
               (the stair ASCENDS toward dir)
       door    131-134 X-plane, 135-138 Z-plane
               (bottom closed, bottom open, top closed, top open)
       fence   139
       gate    140/141 X-plane closed/open, 142/143 Z-plane
       ladder  144-147 (plane side: -z, +z, -x, +x)
       storage chest 148 · bed foot 149 / head 150 · sign 151
     Ids 79-88 and 111-151 were free (items live at 101-110 and are
     never world cells). */
  const FUN7_MATS = [7, 3, 29, 9, 26];
  const slabId = (mat, top) => 79 + mat + (top ? 5 : 0);
  const slabMatOf = id => (id >= 79 && id <= 88) ? (id - 79) % 5 : -1;
  const stairId = (mat, dir) => 111 + mat * 4 + dir;
  const stairMatOf = id => (id >= 111 && id <= 130) ? Math.floor((id - 111) / 4) : -1;
  const stairDirOf = id => (id >= 111 && id <= 130) ? (id - 111) % 4 : -1;
  const STAIR_UP = { 0: [0.5, 0.5, 0, 1, 1, 1], 1: [0, 0.5, 0, 0.5, 1, 1],
                     2: [0, 0.5, 0.5, 1, 1, 1], 3: [0, 0.5, 0, 1, 1, 0.5] };
  FUN7_MATS.forEach((matId, m) => {
    const tile = BLOCKS[matId].tile, nm = BLOCKS[matId].name;
    BLOCKS[slabId(m, false)] = { name: nm + ' Slab', tile, hard: 0.8, boxes: [[0, 0, 0, 1, 0.5, 1]], drop: slabId(m, false) };
    BLOCKS[slabId(m, true)]  = { name: nm + ' Slab (top)', tile, hard: 0.8, boxes: [[0, 0.5, 0, 1, 1, 1]], drop: slabId(m, false) };
    for (let d = 0; d < 4; d++)
      BLOCKS[stairId(m, d)] = { name: nm + ' Stairs', tile, hard: 0.9,
        boxes: [[0, 0, 0, 1, 0.5, 1], STAIR_UP[d]], drop: stairId(m, 0) };
    RECIPES.push({ id: 'slab' + m, icon: '▃', name: nm + ' Slabs ×6', needs: { [matId]: 3 }, gives: { [slabId(m, false)]: 6 } });
    RECIPES.push({ id: 'stairs' + m, icon: '🪜', name: nm + ' Stairs ×4', needs: { [matId]: 6 }, gives: { [stairId(m, 0)]: 4 } });
  });
  const DOOR_TILE = 8;
  /* fun7r (Mark 2026-12-30 23:19: "az ajtó irreálisan kicsi"): the
     closed panel already spanned the full 1x1 cell per half, but at
     0.12 thick it read as a paper sheet floating mid-doorway, and
     the OPEN panel collapsed to a 0.56-long stub in the corner —
     half a door. Now: 0.19 thick (the reference game's door
     proportion), and the swung panel is FULL length along the hinge
     edge of the same cell. One source (these boxes) drives world,
     ghost, icon and collision, as since fun7f. */
  for (const [base, plane] of [[131, 'x'], [135, 'z']]) {
    const thin = plane === 'x' ? [0, 0, 0.405, 1, 1, 0.595] : [0.405, 0, 0, 0.595, 1, 1];
    const swung = plane === 'x' ? [0, 0, 0, 0.19, 1, 1] : [0, 0, 0, 1, 1, 0.19];
    BLOCKS[base]     = { name: 'Door', tile: DOOR_TILE, hard: 0.6, boxes: [thin], drop: 131, door: { part: 'bottom', plane, open: false } };
    BLOCKS[base + 1] = { name: 'Door (open)', tile: DOOR_TILE, hard: 0.6, boxes: [swung], hit: [], passable: true, drop: 131, door: { part: 'bottom', plane, open: true } };
    BLOCKS[base + 2] = { name: 'Door', tile: DOOR_TILE, hard: 0.6, boxes: [thin], drop: 131, door: { part: 'top', plane, open: false } };
    BLOCKS[base + 3] = { name: 'Door (open)', tile: DOOR_TILE, hard: 0.6, boxes: [swung], hit: [], passable: true, drop: 131, door: { part: 'top', plane, open: true } };
  }
  function doorInfo(id) { const d = BLOCKS[id]; return d && d.door ? { id, ...d.door } : null; }
  function doorBase(id) { const i = doorInfo(id); if (!i) return null; return (i.plane === 'x' ? 131 : 135) + (i.part === 'top' ? 2 : 0); }
  function doorToggleId(id) { const i = doorInfo(id); if (!i) return null; return doorBase(id) + (i.open ? 0 : 1); }
  BLOCKS[139] = { name: 'Fence', tile: 8, hard: 0.6, drop: 139,
    boxes: [[0.375, 0, 0.375, 0.625, 1, 0.625], [0, 0.35, 0.44, 1, 0.45, 0.56], [0, 0.72, 0.44, 1, 0.82, 0.56],
            [0.44, 0.35, 0, 0.56, 0.45, 1], [0.44, 0.72, 0, 0.56, 0.82, 1]],
    hit: [[0.375, 0, 0.375, 0.625, 1.5, 0.625]] }; // fence post collides 1.5 high: no jumping over
  for (const [base, plane] of [[140, 'x'], [142, 'z']]) {
    const thin = plane === 'x' ? [0, 0.05, 0.405, 1, 0.95, 0.595] : [0.405, 0.05, 0, 0.595, 0.95, 1];
    const swung = plane === 'x' ? [0, 0.05, 0, 0.19, 0.95, 1] : [0, 0.05, 0, 1, 0.95, 0.19];
    BLOCKS[base]     = { name: 'Fence Gate', tile: 8, hard: 0.6, boxes: [thin], drop: 140, gate: { plane, open: false } };
    BLOCKS[base + 1] = { name: 'Fence Gate (open)', tile: 8, hard: 0.6, boxes: [swung], hit: [], passable: true, drop: 140, gate: { plane, open: true } };
  }
  function gateInfo(id) { const d = BLOCKS[id]; return d && d.gate ? { id, ...d.gate } : null; }
  function gateToggleId(id) { const i = gateInfo(id); if (!i) return null; return id + (i.open ? -1 : 1); }
  /* fun7f: the ladder's form is rails + rungs (two rails, four rungs
     against the wall) in every orientation — the icon has promised
     rails + rungs since fun7e, but the placed ladder rendered as one
     solid wood panel. Same boxes now drive world, hand and pickup. */
  const LADDER_RUNGS = [0.16, 0.40, 0.64, 0.86];
  const LADDER_BOXES = [
    [[0.08, 0, 0, 0.22, 1, 0.12], [0.78, 0, 0, 0.92, 1, 0.12],
     ...LADDER_RUNGS.map(y => [0.08, y, 0, 0.92, y + 0.09, 0.12])],          // side -z
    [[0.08, 0, 0.88, 0.22, 1, 1], [0.78, 0, 0.88, 0.92, 1, 1],
     ...LADDER_RUNGS.map(y => [0.08, y, 0.88, 0.92, y + 0.09, 1])],          // side +z
    [[0, 0, 0.08, 0.12, 1, 0.22], [0, 0, 0.78, 0.12, 1, 0.92],
     ...LADDER_RUNGS.map(y => [0, y, 0.08, 0.12, y + 0.09, 0.92])],          // side -x
    [[0.88, 0, 0.08, 1, 1, 0.22], [0.88, 0, 0.78, 1, 1, 0.92],
     ...LADDER_RUNGS.map(y => [0.88, y, 0.08, 1, y + 0.09, 0.92])],          // side +x
  ];
  for (let s = 0; s < 4; s++)
    BLOCKS[144 + s] = { name: 'Ladder', tile: 5, hard: 0.3, boxes: LADDER_BOXES[s], hit: [], passable: true, drop: 144, ladder: s };
  const isLadderId = id => id >= 144 && id <= 147;
  function onLadder(get, pos) {
    // feet cell or waist cell holds a ladder -> the body can climb
    for (const dy of [0.1, 0.9]) {
      const id = get(Math.floor(pos.x), Math.floor(pos.y + dy), Math.floor(pos.z));
      if (isLadderId(id)) return true;
    }
    return false;
  }
  BLOCKS[148] = { name: 'Storage Chest', tile: 25, tint: [0.78, 0.62, 0.98], hard: 0.7, drop: 148, storage: true };
  BLOCKS[149] = { name: 'Bed', tile: 20, tint: [0.85, 0.3, 0.34], hard: 0.4, boxes: [[0, 0, 0, 1, 0.38, 1]], drop: 149, bed: 'foot' };
  BLOCKS[150] = { name: 'Bed (pillow)', tile: 20, tint: [0.96, 0.93, 0.88], hard: 0.4,
    boxes: [[0, 0, 0, 1, 0.38, 1], [0.06, 0.38, 0.06, 0.94, 0.52, 0.94]], drop: 149, bed: 'head' };
  BLOCKS[151] = { name: 'Sign', tile: 8, hard: 0.4, passable: true, hit: [], drop: 151, sign: true,
    boxes: [[0.44, 0, 0.44, 0.56, 0.58, 0.56], [0.04, 0.55, 0.44, 0.96, 0.97, 0.56]] };
  /* fun7j: the two beginner stations. Both follow the game's tinted-tile
     pattern (Storage Chest = chest tile + tint, Bed = snow tile + tint):
     the Crafting Table is the planks tile warmed up, the Furnace the
     stone-brick tile darkened; itemIcon adds the detail layer (grid on
     the table, firebox mouth on the furnace) so neither reads as its
     base material. USE opens their sheets (game.js fun7TargetAction). */
  BLOCKS[152] = { name: 'Crafting Table', tile: 8, tint: [1.06, 0.88, 0.62], hard: 0.6, drop: 152, craftStation: true };
  BLOCKS[153] = { name: 'Furnace', tile: 30, tint: [0.52, 0.52, 0.58], hard: 1.8, drop: 153, furnace: true };
  RECIPES.push(
    { id: 'door', icon: '🚪', name: 'Door ×2', needs: { 7: 6 }, gives: { 131: 2 } },
    { id: 'fence', icon: '🪵', name: 'Fence ×3', needs: { 7: 4, 101: 2 }, gives: { 139: 3 } },
    { id: 'gate', icon: '🚧', name: 'Fence Gate', needs: { 101: 2, 7: 4 }, gives: { 140: 1 } },
    { id: 'ladder', icon: '🪜', name: 'Ladders ×3', needs: { 101: 7 }, gives: { 144: 3 } },
    { id: 'storagechest', icon: '🧰', name: 'Storage Chest', needs: { 7: 8 }, gives: { 148: 1 } },
    { id: 'bed', icon: '🛏️', name: 'Bed', needs: { 109: 3, 7: 3 }, gives: { 149: 1 } },
    { id: 'sign', icon: '🪧', name: 'Signs ×3', needs: { 7: 6, 101: 1 }, gives: { 151: 3 } },
  );
  /* fun7j recipes: the two stations + the bucket, at the game's own
     material ratios (Storage Chest is 8 planks; the Furnace is 8 stone,
     the classic ring; the Bucket is 3 iron bars, the classic U). The
     charcoal torch variant sits next to the coal one — same output,
     renewable fuel. */
  RECIPES.push(
    { id: 'craftingtable', icon: '🔨', name: 'Crafting Table', needs: { 7: 4 }, gives: { 152: 1 } },
    { id: 'furnace', icon: '🔥', name: 'Furnace', needs: { 3: 8 }, gives: { 153: 1 } },
    { id: 'bucket', icon: '🪣', name: 'Bucket', needs: { 105: 3 }, gives: { 157: 1 } },
    { id: 'torches2', icon: '🔦', name: 'Torches ×4 (charcoal)', needs: { 101: 1, 154: 1 }, gives: { 28: 4 } },
  );
  for (let id = 79; id <= 88; id++) PLACEABLE.push(id);
  for (let id = 111; id <= 151; id++) PLACEABLE.push(id);
  PLACEABLE.push(152, 153);

  /* ---- fun7: chest / sign metadata (pure; shared by client, tests
     and mirrored by api/world.js validation) ----------------------- */
  function cleanChestInv(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
    const out = {};
    for (const k of Object.keys(obj).slice(0, 64)) {
      const id = Number(k), n = Math.floor(Number(obj[k]));
      if (!Number.isSafeInteger(id) || !(BLOCKS[id] || ITEMS[id])) continue;
      if (!(n >= 1) || n > 9999) continue;
      out[id] = n;
      if (Object.keys(out).length >= 27) break;
    }
    return out;
  }
  function cleanSignText(v) {
    // same character rules as cleanName, but signs get the full ~24
    // characters (cleanName itself caps player names at 16)
    return typeof v === 'string'
      ? [...v.normalize('NFKC').replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ +/g, ' ').trim()].slice(0, 24).join('')
      : '';
  }
  /* fun7r: install ids (mpMyId) are 'g' + base36 — the only shape a
     chest owner / robber field may take through the meta cleaner
     (the server runs this same cleaner in api/world.js). */
  function cleanInstallId(v) {
    return typeof v === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(v) ? v : null;
  }
  function cleanMeta(meta) {
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null;
    if (meta.t === 'chest') {
      /* fun7r: a chest meta may carry its owner (the install id that
         placed / first claimed it) and the last robbery stamp. Both
         are optional — a chest without `own` is a legacy/unclaimed
         chest and behaves exactly as the fun7 shared chest did. */
      const out = { t: 'chest', inv: cleanChestInv(meta.inv) };
      const own = cleanInstallId(meta.own); if (own) out.own = own;
      if (Number.isFinite(meta.robAt) && meta.robAt > 0) {
        out.robAt = Math.floor(meta.robAt);
        const rb = cleanInstallId(meta.robBy); if (rb) out.robBy = rb;
      }
      return out;
    }
    if (meta.t === 'sign') { const text = cleanSignText(meta.text); return text ? { t: 'sign', text } : null; }
    return null;
  }
  function metaBeats(cur, ts) { // cur = stored ts (or undefined); entry wins on newer ts
    return cur === undefined || ts > cur;
  }
  /* Move n of id between the player bag and a chest inventory.
     dir 'in' = bag -> chest, 'out' = chest -> bag. Pure + total:
     returns the moved count (0 = nothing moved, nothing changed). */
  function chestTransfer(bag, chest, id, n, dir) {
    if (!(BLOCKS[id] || ITEMS[id])) return 0;
    const from = dir === 'in' ? bag : chest, to = dir === 'in' ? chest : bag;
    const move = Math.max(0, Math.min(Math.floor(n) || 0, from[id] || 0));
    if (!move) return 0;
    from[id] -= move; if (from[id] <= 0) delete from[id];
    to[id] = (to[id] || 0) + move;
    return move;
  }

  /* ---- fun7r: chest ownership + level-scaled robbery ---------------
     Mark (2026-12-30 23:19) left the mechanics to us, Minecraft in
     spirit: a placed chest BELONGS to the player who placed it (the
     meta carries `own`, stamped at placement; a legacy chest with no
     owner is claimed by the first player who opens it). The owner
     takes and stores without limits and is the only one who can
     MINE the chest (its contents spill to him as pickups, as since
     fun7). Anyone else may OPEN another player's chest and rob it —
     but one robbery takes at most the robber's LEVEL x 5 items
     (counted in items, across stacks: Lv1 = 5, Lv10 = 50, Lv34 =
     170), and the first take starts a 4-hour cooldown ON THE CHEST
     (robAt in the meta, carried by the same server meta store as
     the contents, so it is real between two players): during the
     cooldown other players can look but not take. NPCs never rob —
     this is player-vs-player only. The rules live here, in logic,
     so the sheet, the mining gate and the tests all read one
     source; the meta itself travels through the existing
     server-side store (api/world.js validates it with cleanMeta). */
  const CHEST_ROB_PER_LEVEL = 5;
  const CHEST_ROB_COOLDOWN_MS = 4 * 3600 * 1000; // 4 hours
  function chestRobLimit(level) {
    const lv = Math.max(1, Math.floor(Number(level)) || 1);
    return lv * CHEST_ROB_PER_LEVEL;
  }
  function chestAccess(meta, myId, level, now) {
    const m = meta && meta.t === 'chest' ? meta : null;
    const own = m ? cleanInstallId(m.own) : null;
    const owner = !!own && !!myId && own === myId;
    const robAt = m && Number.isFinite(m.robAt) ? m.robAt : 0;
    const cooldownLeft = !robAt ? 0 : Math.max(0, robAt + CHEST_ROB_COOLDOWN_MS - (Number(now) || 0));
    return {
      owner,
      unclaimed: !own,
      protectedChest: !!own && !owner,           // someone else's chest: unmineable, robbable within the rules
      canRob: !!own && !owner && cooldownLeft <= 0,
      robLimit: chestRobLimit(level),
      cooldownLeft,
      robBy: m ? cleanInstallId(m.robBy) : null,
    };
  }
  /* The take for one rob click: never more than the stack, never
     more than the robber's remaining share in this robbery. */
  function chestRobTake(access, sessionTaken, stackCount) {
    if (!access || !access.canRob) return 0;
    const left = access.robLimit - Math.max(0, Math.floor(sessionTaken) || 0);
    return Math.max(0, Math.min(left, Math.floor(stackCount) || 0));
  }
  /* Nearest chest owned by myId among meta entries [{x,y,z,meta}]:
     the marker's target. Other players' chests are never returned. */
  function nearestOwnChest(entries, myId, pos) {
    let best = null;
    for (const e of entries || []) {
      if (!e || !e.meta || e.meta.t !== 'chest' || !myId || e.meta.own !== myId) continue;
      const dx = e.x + 0.5 - pos.x, dz = e.z + 0.5 - pos.z;
      const d = Math.hypot(dx, dz);
      if (!best || d < best.dist) best = { x: e.x, y: e.y, z: e.z, dx, dz, dist: d };
    }
    return best;
  }

  /* ---- fun7: villager traders (simplified reference pattern) ------
     3 labelled NPC traders in the village, 3 levels each: the level
     rises with the number of completed trades with that role (L2 at
     4, L3 at 10), every offer has a per-day stock that refills on
     the game's daily reset (same day key as expeditions). Prices sit
     in the existing coin economy (quest rewards are 10-300). */
  const TRADERS = [
    { role: 'farmer', name: 'Piroska', title: 'Farmer', skin: 'farmer', offers: [
      { lvl: 1, give: { items: { 107: 4 } }, get: { coins: 12 }, stock: 6 },
      { lvl: 1, give: { coins: 20 }, get: { items: { 103: 2 } }, stock: 5 },
      { lvl: 2, give: { items: { 109: 3 } }, get: { coins: 26 }, stock: 5 },
      { lvl: 2, give: { coins: 45 }, get: { items: { 102: 5 } }, stock: 4 },
      { lvl: 3, give: { coins: 90 }, get: { items: { 20: 4 } }, stock: 3 },
    ] },
    { role: 'smith', name: 'Bruno', title: 'Blacksmith', skin: 'miner', offers: [
      { lvl: 1, give: { items: { 10: 5 } }, get: { coins: 15 }, stock: 6 },
      { lvl: 1, give: { coins: 30 }, get: { items: { 105: 1 } }, stock: 5 },
      { lvl: 2, give: { items: { 105: 2 } }, get: { coins: 55 }, stock: 4 },
      { lvl: 2, give: { coins: 120 }, get: { items: { 108: 12 } }, stock: 3 },
      { lvl: 3, give: { items: { 106: 1 } }, get: { coins: 95 }, stock: 3 },
      { lvl: 3, give: { coins: 260 }, get: { items: { 13: 1 } }, stock: 2 },
    ] },
    { role: 'builder', name: 'Tilda', title: 'Builder', skin: 'builder', offers: [
      { lvl: 1, give: { items: { 5: 6 } }, get: { coins: 14 }, stock: 6 },
      { lvl: 1, give: { coins: 36 }, get: { items: { 79: 6 } }, stock: 4 },
      { lvl: 2, give: { coins: 55 }, get: { items: { 111: 4 } }, stock: 4 },
      { lvl: 2, give: { items: { 7: 16 } }, get: { coins: 30 }, stock: 5 },
      { lvl: 3, give: { coins: 80 }, get: { items: { 131: 1 } }, stock: 3 },
      { lvl: 3, give: { coins: 110 }, get: { items: { 148: 1 } }, stock: 2 },
    ] },
  ];
  function traderDef(role) { return TRADERS.find(t => t.role === role) || null; }
  function traderLevel(trades) { return trades >= 10 ? 3 : trades >= 4 ? 2 : 1; }
  function ensureTrader(s, role, date = new Date()) {
    if (!s.traders || typeof s.traders !== 'object') s.traders = {};
    const day = dayKey(date);
    let t = s.traders[role];
    if (!t || typeof t !== 'object') t = s.traders[role] = { trades: 0, day, stock: {} };
    if (t.day !== day) { t.day = day; t.stock = {}; }  // daily restock
    if (!t.stock || typeof t.stock !== 'object') t.stock = {};
    return t;
  }
  function traderOffers(s, role, date = new Date()) {
    const def = traderDef(role); if (!def) return [];
    const t = ensureTrader(s, role, date), lvl = traderLevel(t.trades || 0);
    return def.offers.map((o, i) => ({ ...o, idx: i, locked: o.lvl > lvl,
      left: Math.max(0, o.stock - (t.stock[i] || 0)) })).filter(o => !o.locked);
  }
  function doTrade(s, role, idx, date = new Date()) {
    const def = traderDef(role); if (!def) return false;
    const o = def.offers[idx]; if (!o) return false;
    const t = ensureTrader(s, role, date);
    if (o.lvl > traderLevel(t.trades || 0)) return false;
    if ((t.stock[idx] || 0) >= o.stock) return false;
    if (o.give.coins && (s.coins || 0) < o.give.coins) return false;
    if (o.give.items) for (const id in o.give.items) if ((s.inv[id] || 0) < o.give.items[id]) return false;
    if (o.give.coins) { spendPaid(s, o.give.coins); s.coins -= o.give.coins; }
    if (o.give.items) { spendPaid(s, 0, o.give.items); for (const id in o.give.items) s.inv[id] -= o.give.items[id]; }
    if (o.get.coins) s.coins += o.get.coins;
    if (o.get.items) for (const id in o.get.items) s.inv[id] = (s.inv[id] || 0) + o.get.items[id];
    t.stock[idx] = (t.stock[idx] || 0) + 1;
    t.trades = (t.trades || 0) + 1;
    return true;
  }
  /* fun7 placement/drop helpers: deterministic and unit-tested.
     Stairs ascend toward the player's dominant horizontal look
     direction. A slab uses the struck face: top face = bottom slab,
     underside = top slab, side face = the half actually struck. */
  function slabTopForHit(hit) {
    if (!hit) return false;
    if (hit.ny > 0) return false;
    if (hit.ny < 0) return true;
    return Number.isFinite(hit.py) ? (hit.py - hit.y) > 0.5 : false;
  }
  function stairDirFor(fx, fz) {
    return Math.abs(fx) >= Math.abs(fz) ? (fx >= 0 ? 0 : 1) : (fz >= 0 ? 2 : 3);
  }
  function doorBaseForFacing(fx, fz) {
    // Facing along X means the leaf spans Z, and vice versa.
    return Math.abs(fx) >= Math.abs(fz) ? 135 : 131;
  }
  function gateBaseForHit(hit, fx, fz) {
    if (hit && hit.nx) return 142;
    if (hit && hit.nz) return 140;
    return doorBaseForFacing(fx, fz) === 135 ? 142 : 140;
  }
  function ladderIdForHit(hit, fx, fz) {
    // The ladder hugs the struck wall: it sits on the side of the new
    // cell nearest the block that was hit.
    if (hit && hit.nx > 0) return 146;
    if (hit && hit.nx < 0) return 147;
    if (hit && hit.nz > 0) return 144;
    if (hit && hit.nz < 0) return 145;
    return 144 + stairDirFor(fx, fz);
  }
  function bedHeadDelta(fx, fz) {
    return Math.abs(fx) >= Math.abs(fz)
      ? { x: fx >= 0 ? 1 : -1, z: 0 }
      : { x: 0, z: fz >= 0 ? 1 : -1 };
  }
  function dropOne(state, id) {
    if (!(BLOCKS[id] || ITEMS[id]) || !(state.inv && state.inv[id] > 0)) return false;
    spendPaid(state, 0, { [id]: 1 }); // a gifted paid item leaves the paid ledger with it
    state.inv[id]--;
    if (!state.inv[id]) delete state.inv[id];
    return true;
  }
  /* fun7c-C (Mark 2026-12-28 23:53: "DROP-ra megyek, eldobja, levonja,
     utána újra visszaadja: −1, egyből +1"): a freshly dropped pickup
     must NOT be magnet-collected by its own dropper at once (the
     Minecraft pickup-delay rule). The drop rests until DROP_REST_S
     seconds passed OR the dropper walked DROP_REST_DIST blocks away;
     anyone else may collect it immediately. Pure + unit-tested; the
     game loop gates its magnet/collect step on this. */
  const DROP_REST_S = 3, DROP_REST_DIST = 2.5;
  function pickupResting(elapsed, dist) {
    return elapsed < DROP_REST_S && dist < DROP_REST_DIST;
  }
  /* fun7c-E (Mark 2026-12-28 23:55): every craftable thing gets its own
     true-to-scale FORM — the same descriptor drives the hand viewmodel
     and the ground pickup, so a stick is a thin rod, a torch small, a
     slab half-height, a ladder/door large, in hand AND on the ground.
     Boxes are unit-space [x0,y0,z0,x1,y1,z1] (optional 7th = colour);
     block forms derive from the block def itself (its collision boxes
     ARE its proportions, full cube by default), item forms are explicit
     per item below — no silent generic fallback for any recipe output:
     itemForm() returns null for unknown ids and the coverage test
     asserts every recipe `gives` id resolves to a real form. */
  const ITEM_FORMS = {
    101: { boxes: [[0.45, 0, 0.45, 0.55, 1, 0.55, 0xa9743f]] },                                  // Stick: thin long rod
    102: { boxes: [[0.28, 0, 0.28, 0.72, 0.42, 0.72, 0xd42a2a], [0.46, 0.42, 0.46, 0.54, 0.54, 0.54, 0x6b4a2a]] }, // Apple + stem
    103: { boxes: [[0.14, 0, 0.24, 0.86, 0.30, 0.76, 0xd9a45b], [0.20, 0.30, 0.30, 0.80, 0.38, 0.70, 0xe8bc76]] }, // Bread loaf
    104: { boxes: [[0.26, 0, 0.26, 0.74, 0.34, 0.74, 0x69c24a], [0.36, 0.34, 0.36, 0.64, 0.46, 0.64, 0x8fd96a]] }, // Slime Gel blob
    105: { boxes: [[0.16, 0, 0.32, 0.84, 0.20, 0.68, 0xd8d8d8]] },                              // Iron bar: flat ingot
    106: { boxes: [[0.16, 0, 0.32, 0.84, 0.20, 0.68, 0xffd93b]] },                              // Gold bar
    107: { boxes: [[0.30, 0, 0.44, 0.40, 0.95, 0.54, 0xd9b23a], [0.46, 0, 0.30, 0.56, 0.95, 0.40, 0xe3c04a],
                  [0.44, 0, 0.46, 0.54, 0.95, 0.56, 0xd9b23a], [0.38, 0.30, 0.38, 0.62, 0.42, 0.62, 0xb08934]] }, // Wheat sheaf
    108: { boxes: [[0.47, 0, 0.47, 0.53, 0.92, 0.53, 0xb08954], [0.40, 0.92, 0.40, 0.60, 1, 0.60, 0xd8d8d8],
                  [0.40, 0, 0.40, 0.60, 0.10, 0.60, 0xf2f2f2]] },                             // Arrow: shaft, head, fletching
    109: { boxes: [[0.10, 0, 0.10, 0.90, 0.72, 0.90, 0xf2ede2]] },                              // Wool: soft bale
    110: { boxes: [[0.18, 0, 0.18, 0.82, 0.14, 0.82, 0xb08a4e], [0.46, 0.14, 0.46, 0.54, 0.30, 0.54, 0xc62828]] }, // Secret Compass: flat case + needle
    /* fun7j: the beginner-delta items get their own true-to-scale forms
       like every other item — charcoal lumps, a meat cut on the bone,
       the trapezoid bucket (narrower foot, wide rim, handle arc). */
    154: { boxes: [[0.16, 0, 0.22, 0.52, 0.30, 0.62, 0x232323], [0.46, 0, 0.34, 0.82, 0.26, 0.72, 0x2e2e2e],
                  [0.30, 0.24, 0.28, 0.62, 0.46, 0.60, 0x1b1b1b]] },              // Charcoal: three dark lumps
    155: { boxes: [[0.14, 0.06, 0.24, 0.78, 0.36, 0.76, 0xb03030], [0.78, 0.14, 0.44, 1, 0.28, 0.56, 0xf2ede2]] }, // Raw Meat: red cut + bone
    156: { boxes: [[0.14, 0.06, 0.24, 0.78, 0.36, 0.76, 0x8a4b21], [0.78, 0.14, 0.44, 1, 0.28, 0.56, 0xf2ede2]] }, // Cooked Meat: browned cut + bone
    157: { boxes: [[0.24, 0, 0.24, 0.76, 0.14, 0.76, 0x9a9a9a], [0.16, 0.14, 0.16, 0.84, 0.58, 0.84, 0xbdbdbd],
                  [0.20, 0.58, 0.20, 0.80, 0.66, 0.80, 0x8f8f8f], [0.44, 0.66, 0.44, 0.56, 0.92, 0.56, 0x9a9a9a]] }, // Bucket: foot, body, rim, handle
    158: { boxes: [[0.24, 0, 0.24, 0.76, 0.14, 0.76, 0x9a9a9a], [0.16, 0.14, 0.16, 0.84, 0.58, 0.84, 0xbdbdbd],
                  [0.20, 0.50, 0.20, 0.80, 0.60, 0.80, 0x2196f3], [0.44, 0.66, 0.44, 0.56, 0.92, 0.56, 0x9a9a9a]] }, // Bucket of Water: + blue water top
  };
  function itemForm(id) {
    if (ITEMS[id]) {
      const f = ITEM_FORMS[id];
      return f ? { boxes: f.boxes, tile: null } : null;
    }
    const b = BLOCKS[id];
    if (!b) return null;
    return { boxes: b.boxes || [[0, 0, 0, 1, 1, 1]], tile: b.tile, tint: b.tint || null };
  }
  /* fun7e (2026-12-29, Mark 00:21, with screenshots): ONE icon source.
     The craft list showed stock emoji from the recipe defs (every
     stair recipe carried the ladder emoji, every slab the same white
     bar, fence = log emoji, gate = road-barrier, chest = toolbox),
     while the bag drew the raw material tile (Door/Fence/Gate/Sign
     all looked like the same planks cube, stairs like plain material
     cubes) — two surfaces, two wrong pictures, neither the item's
     shape. itemIcon(id) is the single descriptor every surface now
     renders (via BCIcons in itemicons.js): the item's OWN form boxes
     (from itemForm above, so the icon matches the hand viewmodel and
     the ground pickup) filled with its OWN tile + tint or its own
     colours, plus a small detail layer for the shapes a box layout
     alone cannot say: door handle + grooves, gate rails + diagonal
     brace, chest lid line + gold latch, sign text lines, a pillow on
     the bed. fun7f: the geometry is ALWAYS the form's — the torch,
     flowers, cactus and ladder used to carry hand-copied icon boxes
     while the world rendered something else (flower icon in the bag,
     flower-patterned cube placed); their block defs now carry the
     real plant/stick/rails boxes, and the icon merely re-colours the
     torch/flower boxes flat. Pure data (JSON-able, deterministic) so
     tests can prove coverage + uniqueness; returns null only for
     unknown ids. */
  const hex6 = n => '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);
  function iconBox(b, tile, tint) {
    return { b: [b[0], b[1], b[2], b[3], b[4], b[5]],
             tile: tile == null ? null : tile,
             tint: tint ? [tint[0], tint[1], tint[2]] : null,
             color: b[6] != null ? hex6(b[6]) : null };
  }
  function itemIcon(id) {
    const form = itemForm(id);
    if (!form) return null;
    let boxes = form.boxes.map(b => iconBox(b, form.tile, form.tint));
    const marks = [];
    const M = (axis, at, rect, color, alpha) => marks.push({ axis, at, rect, color, alpha: alpha == null ? 1 : alpha });
    const MP = (axis, at, poly, color, alpha) => marks.push({ axis, at, poly, color, alpha: alpha == null ? 1 : alpha });
    if (ITEMS[id]) {
      // hand items: the explicit ITEM_FORMS boxes carry their colours
    } else if (id === 28 || id === 23) {
      /* fun7f: geometry comes from the FORM (single source — the very
         boxes the world renders and the hand holds); the icon only
         re-colours them, because a thin stem/flame reads better in
         flat colour than in the block's stretched tile. Torch: stick,
         flame, core. Flowers: stem, then the three heads. */
      const cols = id === 28 ? [0x8a5a33, 0xff9800, 0xffd54f]
                             : [0x3d7a2a, 0xff5252, 0xffd740, 0xe040fb];
      boxes = form.boxes.map((b, i) => iconBox([...b.slice(0, 6), cols[i % cols.length]], null, null));
    } else {
      const di = doorInfo(id), gi = gateInfo(id);
      if (di) { // broad face: plane 'x' doors are thin in z (face = z), plane 'z' thin in x
        const front = di.plane === 'x' ? 'z' : 'x';
        M(front, 0.595, [0.76, 0.44, 0.87, 0.55], '#4a2f14');          // handle (fun7r: on the 0.19 panel face)
        M(front, 0.595, [0.08, 0.50, 0.92, 0.535], '#000000', 0.28);  // mid groove
        M(front, 0.595, [0.08, 0.90, 0.92, 0.925], '#000000', 0.18);  // top groove
      } else if (gi) {
        const front = gi.plane === 'x' ? 'z' : 'x';
        M(front, 0.595, [0.03, 0.78, 0.97, 0.90], '#5d3f1e', 0.85);   // rails (fun7r: 0.19 panel face)
        M(front, 0.595, [0.03, 0.10, 0.97, 0.22], '#5d3f1e', 0.85);
        MP(front, 0.595, [[0.05, 0.22], [0.17, 0.22], [0.95, 0.78], [0.95, 0.66]], '#000000', 0.30); // diagonal brace
      } else if (id === 24 || id === 148) { // chests: lid line + gold latch
        M('z', 1, [0.02, 0.60, 0.98, 0.67], '#2e1c05', 0.6);
        M('z', 1, [0.43, 0.47, 0.57, 0.67], '#ffd740');
        M('x', 1, [0.02, 0.60, 0.98, 0.67], '#2e1c05', 0.6);
      } else if (id === 149) { // Bed: cream pillow on the tinted base
        boxes.push(iconBox([0.06, 0.38, 0.10, 0.42, 0.52, 0.90, 0xf7f2e6], null, null));
      } else if (id === 151) { // Sign: two text lines on the board face
        M('z', 0.56, [0.14, 0.78, 0.86, 0.85], '#4a2f14', 0.85);
        M('z', 0.56, [0.14, 0.62, 0.68, 0.69], '#4a2f14', 0.85);
      } else if (id === 152) { // fun7j Crafting Table: the 3x3 grid on both broad faces (marks only render on z/x faces)
        for (const ax of ['z', 'x']) {
          M(ax, 1, [0.35, 0.06, 0.40, 0.94], '#4a2f14', 0.55);
          M(ax, 1, [0.63, 0.06, 0.68, 0.94], '#4a2f14', 0.55);
          M(ax, 1, [0.06, 0.35, 0.94, 0.40], '#4a2f14', 0.55);
          M(ax, 1, [0.06, 0.63, 0.94, 0.68], '#4a2f14', 0.55);
        }
      } else if (id === 153) { // fun7j Furnace: dark firebox mouth + ember glow on both broad faces
        for (const ax of ['z', 'x']) {
          M(ax, 1, [0.24, 0.14, 0.76, 0.58], '#14100c', 0.92);
          M(ax, 1, [0.33, 0.20, 0.67, 0.42], '#ff7b24', 0.95);
          M(ax, 1, [0.42, 0.24, 0.58, 0.36], '#ffd54f', 0.95);
        }
      }
      if (stairMatOf(id) >= 0) {
        /* fun7f: a bold step profile on the face that shows the
           staircase — at hotbar size the five stairs read as five
           plain material cubes (Mark's 2026-12-29 00:43 photo); the
           dark step edge + riser make the shape unmistakable. */
        const dir = stairDirOf(id);
        const face = dir <= 1 ? 'z' : 'x';
        M(face, 1, (dir === 0 || dir === 2) ? [0, 0.487, 0.5, 0.537] : [0.5, 0.487, 1, 0.537], '#000000', 0.42);
        M(face, 1, [0.482, 0.5, 0.518, 1], '#000000', 0.42);
      }
    }
    const blk = BLOCKS[id];
    return { boxes, marks, alpha: blk && blk.transparent ? 0.55 : 1 };
  }
  /* fun7c-A (Mark 2026-12-28 23:44/23:50: crafted bread+torch present,
     the new fun7 items gone after a reload): the render code is proven
     correct (fun7c render-path test), so the loss sits in persistence —
     saveNow() only mirrors the main save to Telegram CloudStorage while
     it is < 4000 chars; once a growing save passes that, the cloud copy
     silently goes stale, and if the local copy is ever unavailable the
     load path adopts that stale cloud state wholesale, rolling back
     everything crafted since (old items survive, new ones vanish —
     exactly the reported pattern). Fix: a compact inventory snapshot
     (inv + coins + tool + xp, ~1 KB) that ALWAYS fits the cloud limit,
     merged back by saveAt whenever the loaded main state is older. */
  function invSnapshot(state) {
    /* fun7p: the snapshot also carries tool OWNERSHIP + DURABILITY
       (picks map, gear durability, shield flag) — a stale main save
       must never roll back a crafted pickaxe or resurrect a broken
       one. The maps hold only owned items, so they stay tiny. */
    const c = state.camp && typeof state.camp === 'object' ? state.camp : {};
    return { saveAt: state.saveAt || 0, inv: { ...(state.inv || {}) },
             coins: state.coins || 0, tool: state.tool, xp: state.xp || 0,
             picks: { ...(state.picks || {}) },
             gdur: { ...(c.gdur || {}) }, shield: !!c.shield };
  }
  function applyInvSnapshot(state, snap) {
    if (!snap || typeof snap !== 'object' || !snap.inv || typeof snap.inv !== 'object') return false;
    if ((snap.saveAt || 0) <= (state.saveAt || 0)) return false;
    state.inv = { ...snap.inv };
    if (Number.isFinite(snap.coins)) state.coins = snap.coins;
    if (snap.tool) state.tool = snap.tool;
    if (Number.isFinite(snap.xp)) state.xp = snap.xp;
    if (snap.picks && typeof snap.picks === 'object') state.picks = { ...snap.picks };
    if (snap.gdur && typeof snap.gdur === 'object') {
      const c = campOf(state);
      c.gdur = { ...snap.gdur };
      for (const name of Object.keys(c.gdur)) if (name !== 'Shield') c.gear[name] = true;
      c.shield = !!snap.shield;
    }
    ensureDurability(state);
    state.saveAt = snap.saveAt;
    return true;
  }
  /* fun7l: every pickaxe tier also carries a harvest LEVEL — the
     Minecraft-style gate in the tool-ability system below.
     fun7p (Mark 2026-12-30 19:19, gold pickaxe in hand facing gold
     ore, game said "needs Iron Pickaxe"): "az arany csákány vigye az
     aranyat" — GOLD IS LEVEL 3, level with iron, and still the
     fastest pickaxe at that level (speed 7). The ladder is now
     wood 1, stone 2, iron 3, gold 3-fastest, diamond 4.
     Speeds are the long-standing ones; only gold's level changed. */
  const TOOLS = [
    { id: 'hand',    name: 'Hand',            speed: 1,   level: 0, icon: '✋' },
    { id: 'wood',    name: 'Wood Pickaxe',    speed: 2,   level: 1, icon: '⛏️', craft: { 5: 3 } },
    { id: 'stone',   name: 'Stone Pickaxe',   speed: 3.2, level: 2, icon: '⛏️', craft: { 3: 8, 5: 2 } },
    { id: 'iron',    name: 'Iron Pickaxe',    speed: 5,   level: 3, icon: '⛏️', craft: { 11: 6, 5: 2 } },
    { id: 'gold',    name: 'Gold Pickaxe',    speed: 7,   level: 3, icon: '⛏️', craft: { 12: 6, 5: 2 } },
    { id: 'diamond', name: 'Diamond Pickaxe', speed: 10,  level: 4, icon: '💎', craft: { 13: 4, 5: 2 } },
  ];


  // Wardrobe: free, play-earned discovery only; Stars offers are fixed contents.
  const RARITIES = Object.freeze([
    {id:'common',name:'Common',chance:62,color:'#aeb9ca',speed:1,mining:1,description:'Cosmetic'},
    {id:'rare',name:'Rare',chance:30,color:'#55c6ff',speed:1,mining:1,description:'Cosmetic'},
    {id:'epic',name:'Epic',chance:7,color:'#d994ff',speed:1,mining:1.10,description:'+10% mining speed'},
    {id:'legendary',name:'Legendary',chance:1,color:'#ffca55',speed:1.10,mining:1.15,description:'+15% mining speed · +10% movement'}
  ]);
  const OUTFITS = Object.freeze([
    {id:'trail_moss',name:'Moss Runner',rarity:'common',shirt:0x507f46,pants:0x384a33,skin:0xc58a60,hat:0x607a41,trim:0xc3df86,stars:25},
    {id:'trail_sand',name:'Dune Scout',rarity:'common',shirt:0xc58e4a,pants:0x69452f,skin:0xe9b38a,hat:0x885f39,trim:0xf7d8a1,stars:25},
    {id:'frost_guard',name:'Frost Guard',rarity:'rare',shirt:0x257eab,pants:0x223650,skin:0xf1cfa6,hat:0xa5e5f7,trim:0x72e9ff,stars:65},
    {id:'reef_ranger',name:'Reef Ranger',rarity:'rare',shirt:0x16877f,pants:0x174c64,skin:0xa46e45,hat:0x69e4c2,trim:0x7affd8,stars:65},
    {id:'void_weaver',name:'Void Weaver',rarity:'epic',shirt:0x682cb0,pants:0x291e53,skin:0xe6b292,hat:0xa344eb,trim:0xe6a2ff,stars:160},
    {id:'ember_warden',name:'Ember Warden',rarity:'epic',shirt:0xb54b32,pants:0x52253d,skin:0xac6f48,hat:0xdf6e46,trim:0xffae72,stars:160},
    {id:'sunforged',name:'Sunforged',rarity:'legendary',shirt:0xd9a026,pants:0x5b4127,skin:0xf0bf92,hat:0xffdb66,trim:0xfff0a3,stars:350},
    {id:'astral_monarch',name:'Astral Monarch',rarity:'legendary',shirt:0x264f97,pants:0x172648,skin:0xb47c5b,hat:0xf5c24d,trim:0xffd66a,stars:350}
  ]);
  const APPEARANCES = Object.freeze({default:0,fair:0xf2c79b,warm:0xd69d73,brown:0xa96f49,deep:0x77452f});
  function cleanName(value) {
    return typeof value==='string' ? [...value.normalize('NFKC').replace(/[^\p{L}\p{N} _-]/gu,'').replace(/ +/g,' ').trim()].slice(0,16).join('') : '';
  }
  function cleanAppearance(value) { return Object.hasOwn(APPEARANCES,value) ? value : 'default'; }
  function ensureWardrobe(s) {
    if (!s.wardrobe || typeof s.wardrobe!=='object' || Array.isArray(s.wardrobe)) s.wardrobe={};
    const w=s.wardrobe;
    w.freeClaimed=w.freeClaimed===true;
    w.minedBaseline=Number.isSafeInteger(w.minedBaseline)&&w.minedBaseline>=0 ? w.minedBaseline : 0;
    w.freeOwned=Array.isArray(w.freeOwned)?[...new Set(w.freeOwned.filter(id=>OUTFITS.some(o=>o.id===id)))]:[];
    s.playerName=cleanName(s.playerName);
    s.appearance=cleanAppearance(s.appearance);
    return w;
  }
  function outfitById(id) { return OUTFITS.find(o=>o.id===id); }
  function ownsOutfit(s,id) {
    if(id==='default')return true;
    if(outfitById(id)) return ensureWardrobe(s).freeOwned.includes(id) || s.owned?.['outfit_'+id]===true;
    return s.skin===id || s.owned?.['skin_'+id]===true;
  }
  function outfitBonus(s) {
    const o=outfitById(s.skin);
    return o&&ownsOutfit(s,o.id)?RARITIES.find(r=>r.id===o.rarity):RARITIES[0];
  }
  const FREE_CHEST_GOAL=100;
  function chestProgress(s) {
    const w=ensureWardrobe(s);
    return w.freeClaimed?Math.max(0,Math.min(FREE_CHEST_GOAL,(Number(s.stats?.mined)||0)-w.minedBaseline)):FREE_CHEST_GOAL;
  }
  function rollOutfit(s,rng=Math.random) {
    const w=ensureWardrobe(s);
    if(chestProgress(s)<FREE_CHEST_GOAL) return null;
    const roll=Math.max(0,Math.min(0.999999999,Number(rng())||0))*100;
    let total=0; const tier=RARITIES.find(r=>{total+=r.chance;return roll<total;})||RARITIES[3];
    const pool=OUTFITS.filter(o=>o.rarity===tier.id);
    const missing=pool.filter(o=>!ownsOutfit(s,o.id)), choices=missing.length?missing:pool;
    const outfit=choices[Math.min(choices.length-1,Math.max(0,Math.floor((Number(rng())||0)*choices.length)))];
    w.freeClaimed=true;w.minedBaseline=Math.max(0,Math.floor(Number(s.stats?.mined)||0));
    const duplicate=ownsOutfit(s,outfit.id);
    if(!duplicate)w.freeOwned.push(outfit.id);
    else s.coins=(Number(s.coins)||0)+50;
    return {outfit,rarity:tier,duplicate};
  }
  const WARDROBE_OFFERS=OUTFITS.map(o=>({id:'outfit_'+o.id,icon:'🧥',name:o.name+' Outfit Chest',stars:o.stars,
    desc:'Guaranteed '+o.rarity+' outfit: '+o.name+' · '+RARITIES.find(r=>r.id===o.rarity).description+' · no random contents',grant:{skin:o.id}}));

  // ---- shop (Telegram Stars; in-game items only) ------------------------
  const SHOP = [
    {id:'sky_wings',name:'Sky wings',icon:'🪽',stars:55,desc:'Crystal feathers · equip in Trail',grant:{back:'wings'}},
    {id:'dusk_cape',name:'Dusk cape',icon:'🧣',stars:30,desc:'Crimson cloak · equip in Trail',grant:{back:'cape'}},
    {id:'vip_aura',name:'Sunfire VIP',icon:'☀️',stars:45,desc:'Gold name and sparkles · toggle in Trail',grant:{aura:true}},
    {id:'pet_regal',name:'Legendary royal wolf',icon:'🐺',stars:85,desc:'Crowned companion with gold paws',grant:{pet:'regal'}},
    {id:'skin_solstice',name:'Solstice Ranger',icon:'❄️',stars:50,desc:'Limited event outfit · frost and amber',grant:{skin:'solstice'}},
    {id:'second_realm',name:'Second realm slot',icon:'🏝️',stars:90,desc:'Host another private build. Each map expires after 30 inactive days.',grant:{realm:true}},
    {id:'aurora_pick',name:'Aurora finish',icon:'🌌',stars:35,desc:'Cosmetic pickaxe colour · equip in Forge. Also earned in Season 1.',grant:{finish:true}},
    {id:'cinder_pass',name:'Cinder Pass',icon:'🎟️',stars:75,desc:'Season 1 harvest mission and spectral fox · no subscription',grant:{pet:'spectral'}},
    {id:'glacier_set',name:'Glacier architect',icon:'🏰',stars:45,desc:'32 Ice bricks, 32 Ice panels and 16 Ice glass',grant:{blocks:{76:32,77:32,78:16}}},
    {id:'skin_comet',name:'Comet Scout',icon:'☄️',stars:65,desc:'Midnight armour with a cyan visor',grant:{skin:'comet'}},
    { id: 'builder_pack', icon: '🧱', name: 'Builder Pack', stars: 50,
      desc: '64 Planks + 64 Brick + 32 Glass for your builds',
      grant: { blocks: { 7: 64, 9: 64, 8: 32 } } },
    { id: 'glow_pack', icon: '✨', name: 'Glow & Rainbow Pack', stars: 75,
      desc: '32 Glow Blocks + 32 Rainbow Blocks + 16 Crystal',
      grant: { blocks: { 14: 32, 15: 32, 20: 16 } } },
    { id: 'boom_pack', icon: '💥', name: 'Boom Pack', stars: 50,
      desc: '16 Boom Blocks — place, tap, BOOM!',
      grant: { blocks: { 16: 16 } } },
    { id: 'diamond_tool', icon: '💎', name: 'Diamond Pickaxe', stars: 150,
      desc: 'Mine 10x faster, forever',
      grant: { tool: 'diamond' } },
    { id: 'skin_knight', icon: '🛡️', name: 'Knight Skin', stars: 100,
      desc: 'Shiny armor outfit for your character',
      grant: { skin: 'knight' } },
    { id: 'skin_ninja', icon: '🥷', name: 'Ninja Skin', stars: 100,
      desc: 'Stealth black outfit with red bandana',
      grant: { skin: 'ninja' } },
    { id: 'skin_royal', icon: '👑', name: 'Royal Skin', stars: 250,
      desc: 'Golden crown and purple robe',
      grant: { skin: 'royal' } },
    { id: 'pet_fox', icon: '🦊', name: 'Fox Companion', stars: 200,
      desc: 'A loyal fox that follows you everywhere',
      grant: { pet: 'fox' } },
    { id: 'sky_island', icon: '🏝️', name: 'Sky Island World', stars: 300,
      desc: 'Unlock a floating island world with crystal caves',
      grant: { world: 'sky' } },
    { id: 'coin_chest', icon: '🪙', name: 'Coin Chest', stars: 25,
      desc: '500 coins for quests and crafting',
      grant: { coins: 500 } },
  ];

  // Free event grants have a separate ledger from paid purchases.
  const EVENT_ITEMS=Object.freeze([
    ...SHOP.filter(o=>!o.grant.randomOutfit&&!o.id.startsWith('outfit_')),
    ...WARDROBE_OFFERS,
    {id:'event_starter',name:'Explorer Gift Pack',icon:'🎁',grant:{coins:150,blocks:{7:32,9:16,14:8,102:5}}},
    {id:'event_lucky',name:'Lucky Outfit Gift',icon:'🎁',grant:{randomOutfit:true}}
  ]);
  function applyEventReceipt(s,r) {
    if(!r||!(/^[a-f0-9]{32}$/).test(r.id||''))return false;
    const item=EVENT_ITEMS.find(o=>o.id===r.sku);if(!item)return false;
    s.eventReceipts||={};s.eventOwned||={};s.owned||={};
    if(Object.hasOwn(s.eventReceipts,r.id))return false;
    const g=item.grant;
    if(g.randomOutfit){
      if(!outfitById(r.reward))return false;
      const duplicate=ownsOutfit(s,r.reward);
      s.eventOwned['outfit_'+r.reward]=true;s.owned['outfit_'+r.reward]=true;
      if(duplicate)s.coins=(Number(s.coins)||0)+50;
      s.skin=r.reward;
    }else{
      if(g.blocks)for(const [id,n] of Object.entries(g.blocks))s.inv[id]=(s.inv[id]||0)+n;
      if(g.coins)s.coins=(Number(s.coins)||0)+g.coins;
      if(g.tool)s.tool=g.tool;
      if(g.skin)s.skin=g.skin;
      if(g.pet)s.pet=g.pet;
      if(g.world==='sky')s.unlockedSky=true;
      if(!g.blocks&&!g.coins){s.owned[item.id]=true;s.eventOwned[item.id]=true;}
    }
    s.eventReceipts[r.id]={sku:r.sku,...(r.reward?{reward:r.reward}:{})};
    return true;
  }

  const QUESTS = [
    { id: 'mine50',   icon: '⛏️', name: 'Mine 50 blocks',        goal: 50,  stat: 'mined',  reward: 50 },
    { id: 'mine300',  icon: '⛏️', name: 'Mine 300 blocks',       goal: 300, stat: 'mined',  reward: 200 },
    { id: 'build100', icon: '🧱', name: 'Place 100 blocks',      goal: 100, stat: 'placed', reward: 100 },
    { id: 'diamond1', icon: '💎', name: 'Find a Diamond Ore',    goal: 1,   stat: 'diamonds', reward: 150 },
    { id: 'gold5',    icon: '🥇', name: 'Mine 5 Gold Ore',       goal: 5,   stat: 'gold',   reward: 120 },
    { id: 'trees10',  icon: '🌳', name: 'Chop 10 logs',          goal: 10,  stat: 'logs',   reward: 60 },
    { id: 'boom3',    icon: '💥', name: 'Set off 3 Boom Blocks', goal: 3,   stat: 'booms',  reward: 80 },
    { id: 'chest1',   icon: '🎁', name: 'Open a Treasure Chest', goal: 1,   stat: 'chests', reward: 120 },
    { id: 'cave1',    icon: '🕳️', name: 'Explore the Crystal Cave', goal: 1, stat: 'cave', reward: 100 },
    { id: 'king1',    icon: '👑', name: 'Defeat the King Slime', goal: 1,   stat: 'kings',  reward: 300 },
    { id: 'star1',    icon: '🌠', name: 'Catch a Falling Star',  goal: 1,   stat: 'stars',  reward: 150 },
    { id: 'smelt1',   icon: '🔥', name: 'Smelt in a Furnace',    goal: 1,   stat: 'smelted', reward: 80 },
  ];

  // First-open guided tutorial (skippable, replayable). target = HUD element id.
  const TUTORIAL = [
    { icon: '🕹️', title: 'Walk around', target: 'joy',
      text: 'Push the joystick (bottom left) to walk. Drag anywhere to look around. Tap JUMP to jump — or double-tap the joystick!' },
    { icon: '⛏️', title: 'Mine blocks', target: 'btn-break',
      text: 'Aim the + at a block and HOLD the MINE button until it breaks. Slide your finger — or drag with another — to turn while mining!' },
    { icon: '🧱', title: 'Build anything', target: 'hotbar',
      text: 'Pick a block in the bottom bar, aim at the ground and tap PLACE. Build a house, a tower — anything!' },
    { icon: '💎', title: 'Find treasure', target: 'btn-craft',
      text: 'Dig deep for gold and diamond, explore the glowing Crystal Cave, and craft faster pickaxes with 🔨.' },
    { icon: '🌙', title: 'Survive the night', target: 'btn-quests',
      text: 'At night slimes bounce around — and the King Slime may appear! Check 🏆 for quests and your daily chest.' },
  ];

  /* fun7h (2026-12-30, napi javítási kör 2. tétel): the game opens
     with ONE sentence stating what BlockCraft IS and what the player
     is here to do — the essence up front, before the how-to steps
     (Mark's starter tutorial-video pattern). The 5 TUTORIAL steps
     stay untouched; INTRO is a separate first card in the flow, with
     no ring target (nothing to point at yet). */
  const INTRO = { icon: '🌍', title: 'Welcome to BlockCraft!', target: null,
    text: 'Mine blocks, craft tools and build anything you can imagine in your own voxel world — explore by day, survive the night!' };
  function tutorialFlow() { return [INTRO, ...TUTORIAL]; }

  // gameplay-v1 first-60-seconds chain: sequential, skippable, persisted
  const FIRST60 = [
    { id:'log',     icon:'🌳', name:'Punch a tree — get 1 Log',        reward:10 },
    { id:'planks',  icon:'🟫', name:'Craft Planks (🔨 Craft)',         reward:15 },
    { id:'pickaxe', icon:'⛏️', name:'Craft a Pickaxe (🔨 Craft)',      reward:25 },
    { id:'stone',   icon:'🪨', name:'Mine 3 Stone',                    reward:25 },
    { id:'shelter', icon:'🏠', name:'Place 5 blocks — start a shelter',reward:40 },
  ];
  function ensureFirst60(s){ if(!s.first60||typeof s.first60!=='object') s.first60={step:0,done:false,skipped:false,stone:0,placed:0};
    // veterans skip automatically
    if(!s.first60.done&&!s.first60.skipped&&(s.stats?.mined||0)>300) s.first60.done=true;
    return s.first60; }
  function first60Next(s){ const f=ensureFirst60(s); return (f.done||f.skipped)?null:FIRST60[f.step]||null; }
  function advanceFirst60(s,event){ const f=ensureFirst60(s); const cur=first60Next(s); if(!cur) return null;
    if(event==='stone'&&cur.id==='stone') f.stone=(f.stone||0)+1;
    if(event==='placed'&&cur.id==='shelter') f.placed=(f.placed||0)+1;
    const hit = (cur.id===event&&cur.id!=='stone'&&cur.id!=='shelter') || (cur.id==='stone'&&event==='stone'&&f.stone>=3) || (cur.id==='shelter'&&event==='placed'&&f.placed>=5);
    if(!hit) return null;
    s.coins=(s.coins||0)+cur.reward; f.step++;
    if(f.step>=FIRST60.length) f.done=true;
    return { completed:cur, next:first60Next(s), reward:cur.reward }; }
  function skipFirst60(s){ ensureFirst60(s).skipped=true; }
  /* excite-v1 (2026-12-26, Mark: "fun, de max 5 percig"): the content
     was all there (quests, cave, 9 chests, King Slime, crafting) but
     nothing tied it into one long goal and nothing pulled players
     back tomorrow. Three pieces, all built on the existing systems:
       1. CHAIN — a 10-stage main quest line through the real game
          (log -> planks+wood pick -> stone -> stone pick -> iron ->
          iron pick -> cave gold -> diamond pick -> 3 chests -> King
          Slime). Sequential, event-driven counters in s.chain, big
          final reward. Persistent facts (stats, current tool rank,
          first60) also credit a stage, so veterans fast-forward and
          out-of-order play is never lost.
       2. Daily challenge — ONE task per LOCAL calendar day, picked
          deterministically from an 8-task set by local date, progress
          from a stat baseline (same pattern as expeditions), its own
          streak (separate from the Daily Chest streak in claimDaily).
       3. MILESTONES — existing shop skins/pet also earnable by level
          (Knight L3, Ninja L5, Fox L8, Royal L10): an alternative
          path, Stars prices untouched. */
  const CHAIN = [
    { id:'log',   icon:'🌳', name:'Chop your first Log',              reqs:[{type:'mine', block:5, n:1}],  reward:{coins:10, xp:5} },
    { id:'wpick', icon:'⛏️', name:'Craft Planks & a Wood Pickaxe',    reqs:[{type:'craft', recipe:'planks', n:1},{type:'tool', tool:'wood', n:1}], reward:{coins:25, xp:5} },
    { id:'stone', icon:'🪨', name:'Mine 10 Stone',                    reqs:[{type:'mine', block:3, n:10}], reward:{coins:30, xp:10} },
    { id:'spick', icon:'⛏️', name:'Craft a Stone Pickaxe',           reqs:[{type:'tool', tool:'stone', n:1}], reward:{coins:40, xp:10} },
    { id:'iron',  icon:'⛓️', name:'Mine 3 Iron Ore',                  reqs:[{type:'mine', block:11, n:3}], reward:{coins:60, xp:15} },
    { id:'ipick', icon:'⛏️', name:'Craft an Iron Pickaxe',           reqs:[{type:'tool', tool:'iron', n:1}], reward:{coins:60, xp:15} },
    { id:'gold',  icon:'🥇', name:'Mine 3 Gold Ore — try the Crystal Cave', reqs:[{type:'mine', block:12, n:3}], reward:{coins:90, xp:20} },
    { id:'dpick', icon:'💎', name:'Craft a Diamond Pickaxe',         reqs:[{type:'tool', tool:'diamond', n:1}], reward:{coins:150, xp:30} },
    { id:'chests',icon:'🎁', name:'Open 3 Treasure Chests',          reqs:[{type:'chest', n:3}],          reward:{coins:120, xp:20} },
    { id:'king',  icon:'👑', name:'Defeat the King Slime',           reqs:[{type:'king', n:1}],           reward:{coins:300, xp:50} },
    { id:'golem', icon:'🔮', name:'Defeat the Crystal Golem in the Crystal Cave', reqs:[{type:'golem', n:1}], reward:{coins:400, xp:80} },
  ];
  const CHAIN_FINAL = { coins: 500, xp: 100 };
  function ensureChain(s){
    if(!s.chain||typeof s.chain!=='object'||Array.isArray(s.chain)) s.chain={step:0,counts:{},done:false};
    if(!s.chain.counts||typeof s.chain.counts!=='object') s.chain.counts={};
    s.chain.step=Math.max(0,Math.min(CHAIN.length,Number.isSafeInteger(s.chain.step)?s.chain.step:0));
    /* fun2: the chain grew from 10 to 11 stages (Crystal Golem). A
       veteran who finished the old 10-stage chain has step===10 and
       done===true — reopen exactly that state so stage 11 becomes
       playable, and mark the final bonus as already paid (they
       collected it when the old chain closed) so chainSettle never
       pays CHAIN_FINAL twice. A save that finished all 11 has
       step===11 and is untouched. */
    if(s.chain.done===true&&s.chain.step===10&&CHAIN.length===11){
      s.chain.done=false; s.chain.finalPaid=true;
    }
    s.chain.done=s.chain.done===true||s.chain.step>=CHAIN.length;
    return s.chain;
  }
  function chainReqKey(req){ return req.type+':'+(req.block??req.recipe??req.tool??''); }
  function toolRank(id){ return TOOLS.findIndex(t=>t.id===id); }
  function chainFactProgress(s, req){
    if(req.type==='mine'){
      const stat={5:'logs',12:'gold',13:'diamonds'}[req.block];
      return stat?Math.max(0,Number(s.stats?.[stat])||0):0;
    }
    if(req.type==='chest') return Math.max(0,Number(s.stats?.chests)||0);
    if(req.type==='king') return Math.max(0,Number(s.stats?.kings)||0);
    if(req.type==='golem') return Math.max(0,Number(s.stats?.golems)||0);
    if(req.type==='tool') return toolRank(s.tool)>=toolRank(req.tool)&&toolRank(req.tool)>=0?req.n:0;
    if(req.type==='craft'&&req.recipe==='planks'){
      const f=s.first60; return (f&&(f.done||f.step>1))?req.n:0;
    }
    return 0;
  }
  function chainReqProgress(s, req){
    const c=ensureChain(s);
    return Math.min(req.n, Math.max(Number(c.counts[chainReqKey(req)])||0, chainFactProgress(s,req)));
  }
  function chainStageProgress(s, stage){
    let cur=0, goal=0;
    for(const req of stage.reqs){ cur+=chainReqProgress(s,req); goal+=req.n; }
    return {cur, goal};
  }
  function chainCurrent(s){
    const c=ensureChain(s); if(c.done) return null;
    const stage=CHAIN[c.step]; if(!stage) return null;
    const p=chainStageProgress(s,stage);
    return { stage, index:c.step, total:CHAIN.length, cur:p.cur, goal:p.goal };
  }
  function chainSettle(s){
    const c=ensureChain(s), done=[];
    while(!c.done){
      const stage=CHAIN[c.step]; if(!stage){ c.done=true; break; }
      const p=chainStageProgress(s,stage);
      if(p.cur<p.goal) break;
      s.coins=(Number(s.coins)||0)+stage.reward.coins;
      s.xp=(Number(s.xp)||0)+stage.reward.xp;
      done.push(stage); c.step++;
      if(c.step>=CHAIN.length){ c.done=true;
        if(!c.finalPaid){ // fun2: never pay the closing bonus twice
          c.finalPaid=true;
          s.coins=(Number(s.coins)||0)+CHAIN_FINAL.coins;
          s.xp=(Number(s.xp)||0)+CHAIN_FINAL.xp;
        }
      }
    }
    return done;
  }
  function chainOnEvent(s, type, key){
    const c=ensureChain(s); if(c.done) return [];
    const stage=CHAIN[c.step]; if(!stage) return [];
    let matched=false;
    for(const req of stage.reqs){
      if(req.type!==type) continue;
      const rk=req.block??req.recipe??req.tool??'';
      if((type==='mine'||type==='craft'||type==='tool')&&key!==rk) continue;
      const k=chainReqKey(req);
      c.counts[k]=Math.min(req.n,(Number(c.counts[k])||0)+1);
      matched=true;
    }
    return matched?chainSettle(s):[];
  }
  // daily challenge: local-date keys (the Daily Chest uses UTC dayKey;
  // the challenge deliberately follows the player's own calendar)
  function localDayKey(date=new Date()){
    const d=(date instanceof Date)?date:new Date(date);
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  }
  function localDayNum(date=new Date()){
    const d=(date instanceof Date)?date:new Date(date);
    return Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000);
  }
  const DAILY_CHALLENGES = [
    { id:'dc_mine',    icon:'⛏️', name:'Mine 30 blocks',          stat:'mined',    goal:30, reward:60 },
    { id:'dc_place',   icon:'🧱', name:'Place 20 blocks',        stat:'placed',   goal:20, reward:60 },
    { id:'dc_logs',    icon:'🌲', name:'Chop 8 logs',            stat:'logs',     goal:8,  reward:50 },
    { id:'dc_gold',    icon:'🥇', name:'Mine 2 Gold Ore',        stat:'gold',     goal:2,  reward:90 },
    { id:'dc_chest',   icon:'🎁', name:'Open 1 Treasure Chest',  stat:'chests',   goal:1,  reward:100 },
    { id:'dc_boom',    icon:'💥', name:'Set off 2 Boom Blocks',  stat:'booms',    goal:2,  reward:70 },
    { id:'dc_diamond', icon:'💎', name:'Find 1 Diamond Ore',     stat:'diamonds', goal:1,  reward:120 },
    { id:'dc_cave',    icon:'🕳️', name:'Explore the Crystal Cave', stat:'cave',   goal:1,  reward:80 },
  ];
  function dailyChallengeDef(date=new Date()){
    const n=DAILY_CHALLENGES.length;
    return DAILY_CHALLENGES[((localDayNum(date)%n)+n)%n];
  }
  function ensureDailyChallenge(s, date=new Date()){
    const day=localDayKey(date);
    const dc=(s.dailyCh&&typeof s.dailyCh==='object'&&!Array.isArray(s.dailyCh))?s.dailyCh:null;
    if(dc&&typeof dc.day==='string'&&dc.day>=day){
      const def=DAILY_CHALLENGES.find(c=>c.id===dc.id);
      if(def) return { def, state:dc };
    }
    const def=dailyChallengeDef(date);
    const state={ day, id:def.id, baseline:statValue(s,def.stat), claimed:false };
    s.dailyCh=state;
    return { def, state };
  }
  function dailyChallengeProgress(s, date=new Date()){
    const {def,state}=ensureDailyChallenge(s,date);
    return Math.min(def.goal, Math.max(0, statValue(s,def.stat)-(Number(state.baseline)||0)));
  }
  function dailyChallengeStreak(s, date=new Date()){
    const y=new Date(date); y.setDate(y.getDate()-1);
    if(s.dailyChLastDone===localDayKey(date)||s.dailyChLastDone===localDayKey(y))
      return Math.max(0,Number(s.dailyChStreak)||0);
    return 0;
  }
  function completeDailyChallenge(s, date=new Date()){
    const {def,state}=ensureDailyChallenge(s,date);
    if(state.claimed) return null;
    if(dailyChallengeProgress(s,date)<def.goal) return null;
    state.claimed=true;
    const y=new Date(date); y.setDate(y.getDate()-1);
    s.dailyChStreak = (s.dailyChLastDone===localDayKey(y)) ? (Number(s.dailyChStreak)||0)+1 : 1;
    s.dailyChLastDone = localDayKey(date);
    const bonus=Math.min(50,(s.dailyChStreak-1)*10);
    const coins=def.reward+bonus;
    s.coins=(Number(s.coins)||0)+coins;
    s.xp=(Number(s.xp)||0)+15;
    return { def, coins, bonus, streak:s.dailyChStreak, xp:15 };
  }
  // level milestones: play-earned alternative path to existing shop items
  const MILESTONES = [
    { level:3,  icon:'🛡️', name:'Knight Skin',    kind:'skin', id:'knight' },
    { level:5,  icon:'🥷', name:'Ninja Skin',     kind:'skin', id:'ninja' },
    { level:8,  icon:'🦊', name:'Fox Companion',  kind:'pet',  id:'fox' },
    { level:10, icon:'👑', name:'Royal Skin',     kind:'skin', id:'royal' },
  ];
  function ensureMilestones(s){
    if(!s.milestones||typeof s.milestones!=='object'||Array.isArray(s.milestones)) s.milestones={};
    const lvl=levelForXp(Number(s.xp)||0).level, out=[];
    for(const m of MILESTONES){
      if(lvl<m.level||s.milestones[m.level]) continue;
      s.milestones[m.level]=true;
      if(!s.owned||typeof s.owned!=='object') s.owned={};
      if(m.kind==='skin') s.owned['skin_'+m.id]=true;
      if(m.kind==='pet'){ s.owned['pet_'+m.id]=true; if(!s.pet) s.pet=m.id; }
      out.push(m);
    }
    return out;
  }
  function nextMilestone(s){
    const lvl=levelForXp(Number(s.xp)||0).level;
    return MILESTONES.find(m=>m.level>lvl)||null;
  }
  function milestoneForGrant(g){
    if(!g) return null;
    return MILESTONES.find(m=>(m.kind==='skin'&&g.skin===m.id)||(m.kind==='pet'&&g.pet===m.id))||null;
  }
  /* fun2: exploration secrets. generateWorld plants 3 named shrines
     (Sun / Frost / Moss) far from spawn, each with a treasure chest
     on top; their positions ride along in world.secrets. Finding one
     (opening its chest) is a one-time discovery per save: banner +
     150 coins + 40 xp. The Secret Compass (item 110, craftable)
     points at the nearest still-hidden one. */
  const SECRET_REWARD = { coins: 150, xp: 40 };
  function ensureSecrets(s){
    if(!Array.isArray(s.secretsFound)) s.secretsFound=[];
    s.secretsFound=[...new Set(s.secretsFound.filter(n=>Number.isSafeInteger(n)&&n>=0))];
    return s.secretsFound;
  }
  function secretIndexAt(secrets, x, y, z){
    if(!Array.isArray(secrets)) return -1;
    return secrets.findIndex(s2=>s2&&Math.abs(s2.x-x)<=1&&Math.abs(s2.y-y)<=1&&Math.abs(s2.z-z)<=1);
  }
  function discoverSecret(s, idx){
    const found=ensureSecrets(s);
    if(!Number.isSafeInteger(idx)||idx<0||found.includes(idx)) return null;
    found.push(idx);
    s.coins=(Number(s.coins)||0)+SECRET_REWARD.coins;
    s.xp=(Number(s.xp)||0)+SECRET_REWARD.xp;
    return { index: idx, coins: SECRET_REWARD.coins, xp: SECRET_REWARD.xp };
  }
  function nearestSecret(s, secrets, pos){
    if(!Array.isArray(secrets)||!pos) return null;
    const found=ensureSecrets(s);
    let best=null;
    secrets.forEach((sc,i)=>{
      if(!sc||found.includes(i)) return;
      const dx=sc.x+0.5-pos.x, dz=sc.z+0.5-pos.z;
      const dist=Math.hypot(dx,dz);
      if(!best||dist<best.dist) best={ index:i, secret:sc, dx, dz, dist };
    });
    return best;
  }
  /* 8-way arrow for a target bearing relative to the player's facing.
     Headings follow the mob convention: dir angle a means the facing
     vector (sin a, cos a) in x/z. rel = target bearing - heading.
     Sign check against the real camera: facing -z (heading π), a
     target on screen-right (+x, bearing π/2) gives rel = -π/2 — so
     the sector is read from -rel, otherwise the arrow would mirror. */
  function compassArrow(rel){
    const t=((-(Number(rel)||0))%(Math.PI*2)+Math.PI*2)%(Math.PI*2);
    const sector=Math.round(t/(Math.PI/4))%8;
    return ['⬆','↗','➡','↘','⬇','↙','⬅','↖'][sector];
  }
  function compassFor(s, secrets, pos, heading){
    const n=nearestSecret(s, secrets, pos);
    if(!n) return null;
    const bearing=Math.atan2(n.dx, n.dz);
    return { ...n, arrow: compassArrow(bearing-(Number(heading)||0)) };
  }
  /* fun2: weekly leaderboard support — the expedition baseline
     pattern applied to a calendar week. Metric: blocks mined
     (s.stats.mined) — the one counter every player, new or veteran,
     has grown since their first session, so nobody needs a new
     counter and the comparison is honest from day one. The week key
     is the ISO-8601 week (UTC), the same key the server board uses. */
  function weekKey(date=new Date()){
    const d=(date instanceof Date)?new Date(date.getTime()):new Date(date);
    const day=(d.getUTCDay()+6)%7; // Mon=0
    d.setUTCDate(d.getUTCDate()-day+3); // Thursday of this week
    const isoYear=d.getUTCFullYear();
    const firstThu=new Date(Date.UTC(isoYear,0,4));
    const fday=(firstThu.getUTCDay()+6)%7;
    firstThu.setUTCDate(firstThu.getUTCDate()-fday+3);
    const week=1+Math.round((d-firstThu)/(7*86400000));
    return isoYear+'-W'+String(week).padStart(2,'0');
  }
  function ensureWeek(s, date=new Date()){
    const key=weekKey(date);
    const w=(s.week&&typeof s.week==='object'&&!Array.isArray(s.week))?s.week:null;
    if(w&&typeof w.key==='string'&&w.key>=key&&w.baseline&&typeof w.baseline==='object')
      return w; // same week — and never roll back on a backwards clock
    s.week={ key, baseline:{ mined: Math.max(0,Number(s.stats?.mined)||0) } };
    return s.week;
  }
  function weekProgress(s, date=new Date()){
    const w=ensureWeek(s, date);
    return Math.max(0, (Number(s.stats?.mined)||0)-(Number(w.baseline.mined)||0));
  }
  // pickup magnet: pure step, returns new pos + arrived flag
  function magnetStep(pos,target,dt){ const dx=target.x-pos.x, dy=target.y-pos.y, dz=target.z-pos.z;
    const d=Math.hypot(dx,dy,dz); if(d<0.45) return {x:target.x,y:target.y,z:target.z,arrived:true};
    const sp=Math.min(d, (3.2+ (2.5-Math.min(2.5,d))*3) * dt);
    return { x:pos.x+dx/d*sp, y:pos.y+dy/d*sp+Math.sin(Math.min(1,sp/d)*Math.PI)*0.02, z:pos.z+dz/d*sp, arrived:false }; }
  function nextQuest(state) {
    for (const q of QUESTS) {
      if (!state.questsDone[q.id]) {
        return { quest: q, cur: Math.min(state.stats[q.stat] || 0, q.goal) };
      }
    }
    return null;
  }

  // Treasure chest loot roll (in-game coins/blocks only).
  function rollChest(rng) {
    const r = rng();
    if (r < 0.12) return { coins: 250, blocks: { 20: 8, 14: 8 }, label: 'JACKPOT chest!' };
    if (r < 0.45) return { coins: 120, blocks: { 14: 8, 15: 8 }, label: 'Rare chest!' };
    return { coins: 60, blocks: { 7: 16, 9: 8 }, label: 'Treasure chest!' };
  }

  // ---- world generation -------------------------------------------------
  // world v2 (2026-12-20): 112x112x36 = 4x the old 56x56 area
  // world v3 (fun5, 2026-12-28): 160x160 — Mark: "nagyobb térkép
  // kellene". Chunked 16x16 frustum-culled meshes keep the visible
  // chunk count flat; generation is fully W/D-relative (river, lake,
  // biome corners, cave, village, shrines all anchor to W/D).
  const W = 160, D = 160, H = 36, SEA = 10, WORLD_VERSION = 3;
  function idx(x, y, z) { return (y * D + z) * W + x; }
  function inBounds(x, y, z) { return x >= 0 && x < W && y >= 0 && y < H && z >= 0 && z < D; }

  function generateWorld(seed, kind) {
    kind = kind || 'meadow';
    const data = new Uint8Array(W * D * H);
    const rng = mulberry32(seed);
    const heights = new Int16Array(W * D);
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
      let h;
      if (kind === 'sky') {
        const dx = x - W / 2, dz = z - D / 2;
        const dist = Math.sqrt(dx * dx + dz * dz) / (W / 2);
        const dome = Math.max(0, 1 - dist * dist);
        h = Math.floor(5 + dome * 16 + fbm(x / 14, z / 14, seed) * 6);
        if (dist > 0.94) h = 0;
      } else {
        h = Math.floor(6 + fbm(x / 17, z / 17, seed) * 13 +
                       Math.max(0, fbm(x / 7.5, z / 7.5, seed + 31) - 0.60) * 20);
        h = Math.min(h, H - 9);
        // winding river across the south meadow
        const riverZ = D * 0.68 + Math.sin(x * 0.055 + (seed % 17)) * 11 +
                       Math.sin(x * 0.013) * 6;
        const rd = Math.abs(z - riverZ);
        if (rd < 6) h = Math.min(h, Math.floor(SEA - 2 + rd * 0.9));
        // second lake in the north-east
        const ldx = x - W * 0.80, ldz = z - D * 0.20;
        const ld = Math.sqrt(ldx * ldx + ldz * ldz);
        if (ld < 15) h = Math.min(h, Math.floor(SEA - 3 + (ld / 15) * 5));
        // gentle rim so the world edge reads as hills, not a cliff cut
        const edge = Math.min(x, z, W - 1 - x, D - 1 - z);
        if (edge < 5) h = Math.max(h, SEA + 2 + edge);
      }
      heights[z * W + x] = h;
    }
    /* pit-fill-v1 (audit 2026-12-26): the raw fbm heightmap occasionally
       leaves 1-wide vertical shafts — a dry column 2+ blocks below ALL
       four neighbours (measured: 6 in the live seed, 5 of them 3-5 deep).
       A player who falls in cannot jump out (apex < 2) and must dig or
       use the rescue. Raise any such dry column to one step below its
       lowest neighbour, iterated so clusters flatten too. Dry land only:
       river/lake beds (h <= SEA+1) and the sky dome are untouched, and
       this runs before cave/village/chest placement, so carved features
       are unaffected. */
    if (kind !== 'sky') {
      for (let pass = 0; pass < 3; pass++) {
        let changed = false;
        for (let z = 2; z < D - 2; z++) for (let x = 2; x < W - 2; x++) {
          const i = z * W + x, h = heights[i];
          if (h <= SEA + 1) continue;
          const minN = Math.min(heights[i - 1], heights[i + 1], heights[i - W], heights[i + W]);
          if (minN - h >= 2) { heights[i] = minN - 1; changed = true; }
        }
        if (!changed) break;
      }
    }
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
      const h = heights[z * W + x];
      if (h <= 0) continue;
      for (let y = 0; y <= h && y < H; y++) {
        let b;
        if (y === 0) b = 18;
        else if (y === h) b = (h <= SEA + 1 && kind !== 'sky') ? 4 : (h >= 24 ? 19 : 1);
        else if (y >= h - 2) b = (h <= SEA + 1 && kind !== 'sky') ? 4 : 2;
        else {
          b = 3;
          const r = rng();
          const depthFrac = 1 - y / Math.max(1, h);
          if (y <= 5 && r < 0.012) b = 13;
          else if (y <= 9 && r < 0.02) b = 12;
          else if (r < 0.035) b = 11;
          else if (r < 0.075) b = 10;
          else if (kind === 'sky' && r < 0.09) b = 20;
          else if (depthFrac > 0.75 && r < 0.085) b = 20;
        }
        data[idx(x, y, z)] = b;
      }
      if (kind !== 'sky' && h < SEA) {
        for (let y = h + 1; y <= SEA; y++) data[idx(x, y, z)] = 17;
      }
    }
    // biome corners (meadow world): desert SW, snowy NE — cheap tint variety
    if (kind !== 'sky') {
      for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
        const h = heights[z * W + x];
        if (h <= SEA) continue;
        const desert = x < 30 && z > D - 32 && fbm(x / 6, z / 6, seed + 51) > 0.38;
        const snowy = x > W - 32 && z < 30 && fbm(x / 6, z / 6, seed + 67) > 0.38;
        if (desert) {
          data[idx(x, h, z)] = 4;
          if (h > 1) data[idx(x, h - 1, z)] = 26;
          if (rng() < 0.02 && h + 2 < H) { data[idx(x, h + 1, z)] = 25; data[idx(x, h + 2, z)] = 25; }
        } else if (snowy) {
          data[idx(x, h, z)] = 19;
        }
      }
    }
    // trees — green, pink blossom and autumn variants
    for (let z = 2; z < D - 2; z++) for (let x = 2; x < W - 2; x++) {
      const h = heights[z * W + x];
      if (h <= SEA + 1 || h >= 24) continue;
      if (data[idx(x, h, z)] !== 1) continue;
      if (rng() > 0.022) continue;
      const leafRoll = rng();
      const leaf = leafRoll < 0.22 ? 21 : leafRoll < 0.44 ? 22 : 6;
      const trunk = 4 + Math.floor(rng() * 2);
      for (let y = h + 1; y <= h + trunk; y++) data[idx(x, y, z)] = 5;
      for (let dy = h + trunk - 1; dy <= h + trunk + 1; dy++)
        for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
          if (Math.abs(dx) === 2 && Math.abs(dz) === 2 && rng() < 0.6) continue;
          if (dy === h + trunk + 1 && (Math.abs(dx) > 1 || Math.abs(dz) > 1)) continue;
          const p = idx(x + dx, dy, z + dz);
          if (data[p] === 0) data[p] = leaf;
        }
      data[idx(x, h + trunk + 2, z)] = leaf;
    }
    // flower patches on grass (passable decoration)
    for (let z = 1; z < D - 1; z++) for (let x = 1; x < W - 1; x++) {
      const h = heights[z * W + x];
      if (data[idx(x, h, z)] !== 1 || h + 1 >= H) continue;
      if (data[idx(x, h + 1, z)] !== 0) continue;
      const patch = fbm(x / 4.5, z / 4.5, seed + 83);
      if (patch > 0.58 && rng() < 0.55) data[idx(x, h + 1, z)] = 23;
    }
    // crystal cave: tunnel carved into a hillside + glowing chamber
    let cave = null;
    const chests = [];
    if (kind !== 'sky') {
      let bestHill = null, bestScore = -1;
      for (let z = 16; z < D - 16; z++) for (let x = 16; x < W - 16; x++) {
        const h = heights[z * W + x];
        if (h < 17) continue;
        // slope facing +z (entrance side lower) makes a visible doorway
        const slope = h - heights[(z + 3) * W + x];
        const score = h + slope * 2 - Math.abs(x - W / 2) * 0.15;
        if (slope >= 1 && score > bestScore) { bestScore = score; bestHill = { x, z, h }; }
      }
      if (bestHill) {
        const { x: cx, z: cz, h: ch } = bestHill;
        const floorY = Math.max(4, ch - 7);
        // tunnel from entrance (cz+4) into the hill (cz-4), 3 wide, 3 tall
        for (let z = cz + 4; z >= cz - 4; z--)
          for (let dx = -1; dx <= 1; dx++)
            for (let y = floorY; y <= floorY + 2; y++)
              if (inBounds(cx + dx, y, z)) data[idx(cx + dx, y, z)] = 0;
        // chamber 7x4x7 at the end
        for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++)
          for (let y = floorY; y <= floorY + 3; y++)
            if (inBounds(cx + dx, y, cz - 6 + dz) && data[idx(cx + dx, y, cz - 6 + dz)] !== 18)
              data[idx(cx + dx, y, cz - 6 + dz)] = 0;
        // glowing crystals + rich ores lining the chamber
        const crng = mulberry32(seed + 777);
        for (let i = 0; i < 26; i++) {
          const dx = Math.floor(crng() * 7) - 3, dz = Math.floor(crng() * 7) - 3;
          const y = floorY + Math.floor(crng() * 4);
          const px = cx + dx, pz = cz - 6 + dz;
          if (!inBounds(px, y, pz)) continue;
          const edge = Math.abs(dx) === 3 || Math.abs(dz) === 3 || y === floorY;
          if (edge && data[idx(px, y, pz)] === 0 && crng() < 0.75)
            data[idx(px, y, pz)] = crng() < 0.55 ? 20 : crng() < 0.5 ? 12 : 13;
        }
        // stone roof where the hill is too thin to enclose the cave
        for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
          const px = cx + dx, pz = cz - 6 + dz;
          if (inBounds(px, floorY + 4, pz) && data[idx(px, floorY + 4, pz)] === 0)
            data[idx(px, floorY + 4, pz)] = 3;
        }
        for (let z = cz + 1; z >= cz - 4; z--)
          for (let dx = -1; dx <= 1; dx++)
            if (inBounds(cx + dx, floorY + 3, z) && data[idx(cx + dx, floorY + 3, z)] === 0)
              data[idx(cx + dx, floorY + 3, z)] = 3;
        // crystal pillars flanking the entrance so it reads from outside
        [[-2, cz + 4], [2, cz + 4]].forEach(p => {
          const gy = heights[(cz + 4) * W + (cx + p[0])];
          if (gy > SEA && gy + 1 < H) data[idx(cx + p[0], gy + 1, p[1])] = 20;
        });
        cave = { x: cx + 0.5, y: floorY, z: cz + 4.5, chamber: { x: cx + 0.5, y: floorY, z: cz - 5.5 } };
        chests.push({ x: cx, y: floorY, z: cz - 8 });
      }
      // two more hidden chests: hilltop + lakeshore
      let topSpot = null, topH = -1, shoreSpot = null;
      for (let z = 3; z < D - 3; z++) for (let x = 3; x < W - 3; x++) {
        const h = heights[z * W + x];
        if (h > topH && data[idx(x, h, z)] !== 17) { topH = h; topSpot = { x, y: h + 1, z }; }
        if (!shoreSpot && h === SEA + 1 && rng() < 0.05) shoreSpot = { x, y: h + 1, z };
      }
      if (topSpot) chests.push(topSpot);
      if (shoreSpot) chests.push(shoreSpot);
      // v2 bigger world: more hidden chests spread across biomes
      const extraSpots = [
        (x, z, h) => x < 26 && z > D - 28 && data[idx(x, h, z)] === 4,          // desert
        (x, z, h) => x > W - 28 && z < 26 && data[idx(x, h, z)] === 19,         // snow
        (x, z, h) => h === SEA + 1 && z > D * 0.55,                             // riverbank
        (x, z, h) => data[idx(x, h, z)] === 1 && h > SEA + 3,                   // deep forest
      ];
      for (const match of extraSpots) {
        let found = null;
        for (let tries = 0; tries < 900 && !found; tries++) {
          const x = 4 + Math.floor(rng() * (W - 8)), z = 4 + Math.floor(rng() * (D - 8));
          const h = heights[z * W + x];
          if (h > SEA && h + 1 < H && data[idx(x, h + 1, z)] === 0 && match(x, z, h))
            found = { x, y: h + 1, z };
        }
        if (found) chests.push(found);
      }
      for (const c of chests) if (inBounds(c.x, c.y, c.z)) data[idx(c.x, c.y, c.z)] = 24;
    }
    // ---- round 3: village huts, lava pool, waterfall -------------------
    let village = null, waterfall = null;
    if (kind !== 'sky') {
      // find a flat grassy spot for 2 huts
      let spot = null, spotScore = 1e9;
      for (let z = 10; z < D - 14; z++) for (let x = 10; x < W - 14; x++) {
        const h = heights[z * W + x];
        if (h <= SEA + 1 || h > 17) continue;
        let flat = true;
        for (let dx = 0; dx < 9 && flat; dx++) for (let dz = 0; dz < 6; dz++)
          if (Math.abs(heights[(z + dz) * W + x + dx] - h) > 1) flat = false;
        if (!flat) continue;
        const distC = Math.abs(x - W / 2) + Math.abs(z - D / 2);
        const score = Math.abs(distC - 42);  // near-ish centre but not on spawn
        if (score < spotScore) { spotScore = score; spot = { x, z, h }; }
      }
      if (spot) {
        const hut = (hx, hz, hy) => {
          // 5x4 hut: plank walls, log corners, glass windows, brick roof, door gap
          for (let dx = 0; dx < 5; dx++) for (let dz = 0; dz < 4; dz++) {
            const edge = dx === 0 || dx === 4 || dz === 0 || dz === 3;
            if (edge) for (let dy = 1; dy <= 3; dy++) {
              let b = 7;
              if ((dx === 0 || dx === 4) && (dz === 0 || dz === 3)) b = 5;
              if (dy === 2 && ((dz === 0 && dx === 1) || (dz === 3 && dx === 3))) b = 8;
              if (dz === 0 && dx === 2 && dy <= 2) b = 0; // doorway
              data[idx(hx + dx, hy + dy, hz + dz)] = b;
            } else {
              data[idx(hx + dx, hy, hz + dz)] = 7; // floor
              for (let dy = 1; dy <= 3; dy++) data[idx(hx + dx, hy + dy, hz + dz)] = 0;
            }
          }
          for (let dx = -1; dx < 6; dx++) for (let dz = -1; dz < 5; dz++) {
            const rim = dx === -1 || dx === 5 || dz === -1 || dz === 4;
            data[idx(hx + dx, hy + 4, hz + dz)] = 9;
            if (!rim) data[idx(hx + dx, hy + 5, hz + dz)] = 9;
          }
          data[idx(hx + 3, hy + 1, hz + 2)] = 24; // loot chest
          data[idx(hx + 1, hy + 1, hz + 2)] = 30; // bookshelf
          data[idx(hx + 1, hy + 3, hz + 1)] = 28; // torch
          chests.push({ x: hx + 3, y: hy + 1, z: hz + 2 });
        };
        hut(spot.x, spot.z, spot.h);
        hut(spot.x + 7 > W - 6 ? spot.x - 7 : spot.x + 7, spot.z + 1, spot.h);
        // gravel-ish path between huts (sandstone)
        for (let dx = 0; dx < 9; dx++) data[idx(spot.x + dx, spot.h, spot.z + 5)] = 26;
        village = { x: spot.x + 4.5, y: spot.h + 1, z: spot.z + 2 };
      }
      // lava pool in the crystal cave chamber corner + glow crystals
      if (cave) {
        const c = cave.chamber, fy = Math.floor(c.y);
        for (let dx = -3; dx <= -1; dx++) for (let dz = 1; dz <= 3; dz++) {
          const px = Math.floor(c.x) + dx, pz = Math.floor(c.z) + dz;
          if (inBounds(px, fy - 1, pz)) data[idx(px, fy - 1, pz)] = 27;
          if (inBounds(px, fy, pz) && data[idx(px, fy, pz)] === 0) data[idx(px, fy, pz)] = 0;
        }
        // stone rim so players can stand and look
        for (let dz = 1; dz <= 3; dz++) {
          const px = Math.floor(c.x), pz = Math.floor(c.z) + dz;
          if (inBounds(px, fy - 1, pz)) data[idx(px, fy - 1, pz)] = 29;
        }
      }
      // waterfall: high cliff near water -> water column into a pool
      let wf = null, wfScore = -1;
      for (let z = 4; z < D - 4; z++) for (let x = 4; x < W - 4; x++) {
        const h = heights[z * W + x];
        if (h < 16) continue;
        const drop = h - heights[(z + 2) * W + x];
        if (drop >= 4 && h + drop > wfScore) { wfScore = h + drop; wf = { x, z, h }; }
      }
      if (wf) {
        const baseH = heights[(wf.z + 2) * W + wf.x];
        for (let y = baseH + 1; y <= wf.h; y++) data[idx(wf.x, y, wf.z + 1)] = 17;
        for (let dx = -1; dx <= 1; dx++) for (let dz = 1; dz <= 3; dz++)
          if (data[idx(wf.x + dx, baseH, wf.z + dz)] !== 17)
            data[idx(wf.x + dx, baseH, wf.z + dz)] = 17;
        data[idx(wf.x, wf.h, wf.z)] = 17; // source
        waterfall = { x: wf.x + 0.5, y: wf.h, z: wf.z + 1.5 };
      }
    }
    // spawn-fix-v1 (2026-12-26, Mark playtest: "induláskor leesik a
    // gödörbe, nehéz kijönni"): the old picker took the dry column
    // nearest the centre with NO flatness check. On this steep fbm
    // terrain the 5x5 around the chosen spawn varied by up to 3
    // blocks (measured: seed 777 spawn h=13, neighbour h=10; seed 42
    // spread 3), so the player started on a knoll edge, dropped into
    // a dip, and with a ~1.5-block jump could not climb a 2-3 block
    // wall back out. Ported from the tested fix in the old work copy
    // and tuned to this codebase: village + cave are already
    // generated above, so the pad check also rejects structure blocks
    // in the r=3 ring (the ring clamp below must never cut a hut) and
    // requires a sealed surface (no cave hollow under the pad).
    // Fix: require a genuinely flat, dry, sealed 5x5 pad, flatten it,
    // clamp the r=3 ring to a <=1-block step, and compute spawn.y from
    // the FINAL block data (surfaceY), not the pre-edit height map.
    const isLiq = b => b === 17 || b === 27;
    const padOk = (x, z) => {
      const h = heights[z * W + x];
      if (h <= SEA + 1 || h > H - 8) return false;
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const px = x + dx, pz = z + dz, ph = heights[pz * W + px];
        if (Math.abs(ph - h) > 1 || ph <= SEA) return false;
        // sealed surface: solid top + 2 below (no cave carve / hollow)
        if (!isSolidId(data[idx(px, ph, pz)])) return false;
        if (!isSolidId(data[idx(px, ph - 1, pz)]) || !isSolidId(data[idx(px, ph - 2, pz)])) return false;
        // no tree trunks or village structure blocks in/above the pad
        for (let y = ph + 1; y <= ph + 3; y++) {
          const b = data[idx(px, y, pz)];
          if (b === 5 || b === 7 || b === 9 || b === 30) return false;
        }
        // audit-fix-v1: no canopy over the pad either — leaves up to +6
        // (a tree just outside the pad otherwise fills the first screen)
        for (let y = ph + 1; y <= ph + 6; y++) {
          const b = data[idx(px, y, pz)];
          if (b === 6 || b === 21 || b === 22) return false;
        }
      }
      // audit-fix-v1: no trunks/canopy in the r=3 ring — a canopy reaches
      // 2 blocks sideways from its trunk, so a ring tree hangs over spawn
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) <= 2) continue;
        const px = x + dx, pz = z + dz, ph = heights[pz * W + px];
        for (let y = ph + 1; y <= ph + 6; y++) {
          const b = data[idx(px, y, pz)];
          if (b === 5 || b === 6 || b === 21 || b === 22) return false;
        }
      }
      // no village structures in the r=3 ring either (ring clamp zone)
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) <= 2) continue;
        const px = x + dx, pz = z + dz, ph = heights[pz * W + px];
        for (let y = ph + 1; y <= ph + 4; y++) {
          const b = data[idx(px, y, pz)];
          if (b === 7 || b === 9 || b === 30) return false;
        }
      }
      // no water/lava within r=3 near surface level
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        const px = x + dx, pz = z + dz, ph = heights[pz * W + px];
        for (let y = ph - 1; y <= ph + 2; y++)
          if (inBounds(px, y, pz) && isLiq(data[idx(px, y, pz)])) return false;
      }
      return true;
    };
    let cand = null, best = 1e9;
    for (let z = 14; z < D - 14; z++) for (let x = 14; x < W - 14; x++) {
      if (!padOk(x, z)) continue;
      const h = heights[z * W + x];
      const score = Math.abs(x - W / 2) + Math.abs(z - D / 2) + (data[idx(x, h, z)] === 1 ? 0 : 60);
      if (score < best) { best = score; cand = { x, z, h }; }
    }
    if (!cand) { // fallback: nearest dry column; the seal below still makes it safe
      let b2 = 1e9;
      for (let z = 14; z < D - 14; z++) for (let x = 14; x < W - 14; x++) {
        const h = heights[z * W + x];
        if (h <= SEA) continue;
        const s = Math.abs(x - W / 2) + Math.abs(z - D / 2);
        if (s < b2) { b2 = s; cand = { x, z, h }; }
      }
      if (!cand) cand = { x: W >> 1, z: D >> 1, h: heights[(D >> 1) * W + (W >> 1)] };
    }
    const padH = cand.h;
    // clamp the r=3 ring to at most a 1-block step from the pad height,
    // so stepping off the pad never drops the player into a pit
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) <= 2) continue;
      const px = cand.x + dx, pz = cand.z + dz;
      if (!inBounds(px, 0, pz)) continue;
      const ph = heights[pz * W + px];
      if (ph > padH + 1) {
        const topB = data[idx(px, ph, pz)];
        for (let y = padH + 2; y <= ph; y++) data[idx(px, y, pz)] = 0;
        if (!isSolidId(data[idx(px, padH + 1, pz)])) data[idx(px, padH + 1, pz)] = topB || 1;
        heights[pz * W + px] = padH + 1;
      } else if (ph < padH - 1 && ph > 0) {
        for (let y = ph + 1; y <= padH - 1; y++) data[idx(px, y, pz)] = (y === padH - 1) ? 1 : 2;
        heights[pz * W + px] = padH - 1;
      }
    }
    const spawn = { x: cand.x + 0.5, z: cand.z + 0.5, y: padH + 1,
                    pad: { x: cand.x, z: cand.z, h: padH, r: 2 } };
    sealSpawnPad(data, spawn);
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++)
      heights[(cand.z + dz) * W + (cand.x + dx)] = padH;
    spawn.y = surfaceY(data, cand.x, cand.z) + 1; // feet on the real surface
    /* fun2: 3 secret shrines, one per far biome corner, each a small
       levelled platform with corner pillars and a treasure chest on
       top. Placed AFTER the spawn pad is sealed, at least 36 blocks
       from spawn, on near-flat ground (5x5 heights within 1), so a
       shrine is a destination, not a spawn neighbour. The chests join
       the normal chest list (they respawn daily like every chest);
       the named positions ride in world.secrets for discovery +
       compass. rng draws here are safe: nothing after this point in
       generation consumes the stream. */
    const secrets = [];
    if (kind !== 'sky') {
      const shrines = [
        { name: 'Sun Shrine',   plat: 26, pillar: 26, match: (x, z, h) => x < 30 && z > D - 34 && data[idx(x, h, z)] === 4 },
        { name: 'Frost Shrine', plat: 29, pillar: 29, match: (x, z, h) => x > W - 34 && z < 30 && data[idx(x, h, z)] === 19 },
        { name: 'Moss Shrine',  plat: 3,  pillar: 5,  match: (x, z, h) => data[idx(x, h, z)] === 1 && h > SEA + 3 },
      ];
      for (const sh of shrines) {
        let spot = null;
        for (let tries = 0; tries < 6000 && !spot; tries++) {
          const x = 6 + Math.floor(rng() * (W - 12)), z = 6 + Math.floor(rng() * (D - 12));
          const h = heights[z * W + x];
          if (h <= SEA + 1 || h + 3 >= H) continue;
          if (Math.hypot(x + 0.5 - spawn.x, z + 0.5 - spawn.z) < 36) continue;
          if (!sh.match(x, z, h)) continue;
          // gentle slope only (<=2 over the 5x5): the builder below
          // levels every column to h, so a shrine never floats or sinks
          let flat = true;
          for (let dz = -2; dz <= 2 && flat; dz++) for (let dx = -2; dx <= 2; dx++)
            if (Math.abs(heights[(z + dz) * W + x + dx] - h) > 2) { flat = false; break; }
          if (flat) spot = { x, z, h };
        }
        if (!spot) continue;
        const { x, z, h } = spot;
        for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
          const px = x + dx, pz = z + dz;
          for (let y = h + 1; y <= h + 3 && y < H; y++) data[idx(px, y, pz)] = 0;
          data[idx(px, h, pz)] = sh.plat;
          for (let y = h - 2; y < h; y++)
            if (!isSolidId(data[idx(px, y, pz)])) data[idx(px, y, pz)] = 3;
        }
        for (const [px, pz] of [[x - 2, z - 2], [x + 2, z - 2], [x - 2, z + 2], [x + 2, z + 2]]) {
          data[idx(px, h + 1, pz)] = sh.pillar;
          data[idx(px, h + 2, pz)] = sh.pillar;
        }
        data[idx(x - 2, h + 3, z - 2)] = 14;
        data[idx(x + 2, h + 3, z + 2)] = 14;
        data[idx(x, h + 1, z)] = 24;
        secrets.push({ x, y: h + 1, z, name: sh.name });
        chests.push({ x, y: h + 1, z });
      }
    }
    return { data, heights, spawn, seed, kind, cave, chests, village, waterfall, secrets };
  }

  /* spawn-fix-v1: highest solid block in a column (isSolidId already
     excludes liquids and passable decor) — the real surface a player
     stands on in the FINAL data (after edits), or -1 when the column
     has no solid block. */
  function surfaceY(data, x, z) {
    if (!inBounds(x, 0, z)) return -1;
    for (let y = H - 1; y >= 0; y--)
      if (isSolidId(data[idx(x, y, z)])) return y;
    return -1;
  }

  /* spawn-fix-v1: force the spawn pad back to a flat, sealed, clear
     state in `data`. Idempotent; game.js calls it AFTER applyEdits so
     a saved/shared world can never leave a mined pit at spawn. Fills
     the top 3 layers solid, levels every pad column to pad.h and
     clears 4 blocks of headroom (trees, leaves, placed blocks). */
  function sealSpawnPad(data, spawn) {
    if (!spawn || !spawn.pad) return data;
    const cx = spawn.pad.x, cz = spawn.pad.z, padH = spawn.pad.h, r = spawn.pad.r || 2;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const px = cx + dx, pz = cz + dz;
      if (!inBounds(px, 0, pz)) continue;
      const topB = data[idx(px, padH, pz)];
      data[idx(px, padH, pz)] = isSolidId(topB) ? topB : 1;
      if (!isSolidId(data[idx(px, padH - 1, pz)])) data[idx(px, padH - 1, pz)] = 2;
      if (!isSolidId(data[idx(px, padH - 2, pz)])) data[idx(px, padH - 2, pz)] = 3;
      const clearTop = Math.min(H - 1, padH + 4);
      for (let y = padH + 1; y <= clearTop; y++) data[idx(px, y, pz)] = 0;
    }
    return data;
  }

  function applyEdits(data, edits) {
    for (const k in edits) {
      const p = k.split(',').map(Number);
      if (inBounds(p[0], p[1], p[2])) data[idx(p[0], p[1], p[2])] = edits[k];
    }
    return data;
  }

  // voxel raycast (Amanatides & Woo). Returns {x,y,z,nx,ny,nz,id} or null.
  function raycast(get, ox, oy, oz, dx, dy, dz, maxDist) {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
    const tdz = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tmx = dx !== 0 ? ((dx > 0 ? x + 1 - ox : ox - x) * tdx) : Infinity;
    let tmy = dy !== 0 ? ((dy > 0 ? y + 1 - oy : oy - y) * tdy) : Infinity;
    let tmz = dz !== 0 ? ((dz > 0 ? z + 1 - oz : oz - z) * tdz) : Infinity;
    let nx = 0, ny = 0, nz = 0, t = 0;
    for (let i = 0; i < 128; i++) {
      const id = get(x, y, z);
      // mineable-fix-v1: passable decor (flowers/torch) IS hittable; only liquids are skipped
      if (id && !(BLOCKS[id] && BLOCKS[id].liquid) && t > 0) return { x, y, z, nx, ny, nz, id, dist: t, px: ox + dx * t, py: oy + dy * t, pz: oz + dz * t };
      if (tmx < tmy && tmx < tmz) { x += stepX; t = tmx; tmx += tdx; nx = -stepX; ny = 0; nz = 0; }
      else if (tmy < tmz) { y += stepY; t = tmy; tmy += tdy; nx = 0; ny = -stepY; nz = 0; }
      else { z += stepZ; t = tmz; tmz += tdz; nx = 0; ny = 0; nz = -stepZ; }
      if (t > maxDist) return null;
    }
    return null;
  }

  // ---- move-fix-v1: Minecraft-proportioned body ---------------------------
  // Mark (2026-12-22): walking on leaf canopies he fell between blocks,
  // passed through and popped up unexpectedly. Root cause: the old
  // r=0.46/h=1.95 box (0.92 wide!) bridged 1-wide gaps, caught every
  // corner, and the 1-block auto-step teleported him up ledges/leaves.
  // Minecraft's player is 0.6 wide x 1.8 tall with NO auto-step on land
  // (jump required) — so the model was shrunk inside a 0.6x1.8 box
  // (arms +-0.30, hat top ~1.76 at hero scale 0.96) instead of fattening
  // the box around the model.
  const PLAYER_R = 0.30, PLAYER_H = 1.80;
  function isSolidId(id) {
    if (!id || id === 17) return false;
    const d = BLOCKS[id];
    if (!d || d.passable || d.liquid) return false;
    if (d.boxes) return d.boxes.length > 0;
    return true;
  }
  /* fun7: shape-aware collision. A block def may carry `boxes`:
     cell-local [x0,y0,z0,x1,y1,z1] collision boxes (slabs, stairs,
     doors, fences...). No `boxes` = the classic full cube; `boxes: []`
     (plus passable) = no collision at all. `hit` overrides `boxes`
     for collision when render and collision shapes differ (fence:
     thin tall post collides, rails are visual only). */
  const FULL_BOX = [[0, 0, 0, 1, 1, 1]];
  function shapeBoxes(id) {
    const d = BLOCKS[id];
    if (!d) return null;
    if (d.hit) return d.hit;
    if (d.boxes) return d.boxes;
    if (d.passable || d.liquid) return null;
    return FULL_BOX;
  }
  function cellTopY(get, x, y, z) {
    // highest collision-box top inside one cell (fractional for slabs)
    const bs = shapeBoxes(get(x, y, z));
    if (!bs || !bs.length) return null;
    let top = -Infinity;
    for (const b of bs) top = Math.max(top, y + b[4]);
    return top;
  }
  const EPS = 1e-4;
  function cellRange(lo, hi) { // cells overlapped by [lo,hi], faces excluded
    const a = Math.floor(lo + EPS), b = Math.floor(hi - EPS), out = [];
    for (let i = a; i <= b; i++) out.push(i);
    return out;
  }
  function aabbCollides(get, pos, r, h) {
    r = r === undefined ? PLAYER_R : r; h = h === undefined ? PLAYER_H : h;
    const x0 = pos.x - r, x1 = pos.x + r, y0 = pos.y, y1 = pos.y + h,
          z0 = pos.z - r, z1 = pos.z + r;
    for (const x of cellRange(x0, x1))
      for (const y of cellRange(y0, y1))
        for (const z of cellRange(z0, z1)) {
          const bs = shapeBoxes(get(x, y, z));
          if (!bs) continue;
          for (const b of bs)
            if (x + b[0] < x1 - EPS && x + b[3] > x0 + EPS &&
                y + b[1] < y1 - EPS && y + b[4] > y0 + EPS &&
                z + b[2] < z1 - EPS && z + b[5] > z0 + EPS) return true;
        }
    return false;
  }
  /* Analytic swept move along one axis: find the nearest solid face ahead
     among cells overlapping the body's perpendicular span, move up to it
     (minus a 1mm skin), never into it. No tunneling at any speed, exact
     contact, axis-separated calls give wall sliding incl. corners.
     Mutates pos[axis]; returns {moved, hit}. */
  function sweepAxis(get, pos, axis, amt, r, h) {
    r = r === undefined ? PLAYER_R : r; h = h === undefined ? PLAYER_H : h;
    if (!amt) return { moved: 0, hit: false };
    const dir = amt > 0 ? 1 : -1, want = Math.abs(amt);
    const spans = {
      x: [cellRange(pos.y, pos.y + h), cellRange(pos.z - r, pos.z + r)],
      y: [cellRange(pos.x - r, pos.x + r), cellRange(pos.z - r, pos.z + r)],
      z: [cellRange(pos.x - r, pos.x + r), cellRange(pos.y, pos.y + h)],
    }[axis];
    const lead = axis === 'y' ? (dir > 0 ? pos.y + h : pos.y)
                              : pos[axis] + dir * r;
    let nearest = Infinity;
    const c0 = Math.floor(Math.min(lead, lead + amt)) - 1;
    const c1 = Math.floor(Math.max(lead, lead + amt)) + 1;
    /* fun7: shape-aware — every collision box of every candidate cell
       is tested, with CONTINUOUS perpendicular overlap (the body's
       span vs the box's span), so a slab face stops the body at its
       half height and a fence post only blocks its thin column. For
       full cubes this reduces to exactly the old cell-face math. */
    const perp = axis === 'x' ? [[pos.y, pos.y + h], [pos.z - r, pos.z + r]]
               : axis === 'y' ? [[pos.x - r, pos.x + r], [pos.z - r, pos.z + r]]
                              : [[pos.x - r, pos.x + r], [pos.y, pos.y + h]];
    for (let c = c0; c <= c1; c++)
      for (const a of spans[0]) for (const b of spans[1]) {
        const id = axis === 'x' ? get(c, a, b) : axis === 'y' ? get(a, c, b) : get(a, b, c);
        const bs = shapeBoxes(id);
        if (!bs) continue;
        const cx = axis === 'x' ? c : axis === 'y' ? a : a;
        const cy = axis === 'x' ? a : axis === 'y' ? c : b;
        const cz = axis === 'x' ? b : axis === 'y' ? b : c;
        for (const bx of bs) {
          const w = [cx + bx[0], cy + bx[1], cz + bx[2], cx + bx[3], cy + bx[4], cz + bx[5]];
          const p0 = axis === 'x' ? [w[1], w[4]] : [w[0], w[3]];
          const p1 = axis === 'z' ? [w[1], w[4]] : [w[2], w[5]];
          if (!(p0[0] < perp[0][1] - EPS && p0[1] > perp[0][0] + EPS)) continue;
          if (!(p1[0] < perp[1][1] - EPS && p1[1] > perp[1][0] + EPS)) continue;
          const face = axis === 'x' ? (dir > 0 ? w[0] : w[3])
                     : axis === 'y' ? (dir > 0 ? w[1] : w[4])
                                    : (dir > 0 ? w[2] : w[5]);
          const dist = (face - lead) * dir;
          if (dist >= -EPS && dist < nearest) nearest = dist;
        }
      }
    const allowed = Math.max(0, Math.min(want, nearest - 0.001));
    pos[axis] += dir * allowed;
    return { moved: dir * allowed, hit: nearest <= want + EPS };
  }
  /* Solid-only DDA ray (camera): passable decor and liquids do not block.
     Returns distance to first solid face, 0 if origin inside solid, or
     Infinity when clear up to maxDist. */
  function raycastSolid(get, ox, oy, oz, dx, dy, dz, maxDist) {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    if (isSolidId(get(x, y, z))) return 0;
    const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
    const tdz = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tmx = dx !== 0 ? ((dx > 0 ? x + 1 - ox : ox - x) * tdx) : Infinity;
    let tmy = dy !== 0 ? ((dy > 0 ? y + 1 - oy : oy - y) * tdy) : Infinity;
    let tmz = dz !== 0 ? ((dz > 0 ? z + 1 - oz : oz - z) * tdz) : Infinity;
    let t = 0;
    for (let i = 0; i < 256; i++) {
      if (tmx < tmy && tmx < tmz) { x += stepX; t = tmx; tmx += tdx; }
      else if (tmy < tmz) { y += stepY; t = tmy; tmy += tdy; }
      else { z += stepZ; t = tmz; tmz += tdz; }
      if (t > maxDist) return Infinity;
      if (isSolidId(get(x, y, z))) return t;
    }
    return Infinity;
  }
  /* Third-person camera boom length: DDA from the anchor along the back
     direction, plus 4 rays offset by `margin` in the perpendicular plane
     so the near plane / frustum edges cannot clip side blocks either.
     Result is in [0, desired]; 0 = camera at the anchor (wall right
     behind the player), never inside a block. dir must be normalized. */
  function cameraBoom(get, o, dir, desired, margin) {
    margin = margin === undefined ? 0.22 : margin;
    // two perpendicular axes
    const up = Math.abs(dir.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    let px = dir.y * up.z - dir.z * up.y, py = dir.z * up.x - dir.x * up.z,
        pz = dir.x * up.y - dir.y * up.x;
    const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
    const qx = dir.y * pz - dir.z * py, qy = dir.z * px - dir.x * pz,
          qz = dir.x * py - dir.y * px;
    let best = desired;
    const offsets = [[0, 0], [margin, 0], [-margin, 0], [0, margin], [0, -margin]];
    for (const [a, b] of offsets) {
      const ox = o.x + px * a + qx * b, oy = o.y + py * a + qy * b,
            oz = o.z + pz * a + qz * b;
      const hit = raycastSolid(get, ox, oy, oz, dir.x, dir.y, dir.z, desired + margin);
      if (hit < best + margin) best = Math.min(best, Math.max(0, hit - margin));
      if (best <= 0) return 0;
    }
    return best;
  }
  /* fp-clip-fix-v1: exact distance from a point (the eye) to the nearest
     solid cell in the surrounding 3x3x3. 0 = inside a block. The player
     box (r=0.30, h=1.80, eye 1.62) keeps the eye >=0.30 from side faces
     and >=0.18 from a ceiling; this guards bob/dips/teleports so the near plane can
     never slice a face open. */
  function eyeClearance(get, p) {
    let best = Infinity;
    const cx = Math.floor(p.x), cy = Math.floor(p.y), cz = Math.floor(p.z);
    for (let x = cx - 1; x <= cx + 1; x++)
      for (let y = cy - 1; y <= cy + 1; y++)
        for (let z = cz - 1; z <= cz + 1; z++) {
          if (!isSolidId(get(x, y, z))) continue;
          const dx = Math.max(x - p.x, 0, p.x - (x + 1));
          const dy = Math.max(y - p.y, 0, p.y - (y + 1));
          const dz = Math.max(z - p.z, 0, p.z - (z + 1));
          const d = Math.hypot(dx, dy, dz);
          if (d < best) best = d;
        }
    return best;
  }

  /* move-fix-v1: one physics move of the player body. Axis-separated
     swept AABB (X, Z, then Y) so walls slide and corners never clip.
     NO auto-step by default: a 1-block ledge (incl. leaves) blocks until
     the player jumps, exactly like Minecraft. opts.stepHeight > 0 is
     only for climbing out of water while holding JUMP. opts.snapDown
     keeps feet glued when walking down small drops (leaf canopy, slope)
     instead of bouncing/falling between blocks; it never snaps while
     rising. Returns {onGround, hitX, hitY, hitZ, stepped}. */
  function moveBody(get, pos, dx, dy, dz, opts) {
    opts = opts || {};
    const r = opts.r === undefined ? PLAYER_R : opts.r;
    const h = opts.h === undefined ? PLAYER_H : opts.h;
    const stepH = opts.stepHeight || 0, snap = opts.snapDown || 0;
    const out = { onGround: false, hitX: false, hitY: false, hitZ: false, stepped: false };
    const horiz = (axis, amt) => {
      if (!amt) return;
      const before = pos[axis];
      const res = sweepAxis(get, pos, axis, amt, r, h);
      if (!res.hit) return;
      if (axis === 'x') out.hitX = true; else out.hitZ = true;
      if (stepH <= 0 || !opts.grounded) return;
      // water climb-out only: lift, retry, settle onto the shore top.
      const startY = pos.y, gotX = pos.x, gotZ = pos.z;
      pos.y += stepH;
      if (!aabbCollides(get, pos, r, h)) {
        const retry = sweepAxis(get, pos, axis, amt - (pos[axis] - before), r, h);
        if (Math.abs(retry.moved) > 0.001) {
          const down = sweepAxis(get, pos, 'y', -(stepH + 0.02), r, h);
          if (down.hit && pos.y >= startY - 0.02) {
            out.stepped = true; out.onGround = true;
            if (axis === 'x') out.hitX = false; else out.hitZ = false;
            return;
          }
        }
      }
      pos.x = gotX; pos.z = gotZ; pos.y = startY;
    };
    horiz('x', dx);
    horiz('z', dz);
    if (dy) {
      const res = sweepAxis(get, pos, 'y', dy, r, h);
      if (res.hit) { out.hitY = true; if (dy < 0) out.onGround = true; }
    }
    if (!out.onGround && snap > 0 && opts.grounded && dy <= 0) {
      const down = sweepAxis(get, pos, 'y', -snap, r, h);
      if (down.hit) out.onGround = true;
    }
    return out;
  }
  /* move-fix-v1: minimal push-out when wedged (block placed on player,
     NPC shove, teleport). Replaces the old "teleport up to 3.2 blocks"
     rescue that popped Mark on top of canopies. Searches small offsets
     first (horizontal rings, then up) and applies the SMALLEST free
     displacement. Returns distance moved, 0 if already free, -1 if no
     spot within reach (caller falls back to a bigger rescue). */
  function depenetrate(get, pos, r, h, opts) {
    r = r === undefined ? PLAYER_R : r; h = h === undefined ? PLAYER_H : h;
    if (!aabbCollides(get, pos, r, h)) return 0;
    /* fun7i: opts.flat — horizontal exits ONLY, never a Y change.
       The per-frame caller passes this while the player is FLYING:
       fly altitude may change only via the UP/DOWN inputs, so a
       block the player drifts into while building must push him
       sideways, never pop him up onto it (the old smallest-push
       search happily chose the +Y exit inside his own structure,
       which read as the game lifting him block by block). The flat
       search reaches further sideways (1.35) to compensate; if no
       horizontal exit exists it returns -1 and the caller's slower
       full rescue remains the backstop for a fully embedded body. */
    const flat = !!(opts && opts.flat);
    let best = null, bestD = Infinity;
    const tryAt = (x, y, z) => {
      const d = Math.hypot(x - pos.x, y - pos.y, z - pos.z);
      if (d >= bestD) return;
      if (!aabbCollides(get, { x, y, z }, r, h)) { best = { x, y, z }; bestD = d; }
    };
    const ringMax = flat ? 1.35 : 0.65;
    for (let ring = 0.05; ring <= ringMax; ring += 0.05)
      for (let a = 0; a < 16; a++)
        tryAt(pos.x + Math.cos(a * Math.PI / 8) * ring, pos.y,
              pos.z + Math.sin(a * Math.PI / 8) * ring);
    if (!flat) for (let up = 0.05; up <= 1.05; up += 0.05) tryAt(pos.x, pos.y + up, pos.z);
    if (!best) return -1;
    pos.x = best.x; pos.y = best.y; pos.z = best.z;
    return bestD;
  }
  /* stuck-fix-v1 (Mark 2026-12-22 22:54: fell into a block underground,
     FLY ON, could not move either way): depenetrate only searches
     ring<=0.65 / up<=1.05, so a body FULLY embedded in solid (world
     edit by NPC/multiplayer/chest respawn on the player, teleport or
     load into regenerated terrain) never finds a free spot and every
     swept move stays blocked by the surrounding faces — stuck forever.
     rescuePosition is the guaranteed exit: nearest free body position
     searching expanding rings at every height, preferring UP (nearest
     air pocket / surface) over sideways/down. Returns distance moved,
     0 if already free, -1 only if the whole searched volume is solid. */
  /* stuck-fix-v2 (Mark 2026-12-23 11:45: Grinch arrived, he ended up
     inside the ground in the dark, FLY ON, no direction moved him):
     v1 only fired when the AABB actually overlapped solid, and its
     rescue only probed fixed heights around the body. A body wedged
     in a tight pocket/crack (no overlap, every swept move blocked)
     never triggered it. v2 candidates come from a SPIRAL of columns
     (radius <= 6): each column offers its SURFACE spot (standing
     point above the highest solid in that column, up to world
     height) and — when embedded — the first air pocket scanning up.
     Surface spots score better than pockets, so the player lands in
     the open, not in another cave. opts.surface=true runs the search
     even when NOT embedded (the no-progress path): then only a spot
     clearly ABOVE the player (>0.4 higher) counts, so standing on
     open ground pushing a wall is a no-op, never a teleport. */
  function columnTopY(get, x, z, maxY) {
    const cx = Math.floor(x), cz = Math.floor(z);
    for (let y = (maxY || H) - 1; y >= 0; y--) {
      const t = cellTopY(get, cx, y, cz);
      if (t !== null) return t;
    }
    return null;
  }
  function rescuePosition(get, pos, r, h, opts) {
    r = r === undefined ? PLAYER_R : r; h = h === undefined ? PLAYER_H : h;
    const surfaceMode = !!(opts && opts.surface);
    const embedded = aabbCollides(get, pos, r, h);
    if (!embedded && !surfaceMode) return 0;
    const maxY = H;
    let best = null, bestScore = Infinity;
    const consider = (x, y, z, kind) => {
      if (y < 0 || y > maxY + 2) return;
      if (surfaceMode && !embedded && kind !== 'surface') return;
      if (surfaceMode && !embedded && y <= pos.y + 0.4) return; // must end clearly higher
      if (aabbCollides(get, { x, y, z }, r, h)) return;
      const hd = Math.hypot(x - pos.x, z - pos.z), dy = y - pos.y;
      const score = kind === 'surface' ? hd + Math.abs(dy) * 0.3
                                       : hd + Math.abs(dy) * 0.6 + 2;
      if (score < bestScore) { bestScore = score; best = { x, y, z }; }
    };
    for (let ring = 0; ring <= 6.001; ring += 0.5) {
      const steps = ring === 0 ? 1 : 16;
      for (let i = 0; i < steps; i++) {
        const a = i / steps * Math.PI * 2;
        const x = pos.x + Math.cos(a) * ring, z = pos.z + Math.sin(a) * ring;
        const sy = columnTopY(get, x, z, maxY);
        if (sy !== null) consider(x, sy, z, 'surface');
        if (embedded) // first air pocket straight up this column
          for (let y = Math.ceil(pos.y * 2) / 2; y <= maxY; y += 0.5)
            if (!aabbCollides(get, { x, y, z }, r, h)) { consider(x, y, z, 'pocket'); break; }
      }
    }
    if (!best) return surfaceMode && !embedded ? 0 : -1;
    const d = Math.hypot(best.x - pos.x, best.y - pos.y, best.z - pos.z);
    if (d < 0.001) return 0;
    pos.x = best.x; pos.y = best.y; pos.z = best.z;
    return d;
  }
  /* stuck-fix-v2 no-progress tracker: while movement intent is held
     (joystick/keys/fly up-down/jump), accumulate the PATH LENGTH the
     body actually travelled. A full window (0.8 s) with <0.15 blocks
     of travel means every direction is blocked — wedged, capped or
     embedded — even when the AABB itself overlaps nothing. Jumping
     in place accumulates path, so hopping never false-fires;
     suspect at 0.4 s lets the game show the Unstuck button early. */
  function makeStuckTracker(opts) {
    const o = Object.assign({ window: 0.8, suspect: 0.4, pathEps: 0.15 }, opts || {});
    let t = 0, path = 0, last = null, start = null, sus = false;
    return {
      update(dt, intent, pos) {
        if (!intent || !pos) { t = 0; path = 0; last = null; start = null; sus = false; return { stuck: false, suspect: false, t: 0, path: 0, net: 0, netH: 0, windowDone: false }; }
        if (last) path += Math.hypot(pos.x - last.x, pos.y - last.y, pos.z - last.z);
        last = { x: pos.x, y: pos.y, z: pos.z };
        if (!start) start = { x: pos.x, y: pos.y, z: pos.z };
        const net = Math.hypot(pos.x - start.x, pos.y - start.y, pos.z - start.z);
        /* netH: horizontal-only net. The pit-rescue signal must use
           this, not net: a hop lasts ~0.67 s against the 0.8 s window,
           so a hopping player's 3D net is phase-dependent (up to the
           full apex) even when he never leaves the shaft. Horizontal
           net is ~0 in a shaft and large for any real travel. */
        const netH = Math.hypot(pos.x - start.x, pos.z - start.z);
        t += dt;
        sus = t >= o.suspect && path < o.pathEps;
        let stuck = false, windowDone = false;
        if (t >= o.window) { stuck = path < o.pathEps; windowDone = true; t = 0; path = 0; sus = false; start = null; }
        return { stuck, suspect: sus, t, path, net, netH, windowDone };
      },
      reset() { t = 0; path = 0; last = null; start = null; sus = false; }
    };
  }
  /* void-fix-v1 (Mark 2026-12-26 20:06, audit-fix után: „Ugráltam a
     blokkokon és beestem megint a semmibe"): the world had NO border
     and the only void protection was a y<-6 teleport that let the
     player fall ~7 blocks BELOW the world through empty darkness
     first. Faithful physics sims of the game loop reproduced it:
     bunny-hopping exploration crosses the square rim (heights only
     rise for 5 columns, nothing stops the body) and falls into the
     void at every frame rate (1-4 events / 2 min in the meadow),
     while the swept AABB itself never tunnels inside the world
     (0 falls through floors / placed 1-thick platforms, 10-60 fps).
     borderGet is the player-only fix: outside the square footprint,
     at body heights (0 <= y < H), cells read as solid, so the swept
     body stops flush at the world face exactly like at a wall.
     Above H and below 0 it delegates (flight over the rim and the
     void guard below keep working). Mobs keep the raw getter. */
  function borderGet(get) {
    return (x, y, z) => (y >= 0 && y < H && (x < 0 || x >= W || z < 0 || z >= D)) ? 3 : get(x, y, z);
  }
  /* void-fix-v1: the hard invariant — a body below y=0 is outside
     every world (bedrock floor top is y=1 in meadow/sky, realm floor
     is y=11; nothing playable exists below 0). Returns null while
     y >= 0; in the void returns the last safe ground position when
     it is still AABB-free, else the string 'spawn' so the caller
     falls back to the guaranteed spawn pad. No penalty either way. */
  function voidTarget(get, pos, safePos) {
    if (!pos || pos.y >= 0) return null;
    if (safePos && isFinite(safePos.x) && isFinite(safePos.y) && isFinite(safePos.z) &&
        !aabbCollides(get, safePos)) return { x: safePos.x, y: safePos.y, z: safePos.z };
    return 'spawn';
  }
  /* void-fix-v1: pit detection for the OTHER half of Mark's report —
     a dug / blown / mined shaft is not in the generated terrain
     (pristine-world scan: 0 ground traps), but any 2+ deep hole a
     player drops into is a no-escape trap: jump apex ~1.38 < 2, and
     the path-based stuck tracker never fires while hopping (the hop
     itself accumulates path). pitRim measures the LOWEST standable
     rim around the body using ground tops that ignore leaves and
     logs (a tree beside a dip is not a wall you must climb; its
     ground is). inPit = even the lowest rim is >= 2 above the feet. */
  function groundTopY(get, x, z) {
    const cx = Math.floor(x), cz = Math.floor(z);
    for (let y = H - 1; y >= 0; y--) {
      const id = get(cx, y, cz);
      if (isSolidId(id) && id !== 5 && id !== 6 && id !== 21 && id !== 22) {
        const t = cellTopY(get, cx, y, cz);
        if (t !== null) return t;
      }
    }
    return null;
  }
  function pitRim(get, pos) {
    const fx = Math.floor(pos.x), fz = Math.floor(pos.z);
    let best = Infinity;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const t = groundTopY(get, fx + dx, fz + dz);
      if (t !== null && t < best) best = t;
    }
    return best;
  }
  function inPit(get, pos) {
    if (!pos) return false;
    return pitRim(get, pos) >= Math.floor(pos.y) + 2;
  }
  /* stuck-fix-v2: boss spawn picker — the Grinch used to appear at a
     fixed 14-block ring around the tree with NO distance check from
     the player and NO free-space verification (it could materialise
     on top of the player / inside terrain and its first knockback
     shoved him into the ground). Now: candidate columns on rings
     around the tree, each verified AABB-free at its surface spot,
     horizontal distance from the player >= minDist (default 6).
     Prefers the classic ~14 ring. Returns null when nothing fits. */
  function pickBossSpawn(get, tree, player, opts) {
    const o = Object.assign({ minDist: 6, radii: [14, 11, 17, 8, 20, 5], angles: 16 }, opts || {});
    let best = null, bestScore = Infinity;
    for (const rad of o.radii)
      for (let i = 0; i < o.angles; i++) {
        const a = i / o.angles * Math.PI * 2 + rad * 0.7;
        const x = tree.x + Math.sin(a) * rad, z = tree.z + Math.cos(a) * rad;
        if (x < 3 || z < 3 || x > W - 3 || z > D - 3) continue;
        const pd = Math.hypot(x - player.x, z - player.z);
        if (pd < o.minDist) continue;
        const sy = columnTopY(get, x, z, H);
        if (sy === null || sy + PLAYER_H > H + 2) continue;
        if (aabbCollides(get, { x, y: sy, z })) continue;
        const score = Math.abs(rad - 14) + Math.max(0, o.minDist + 4 - pd);
        if (score < bestScore) { bestScore = score; best = { x, y: sy, z, dist: pd }; }
      }
    return best;
  }
  /* mobmove-v1 (Mark 2026-12-23 12:37, video: "Geincsnek a mozgása
     elég érdekes meg a szornyeknek is"): the Grinch and every mob used
     to move by writing position.x/z toward the target and snapping
     position.y = surfaceY(x,z) — the HIGHEST block top in the column.
     That is why the Grinch "flew" across treetops and rooftops (the
     column top IS the canopy), turned instantly, started/stopped at
     full speed in one frame and stacked into other mobs. Now all of
     them walk through the SAME swept-AABB physics as the player
     (moveBody), driven by this pure locomotion state:
       - gravity + ground snap (snapDown while grounded), falls are
         real falls with a capped terminal velocity — no hovering,
         no vertical teleports: per-tick horizontal displacement is
         bounded by maxSpeed*dt, vertical by maxFall*dt;
       - stepHeight 1.02 while grounded: a 1-block ledge is stepped
         up (with a hop flag for the visual bob), anything higher
         BLOCKS — walls/trees are never climbed, axis-separated
         sweeps slide along them instead;
       - heading turns at a limited rate and speed accelerates /
         decelerates at a limited rate — no instant direction snaps;
       - `blocked` is reported so the caller can steer around the
         obstacle (steer offset + slide), and separationForce keeps
         mobs from stacking into each other.
     The body box is the mob's own (r/h), so the giant Grinch uses a
     giant box through the identical code path. */
  const MOB_LOCO = { turnRate: 3.6, accel: 9, maxFall: 20, stepH: 1.02, snap: 0.5 };
  function angDiffTo(a, b) {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }
  function makeMobBody(x, y, z, opts) {
    const o = opts || {};
    return { pos: { x, y, z }, vy: 0, heading: o.heading || 0,
             speed: 0, grounded: true, hopT: 0,
             r: o.r === undefined ? 0.32 : o.r, h: o.h === undefined ? 0.9 : o.h };
  }
  function mobStep(get, st, e) {
    const dt = Math.max(0, Math.min(e.dt || 0, 0.05));
    const turnRate = e.turnRate === undefined ? MOB_LOCO.turnRate : e.turnRate;
    const accel = e.accel === undefined ? MOB_LOCO.accel : e.accel;
    const maxSpeed = Math.max(0, e.maxSpeed || 0);
    const want = Math.max(0, Math.min(e.wantSpeed || 0, maxSpeed));
    if (dt > 0 && (want > 0 || e.turnInPlace) && e.wantDir !== null && e.wantDir !== undefined) {
      const diff = angDiffTo(e.wantDir, st.heading);
      const maxTurn = turnRate * dt;
      st.heading += Math.max(-maxTurn, Math.min(maxTurn, diff));
    }
    if (dt > 0) {
      const dv = want - st.speed, maxDv = accel * dt;
      st.speed += Math.max(-maxDv, Math.min(maxDv, dv));
    }
    if (st.speed > maxSpeed) st.speed = maxSpeed; // hard clamp: per-tick bound
    st.vy = Math.max(st.vy - GRAVITY * dt, -MOB_LOCO.maxFall);
    const ox = st.pos.x, oz = st.pos.z;
    const dx = Math.sin(st.heading) * st.speed * dt;
    const dz = Math.cos(st.heading) * st.speed * dt;
    const res = moveBody(get, st.pos, dx, st.vy * dt, dz,
      { r: st.r, h: st.h, stepHeight: st.grounded ? MOB_LOCO.stepH : 0,
        grounded: st.grounded, snapDown: st.grounded ? MOB_LOCO.snap : 0 });
    if (res.onGround) { st.vy = 0; st.grounded = true; } else st.grounded = false;
    if (res.stepped) st.hopT = 0.26; else st.hopT = Math.max(0, st.hopT - dt);
    const moved = Math.hypot(st.pos.x - ox, st.pos.z - oz);
    const wantH = Math.hypot(dx, dz);
    return { moved, want: wantH, blocked: wantH > 0.001 && moved < wantH * 0.45,
             stepped: res.stepped, onGround: res.onGround, hitX: res.hitX, hitZ: res.hitZ };
  }
  /* Repulsion between mobs: sum of push-away vectors from every
     neighbour closer than minD, strongest when closest. Caller blends
     it into the desired heading (or follows it outright when strong)
     so mobs keep personal space instead of stacking into one cell. */
  function separationForce(x, z, others, minD) {
    let fx = 0, fz = 0;
    for (const o of others) {
      let dx = x - o.x, dz = z - o.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minD * minD) continue;
      if (d2 < 0.0001) { dx = 0.01; dz = 0; }
      const d = Math.sqrt(dx * dx + dz * dz);
      const w = (minD - d) / minD / d;
      fx += dx * w; fz += dz * w;
    }
    return { x: fx, z: fz, mag: Math.hypot(fx, fz) };
  }
  /* mech-fix-v1 (Mark 2026-12-22, vanilla-mechanics pattern, original
     art only): player constants matched to the reference pattern —
     box 0.6x1.8 (above), eye 1.62 (sneak 1.5 tall / eye 1.27),
     step height 0.6 (slab auto-step, full block needs a jump of
     ~1.25), walk 5.4 / sprint 8.91 / sneak 2.1 blocks/s (mobile feel),
     survival reach 7 (fun5, was 4.5), FOV 70 vertical, near plane 0.05,
     third-person boom 4.0 with collision shortening. */
  const EYE_H = 1.62, SNEAK_H = 1.50, SNEAK_EYE_H = 1.27;
  /* fun5: reach 4.5 -> 7 — Mark found building fiddly at arm's
     length; 7 blocks lets him place/break across a wall face or a
     small gap without re-positioning for every block. */
  const STEP_H = 0.6, REACH = 7, FOV_DEG = 70, NEAR_PLANE = 0.05;
  const TP_CAM_DIST = 4.0;
  const WALK_SPEED = 5.4, SPRINT_SPEED = 8.91, SNEAK_SPEED = 2.1; // gameplay-v1: pre-mech mobile feel (5.4 / x1.65 sprint / 2.1 sneak)
  const GRAVITY = 26, JUMP_APEX = 1.45;
  const JUMP_VEL = Math.sqrt(2 * GRAVITY * JUMP_APEX); // ~8.68, apex 1.45 (audit-fix-v1: 1.25 measured only ~1.15 in-game — 1-block ledge climbs felt like coin flips on a phone; 1.45 keeps 2-block walls unjumpable but makes the 1-block climb reliable)
  /* fun7i (2026-12-30, Mark's playtest video: building in FLY mode,
     the view kept rising on its own — "magától nyomja a jumpot"):
     fly altitude is a PURE function of the two deliberate fly inputs
     (the on-screen UP/DOWN buttons and their keyboard equivalents).
     The JUMP state is NOT a fly input any more: jumpHeld used to feed
     the fly target velocity directly, so every phantom/extra jump
     press (the joystick double-tap backup path re-firing on ordinary
     stick re-grabs) climbed the player ~2 blocks a time while he was
     only trying to build. */
  const FLY_SPEED = 7.5;
  function flyTargetVy(up, down) { return up ? FLY_SPEED : down ? -FLY_SPEED : 0; }
  /* fun7i: genuine double-TAP gesture tracker for the joystick. The
     old rule — "any stick re-grab within 450 ms of the previous grab
     is a double-tap" — counted ordinary building movement (short
     stick bursts, release, re-grab) as double-taps and fired the
     backup JUMP each time. A touch only counts as a TAP when it was
     short (<= maxDur) and near-still (peak magnitude <= maxMag);
     start() reports a double-tap only when the PREVIOUS touch ended
     as such a tap less than `window` ms ago. Drags never qualify. */
  function makeTapGesture(opts) {
    const o = Object.assign({ window: 450, maxDur: 250, maxMag: 0.35 }, opts || {});
    let downAt = -1, peak = 0, lastTapEnd = -1;
    return {
      start(now) {
        const dbl = lastTapEnd >= 0 && now - lastTapEnd < o.window;
        downAt = now; peak = 0;
        return dbl;
      },
      move(mag) { if (mag > peak) peak = mag; },
      end(now) {
        const tap = downAt >= 0 && now - downAt <= o.maxDur && peak <= o.maxMag;
        if (tap) lastTapEnd = now;
        downAt = -1; peak = 0;
        return tap;
      },
      reset() { downAt = -1; peak = 0; lastTapEnd = -1; }
    };
  }
  function fovForAspect(aspect, sprinting) {
    const a = Math.min(2.4, Math.max(0.3, Number(aspect) || 0.46));
    // 70 vertical in landscape; portrait widens (cap 84) so the
    // horizontal view stays playable on a phone held upright.
    const base = a >= 1 ? FOV_DEG : Math.min(84, FOV_DEG + (1 - a) * 24);
    return base + (sprinting ? 6 : 0);
  }
  /* swing-sync-v1 kept (Mark's speed-% sync): one swing cycle = one
     mining hit, period from total mining-speed multiplier, hit
     (sound/particles/crack) at SWING_IMPACT. Base feel is now the
     reference 300 ms swing at speed x1; exponent 0.55 keeps every
     tool tier visibly distinct, floor 75 ms stays readable. */
  const SWING_IMPACT = 0.5;
  function swingPeriod(speedMul) {
    const m = Math.max(0.25, Number(speedMul) || 1);
    return Math.min(0.55, Math.max(0.075, 0.30 / Math.pow(m, 0.55)));
  }
  /* mech-fix-v1 arm: ONE straight arm box rotating about the shoulder
     (no elbow bend, no torso twist — the pose1/chop2 bent-elbow pose
     was wrong vs the reference). Idle arm hangs straight down along
     the body, fist at hip height (GRIP_Y in shoulder-pivot space);
     walking swings it opposite the same-side leg. The held tool is
     RIGID in the fist: fixed handheld grip rotation (handle diagonal
     up-forward ~40deg, slight outward roll, scale 0.85) at every
     phase — only the shoulder angle animates. */
  const GRIP_Y = -0.52;
  const GRIP_X = 0.68, GRIP_Z = 0.45; // outward roll: head readable from behind // fixed handheld transform
  /* fun7n: TP held-item scales came DOWN across the board (Mark's
     2026-12-30 photo: the third-person held sprite loomed like a
     giant flat "vesszo" in front of the character). The fun7m bump
     (sprite 1.22 + TP scales .85-.95) made the TP pickaxe a
     1.04-unit near-square panel = ~58% of the avatar's height,
     face-on to the rear camera. TP now targets the reference
     proportion (long axis ~45-55% of avatar height): pickaxe .66
     (0.81 world), sword/axe/shovel .74 (0.90), bow .78 (0.95) —
     the .74/.78 live in game.js builders; FP scales are UNCHANGED
     (fpGearPose / makeToolFP / PIXEL_WORLD_H stay fun7m). */
  const PICK_SCALE_TP = 0.66, PICK_GRIP_FRAC = 0.34;
  const TOOL_HEAD_DIST = (0.68 - 0.22) * PICK_SCALE_TP; // fist -> head centre
  /* Shoulder swing curve: raise (wind-up) to peak at phase 0.35,
     strike down through impact at SWING_IMPACT=0.5, follow-through,
     recover to straight-down idle at 1. Sine-eased segments, so the
     strike segment is faster than the wind-up. First-person offsets
     follow the reference form: rotX/rotZ ~ -sin(sqrt(p)*pi) (peak
     near p=0.25, back to idle at p=1), rotY ~ -sin(p^2*pi). */
  const SWING_KEYS = [[0, 0], [0.35, -1.55], [0.5, -0.55], [0.62, -0.38], [1, 0]];
  function swingPose(phase) {
    const p = Math.max(0, Math.min(1, Number(phase) || 0));
    let i = 0;
    while (i < SWING_KEYS.length - 2 && p > SWING_KEYS[i + 1][0]) i++;
    const A = SWING_KEYS[i], B = SWING_KEYS[i + 1];
    const u = (p - A[0]) / (B[0] - A[0]);
    const e = 0.5 - 0.5 * Math.cos(u * Math.PI); // sine ease
    const s = Math.sin(Math.sqrt(p) * Math.PI);
    return { armX: A[1] + (B[1] - A[1]) * e, elbowX: 0,
             gripX: GRIP_X, gripZ: GRIP_Z, twist: 0,
             fpRotX: -1.0 * s, fpRotZ: -0.35 * s,
             fpRotY: -0.30 * Math.sin(p * p * Math.PI), fpY: 0, fpZ: 0 };
  }
  function poseAngles(walk, chop, phase, amp) {
    const w = Math.max(-1, Math.min(1, Number(walk) || 0));
    if (phase !== undefined && phase !== null) {
      const a = swingPose(phase);
      if (amp !== undefined && amp !== null)
        a.armX *= Math.max(0, Math.min(1, Number(amp) || 0));
      return a;
    }
    const c = Math.max(0, Math.min(1, Number(chop) || 0));
    if (c === 0) return { ...swingPose(0), armX: w * 0.9 }; // straight-arm walk swing
    return swingPose(SWING_IMPACT); // legacy chop>0 = impact pose
  }
  function handPos(walk, chop, phase, amp) {
    const a = poseAngles(walk, chop, phase, amp);
    return {
      x: -0.24, // anatomical right (model faces +z)
      y: 1.32 - 0.52 * Math.cos(a.armX) - 0.02 * Math.sin(a.armX),
      z: -0.52 * Math.sin(a.armX) + 0.02 * Math.cos(a.armX),
    };
  }
  // Handle direction in character space for poseTool angles (shoulder
  // pitch, grip pitch/roll, THREE Euler XYZ = Rx*Ry*Rz, handle +Y).
  function toolHandleDir(armX, gripX, gripZ) {
    const y1 = Math.cos(gripZ), x = -Math.sin(gripZ);
    const y2 = y1 * Math.cos(gripX), z2 = y1 * Math.sin(gripX);
    return { x, y: y2 * Math.cos(armX) - z2 * Math.sin(armX),
             z: y2 * Math.sin(armX) + z2 * Math.cos(armX) };
  }
  function toolHeadPos(walk, chop, phase, amp) {
    const a = poseAngles(walk, chop, phase, amp), h = handPos(walk, chop, phase, amp);
    const d = toolHandleDir(a.armX, a.gripX, a.gripZ);
    return { x: h.x + d.x * TOOL_HEAD_DIST, y: h.y + d.y * TOOL_HEAD_DIST,
             z: h.z + d.z * TOOL_HEAD_DIST };
  }
  /* mech-fix-v1 no-penetration: pressed flush against a wall the
     rigid tool head would visually enter the block at full swing
     amplitude (it does in the reference too, but Mark flagged it).
     Damp the shoulder amplitude by eye-to-face distance so the head
     stays in front of the face at every phase; full swing returns
     by ~0.7 blocks, well inside normal mining distance. */
  function swingClearance(faceDist) {
    const d = Number(faceDist);
    if (!Number.isFinite(d)) return 1;
    return Math.max(0.02, Math.min(1, (d - 0.29) / 0.40));
  }
  /* Crack overlay: exactly 10 stages (0-9) synced to break progress. */
  function crackStage(progress) {
    const p = Math.max(0, Math.min(1, Number(progress) || 0));
    return Math.min(9, Math.floor(p * 10));
  }
  /* crack-visual-v2 (Mark 2026-12-22: "repedés nagyon gagyi"):
     stuck-fix-v1 solved dark-cave visibility with a thick cream halo
     on a 64px canvas — readable but cartoonish, it ruined the block
     look. Now: 128px canvas, natural branching cracks radiating from
     impact points, tapered segments, dark core with only a whisper of
     light edge (alpha 0.32) so it still reads on dark stone without
     the halo look. Unlit material keeps cave darkness from dimming. */
  function crackStyle(stage) {
    const st = Math.max(0, Math.min(9, stage | 0));
    return { lines: 2 + st, canvas: 128, reach: 0.34 + st * 0.07,
             haloColor: 'rgba(255,250,235,0.32)', haloWidth: 3.4,
             coreColor: 'rgba(12,9,7,0.88)', coreWidth: 1.9,
             branchDepth: 2, taper: 0.62,
             opacity: 1, polygonOffsetFactor: -4,
             /* fun7u: the overlay is a PLANE exactly the block's face
                (faceSize 1 x 1), centred on the struck face — no box,
                so no crack web can ever float on an air-facing side
                of a slightly larger cube (Mark's 2026-12-31 video). */
             faceSize: 1, faceOffset: 0.502,
             renderOrder: 3 };
  }
  /* fun7u: map a raycast face normal to the crack plane's placement:
     centre offset (half a cell + a hair along the normal, matching
     crackStyle().faceOffset) and the Euler orientation of a +z-facing
     plane. One source for the player loop and the NPC miners. */
  function crackFace(nx, ny, nz) {
    const o = 0.502;
    if (nx > 0) return { ox: o, oy: 0, oz: 0, rx: 0, ry: Math.PI / 2 };
    if (nx < 0) return { ox: -o, oy: 0, oz: 0, rx: 0, ry: -Math.PI / 2 };
    if (ny > 0) return { ox: 0, oy: o, oz: 0, rx: -Math.PI / 2, ry: 0 };
    if (ny < 0) return { ox: 0, oy: -o, oz: 0, rx: Math.PI / 2, ry: 0 };
    if (nz < 0) return { ox: 0, oy: 0, oz: -o, rx: 0, ry: Math.PI };
    return { ox: 0, oy: 0, oz: o, rx: 0, ry: 0 };
  }
  function heldPlacement(aspect) {
    const a = Math.min(2.4, Math.max(0.3, Number(aspect) || 0.46));
    const dist = 0.78, halfH = Math.tan(29 * Math.PI / 180) * dist, halfW = halfH * a;
    return { x: Math.min(0.30, halfW * 0.55), y: -halfH * 0.66, z: -dist,
             scale: a < 0.7 ? 0.52 : 0.62, halfW, halfH };
  }
  /* fun7k (2026-12-30, Mark, with his Minecraft screenshots): the
     HELD-MODEL layer. His point was never the inventory icons — it is
     how a weapon/tool looks IN THE CHARACTER'S HAND in the world:
     sword diagonal low-right, tool gripped by its handle, bow with a
     draw animation, shield in the other hand, and other players seen
     holding what they hold. The SYSTEM (per-item 3D model + grip
     transform for first AND third person + animations) follows that
     pattern; every mesh is still built from the game's OWN itemForm
     boxes — no external model or texture is used anywhere.
     heldPose(id) is the ONE source for the grip transform of every
     holdable id: a category (how the thing is held) plus the FP
     viewmodel transform and the TP in-fist rotation. Gear weapons and
     pickaxe tiers are not ids, so fpGearPose(name) covers them in the
     same table style. The world/ground forms do NOT change: heldDetail
     boxes are an extra layer only the hand meshes add. */
  const HELD_CATEGORIES = ['block', 'panel', 'torch', 'plant', 'post', 'rod',
                           'ingot', 'food', 'bundle', 'flat', 'bucket'];
  const ITEM_HELD_CAT = {
    101: 'rod',    // Stick: gripped like a wand/rod
    102: 'food', 103: 'food', 104: 'food', 156: 'food',
    105: 'ingot', 106: 'ingot',
    107: 'bundle', // Wheat sheaf
    108: 'rod',    // Arrow
    109: 'block',  // Wool bale is cube-shaped
    110: 'flat',   // Secret Compass lies flat in the palm
    154: 'bundle', // Charcoal lumps
    155: 'food',   // Raw Meat: held like food (it is not edible raw)
    157: 'bucket', 158: 'bucket',
  };
  function heldCategory(id) {
    if (ITEMS[id]) return ITEM_HELD_CAT[id] || null;
    if (!BLOCKS[id]) return null;
    if (id === 28) return 'torch';
    if (id === 23) return 'plant';
    if (id === 139) return 'post';
    if (doorInfo(id) || gateInfo(id) || isLadderId(id) || id === 151) return 'panel';
    const f = itemForm(id);
    if (f) { // a shape thin in exactly one horizontal axis reads as a panel
      let x0 = 1, z0 = 1, x1 = 0, z1 = 0;
      for (const b of f.boxes) {
        x0 = Math.min(x0, b[0]); z0 = Math.min(z0, b[2]);
        x1 = Math.max(x1, b[3]); z1 = Math.max(z1, b[5]);
      }
      const thinX = x1 - x0 <= 0.24, thinZ = z1 - z0 <= 0.24;
      if (thinX !== thinZ) return 'panel';
    }
    return 'block';
  }
  /* FP transforms live in viewmodel space (the heldGroup sits at
     heldPlacement(); +x right, +y up, -z forward). TP rotation is the
     in-fist Euler for the character model's right arm grip point. */
  const HELD_POSES = {
    block:  { pos: [0, 0.04, -0.32],    rot: [0.35, 0.55, 0],    scale: 1,    tpRot: [0.3, 0.5, 0] },
    panel:  { pos: [0, 0.10, -0.34],    rot: [0.12, 0.30, 0],    scale: 1.05, tpRot: [0.2, 0.4, 0] },
    torch:  { pos: [0.02, 0.08, -0.30], rot: [0.55, 0.25, 0.18], scale: 1,    tpRot: [0.5, 0.3, 0.1] },
    plant:  { pos: [0, 0.02, -0.30],    rot: [0.30, 0.50, 0],    scale: 1,    tpRot: [0.3, 0.5, 0] },
    post:   { pos: [0, 0.05, -0.32],    rot: [0.30, 0.50, 0],    scale: 1,    tpRot: [0.3, 0.5, 0] },
    rod:    { pos: [0.03, -0.04, -0.28], rot: [0.85, 0.15, 0.55], scale: 1,   tpRot: [0.8, 0.2, 0.4] },
    ingot:  { pos: [0, -0.01, -0.30],   rot: [0.55, 0.60, 0.08], scale: 1,    tpRot: [0.4, 0.5, 0] },
    food:   { pos: [0, 0.03, -0.28],    rot: [0.40, 0.50, 0],    scale: 1,    tpRot: [0.3, 0.5, 0] },
    bundle: { pos: [0, 0.03, -0.30],    rot: [0.40, 0.55, 0],    scale: 1,    tpRot: [0.3, 0.5, 0] },
    flat:   { pos: [0, 0.02, -0.30],    rot: [0.60, 0.50, 0],    scale: 1,    tpRot: [0.5, 0.5, 0] },
    bucket: { pos: [0, -0.03, -0.32],   rot: [0.22, 0.50, 0],    scale: 1,    tpRot: [0.2, 0.5, 0] },
  };
  function heldPose(id) {
    const cat = heldCategory(id);
    if (!cat) return null;
    const p = HELD_POSES[cat];
    return { cat, pos: p.pos.slice(), rot: p.rot.slice(), scale: p.scale, tpRot: p.tpRot.slice() };
  }
  /* Detail layer for the HAND model only (unit-space boxes, same
     convention as ITEM_FORMS: [x0,y0,z0,x1,y1,z1,colour]). The placed
     and ground forms never see these — fun7f/g form equality is
     untouched; the hand version just gains the small parts a bare box
     layout cannot say: a door's knob, a chest's latch, the furnace
     grate, a grip wrap on the stick, scores on the bread. */
  function heldDetail(id) {
    switch (id) {
      case 101: return [[0.43, 0.06, 0.43, 0.57, 0.20, 0.57, 0x6b4a2a]]; // stick grip wrap
      case 102: return [[0.50, 0.50, 0.42, 0.80, 0.60, 0.56, 0x3d7a2a]]; // apple leaf
      case 103: return [[0.24, 0.36, 0.30, 0.40, 0.43, 0.70, 0xf3d9a4],  // bread scores
                        [0.50, 0.36, 0.30, 0.66, 0.43, 0.70, 0xf3d9a4]];
      case 105: case 106: return [[0.20, 0.20, 0.36, 0.80, 0.26, 0.64, id === 105 ? 0xf2f2f2 : 0xfff3b0]]; // ingot top bevel
      case 155: case 156: return [[0.14, 0.32, 0.24, 0.78, 0.40, 0.76, 0xf3d9c8]]; // meat fat cap
      case 157: case 158: return [[0.10, 0.52, 0.44, 0.20, 0.68, 0.56, 0x8f8f8f],  // bucket handle mounts
                                  [0.80, 0.52, 0.44, 0.90, 0.68, 0.56, 0x8f8f8f]];
      case 24: case 148: return [[0.44, 0.44, 0.94, 0.56, 0.64, 1.03, 0xffd740],  // chest gold latch
                                 [0.02, 0.60, 0.94, 0.98, 0.66, 1.01, 0x2e1c05]]; // lid line
      case 153: return [[0.30, 0.16, 0.94, 0.38, 0.54, 1.02, 0x14100c],  // furnace grate bars
                        [0.46, 0.16, 0.94, 0.54, 0.54, 1.02, 0x14100c],
                        [0.62, 0.16, 0.94, 0.70, 0.54, 1.02, 0x14100c]];
    }
    const di = doorInfo(id);
    if (di) { // knob proud of the broad face, on the opening edge
      return di.plane === 'x'
        ? [[0.76, 0.44, 0.36, 0.88, 0.56, 0.64, 0x4a2f14]]
        : [[0.36, 0.44, 0.76, 0.64, 0.56, 0.88, 0x4a2f14]];
    }
    return [];
  }
  /* FP transforms for the things that are not ids: gear weapons and
     the pickaxe tiers. Values are the hand-tuned ones buildHeld used
     inline (sword diagonal low-right, pickaxe steep diagonal); the
     table makes them one testable source. Axe/shovel gear is built
     in-place by its builder, so its pose is the identity. */
  function fpGearPose(name) {
    if (name === 'pickaxe') return { pos: [0.06, -0.09, -0.08], rot: [-0.30, 0.05, 0.80], scale: 0.75 };
    if (typeof name === 'string' && name.endsWith('sword'))
      return { pos: [0.01, -0.03, -0.10], rot: [-0.18, 0.28, 0.62], scale: 0.95 };
    if (name === 'Longbow') return { pos: [0, 0, 0], rot: [0, 0, 0], scale: 1 };
    if (typeof name === 'string' && (name.endsWith('axe') || name.endsWith('shovel')))
      return { pos: [0, 0, 0], rot: [0, 0, 0], scale: 1 };
    return null;
  }
  /* Bow draw: t 0..1 while MINE is held with the Longbow. The string
     and the nocked arrow travel toward the player, the bow tips back
     a touch and rises slightly — continuous, and `stage` gives the
     classic 3-step read (0 none, 1..3 drawing, 4 full). Pulls are
     monotonic in t; releasing resets t to 0 (game-side timer). */
  function bowDrawPose(t) {
    const u = Math.max(0, Math.min(1, Number(t) || 0));
    const e = u * u * (3 - 2 * u); // smoothstep: slow start, firm end
    return { t: u, stringPull: 0.14 * e, arrowPull: 0.14 * e,
             rotX: -0.07 * e, posY: 0.02 * e, posZ: 0.045 * e,
             stage: u <= 0 ? 0 : Math.min(4, 1 + Math.floor(u * 3.999)) };
  }
  /* Eating: the food rises from its held pose toward the face and
     dips in small nibbles, then settles back. raise is 0 at both ends
     (the pose is a pure overlay on the food's heldPose). */
  function eatPose(t) {
    const u = Math.max(0, Math.min(1, Number(t) || 0));
    const raise = (u <= 0 || u >= 1) ? 0 : Math.pow(Math.sin(Math.PI * u), 0.7);
    const nibble = (u > 0.22 && u < 0.82) ? Math.sin(u * 34) * 0.012 * raise : 0;
    return { raise, dY: 0.17 * raise + nibble, dZ: 0.15 * raise,
             dRotX: -0.55 * raise, centre: 0.62 * raise };
  }
  /* FP off-hand shield: t 0 = resting low-left at the frame edge,
     t 1 = raised into the block stance (the SNEAK guard). */
  function shieldPose(t) {
    const u = Math.max(0, Math.min(1, Number(t) || 0));
    const e = u * u * (3 - 2 * u);
    const L3 = (a, b) => [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e];
    return { pos: L3([-0.34, -0.30, -0.62], [-0.185, -0.10, -0.50]),
             rot: L3([0.20, -0.42, 0.06], [0.04, -0.10, 0]) };
  }

  /* fun7l (2026-12-30, Mark, with a screenshot of his hero holding the
     Diamond sword: "Kard nem olyan pixeles mint a Minecraft ban"):
     PIXEL HELD MODELS. The fun7k hand models were smooth shaded boxes
     and tapered cylinders — a glossy blade, not the chunky stepped
     silhouette the reference's items have. The TECHNIQUE is the
     reference's (a flat pixel drawing extruded thin), but every
     drawing below is OUR OWN 16x16 design on our own palettes — no
     external sprite or texture is used anywhere.
     PIXEL_GRIDS[kind] is rows top->bottom of palette keys;
     PIXEL_PALETTES[kind][tier] maps keys to colours (the tier system
     re-skins the same silhouette: a wood sword and a diamond sword
     share a shape, never a colour). pixelModel() merges each row's
     runs into boxes in PIXEL units (x right, y up from the grid's
     bottom-left, depth centred on 0), so game.js builds the mesh once
     per (kind, tier) and only transforms it per frame — the ghost
     system's performance rule. grip is the fist point in pixel coords;
     anchors carry the bow's string column / arrow row for the FP draw
     build. The world forms, ground pickups and ghost are untouched:
     this layer only feeds HAND surfaces (FP viewmodel, hero, peers).
     fun7m (2026-12-30, Mark: "Alakul alakul de meg nem az igazi,
     finomitsd"): the drawings were REDRAWN bolder — wider blades with
     a dark outline side (new D key on the sword), a 10px crossguard,
     a two-row pickaxe head band with thicker prongs, a bigger axe
     head, a wider shovel blade, two-pixel bow limbs — and the tier
     palettes were re-spread (bigger light/mid/dark distance per
     material, so the tier reads at a glance). Extrusion depth is now
     per kind (PIXEL_DEPTHS: 3px for the bladed tools, 2 for bow and
     stick) and game.js renders the sprite larger (PIXEL_WORLD_H
     1.06 -> 1.22) with bigger FP/TP scales, so the held item fills
     the lower-right of the view like the reference. Same rule as
     fun7l: our own drawings and palettes only, no external asset. */
  const PIXEL_GRIDS = {
    sword: [
      '.......EB.......',
      '......EBFB......',
      '......EBFBD.....',
      '......EBFBD.....',
      '......EBFBD.....',
      '......EBFBD.....',
      '......EBFBD.....',
      '......EBFBD.....',
      '......EBFBD.....',
      '......EBFBD.....',
      '...GGGGJJGGGG...',
      '....GGGJJGGG....',
      '.......HW.......',
      '.......WH.......',
      '.......HW.......',
      '......PPPP......',
    ],
    pickaxe: [
      '.....LLLLLL.....',
      '...LLMMMMMMLL...',
      '..LMMM....MMML..',
      '..LM........ML..',
      '...MD..HH..DM...',
      '...D...HH...D...',
      '.......CC.......',
      '.......HH.......',
      '.......WW.......',
      '.......HH.......',
      '.......WW.......',
      '.......HH.......',
      '.......WW.......',
      '.......HH.......',
      '.......WW.......',
      '.......HH.......',
    ],
    axe: [
      '................',
      '........PPMMMME.',
      '.......PPPMMMMME',
      '.......PPPMMMMME',
      '........PPMMMME.',
      '........PPMMME..',
      '.......HH.MME...',
      '.......HH.......',
      '.......WW.......',
      '.......HH.......',
      '.......WW.......',
      '.......HH.......',
      '.......WW.......',
      '.......HH.......',
      '.......WW.......',
      '.......HH.......',
    ],
    shovel: [
      '....LLMMMMDD....',
      '....LMMMMMMD....',
      '....LMMMMMMD....',
      '.....LMMMMD.....',
      '......LMMD......',
      '.......CC.......',
      '.......HH.......',
      '.......WW.......',
      '.......HH.......',
      '.......WW.......',
      '.......HH.......',
      '.......WW.......',
      '.......HH.......',
      '......GGGG......',
      '......G..G......',
      '......GGGG......',
    ],
    bow: [
      '....WWS.........',
      '...WW.S.........',
      '..WW..S.........',
      '..WW..S.........',
      '..WW..S.........',
      '..WW..S.........',
      '..WW..S.........',
      '..WWFFAAAAAAAATT',
      '..WW..S.........',
      '..WW..S.........',
      '..WW..S.........',
      '..WW..S.........',
      '..WW..S.........',
      '..WW..S.........',
      '...WW.S.........',
      '....WWS.........',
    ],
    stick: [
      '..............HH',
      '.............HH.',
      '............WW..',
      '...........HH...',
      '..........HH....',
      '.........WW.....',
      '........HH......',
      '.......HH.......',
      '......WW........',
      '.....HH.........',
      '....HH..........',
      '...WW...........',
      '..HH............',
      '.HH.............',
      'HH..............',
      'H...............',
    ],
  };
  const PIXEL_PALETTES = {
    sword: {
      'Wood sword':    { E: 0xe8c98a, B: 0xa87c4c, F: 0x6e4f2a, D: 0x4e3517, G: 0x5d4023, J: 0xc9a24d, H: 0x4a2e16, W: 0x77572e, P: 0x5d4023 },
      'Stone sword':   { E: 0xe2e2da, B: 0x9d9d97, F: 0x5f5f5a, D: 0x3d3d3a, G: 0x7a5a33, J: 0xbdbdb4, H: 0x54381e, W: 0x6d4c2f, P: 0x7a5a33 },
      'Iron sword':    { E: 0xffffff, B: 0xcfe0ec, F: 0x7e97a8, D: 0x4c6070, G: 0xd9ab3c, J: 0x2f6fb2, H: 0x3d2817, W: 0xc9a24d, P: 0xc9a24d },
      'Crystal sword': { E: 0xd8fff8, B: 0x3fe0d4, F: 0x14857e, D: 0x0b4f52, G: 0x7a4fd0, J: 0xff4fc8, H: 0x2e2050, W: 0x7a4fd0, P: 0x7a4fd0 },
      'Gold sword':    { E: 0xfff7ae, B: 0xffcf3d, F: 0xc78d12, D: 0x8a5f08, G: 0x7a5c14, J: 0xff6a3d, H: 0x4a3421, W: 0x7a5c14, P: 0x7a5c14 },
      'Diamond sword': { E: 0xf2ffff, B: 0x6ff3ff, F: 0x25b3d9, D: 0x14708c, G: 0x46555f, J: 0xffffff, H: 0x2c383e, W: 0x46555f, P: 0x46555f },
    },
    pickaxe: {
      wood:    { L: 0xf2b25c, M: 0x9b5b29, D: 0x5d3416, C: 0xc07f3e, H: 0x8a5a33, W: 0x54381e },
      stone:   { L: 0xd4dae2, M: 0x71757f, D: 0x3f4249, C: 0x888f99, H: 0x8a5a33, W: 0x494c52 },
      iron:    { L: 0xffffff, M: 0xbfcfdd, D: 0x46586a, C: 0x71859a, H: 0x8a5a33, W: 0x5f7488 },
      gold:    { L: 0xfff28c, M: 0xf5b400, D: 0x8f4f06, C: 0xffc933, H: 0x8a5a33, W: 0x8f4f06 },
      diamond: { L: 0xc8ffff, M: 0x10d4da, D: 0x0f6a72, C: 0x3df2f7, H: 0x8a5a33, W: 0x0f6a72 },
      aurora:  { L: 0x7dffe6, M: 0x934aff, D: 0x3d1470, C: 0x70309b, H: 0x8a5a33, W: 0x70309b },
    },
    axe: {
      'Wood axe':  { M: 0x9b5b29, E: 0xe0a45c, P: 0x6e421e, H: 0x7a4a26, W: 0x4e3016 },
      'Stone axe': { M: 0x8d8d8d, E: 0xdededa, P: 0x5a5a5a, H: 0x7a4a26, W: 0x4e3016 },
      'Iron axe':  { M: 0xc6deec, E: 0xffffff, P: 0x77808f, H: 0x7a4a26, W: 0x4e3016 },
    },
    shovel: {
      'Wood shovel':  { L: 0xe0a45c, M: 0x9b5b29, D: 0x5d3416, C: 0xb47c41, H: 0x7a4a26, W: 0x4e3016, G: 0x6e421e },
      'Stone shovel': { L: 0xdededa, M: 0x8d8d8d, D: 0x4a4a4a, C: 0x777e89, H: 0x7a4a26, W: 0x4e3016, G: 0x6e421e },
      'Iron shovel':  { L: 0xffffff, M: 0xc6deec, D: 0x77808f, C: 0x75889a, H: 0x7a4a26, W: 0x4e3016, G: 0x6e421e },
    },
    bow: { 'Longbow': { W: 0xa06a30, S: 0xffe6bc, F: 0xf2f2f2, A: 0xffd989, T: 0xd8d8d8 } },
    stick: { 'stick': { H: 0xa9743f, W: 0x5d3a1e } },
  };
  const PIXEL_GRIPS = { sword: [7.5, 2], pickaxe: [7.5, 4], axe: [7.5, 5], shovel: [7.5, 5], bow: [2.5, 7.5], stick: [4, 4.5] };
  const PIXEL_DEPTH = 2; // default pixels thick — a flat drawing extruded, never a slab
  /* fun7m: the bladed tools extrude 3px — a chunkier read in the hand;
     the bow and the stick stay at the slim 2px. */
  const PIXEL_DEPTHS = { sword: 3, pickaxe: 3, axe: 3, shovel: 3, bow: 2, stick: 2 };
  const _pixelCache = new Map();
  function pixelModel(kind, tier, exclude) {
    const grid = PIXEL_GRIDS[kind];
    const pal = PIXEL_PALETTES[kind] && PIXEL_PALETTES[kind][tier];
    if (!grid || !pal) return null;
    const ex = exclude && exclude.length ? [...exclude].sort().join('') : '';
    const key = kind + '|' + tier + '|' + ex;
    if (_pixelCache.has(key)) return _pixelCache.get(key);
    const skip = new Set(exclude || []);
    const boxes = [];
    for (let r = 0; r < 16; r++) {
      const row = grid[r], y = 15 - r;
      let c = 0;
      while (c < 16) {
        const ch = row[c];
        if (ch === '.' || skip.has(ch) || pal[ch] == null) { c++; continue; }
        let c2 = c + 1;
        while (c2 < 16 && row[c2] === ch) c2++;
        boxes.push([c, y, c2, y + 1, pal[ch]]);
        c = c2;
      }
    }
    const model = { kind, tier, w: 16, h: 16, depth: PIXEL_DEPTHS[kind] || PIXEL_DEPTH,
                    grip: (PIXEL_GRIPS[kind] || [8, 4]).slice(), boxes,
                    anchors: kind === 'bow' ? { stringX: 6.5, arrowY: 8.5 } : null };
    _pixelCache.set(key, model);
    return model;
  }
  /* Which hotbar ITEM ids get a pixel hand model instead of their
     form boxes: only the Stick — its "form" was a plain rod, and the
     pixel drawing (a diagonal wand with grip wraps) is the same rod
     with the reference's chunk. Blocks keep their form (it IS their
     world shape); gear/pickaxes go through pixelModel by name. */
  const HELD_PIXEL_ITEMS = { 101: 'stick' };
  function pixelKindFor(id) { return HELD_PIXEL_ITEMS[id] || null; }

  // Local progression: no cash value. UTC date keys prevent duplicate daily claims
  // within the same save; this is intentionally not an authoritative economy.
  const EXPEDITIONS = [
    { id: 'mine', icon: '⛏️', name: 'Deep Digger', stat: 'mined', goal: 20, reward: 90 },
    { id: 'build', icon: '🧱', name: 'Base Builder', stat: 'placed', goal: 12, reward: 80 },
    { id: 'logs', icon: '🌲', name: 'Timber Trail', stat: 'logs', goal: 5, reward: 60 },
    { id: 'xp', icon: '✨', name: 'Level Trail', stat: 'xp', goal: 45, reward: 85 },
  ];
  const MARKET = [
    { id: 'rations', icon: '🍎', name: 'Explorer Rations', desc: '3 apples + 2 bread', cost: 45, blocks: { 102: 3, 103: 2 } },
    { id: 'materials', icon: '🧱', name: 'Workshop Supplies', desc: '16 brick + 16 planks', cost: 80, blocks: { 9: 16, 7: 16 } },
    { id: 'lanterns', icon: '💡', name: 'Trail Lights', desc: '12 glow blocks', cost: 110, blocks: { 14: 12 } },
  ];
  function dayKey(date = new Date()) { return date.toISOString().slice(0, 10); }
  function statValue(s, stat) {
    return Math.max(0, Number(stat === 'xp' ? s.xp : s.stats[stat]) || 0);
  }
  function ensureExpeditions(s, date = new Date()) {
    const day = dayKey(date);
    // Never "roll back" the day if a device clock goes backwards.
    if (s.expedition && s.expedition.day >= day &&
        s.expedition.baseline && s.expedition.claimed) return s.expedition;
    const baseline = Object.fromEntries(EXPEDITIONS.map(q => [q.stat, statValue(s, q.stat)]));
    s.expedition = { day, baseline, claimed: {} };
    return s.expedition;
  }
  function expeditionProgress(s, q, date = new Date()) {
    const e = ensureExpeditions(s, date);
    return Math.min(q.goal, Math.max(0, statValue(s, q.stat) - (Number(e.baseline[q.stat]) || 0)));
  }
  function claimExpedition(s, id, date = new Date()) {
    const q = EXPEDITIONS.find(q => q.id === id);
    const e = ensureExpeditions(s, date);
    if (!q || e.claimed[id] || expeditionProgress(s, q, date) < q.goal) return false;
    e.claimed[id] = true; s.coins += q.reward;
    return true;
  }
  function claimDaily(s, date = new Date()) {
    const day = dayKey(date);
    if (s.lastDaily && s.lastDaily >= day) return null;
    const yesterday = dayKey(new Date(date.getTime() - 86400000));
    s.dailyStreak = s.lastDaily === yesterday ? Math.min(7, (s.dailyStreak || 1) + 1) : 1;
    s.lastDaily = day;
    const coins = 100 + (s.dailyStreak - 1) * 15;
    s.coins += coins; s.inv[14] = (s.inv[14] || 0) + 16;
    const items = { 14:16 };
    if (s.dailyStreak >= 3) { s.inv[102]=(s.inv[102]||0)+2; items[102]=2; }
    if (s.dailyStreak >= 5) { s.inv[7]=(s.inv[7]||0)+32; items[7]=32; }
    if (s.dailyStreak >= 7) { s.inv[20]=(s.inv[20]||0)+4; items[20]=4; }
    return { coins, streak: s.dailyStreak, items };
  }
  function buyMarket(s, id) {
    const offer = MARKET.find(o => o.id === id);
    if (!offer || !Number.isFinite(s.coins) || s.coins < offer.cost) return false;
    spendPaid(s, offer.cost); // fun6: market spending burns Stars-taint first
    s.coins -= offer.cost;
    for (const [id, count] of Object.entries(offer.blocks)) s.inv[id] = (s.inv[id] || 0) + count;
    return true;
  }

  function defaultState() {
    return {
      v: 1, worldVersion: WORLD_VERSION, coins: 0, tool: 'hand', picks: {}, skin: 'default', pet: null,
      worlds: { meadow: { seed: 20261220, edits: {} } },
      worldKind: 'meadow', unlockedSky: false, mpOff: true, playerName: '', appearance:'default', wardrobe:{freeClaimed:false,minedBaseline:0,freeOwned:[]},
      inv: { 2: 32, 7: 16, 8: 8, 3: 16, 5: 4, 102: 3 },
      stats: { mined: 0, placed: 0, diamonds: 0, gold: 0, logs: 0, booms: 0, chests: 0, cave: 0, kings: 0, stars: 0, golems: 0, secrets: 0 },
      tutorialDone: false, chestDay: '', hp: 20, hunger: 20, xp: 0,
      expedition: null, dailyStreak: 0, first60: {step:0,done:false,skipped:false,stone:0,placed:0}, questsDone: {}, lastDaily: '', owned: {}, eventReceipts:{}, eventOwned:{}, sound: true,
      chain: {step:0,counts:{},done:false,finalPaid:false}, dailyCh: null, dailyChStreak: 0, dailyChLastDone: '', milestones: {},
      week: null, secretsFound: [], traders: {}, fun7Bed: null,
    };
  }

  // Both boundaries are winter dates in Budapest (UTC+1).
  const winterStart=Date.parse('2026-12-21T00:00:00+01:00');
  const winterEnd=Date.parse('2027-01-04T00:00:00+01:00');
  function winterDay(now=Date.now()){
    return now>=winterStart&&now<winterEnd?1+Math.floor((now-winterStart)/86400000):0;
  }
  function winterProgress(s,now=Date.now()){
    const day=winterDay(now);
    if(!day)return null;
    const event=s.winter26??={days:{},track:false};
    const daily=event.days[day]??={mask:0,opened:false};
    const count=[1,2,4,8,16].filter(bit=>daily.mask&bit).length;
    return {day,count,daily,event};
  }
  function winterReward(s,day,slot,now=Date.now()){
    const state=winterProgress(s,now);
    if(!state||state.day!==day||!Number.isInteger(slot)||slot<0||slot>5)return null;
    const d=state.daily;
    if(slot===5){
      if(d.opened)return null;
      d.opened=true;
      s.coins+=50;
      s.inv[102]=(s.inv[102]||0)+3;
      return {coins:50,apples:3};
    }
    const bit=1<<slot;
    if(d.mask&bit)return null;
    d.mask|=bit;
    const complete=d.mask===31;
    const unlock=complete&&!s.owned.skin_holly;
    if(unlock)s.owned.skin_holly=true;
    const coins=complete?120:20;
    s.coins+=coins;
    return {coins,unlock,complete,count:state.count+1};
  }

  // snow-fix-v1: precipitation visibility + cycle. Bug was rainPts.visible
  // only for 'rain', so Christmas snow particles never rendered.
  const SNOW={count:650,size:.26,opacity:.95,fall:2.6,sway:.55,area:42,height:26};
  function precipVisible(w,sheltered){return (w==='rain'||w==='snow')&&!sheltered;}
  // seconds until next weather flip; winter event = mostly snow, brief clear
  function weatherCycle(w,winter,r=Math.random()){
    if(winter)return w==='snow'?70+r*50:14+r*12;
    return w==='clear'?95+r*80:24+r*14;
  }

  /* place-fix-v1 (Mark 2026-12-22: "csomószor nem érzékeli ha blokkot
     akarok építeni"): third-person targeting used to require the eye
     ray to hit the EXACT same cell as the camera ray — looking down
     at the ground / at corners the two rays hit neighbouring cells,
     so the target was silently dropped and PLACE did nothing.
     Now: the crosshair (camera) ray is primary in third person,
     validated only for reach-from-eye and a clear line from the
     eyes; the eye ray is the fallback; and a small aim-assist cone
     (±~2°) catches near-misses at block edges in both views. */
  function norm3(x, y, z) { const m = Math.hypot(x, y, z) || 1; return [x / m, y / m, z / m]; }
  function targetBlockAt(get, eye, cam, dir, third, reach) {
    reach = reach || REACH;
    const [dx, dy, dz] = norm3(dir.x, dir.y, dir.z);
    if (third && cam) {
      const camDist = Math.hypot(cam.x - eye.x, cam.y - eye.y, cam.z - eye.z);
      const hit = raycast(get, cam.x, cam.y, cam.z, dx, dy, dz, camDist + reach + 0.5);
      if (hit) {
        const px = cam.x + dx * hit.dist, py = cam.y + dy * hit.dist, pz = cam.z + dz * hit.dist;
        const ex = px - eye.x, ey = py - eye.y, ez = pz - eye.z;
        const len = Math.hypot(ex, ey, ez);
        if (len <= reach + 0.5 && len > 0.001) {
          const [ux, uy, uz] = norm3(ex, ey, ez);
          const blocked = raycastSolid(get, eye.x, eye.y, eye.z, ux, uy, uz, len);
          // clear line from eyes to the aimed surface (0.55 tolerance:
          // the aimed cell itself / its neighbour lip may register)
          if (blocked === Infinity || blocked >= len - 0.55) {
            hit.dist = len; hit.via = 'camera'; return hit;
          }
        }
      }
    }
    const eyeHit = raycast(get, eye.x, eye.y, eye.z, dx, dy, dz, reach);
    if (eyeHit) { eyeHit.via = 'eye'; return eyeHit; }
    // aim assist: near-miss cone around the look direction (edges/corners)
    const up = Math.abs(dy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let px = dy * up[2] - dz * up[1], py = dz * up[0] - dx * up[2], pz = dx * up[1] - dy * up[0];
    [px, py, pz] = norm3(px, py, pz);
    const qx = dy * pz - dz * py, qy = dz * px - dx * pz, qz = dx * py - dy * px;
    let best = null;
    for (const a of [-0.035, 0, 0.035]) for (const b of [-0.035, 0, 0.035]) {
      if (!a && !b) continue;
      const [vx, vy, vz] = norm3(dx + px * a + qx * b, dy + py * a + qy * b, dz + pz * a + qz * b);
      const h = raycast(get, eye.x, eye.y, eye.z, vx, vy, vz, reach);
      if (h && (!best || h.dist < best.dist)) best = h;
    }
    if (best) best.via = 'assist';
    return best;
  }
  /* Where a placed block would go + why not. Replaceable: air, water,
     passable decor (flowers/torch). Never inside the player body. */
  function placementFor(hit, get, player, id) {
    if (!hit) return { ok: false, reason: 'no-target' };
    const x = hit.x + hit.nx, y = hit.y + hit.ny, z = hit.z + hit.nz;
    if (!inBounds(x, y, z)) return { ok: false, reason: 'bounds', x, y, z };
    const cur = get(x, y, z);
    const replaceable = !cur || cur === 17 || (BLOCKS[cur] && (BLOCKS[cur].liquid || BLOCKS[cur].passable));
    if (!replaceable) return { ok: false, reason: 'occupied', x, y, z };
    if (!(BLOCKS[id] && BLOCKS[id].passable) && player) {
      if (BLOCKS[id] && BLOCKS[id].boxes) {
        const planned = (bx, by, bz) => bx === x && by === y && bz === z ? id : 0;
        if (aabbCollides(planned, player)) return { ok: false, reason: 'player', x, y, z };
      } else {
        const r = PLAYER_R;
        if (x + 1 > player.x - r && x < player.x + r &&
            z + 1 > player.z - r && z < player.z + r &&
            y + 1 > player.y && y < player.y + PLAYER_H)
          return { ok: false, reason: 'player', x, y, z };
      }
    }
    return { ok: true, x, y, z };
  }

  /* fun7g (2026-12-29, napi javítási kör 1. tétel): ONE placement
     plan for BOTH the actual placement and the PLACE-mode ghost.
     The fun7f audit left one named gap: the ghost was a full-cube
     outline for every item, so the player could not see the slab's
     half height, the stair's direction or the flower's plant shape
     before committing. placementPlan() is the old game.js fun7Plan
     logic moved here verbatim (same variant derivation from the
     struck face + the player's facing: slabTopForHit, stairDirFor,
     doorBaseForFacing, gateBaseForHit, ladderIdForHit,
     bedHeadDelta), extended to plain blocks via placementFor, so
     the ghost and PLACE can never disagree again. Returns:
       null                      — hand item (ITEMS): nothing to place
       { ok:false, reason, ... } — cannot place (x/y/z of the first
                                   planned cell when there is one,
                                   plus `cells` for shaped plans)
       { ok:true, cells }        — cells = [{x,y,z,id}] with the
                                   FINAL variant ids that will land.
     `pos` is the player position {x,y,z}; (fx,fz) the horizontal
     facing unit vector. */
  function planReplaceable(get, x, y, z) {
    if (!inBounds(x, y, z)) return false;
    const cur = get(x, y, z);
    return !cur || cur === 17 || !!(BLOCKS[cur] && (BLOCKS[cur].liquid || BLOCKS[cur].passable));
  }
  function isShapedId(id) { return (id >= 79 && id <= 88) || (id >= 111 && id <= 151); }
  function placementPlan(hit, get, pos, fx, fz, id) {
    if (ITEMS[id]) return null;
    if (!hit) return { ok: false, reason: 'no-target' };
    if (!isShapedId(id)) {
      const cell = placementFor(hit, get, pos, id);
      return cell.ok ? { ok: true, cells: [{ x: cell.x, y: cell.y, z: cell.z, id }] } : cell;
    }
    const tx = hit.x + hit.nx, ty = hit.y + hit.ny, tz = hit.z + hit.nz;
    let cells = null;
    if (id >= 79 && id <= 88) {
      const m = slabMatOf(id);
      cells = [{ x: tx, y: ty, z: tz, id: slabId(m, id >= 84 ? true : slabTopForHit(hit)) }];
    } else if (id >= 111 && id <= 130) {
      cells = [{ x: tx, y: ty, z: tz, id: stairId(stairMatOf(id), stairDirFor(fx, fz)) }];
    } else if (doorInfo(id)) {
      const base = doorBaseForFacing(fx, fz);
      cells = [{ x: tx, y: ty, z: tz, id: base }, { x: tx, y: ty + 1, z: tz, id: base + 2 }];
    } else if (gateInfo(id)) {
      cells = [{ x: tx, y: ty, z: tz, id: gateBaseForHit(hit, fx, fz) }];
    } else if (isLadderId(id)) {
      cells = [{ x: tx, y: ty, z: tz, id: ladderIdForHit(hit, fx, fz) }];
    } else if (id === 149 || id === 150) {
      const d = bedHeadDelta(fx, fz);
      cells = [{ x: tx, y: ty, z: tz, id: 149 }, { x: tx + d.x, y: ty, z: tz + d.z, id: 150 }];
    } else if (id === 139 || id === 148 || id === 151) {
      cells = [{ x: tx, y: ty, z: tz, id }];
    }
    if (!cells) return null;
    for (const c of cells) {
      if (!inBounds(c.x, c.y, c.z)) return { ok: false, reason: 'bounds', ...cells[0], cells };
      if (!planReplaceable(get, c.x, c.y, c.z)) return { ok: false, reason: 'occupied', ...cells[0], cells };
    }
    const map = new Map(cells.map(c => [c.x + ',' + c.y + ',' + c.z, c.id]));
    const planned = (x, y, z) => map.get(x + ',' + y + ',' + z) || 0;
    if (pos && cells.some(c => !(BLOCKS[c.id] && BLOCKS[c.id].passable)) && aabbCollides(planned, pos))
      return { ok: false, reason: 'player', ...cells[0], cells };
    return { ok: true, cells };
  }
  /* The ghost's world-space boxes for a plan's cells: each cell's
     OWN form boxes (itemForm — the very boxes the world renderer
     emits for the placed block), offset into the world. A full cube
     stays a full cube; a slab is half-height; a plant is its cross
     of stem + heads. Pure data so tests can prove the ghost IS the
     placed shape, box for box. */
  function ghostGeometry(cells) {
    const out = [];
    for (const c of cells || []) {
      const f = itemForm(c.id);
      if (!f) continue;
      for (const b of f.boxes)
        out.push([c.x + b[0], c.y + b[1], c.z + b[2], c.x + b[3], c.y + b[4], c.z + b[5]]);
    }
    return out;
  }

  /* mode-fix-v1 (Mark 2026-12-22): clear MINE vs PLACE modes.
     MINE: pickaxe in hand (both views), crack + target outline,
     NO green/red ghost. PLACE: ghost preview + held selected block,
     NO pickaxe, NO crack. */

  // craft-items-v1: usable crafted gear (Mark 2026-12-22). art = cell in assets/craft-items.webp 4x4.
  const GEAR = [
    { id:'Wood sword', art:0, needs:{5:2,101:1}, effect:'2 damage to enemies', damage:2 },
    { id:'Stone sword', art:0, needs:{3:4,101:1}, effect:'3 damage to enemies', damage:3 },
    { id:'Iron sword', art:1, needs:{105:3,101:1}, effect:'4 damage to enemies', damage:4 },
    { id:'Crystal sword', art:2, needs:{105:2,20:4}, effect:'5 damage to enemies', damage:5 },
    { id:'Gold sword', art:1, needs:{106:3,101:1}, effect:'6 damage to enemies', damage:6 },
    { id:'Diamond sword', art:2, needs:{13:2,101:1}, effect:'8 damage to enemies', damage:8 },
    { id:'Longbow', art:3, needs:{101:4,6:3}, effect:'Shoot enemies from far (uses arrows)', damage:3 },
    { id:'Arrows', art:4, needs:{3:1,101:2}, effect:'+12 arrows for the longbow', gives:{108:12} },
    { id:'Shield', art:5, needs:{7:5,105:2}, effect:'Hold SNEAK facing enemies to block hits' },
    { id:'Armour', art:6, needs:{105:2}, effect:'Each level: -16% damage taken (max 3)' },
    /* fun7j: the beginner tool tiers the tutorial loop expects — wood
       and stone axes/shovels below the iron ones (which were the only
       axe/shovel in the game). art2 = cell in the generated
       beginner-items atlas (assets/beginner-items.webp); the iron pair
       keeps its original craft-atlas cells. */
    { id:'Wood axe', art2:7, needs:{7:3,101:2}, effect:'Chop wood and leaves 1.7x faster' },
    { id:'Stone axe', art2:8, needs:{3:3,101:2}, effect:'Chop wood and leaves 2.3x faster' },
    { id:'Iron axe', art:7, needs:{105:3,101:2}, effect:'Chop wood and leaves 3x faster' },
    { id:'Wood shovel', art2:9, needs:{7:1,101:2}, effect:'Dig dirt, sand and snow 1.7x faster' },
    { id:'Stone shovel', art2:10, needs:{3:1,101:2}, effect:'Dig dirt, sand and snow 2.3x faster' },
    { id:'Iron shovel', art:8, needs:{105:1,101:2}, effect:'Dig dirt, sand and snow 3x faster' },
    { id:'Torches', art:9, needs:{101:1,10:1}, effect:'+4 torches: place them to light dark places', gives:{28:4} },
  ];
  const AXE_BLOCKS = [5,6,7,21,22,30], SHOVEL_BLOCKS = [1,2,4,19,23];
  const GEAR_SPEED = { 'Wood axe': 1.7, 'Stone axe': 2.3, 'Iron axe': 3,
                       'Wood shovel': 1.7, 'Stone shovel': 2.3, 'Iron shovel': 3 };
  function gearSpeedMul(weapon, blockId) {
    const m = GEAR_SPEED[weapon];
    if (!m) return 1;
    if (weapon.endsWith('axe')) return AXE_BLOCKS.includes(blockId) ? m : 1;
    if (weapon.endsWith('shovel')) return SHOVEL_BLOCKS.includes(blockId) ? m : 1;
    return 1;
  }
  /* fun7l (2026-12-30, Mark: "Nincsenek a itemeknek képessége jelen
     pillanatban csak kinezet de kellene keppeseg... Mint a rendes
     Minecraft"): TOOL ABILITIES + HARVEST LEVELS. Until now a tool was
     a speed number and a look: any pickaxe mined any ore at full drop.
     Now, Minecraft-style (compressed to this game's ladder):
       - every block has a tool CLASS — axe for wood, shovel for
         dirt/sand/snow, pickaxe for stone and ores; the right tool in
         hand is fast, the wrong one (or a weapon, or a bare pickaxe on
         wood) is markedly slower;
       - ores carry a required pickaxe LEVEL (ORE_REQ): below it the
         block still breaks — nobody soft-locks — but slowly and with
         NO drop and NO coins. fun7q: silently — no target label and
         no toast narrate it any more (Mark, 2026-12-30); the rule
         and mineHint() survive as logic and for the craft-card
         descriptions, the world itself stays quiet.
     toolSpeedFor() is the SINGLE source for the tool part of mining
     speed: game.js miningSpeedMul is rune-boost x outfit x this, so
     the swing can never promise a speed or a gate it does not deliver.
     The pickaxe ladder stays craftable in order: wood pick (3 logs)
     -> stone (coal drops at level 1) -> iron pick is crafted FROM
     iron ore blocks, which the stone pick (level 2) harvests -> gold
     and diamond ore open at level 3 (iron) -> diamond pick (level 4)
     from diamond ore blocks. fun7p: gold is level 3 like iron (Mark:
     the gold pickaxe must mine gold) but speed 7 — the fastest at
     its level, and (fun7p durability) the most fragile. */
  const ORE_REQ = { 10: 1, 11: 2, 12: 3, 13: 3, 20: 2 };
  const TOOL_CLASS_AXE = new Set([...AXE_BLOCKS, 24, 148, 152,
    131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141, 142, 143,
    144, 145, 146, 147, 149, 150, 151]);
  function toolLevel(toolId) {
    const t = TOOLS.find(t => t.id === toolId);
    return t ? t.level : 0;
  }
  function pickSpeed(toolId) {
    const t = TOOLS.find(t => t.id === toolId);
    return t ? t.speed : 1;
  }
  function blockToolClass(blockId) {
    const def = BLOCKS[blockId];
    if (!def || def.hard === Infinity) return 'none';
    const sm = slabMatOf(blockId), tm = stairMatOf(blockId);
    if (sm >= 0) return sm === 0 ? 'axe' : 'pick';
    if (tm >= 0) return tm === 0 ? 'axe' : 'pick';
    if (TOOL_CLASS_AXE.has(blockId)) return 'axe';
    if (SHOVEL_BLOCKS.includes(blockId)) return 'shovel';
    return 'pick';
  }
  function canHarvest(toolId, blockId) {
    const req = ORE_REQ[blockId];
    return req == null || toolLevel(toolId) >= req;
  }
  function requiredTool(blockId) {
    const req = ORE_REQ[blockId];
    if (req == null) return null;
    const t = TOOLS.find(t => t.level >= req && t.id !== 'hand');
    return t ? { level: req, name: t.name } : { level: req, name: 'Pickaxe' };
  }
  function toolSpeedFor(toolId, weapon, blockId) {
    const pick = pickSpeed(toolId);
    const def = BLOCKS[blockId];
    if (!def) return pick;
    if (def.hard === Infinity) return 0;
    const cls = blockToolClass(blockId);
    const isAxe = typeof weapon === 'string' && weapon.endsWith('axe');
    const isShovel = typeof weapon === 'string' && weapon.endsWith('shovel');
    const gearMul = (isAxe || isShovel) ? (GEAR_SPEED[weapon] || 1) : 1;
    let s;
    if (cls === 'axe') {
      s = isAxe ? pick * gearMul : (weapon ? 0.8 : Math.max(1, pick * 0.25));
    } else if (cls === 'shovel') {
      s = isShovel ? pick * gearMul : (weapon ? 0.8 : Math.max(1, pick * 0.3));
    } else { // 'pick'
      s = (isAxe || isShovel) ? pick * 0.35 : (weapon ? pick * 0.5 : pick);
      if (!canHarvest(toolId, blockId)) s *= 0.3; // below the gate: a slow, dropless grind
    }
    return s;
  }
  /* fun7p (Mark 2026-12-30 19:22: "Mindennel lehet mindent mint
     Minecraftban"): the DROP rule, completed. canHarvest above is the
     ORE gate only; dropFor is what breakBlock actually pays out on:
       - ores (ORE_REQ): the pickaxe level must meet the requirement
         (canHarvest);
       - soft blocks (axe/shovel classes — wood, dirt, sand, snow,
         leaves...) and passable decor (torch, flower): ALWAYS drop,
         bare hands included;
       - the remaining pick-class blocks (stone, brick, sandstone,
         furnace, glass, decor stone): the drop needs A pickaxe in
         hand — any tier; bare hands break them (free mining, nobody
         is hard-blocked) but take nothing home.
     Breaking is NEVER gated: toolSpeedFor only ever slows the swing.
     fun7q: the target label and the after-break toast that used to
     state this rule are REMOVED (Mark, 2026-12-30: no constant
     narration) — dropFor stays as the silent payout rule, and the
     descriptions live in the craft/gear cards only. */
  function dropFor(toolId, blockId) {
    const def = BLOCKS[blockId];
    if (!def || def.hard === Infinity) return false;
    if (ORE_REQ[blockId] != null) return canHarvest(toolId, blockId);
    if (def.passable) return true;
    if (blockToolClass(blockId) === 'pick') return toolId !== 'hand';
    return true;
  }
  function mineHint(toolId, weapon, blockId) {
    const def = BLOCKS[blockId];
    if (!def) return null;
    const cls = blockToolClass(blockId);
    const gated = !dropFor(toolId, blockId);
    let need = gated ? requiredTool(blockId) : null;
    if (gated && !need) need = { level: 1, name: 'Wood Pickaxe' }; // any pickaxe at all
    return { id: blockId, name: def.name, cls, gated,
             needLevel: need ? need.level : 0, needName: need ? need.name : '',
             speed: toolSpeedFor(toolId, weapon, blockId) };
  }
  /* fun7s (Mark 2026-12-30 23:42): the fun7r one-press-one-block
     mine latch (mineLatchStep) is REMOVED at his word — "inkább
     maradjon a régi": a held MINE button mines continuously from
     block to block again, exactly the pre-fun7r (fun7p) behaviour.
     There is deliberately no latch rule left in logic; the frame
     loop cracks whatever is targeted for as long as MINE is held. */
  /* fun7p (Mark 2026-12-30 19:19-19:23, three decisions in one
     thread): (1) a crafted tool must NOT vanish when the next one is
     crafted — the old craft button overwrote S.tool, so his Diamond
     pickaxe erased his Gold one and he had to re-craft it; (2) "ha
     mással csináljuk, akkor gyorsabban tönkre megy és lassabban
     sikerül" — the wrong tool is slower (fun7l) AND wears faster;
     (3) "ha tönkre megy, újra kell craftolni" — tools WEAR OUT and
     BREAK, and breaking is the ONLY way to lose one.
     So: OWNERSHIP + DURABILITY, Minecraft-style.
       - Pickaxes live in S.picks { toolId: durabilityLeft } — the
         map IS the owned set; S.tool stays "the equipped one".
       - Gear (swords, axes, shovels, Longbow, Shield) keeps its
         camp().gear ownership map and gains camp().gdur
         { gearName: durabilityLeft }; Shield ownership stays
         camp().shield, its durability rides in gdur too.
       - Durability numbers are the reference's proportions at this
         game's scale: wood low, stone a bit more, GOLD THE LOWEST
         (fastest and most fragile — its trade-off), iron high,
         diamond far above everything.
       - Wear lands on the tool IN HAND at the moment of the event:
         a block break wears the equipped gear weapon if one is
         held (axe/shovel 1 on their own class, 3 off-class; a sword
         swung at blocks 2), otherwise the pickaxe (1 on pick-class,
         3 off-class); a mob hit wears the weapon 1 (the Longbow 1
         per shot actually fired); with no gear weapon the pickaxe
         takes the mob hit for 2, like the reference. Bare hands
         never wear. A blocked hit wears the Shield 1.
       - At 0 the tool BREAKS: it leaves the owned set, the equip
         slot falls back (best remaining pickaxe, else hand; weapon
         slot empties), and re-crafting it costs the usual materials.
     ensureDurability() is the migration: any pre-fun7p save's
     equipped pickaxe and owned gear enter at FULL durability —
     tools lost to the old overwrite bug are not in the save and
     cannot be restored from it (Mark's old Diamond pickaxe among
     them; his currently equipped Gold is the starting owned pick). */
  const PICK_DURABILITY = { wood: 60, stone: 130, iron: 250, gold: 32, diamond: 1250 };
  const GEAR_DURABILITY = {
    'Wood sword': 60, 'Stone sword': 130, 'Iron sword': 250, 'Gold sword': 32,
    'Crystal sword': 500, 'Diamond sword': 1250,
    'Wood axe': 60, 'Stone axe': 130, 'Iron axe': 250,
    'Wood shovel': 60, 'Stone shovel': 130, 'Iron shovel': 250,
    'Longbow': 380, 'Shield': 330,
  };
  function pickDurability(toolId) { return PICK_DURABILITY[toolId] || 0; }
  function gearDurability(name) { return GEAR_DURABILITY[name] || 0; }
  function campOf(S) {
    if (!S.camp || typeof S.camp !== 'object') S.camp = { plots: [], flock: 2, gear: {}, harvest: 0, depth: 0 };
    if (!S.camp.gear || typeof S.camp.gear !== 'object') S.camp.gear = {};
    return S.camp;
  }
  function ensureDurability(S) {
    if (!S || typeof S !== 'object') return S;
    if (!S.picks || typeof S.picks !== 'object' || Array.isArray(S.picks)) S.picks = {};
    for (const id of Object.keys(S.picks)) {
      if (!PICK_DURABILITY[id]) { delete S.picks[id]; continue; }
      const v = Math.floor(Number(S.picks[id]));
      S.picks[id] = Number.isFinite(v) ? Math.min(PICK_DURABILITY[id], Math.max(1, v)) : PICK_DURABILITY[id];
    }
    // migration: the equipped pickaxe of a pre-fun7p save is owned, full
    if (S.tool && S.tool !== 'hand' && PICK_DURABILITY[S.tool] && !(S.tool in S.picks))
      S.picks[S.tool] = PICK_DURABILITY[S.tool];
    if (S.tool && S.tool !== 'hand' && !PICK_DURABILITY[S.tool]) S.tool = 'hand';
    if (S.tool && S.tool !== 'hand' && !(S.tool in S.picks)) S.tool = bestOwnedPick(S);
    const c = campOf(S);
    if (!c.gdur || typeof c.gdur !== 'object' || Array.isArray(c.gdur)) c.gdur = {};
    for (const name of Object.keys(c.gdur)) {
      if (!GEAR_DURABILITY[name]) { delete c.gdur[name]; continue; }
      const v = Math.floor(Number(c.gdur[name]));
      c.gdur[name] = Number.isFinite(v) ? Math.min(GEAR_DURABILITY[name], Math.max(1, v)) : GEAR_DURABILITY[name];
    }
    for (const name of Object.keys(c.gear)) // migration: owned gear enters full
      if (c.gear[name] && GEAR_DURABILITY[name] && !(name in c.gdur)) c.gdur[name] = GEAR_DURABILITY[name];
    if (c.shield && !('Shield' in c.gdur)) c.gdur['Shield'] = GEAR_DURABILITY['Shield'];
    if (!c.shield) delete c.gdur['Shield'];
    return S;
  }
  function bestOwnedPick(S) {
    let best = 'hand', bl = -1;
    for (const id of Object.keys(S.picks || {})) {
      const t = TOOLS.find(t => t.id === id);
      if (t && t.level > bl) { bl = t.level; best = id; }
    }
    return best;
  }
  function ownsPick(S, toolId) { return !!(S.picks && toolId in S.picks); }
  function ownPick(S, toolId) { // craft/grant: enters owned at full durability
    ensureDurability(S);
    if (PICK_DURABILITY[toolId] && !(toolId in S.picks)) S.picks[toolId] = PICK_DURABILITY[toolId];
    return ownsPick(S, toolId);
  }
  function ownGear(S, name) { // craft/forge: owned + full durability (Shield rides c.shield)
    ensureDurability(S);
    const c = campOf(S);
    if (name === 'Shield') { c.shield = true; if (!('Shield' in c.gdur)) c.gdur['Shield'] = GEAR_DURABILITY['Shield']; return true; }
    if (!GEAR.find(g => g.id === name)) return false;
    c.gear[name] = true;
    if (GEAR_DURABILITY[name] && !(name in c.gdur)) c.gdur[name] = GEAR_DURABILITY[name];
    return true;
  }
  function durabilityFrac(kind, key, S) {
    if (kind === 'pick') {
      const max = PICK_DURABILITY[key];
      if (!max || !S.picks || !(key in S.picks)) return null;
      return Math.max(0, Math.min(1, S.picks[key] / max));
    }
    const max = GEAR_DURABILITY[key];
    if (!max || !S.camp || !S.camp.gdur || !(key in S.camp.gdur)) return null;
    return Math.max(0, Math.min(1, S.camp.gdur[key] / max));
  }
  /* What a block break wears, and by how much. slot 'pick' wears the
     equipped pickaxe, 'gear' the equipped gear weapon. */
  function mineWear(toolId, weapon, blockId) {
    const cls = blockToolClass(blockId);
    if (cls === 'none') return null;
    if (weapon && weapon.endsWith('axe')) return { slot: 'gear', n: cls === 'axe' ? 1 : 3 };
    if (weapon && weapon.endsWith('shovel')) return { slot: 'gear', n: cls === 'shovel' ? 1 : 3 };
    if (weapon && weapon !== 'Longbow' && GEAR_DURABILITY[weapon]) return { slot: 'gear', n: 2 }; // sword on blocks
    if (toolId === 'hand') return null;
    return { slot: 'pick', n: cls === 'pick' ? 1 : 3 };
  }
  /* What landing a hit on a mob wears. shot=true is a Longbow arrow
     actually fired (strikePower consumed one). */
  function strikeWear(toolId, weapon, shot) {
    if (weapon === 'Longbow') return shot ? { slot: 'gear', n: 1 } : null;
    if (weapon && GEAR_DURABILITY[weapon]) return { slot: 'gear', n: 1 };
    if (toolId && toolId !== 'hand') return { slot: 'pick', n: 2 }; // pickaxe used as the weapon
    return null;
  }
  /* Apply wear; returns the broken item's display name or null.
     On a break the item leaves the owned set and the equip slot
     falls back — the game never wedges. */
  function applyWear(S, wear) {
    if (!wear || !(wear.n > 0)) return null;
    ensureDurability(S);
    const c = campOf(S);
    if (wear.slot === 'pick') {
      const id = S.tool;
      if (!id || id === 'hand' || !(id in S.picks)) return null;
      S.picks[id] -= wear.n;
      if (S.picks[id] > 0) return null;
      delete S.picks[id];
      const name = (TOOLS.find(t => t.id === id) || {}).name || id;
      S.tool = bestOwnedPick(S);
      return name;
    }
    const name = c.weapon;
    if (wear.slot === 'shield') {
      if (!c.shield || !('Shield' in c.gdur)) return null;
      c.gdur['Shield'] -= wear.n;
      if (c.gdur['Shield'] > 0) return null;
      delete c.gdur['Shield']; c.shield = false;
      return 'Shield';
    }
    if (!name || !(name in c.gdur)) return null;
    c.gdur[name] -= wear.n;
    if (c.gdur[name] > 0) return null;
    delete c.gdur[name];
    delete c.gear[name];
    if (c.weapon === name) c.weapon = '';
    return name;
  }
  function gearDamage(weapon) { const g = GEAR.find(x => x.id === weapon); return g && g.damage ? g.damage : 1; }
  function armourReduction(tier) { return Math.min(3, Math.max(0, tier || 0)) * 0.16; }
  /* fun2 (2026-12-27, Mark: "tegyük sokkal funabbá"): named armour
     tiers — same numbers as before (tier * 16%, max 3), now with an
     identity the Forge can show and the player can aim for. */
  const ARMOR_TIERS = [
    { tier:1, name:'Padded Armour', reduction:0.16 },
    { tier:2, name:'Iron Mail',     reduction:0.32 },
    { tier:3, name:'Diamond Plate', reduction:0.48 },
  ];
  function armorTier(tier) { return ARMOR_TIERS.find(a => a.tier === tier) || null; }
  /* fun2: hostile roster as DATA. The old five were hardcoded numbers
     scattered through game.js (hp in spawnMobs, damage/speed in the
     update loop). Two new species with opposite silhouettes:
       Runner — the Dusk Runner: fragile (2 hp) but the fastest thing
         in the game (4.6 vs Spider 3.1) and it zigzags while chasing.
       Brute — the Stone Brute: 14 hp tank, hits for 6, walks at 1.35
         and shrugs off knockback (kb 0.25 = a quarter of the push).
     kb multiplies the swept knockback distance when the player hits
     the mob: >1 flies further, <1 barely budges. */
  const HOSTILES = {
    Slime:   { name:'Slime',       hp:3,  damage:3, speed:2.6,  kb:1 },
    Zombie:  { name:'Zombie',      hp:6,  damage:4, speed:2.6,  kb:1 },
    Spider:  { name:'Spider',      hp:3,  damage:3, speed:3.1,  kb:1 },
    Skeleton:{ name:'Skeleton',    hp:4,  damage:3, speed:2.6,  kb:1 },
    Runner:  { name:'Dusk Runner', hp:2,  damage:2, speed:4.6,  kb:1.2 },
    Brute:   { name:'Stone Brute', hp:14, damage:6, speed:1.35, kb:0.25 },
  };
  function hostileDef(species) { return HOSTILES[species] || HOSTILES.Slime; }
  /* Night menace: the day cycle is dayT 0..1 with sunH = sin(dayT*2π);
     night is sunH < -0.05 (dayT ~0.51..0.99). Deep night — the sun at
     its lowest, dayT 0.62..0.88 (sunH < ~-0.68) — is when hunters
     grow stronger: +50% hp (on spawn/respawn) and +1 damage. Early
     night stays at the classic numbers, so the first minutes after
     sunset are unchanged for new players. */
  function nightMenace(dayT) {
    const t = ((Number(dayT) || 0) % 1 + 1) % 1;
    const sunH = Math.sin(t * Math.PI * 2);
    if (sunH >= -0.05) return 0;
    return (t >= 0.62 && t <= 0.88) ? 2 : 1;
  }
  function hostileHp(species, menace) {
    const base = hostileDef(species).hp;
    return menace >= 2 ? Math.round(base * 1.5) : base;
  }
  function hostileDamage(species, menace) {
    return hostileDef(species).damage + (menace >= 2 ? 1 : 0);
  }
  /* fun5 (2026-12-28, Mark: "a szörnyek mindig támadnak"): hunters
     used to home in from ANY distance all night — the whole map
     converged on the player. Now they only notice the player inside
     AGGRO_R (15 blocks; the old behaviour was effectively the full
     ~113-block diagonal, so this is a cut of ~85% of the detection
     area) and give up beyond LEASH_R (20). Between the two radii the
     state is sticky, so a hunter on the edge does not flicker.
     HOSTILE_HURT_CD: after a hunter's hit lands, the player is
     untouchable by hunters for 1.05s (the general hurt cooldown was
     0.7s — +50%). SPAWN_MIN_DIST: no hunter (re)spawns closer than
     12 blocks to the player. Daylight stays as it was: hunters are
     hidden and inert, building is safe. */
  const AGGRO_R = 15, LEASH_R = 20, HOSTILE_HURT_CD = 1.05, SPAWN_MIN_DIST = 12;
  function chaseDecision(dist, wasAggro) {
    if (wasAggro) return dist <= LEASH_R;
    return dist <= AGGRO_R;
  }
  /* fun5 MP identity: the presence/referral id is a per-DEVICE random
     id, persisted in localStorage when available. The old code fell
     back to the shared constant 'guest' when storage threw — two
     such clients then had the SAME id, and the presence handler
     drops anything whose `from` equals your own id, so the two
     players filtered each other out completely (no avatars, counter
     stuck at 1). The fallback is now a fresh random id per session:
     never a shared constant, so two devices can never collide.
     Device-scoped (not account-scoped) on purpose: the same person
     on two phones is two devices in the world. */
  function installId(storage) {
    const gen = () => {
      try {
        return 'g' + Array.from(crypto.getRandomValues(new Uint32Array(2)), n => n.toString(36)).join('');
      } catch (e) {
        return 'g' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      }
    };
    try {
      let g = storage && storage.getItem('blockcraft_ref_id');
      if (!g) { g = gen(); if (storage) storage.setItem('blockcraft_ref_id', g); }
      return g;
    } catch (e) { return gen(); }
  }
  /* fun7o: staff roles as DATA, not a hard boolean — Mark (the owner)
     may later appoint 1-2 helpers (planned name: GS, Game Sage), so a
     role is a value resolved from a Telegram id, and the GS id list
     ships EMPTY (nobody is GS) ready to be filled in code with no
     structural change: display code switches on the role value, and
     roleForId is the single resolver shared by client and server.
     The role is COSMETIC authority only (badge, name colour, aura);
     real GM permissions stay server-side in api/events.js (env
     BLOCKCRAFT_GM_IDS + signed initData), untouched by this table. */
  const STAFF_IDS = {
    gm: ['5080373675'],   // the owner (Mark)
    gs: [],               // Game Sage appointees — empty for now, fill in code later
  };
  const STAFF_ROLES = ['gm', 'gs'];
  function roleForId(id) {
    const s = String(id == null ? '' : id);
    if (!/^[1-9][0-9]{0,15}$/.test(s)) return null;
    for (const role of STAFF_ROLES) if ((STAFF_IDS[role] || []).includes(s)) return role;
    return null;
  }
  function roleBadge(role) { return role === 'gm' ? '[GM]' : role === 'gs' ? '[GS]' : ''; }
  function roleName(name, role) {
    const b = roleBadge(role);
    return b ? b + ' ' + name : name;
  }
  /* Validate the server-issued online-staff list ([{mid, role}]) into
     a plain { installId: role } map. Anything malformed is dropped:
     the client never invents a role, it only renders what the server
     (signed-initData pulse directory) vouched for. */
  function staffRoleMap(list) {
    const out = {};
    if (!Array.isArray(list)) return out;
    for (const e of list.slice(0, 32)) {
      if (e && typeof e.mid === 'string' && /^[A-Za-z0-9]{1,48}$/.test(e.mid) &&
          STAFF_ROLES.includes(e.role)) out[e.mid] = e.role;
    }
    return out;
  }
  /* fun2: the Crystal Golem — second boss, guardian of the Crystal
     Cave chamber (the King Slime stays the roaming night boss). Its
     mechanic beyond HP: a telegraphed ground slam (rings out to
     slamRadius, only hurts a grounded player inside it) and, once
     below half HP, it cracks open and spawns 2 crystal-slime
     minions; enraged its slam comes faster and it walks quicker. */
  const GOLEM = { name:'Crystal Golem', hp: 40, meleeDmg: 5,
    slamDmg: 7, slamRadius: 3.2, slamCd: 6, telegraph: 1.1,
    speed: 2.2, enrageSpeed: 2.9, reward: { coins: 500, crystals: 10, glow: 12 } };
  function golemEnraged(hp, maxHp) { return hp > 0 && hp <= maxHp / 2; }
  function golemSlamInterval(hp, maxHp) { return GOLEM.slamCd * (golemEnraged(hp, maxHp) ? 0.6 : 1); }
  // grinch-raid-v1: giant Grinch boss steals Christmas presents from the tree.
  const GRINCH = { hp: 60, presents: 8, meleeDmg: 3, snowDmg: 2, chargeDmg: 4,
    speed: 2.6, carrySpeed: 3.1, enrageSpeed: 1.35, meleeCd: 1.1, snowCd: 2.4,
    chargeCd: 5, telegraph: 0.8, stealTime: 1.2, grabRange: 2.6, meleeRange: 3.4,
    snowMin: 6, snowMax: 16, chargeMin: 5, chargeMax: 12 };
  function grinchEnraged(hp, maxHp) { return hp > 0 && hp <= maxHp * 0.3; }
  function grinchSpeedMul(hp, maxHp) { return grinchEnraged(hp, maxHp) ? GRINCH.enrageSpeed : 1; }
  function grinchCdMul(hp, maxHp) { return grinchEnraged(hp, maxHp) ? 0.7 : 1; }
  function grinchReward(saved, total) {
    saved = Math.max(0, Math.min(total, saved));
    return { coins: 150 + 40 * saved, crystals: Math.floor(saved / 2), glow: saved * 2 };
  }
  function grinchOutcome(stolen, total) { return stolen >= total ? 'lost' : stolen > 0 ? 'partial' : 'safe'; }
  /* tree-fix-v1 (Mark 2026-12-23 12:18: "a karácsony fán lehet át
     menni és ott esik le a földbe föld alá" — he walked THROUGH the
     Christmas tree and fell into the ground under it). Root cause:
     the holiday tree and the winter/Grinch presents are decoration
     MESHES only — the voxel world has air where the trunk stands,
     so physics never sees them; and nothing guaranteed the columns
     under the tree, so a dug/blown hole in a saved world (or a thin
     surface over a cave) dropped the player straight into the dark
     at the tree. Three pure pieces here; game.js wires them in:
       1. treeCells(): collider cells mirroring the mesh — log trunk
          (2 high) and a leaves canopy. The canopy starts at +2 so a
          1.8-tall player still walks under the lowest fringe (and
          can reach the presents), while flying into it, standing on
          it and the star cell on top are all solid.
       2. presentCell(): one collider cell per present mesh.
       3. groundSealCells(): every non-solid cell at or below the
          tree's ground level inside the footprint (radius 2 = the
          canopy footprint). game.js fills them in world data on
          every winter build/load (session-only, record=false
          design: decor never writes player edits), which patches
          saved worlds on load — no hole, pit or cave can open
          under the tree again.
     overlayGet() layers collider cells over the raw voxel getter
     for PHYSICS only: rendering and mining keep the raw world, so
     the decor stays out of players' builds. */
  const TREE_CANOPY = [[2, 2], [3, 1], [4, 1], [5, 0]]; // [dy, half-width]
  function treeCells(bx, by, bz) {
    const cells = [[bx, by, bz, 5], [bx, by + 1, bz, 5]];
    for (const [dy, hw] of TREE_CANOPY)
      for (let dx = -hw; dx <= hw; dx++) for (let dz = -hw; dz <= hw; dz++)
        cells.push([bx + dx, by + dy, bz + dz, 6]);
    cells.push([bx, by + 6, bz, 6]); // star
    return cells;
  }
  function presentCell(px, py, pz) {
    return [Math.floor(px), Math.floor(py), Math.floor(pz), 24];
  }
  function overlayGet(get, cells) {
    return (x, y, z) => {
      const id = cells.get(x + ',' + y + ',' + z);
      return id === undefined ? get(x, y, z) : id;
    };
  }
  function groundSealCells(get, bx, bz, radius, baseTopY) {
    const out = [];
    const r = radius === undefined ? 2 : radius;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      const x = bx + dx, z = bz + dz;
      for (let y = 0; y <= baseTopY; y++)
        if (!isSolidId(get(x, y, z))) out.push([x, y, z]);
    }
    return out;
  }
  /* ---- fun6: shared world + social (trading & stake duels) ----------
     Pure helpers shared by game.js, api/world.js and api/social.js.
     PAID TAINT: fungibles (coins / inventory blocks) granted by a real
     Telegram Stars purchase are remembered in s.paid. Stakeable and
     tradeable amounts are always balance MINUS taint, so Stars-bought
     goods can never be staked or traded away — structurally, not by
     UI hiding. Normal-play spending burns the taint first (spendPaid),
     so the lock shrinks as the bought goods are actually used up.
     Non-fungible Stars goods (skins, pets, tools, outfits, worlds)
     never enter s.inv / s.coins at all, so they can never be offered. */
  const SOCIAL = { TRADE_MAX_ITEMS: 8, OFFER_MAX_COINS: 1000000, OFFER_MAX_EACH: 999, DUEL_FORFEIT_MS: 12000 };
  function ensurePaid(s) {
    if (!s.paid || typeof s.paid !== 'object' || Array.isArray(s.paid)) s.paid = { coins: 0, blocks: {} };
    if (!Number.isFinite(s.paid.coins) || s.paid.coins < 0) s.paid.coins = 0;
    if (!s.paid.blocks || typeof s.paid.blocks !== 'object' || Array.isArray(s.paid.blocks)) s.paid.blocks = {};
    return s.paid;
  }
  function paidGrant(s, item) {
    if (!item || !(Number(item.stars) > 0) || !item.grant) return false;
    const g = item.grant, p = ensurePaid(s); let tainted = false;
    if (g.coins) { p.coins += g.coins; tainted = true; }
    if (g.blocks) for (const id in g.blocks) { p.blocks[id] = (p.blocks[id] || 0) + g.blocks[id]; tainted = true; }
    return tainted;
  }
  function spendPaid(s, coins, items) {
    const p = ensurePaid(s);
    if (coins > 0) p.coins = Math.max(0, p.coins - coins);
    if (items) for (const id in items) {
      if (p.blocks[id]) { p.blocks[id] = Math.max(0, p.blocks[id] - items[id]); if (!p.blocks[id]) delete p.blocks[id]; }
    }
  }
  function stakeableCoins(s) { const p = ensurePaid(s); return Math.max(0, (Number(s.coins) || 0) - p.coins); }
  function stakeableCount(s, id) { const p = ensurePaid(s); return Math.max(0, ((s.inv && s.inv[id]) || 0) - ((p.blocks && p.blocks[id]) || 0)); }
  function cleanOffer(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const coins = o.coins === undefined ? 0 : o.coins;
    if (!Number.isSafeInteger(coins) || coins < 0 || coins > SOCIAL.OFFER_MAX_COINS) return null;
    const items = {};
    if (o.items !== undefined) {
      if (!o.items || typeof o.items !== 'object' || Array.isArray(o.items)) return null;
      let kinds = 0;
      for (const k in o.items) {
        const id = Number(k), n = o.items[k];
        if (!Number.isSafeInteger(id) || !(BLOCKS[id] || ITEMS[id])) return null;
        if (!Number.isSafeInteger(n) || n < 1 || n > SOCIAL.OFFER_MAX_EACH) return null;
        items[id] = n; if (++kinds > SOCIAL.TRADE_MAX_ITEMS) return null;
      }
    }
    return { coins, items };
  }
  function offerEquals(a, b) {
    if (!a || !b || a.coins !== b.coins) return false;
    const ka = Object.keys(a.items), kb = Object.keys(b.items);
    if (ka.length !== kb.length) return false;
    return ka.every(k => a.items[k] === b.items[k]);
  }
  function offerEmpty(o) { return !!o && o.coins === 0 && Object.keys(o.items).length === 0; }
  function addOffers(a, b) {
    const items = { ...((a && a.items) || {}) };
    for (const id in ((b && b.items) || {})) items[id] = (items[id] || 0) + b.items[id];
    return { coins: ((a && a.coins) || 0) + ((b && b.coins) || 0), items };
  }
  function offerFits(s, o) {
    const c = cleanOffer(o); if (!c) return false;
    if (c.coins > stakeableCoins(s)) return false;
    for (const id in c.items) if (c.items[id] > stakeableCount(s, id)) return false;
    return true;
  }
  /* Shared-world edit merge: entries are [blockId, tsMs]; the newer
     timestamp wins, ties keep the incumbent unless the id differs
     (two devices, same millisecond — the differing write is later in
     wall-clock arrival order on at least one side). Applying a delta
     to world data is a pure set per cell, so it is idempotent. */
  function editBeats(cur, inc) {
    if (!Array.isArray(inc)) return false;
    if (!Array.isArray(cur)) return true;
    return inc[1] > cur[1] || (inc[1] === cur[1] && inc[0] !== cur[0]);
  }
  function applySharedDelta(data, edits) {
    let n = 0;
    for (const k in edits) {
      const p = k.split(',').map(Number);
      if (p.length !== 3) continue;
      const e = edits[k], id = Array.isArray(e) ? e[0] : e;
      if (inBounds(p[0], p[1], p[2]) && (id === 0 || BLOCKS[id])) { data[idx(p[0], p[1], p[2])] = id; n++; }
    }
    return n;
  }
  function cleanMode(m) { return m === 'place' ? 'place' : 'mine'; }
  function modeVisibility(m) {
    return cleanMode(m) === 'place'
      ? { ghost: true, pickaxe: false, heldBlock: true, crack: false, outline: false }
      : { ghost: false, pickaxe: true, heldBlock: false, crack: true, outline: true };
  }
  return { GEAR, gearSpeedMul, gearDamage, armourReduction, ARMOR_TIERS, armorTier, HOSTILES, hostileDef, nightMenace, hostileHp, hostileDamage, AGGRO_R, LEASH_R, HOSTILE_HURT_CD, SPAWN_MIN_DIST, chaseDecision, installId, STAFF_IDS, STAFF_ROLES, roleForId, roleBadge, roleName, staffRoleMap, GOLEM, golemEnraged, golemSlamInterval, SECRET_REWARD, ensureSecrets, secretIndexAt, discoverSecret, nearestSecret, compassArrow, compassFor, weekKey, ensureWeek, weekProgress, GRINCH, grinchEnraged, grinchSpeedMul, grinchCdMul, grinchReward, grinchOutcome, TREE_CANOPY, treeCells, presentCell, overlayGet, groundSealCells, cleanMode, modeVisibility, winterDay, winterProgress, winterReward, SNOW, precipVisible, weatherCycle, targetBlockAt, placementFor, placementPlan, ghostGeometry, mulberry32, fbm, BLOCKS, ITEMS, itemName, RECIPES, canCraft, doCraft, SMELTS, FUELS, ensureFurnace, addFuel, canSmelt, doSmelt,
           levelForXp, PLACEABLE, TOOLS, SHOP, QUESTS, TUTORIAL, INTRO, tutorialFlow,
           nextQuest, FIRST60, ensureFirst60, first60Next, advanceFirst60, skipFirst60, magnetStep, rollChest,
           CHAIN, CHAIN_FINAL, ensureChain, chainCurrent, chainStageProgress, chainReqProgress, chainOnEvent, chainSettle,
           localDayKey, DAILY_CHALLENGES, ensureDailyChallenge, dailyChallengeProgress, dailyChallengeStreak, completeDailyChallenge,
           MILESTONES, ensureMilestones, nextMilestone, milestoneForGrant,
           SOCIAL, ensurePaid, paidGrant, spendPaid, stakeableCoins, stakeableCount, cleanOffer, offerEquals, offerEmpty, offerFits, addOffers, editBeats, applySharedDelta,
           W, D, H, SEA, WORLD_VERSION, idx, inBounds, generateWorld, applyEdits,
           surfaceY, sealSpawnPad,
           raycast, PLAYER_R, PLAYER_H, isSolidId, aabbCollides,
           sweepAxis, raycastSolid, cameraBoom, eyeClearance, moveBody, depenetrate, rescuePosition, columnTopY, makeStuckTracker, flyTargetVy, FLY_SPEED, makeTapGesture, pickBossSpawn,
           borderGet, voidTarget, groundTopY, pitRim, inPit,
           MOB_LOCO, angDiffTo, makeMobBody, mobStep, separationForce,
           swingPeriod, SWING_IMPACT, swingPose, GRIP_Y, GRIP_X, GRIP_Z, PICK_SCALE_TP, PICK_GRIP_FRAC, TOOL_HEAD_DIST, poseAngles, handPos, toolHeadPos, swingClearance, crackStage, crackStyle, crackFace, heldPlacement, toolHandleDir, HELD_CATEGORIES, heldCategory, heldPose, heldDetail, fpGearPose, bowDrawPose, eatPose, shieldPose,
           ORE_REQ, toolLevel, pickSpeed, blockToolClass, canHarvest, requiredTool, toolSpeedFor, mineHint, dropFor,
           PICK_DURABILITY, GEAR_DURABILITY, pickDurability, gearDurability, ensureDurability, ownsPick, ownPick, ownGear, bestOwnedPick, durabilityFrac, mineWear, strikeWear, applyWear,
           PIXEL_GRIDS, PIXEL_PALETTES, PIXEL_DEPTH, PIXEL_DEPTHS, pixelModel, HELD_PIXEL_ITEMS, pixelKindFor,
           EYE_H, SNEAK_H, SNEAK_EYE_H, STEP_H, REACH, FOV_DEG, NEAR_PLANE, TP_CAM_DIST, WALK_SPEED, SPRINT_SPEED, SNEAK_SPEED, GRAVITY, JUMP_APEX, JUMP_VEL, fovForAspect, defaultState,
           shapeBoxes, cellTopY, FUN7_MATS, slabId, slabMatOf, stairId, stairMatOf, stairDirOf, doorInfo, doorBase, doorToggleId, gateInfo, gateToggleId, isLadderId, onLadder, cleanChestInv, cleanSignText, cleanMeta, metaBeats, chestTransfer, cleanInstallId, CHEST_ROB_PER_LEVEL, CHEST_ROB_COOLDOWN_MS, chestRobLimit, chestAccess, chestRobTake, nearestOwnChest, slabTopForHit, stairDirFor, doorBaseForFacing, gateBaseForHit, ladderIdForHit, bedHeadDelta, dropOne, pickupResting, DROP_REST_S, DROP_REST_DIST, ITEM_FORMS, itemForm, itemIcon, invSnapshot, applyInvSnapshot, TRADERS, traderDef, traderLevel, ensureTrader, traderOffers, doTrade, RARITIES, OUTFITS, APPEARANCES, cleanName, cleanAppearance, ensureWardrobe, ownsOutfit, outfitById, outfitBonus, chestProgress, rollOutfit, FREE_CHEST_GOAL, WARDROBE_OFFERS, EVENT_ITEMS, applyEventReceipt, EXPEDITIONS, MARKET, dayKey, ensureExpeditions, expeditionProgress, claimExpedition, claimDaily, buyMarket };
});

