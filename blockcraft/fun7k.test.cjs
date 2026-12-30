'use strict';
// fun7k (2026-12-30, Mark, with his Minecraft screenshots): the
// HELD-MODEL layer. His point was never the inventory icons — it is
// how a weapon/tool looks IN THE CHARACTER'S HAND in the world:
// sword diagonal low-right, tool gripped by its handle, a bow with a
// draw animation, a shield in the other hand, and other players seen
// holding what they hold. Built this round:
//   - logic.js L.heldPose(id): ONE grip-transform source per holdable
//     id (category + FP viewmodel transform + TP in-fist rotation);
//     L.fpGearPose(name) covers gear weapons + pickaxe tiers.
//   - L.heldDetail(id): hand-only detail boxes (door knob, chest
//     latch, furnace grate, grip wraps, bread scores) — the placed
//     and ground forms are untouched.
//   - game.js heldFormMesh = formMesh + detail, used by the FP
//     viewmodel, the hero hand and peer hands — nowhere else.
//   - Longbow draw: holding MINE charges L.bowDrawPose (string +
//     nocked arrow travel, bow tips back); release unwinds.
//   - Eating raises the food to the face via L.eatPose (eatFood arms
//     the overlay; the bite stays the existing instant eat).
//   - FP off-hand shield (makeShieldFP) resting low-left, raised by
//     L.shieldPose in the SNEAK guard; TP hero shield already existed.
//   - Third person for PEERS: presence gains held + wpn (validated,
//     backward compatible); syncPeerHeld swaps only hand attachments.
// All geometry is the game's own (itemForm boxes + own builders) —
// no external model or texture anywhere.
// Run: node fun7k.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('./logic.js');
const gameSrc = fs.readFileSync(__dirname + '/game.js', 'utf8');
const indexSrc = fs.readFileSync(__dirname + '/index.html', 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const near = (a, b, m) => ok(Math.abs(a - b) < 1e-9, m + ' (' + a + ' vs ' + b + ')');

// ================= A. category + pose coverage ======================
{
  const eligible = [];
  for (const id of Object.keys(L.ITEMS).map(Number)) if (!L.ITEMS[id].food) eligible.push(id);
  for (const id of L.PLACEABLE) eligible.push(id);
  ok(eligible.length >= 120, 'eligible set is the full hotbar universe (' + eligible.length + ')');
  for (const id of eligible) {
    const p = L.heldPose(id);
    ok(!!p, 'heldPose exists for eligible id ' + id + ' (' + L.itemName(id) + ')');
    ok(L.HELD_CATEGORIES.includes(p.cat), 'category is a known one for ' + id);
    for (const v of [...p.pos, ...p.rot, ...p.tpRot]) ok(Number.isFinite(v), 'finite transform for ' + id);
    ok(p.scale > 0.5 && p.scale <= 1.5, 'sane scale for ' + id);
  }
  // every ITEM (food included — the eat overlay holds food too)
  for (const id of Object.keys(L.ITEMS).map(Number)) ok(!!L.heldPose(id), 'heldPose for item ' + id);
  ok(L.heldPose(9999) === null && L.heldCategory(9999) === null, 'unknown id -> null, no silent fallback');
  // the named expectations
  const cat = (id, c) => ok(L.heldCategory(id) === c, 'category of ' + id + ' is ' + c + ' (got ' + L.heldCategory(id) + ')');
  cat(101, 'rod'); cat(108, 'rod');
  cat(28, 'torch'); cat(23, 'plant'); cat(139, 'post');
  cat(131, 'panel'); cat(135, 'panel'); cat(144, 'panel'); cat(151, 'panel'); cat(140, 'panel');
  cat(157, 'bucket'); cat(158, 'bucket');
  cat(105, 'ingot'); cat(106, 'ingot');
  cat(102, 'food'); cat(103, 'food'); cat(156, 'food'); cat(155, 'food');
  cat(110, 'flat'); cat(107, 'bundle'); cat(154, 'bundle'); cat(109, 'block');
  cat(3, 'block'); cat(79, 'block'); cat(111, 'block'); cat(25, 'block'); cat(153, 'block');
  // categories actually grip differently
  ok(L.heldPose(101).rot[2] > L.heldPose(3).rot[2] + 0.3, 'a rod tilts far more than a block');
  ok(L.heldPose(131).pos[1] > L.heldPose(3).pos[1], 'a panel rides higher than a block');
  ok(L.heldPose(105).rot[0] > L.heldPose(3).rot[0], 'an ingot lies flatter in the palm');
}

// ================= B. hand detail layer =============================
{
  const valid = b => b.length === 7 && b[0] < b[3] && b[1] < b[4] && b[2] < b[5] &&
    b.every((v, i) => i === 6 || (v >= -0.05 && v <= 1.05)) && Number.isInteger(b[6]);
  for (const id of [101, 102, 103, 105, 106, 155, 156, 157, 158, 24, 148, 153, 131, 132, 135, 138]) {
    const d = L.heldDetail(id);
    ok(d.length >= 1, 'held detail exists for ' + id);
    for (const b of d) ok(valid(b), 'detail box valid for ' + id + ': ' + b);
  }
  ok(L.heldDetail(3).length === 0 && L.heldDetail(7).length === 0, 'plain blocks carry no detail');
  ok(JSON.stringify(L.heldDetail(131)) !== JSON.stringify(L.heldDetail(135)), 'door knob mirrors with the door plane');
  // the detail is NOT in the world form (fun7f/g equality untouched)
  const doorForm = L.itemForm(131).boxes;
  for (const b of L.heldDetail(131))
    ok(!doorForm.some(f => f.length === 7 && f[6] === b[6] && f[0] === b[0] && f[3] === b[3]), 'door knob is hand-only');
  const chestForm = L.itemForm(148).boxes;
  ok(chestForm.every(f => f.length < 7), 'chest form has no detail boxes baked in');
}

// ================= C. gear poses (weapons + pickaxe) ================
{
  for (const g of L.GEAR) {
    if (g.id === 'Arrows' || g.id === 'Shield' || g.id === 'Armour' || g.id === 'Torches') continue;
    ok(!!L.fpGearPose(g.id), 'fpGearPose covers gear ' + g.id);
  }
  const sw = L.fpGearPose('Diamond sword');
  near(sw.scale, 0.95, 'sword FP scale is the fun7m-tuned 0.95 (was 0.78 in fun7k)');
  near(sw.rot[2], 0.62, 'sword FP diagonal roll');
  const pk = L.fpGearPose('pickaxe');
  near(pk.scale, 0.75, 'pickaxe FP scale (fun7m, was 0.60)'); near(pk.rot[2], 0.80, 'pickaxe steep diagonal');
  ok(L.fpGearPose('Longbow').scale === 1, 'bow built in place');
  ok(L.fpGearPose('Nonsense') === null, 'unknown gear -> null');
}

// ================= D. bow draw ======================================
{
  const z = L.bowDrawPose(0);
  ok(z.stringPull === 0 && z.arrowPull === 0 && z.stage === 0 && z.rotX === 0, 'undrawn bow is at rest');
  let prev = -1, mono = true;
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const p = L.bowDrawPose(Math.min(1, t));
    if (p.stringPull < prev - 1e-12) mono = false;
    prev = p.stringPull;
    ok(p.arrowPull === p.stringPull, 'arrow travels with the string at t=' + t.toFixed(2));
  }
  ok(mono, 'string pull is monotonic while drawing');
  const full = L.bowDrawPose(1);
  ok(full.stage === 4 && full.stringPull > 0.1, 'full draw: stage 4, string well back');
  ok(L.bowDrawPose(0.34).stage >= 2 && L.bowDrawPose(0.34).stage <= 3, 'mid draw reads as a middle stage');
  ok(L.bowDrawPose(2).t === 1 && L.bowDrawPose(-1).t === 0, 'draw clamps to 0..1');
}

// ================= E. eat + shield poses ============================
{
  ok(L.eatPose(0).raise === 0 && L.eatPose(1).raise === 0, 'eat overlay starts and ends at the held pose');
  const mid = L.eatPose(0.5);
  ok(mid.raise > 0.9 && mid.dY > 0.1 && mid.dZ > 0.1 && mid.dRotX < -0.4 && mid.centre > 0.5,
     'mid-eat: food is up, toward the face and centred');
  const rest = L.shieldPose(0), guard = L.shieldPose(1);
  ok(Math.abs(guard.pos[0]) < Math.abs(rest.pos[0]) && guard.pos[2] > rest.pos[2] && guard.pos[1] > rest.pos[1],
     'guard pose brings the shield in, forward and up');
  const half = L.shieldPose(0.5);
  ok(half.pos[0] > rest.pos[0] && half.pos[0] < guard.pos[0], 'shield raise is a smooth in-between');
  // swing returns to idle at both ends (the held pose is the base)
  const s0 = L.swingPose(0), s1 = L.swingPose(1);
  ok(s0.fpRotX === 0 && s0.fpRotZ === 0 && Math.abs(s1.fpRotX) < 1e-9 && Math.abs(s1.fpRotZ) < 1e-9,
     'swing pose is idle at phase 0 and back to idle at phase 1');
}

// ================= F. game.js wiring (source) =======================
{
  ok(gameSrc.includes('function heldFormMesh(id, fit)'), 'heldFormMesh exists');
  ok(gameSrc.includes('const detail = L.heldDetail(id);'), 'heldFormMesh layers L.heldDetail');
  ok(gameSrc.includes('heldFormMesh(selId, 0.34'), 'FP viewmodel uses heldFormMesh');
  ok(gameSrc.includes('heldFormMesh(selId, 0.38)'), 'hero hand uses heldFormMesh');
  ok(gameSrc.includes('heldFormMesh(p.held, 0.38)'), 'peer hand uses heldFormMesh');
  ok(gameSrc.includes('formMesh(id,0.55)') || gameSrc.includes('formMesh(id, 0.55)'), 'ground pickups still use plain formMesh');
  ok(gameSrc.includes('const pose = L.heldPose(selId);'), 'buildHeld grips by L.heldPose');
  ok(gameSrc.includes('g.userData.bow = { g: bowG, string: bowString, arrow: bowArrow };'), 'FP bow keeps string/arrow refs');
  ok(gameSrc.includes('L.bowDrawPose(bowDrawT)'), 'updateHeldItem drives the draw from bowDrawPose');
  ok(gameSrc.includes("actionMode === 'mine' && breakHeld && (S.inv[108] || 0) > 0"), 'draw charges only while MINE is held with arrows');
  ok(gameSrc.includes('eatFxId = foodId; eatFxT = 0.0001;'), 'eatFood arms the eat overlay');
  ok(gameSrc.includes('L.eatPose(Math.min(1, eatFxT))'), 'eat overlay follows L.eatPose');
  ok(gameSrc.includes('function makeShieldFP()'), 'FP shield mesh builder exists');
  ok(gameSrc.includes('offGroup = makeShieldFP(); heldScene.add(offGroup);'), 'shield lives in the viewmodel scene');
  ok(gameSrc.includes('L.shieldPose(shieldRaise)'), 'shield raise follows L.shieldPose');
  ok(gameSrc.includes('function makeToolFP(name)'), 'FP axe/shovel builder exists');
  ok(gameSrc.includes('g.add(makeToolFP(camp().weapon))'), 'buildHeld uses makeToolFP for axe/shovel gear');
  ok(!gameSrc.includes("camp().weapon==='Iron axe'||camp().weapon==='Iron shovel'"), 'the iron-only FP branch is gone');
  ok(gameSrc.includes("const sp=L.fpGearPose(camp().weapon);"), 'sword FP transform comes from fpGearPose');
  ok(gameSrc.includes("const pp = L.fpGearPose('pickaxe');"), 'pickaxe FP transform comes from fpGearPose');
  // presence + peers
  ok(gameSrc.includes('held: mpHeldId(), wpn: camp().weapon || '), 'presence publishes held + wpn');
  ok(gameSrc.includes('Number.isInteger(m.held) && m.held > 0 && hotbarEligible(m.held)'), 'incoming held id is validated');
  ok(gameSrc.includes('L.GEAR.some(g => g.id === m.wpn)'), 'incoming weapon name is validated');
  ok(gameSrc.includes("function mpPeerMesh(id, name, skin, tool, appearance='default',level=1,vip=false,held=0,wpn='')"), 'mpPeerMesh takes held/wpn');
  ok(gameSrc.includes('function syncPeerHeld(p)'), 'syncPeerHeld exists');
  ok(gameSrc.includes('if (key === p.heldKey) return;'), 'peer hand swaps only on change (no per-frame rebuild)');
  ok(gameSrc.includes('syncPeerHeld(p); // fun7k'), 'mpTick syncs peer hands');
  ok(gameSrc.includes('makeBowTP()') && gameSrc.includes('makeGearToolTP(p.wpn)'), 'peer weapon models: bow + tier tools');
  ok(indexSrc.includes('logic.js?v=fun7u') && indexSrc.includes('game.js?v=fun7u'), 'cache-bust is fun7l');
}

// ================= G. real code path: THREE-stub ====================
// Extract the actual game.js builders and run them: FP buildHeld
// poses, and syncPeerHeld attachment swaps for a fake peer.
{
  function vec3(x = 0, y = 0, z = 0) {
    return { x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; },
             setScalar(s) { this.x = this.y = this.z = s; return this; } };
  }
  class TGroup {
    constructor() { this.children = []; this.position = vec3(); this.rotation = vec3();
      this.scale = vec3(1, 1, 1); this.userData = {}; this.visible = true; this.parent = null; }
    add(...cs) { for (const c of cs) { c.parent = this; this.children.push(c); } return this; }
    remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); if (c) c.parent = null; return this; }
    /* fun7u: buildHeld now ends with computeHeldFit(), which clones
       the held mesh and projects it — the fake THREE gives it an
       empty clone so the fit harmlessly no-ops in this harness (the
       real fit is measured in fun7u.test.cjs with real three.js). */
    clone() { return new TGroup(); }
    traverse(cb) { cb(this); for (const c of this.children) c.traverse(cb); }
    updateMatrixWorld() {}
    rotateY() {} rotateX() {} rotateZ() {}
  }
  class TMesh extends TGroup { constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; } }
  const THREE = { Group: TGroup, Mesh: TMesh,
    Vector3: class { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
      set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
      applyMatrix4() { return this; } project() { return this; } },
    BoxGeometry: class { constructor(w, h, d) { this.w = w; this.h = h; this.d = d; } },
    CylinderGeometry: class { constructor(...a) { this.args = a; } },
    MeshLambertMaterial: class { constructor(o) { Object.assign(this, o || {}); } } };
  const extract = name => {
    const i = gameSrc.indexOf('function ' + name + '(');
    ok(i >= 0, 'extractable: ' + name);
    let d = 0; const j = gameSrc.indexOf('{', i); let k = j;
    for (; k < gameSrc.length; k++) { if (gameSrc[k] === '{') d++; else if (gameSrc[k] === '}') { d--; if (!d) break; } }
    return gameSrc.slice(i, k + 1);
  };
  const headDecl = gameSrc.slice(gameSrc.indexOf('const TOOLFP_HEAD'),
                                 gameSrc.indexOf(';', gameSrc.indexOf('const TOOLFP_HEAD')) + 1);
  ok(headDecl.includes('Wood') && headDecl.includes('Stone') && headDecl.includes('Iron'), 'tool head materials per tier');
  const swordMatDecl = gameSrc.slice(gameSrc.indexOf('const SWORD_MAT'),
                                     gameSrc.indexOf('};', gameSrc.indexOf('const SWORD_MAT')) + 2);
  const fitRegionDecl = gameSrc.slice(gameSrc.indexOf('const FP_FIT_REGION'),
                                      gameSrc.indexOf(';', gameSrc.indexOf('const FP_FIT_REGION')) + 1);
  const parts = headDecl + '\n' + swordMatDecl + '\n' + fitRegionDecl + '\n' + ['box', 'pixelMesh', 'makeSword', 'makeToolFP', 'makeBowTP', 'makeGearToolTP',
                 'formMesh', 'heldFormMesh', 'poseTool', 'syncPeerHeld', 'computeHeldFit', 'buildHeld']
    .map(extract).join('\n');
  const sandbox = new Function('THREE', 'L', 'formTileMat', `
    let heldGroup = new THREE.Group(), heldMesh = null, heldKey = '';
    let heldFit = { scale: 1, dx: 0, dy: 0 }, heldFitAspect = -1;
    const heldCamera = { aspect: 0.46, updateMatrixWorld() {} };
    const SKINS = { default: { shirt: 0x111111, skin: 0x222222, hat: null } };
    const TOOL_COLOR = { hand: 0xf2c79b };
    let S = { tool: 'hand', skin: 'default', appearance: 'default' };
    let campState = { weapon: '', finish: false };
    const camp = () => campState;
    let HOTBAR = [101], selSlot = 0, actionMode = 'place';
    const makePickaxe = () => new THREE.Group();
    ${parts}
    return { buildHeld, syncPeerHeld,
      setHeld(id) { HOTBAR = [id]; heldKey = ''; buildHeld(); return heldMesh; },
      setWeapon(w) { campState.weapon = w; actionMode = 'mine'; heldKey = ''; buildHeld(); return heldMesh; },
      getHeldMesh: () => heldMesh };
  `);
  const sb = sandbox(THREE, L, () => new THREE.MeshLambertMaterial({ color: 0xffffff }));

  // FP: stick is held with the rod pose, form + detail boxes
  {
    const m = sb.setHeld(101);
    const held = m.children[m.children.length - 1];
    const pose = L.heldPose(101);
    near(held.rotation.z, pose.rot[2], 'FP stick roll = heldPose');
    near(held.position.y, pose.pos[1], 'FP stick height = heldPose');
    ok(held.userData.pixel === 'stick' && held.children.length === L.pixelModel('stick', 'stick').boxes.length,
       'FP stick mesh = the fun7l pixel model (was form boxes + detail until fun7k)');
  }
  // FP: bucket pose + its 4 form boxes and 2 detail mounts
  {
    const m = sb.setHeld(157);
    const held = m.children[m.children.length - 1];
    near(held.rotation.x, L.heldPose(157).rot[0], 'FP bucket tilt = heldPose');
    ok(held.children.length === 6, 'FP bucket mesh = 4 form + 2 detail');
  }
  // FP: Longbow exposes draw refs; a wood axe is NOT a sword
  {
    const m = sb.setWeapon('Longbow');
    ok(m.userData.bow && m.userData.bow.string && m.userData.bow.arrow, 'FP bow exposes string + arrow for the draw');
    const axe = sb.setWeapon('Wood axe');
    const toolG = axe.children[axe.children.length - 1];
    ok(toolG.userData.pixel === 'axe' && toolG.children.length === L.pixelModel('axe', 'Wood axe').boxes.length,
       'FP wood axe = the fun7l pixel axe model (not a sword)');
  }
  // Peers: held item builds, swaps on change, weapon replaces grip
  {
    const armR = new THREE.Group();
    const p = { wpn: '', held: 101, tool: 'hand', heldKey: null, heldGroup: null, wpnGrip: null, pickGrip: null,
                g: { userData: { armR, grip: null } } };
    sb.syncPeerHeld(p);
    ok(p.heldGroup && p.heldGroup.parent === armR, 'peer hand holds the stick form');
    ok(p.heldGroup.userData.pixel === 'stick' && p.heldGroup.children.length === L.pixelModel('stick', 'stick').boxes.length,
       'peer stick = the fun7l pixel model');
    const first = p.heldGroup;
    sb.syncPeerHeld(p);
    ok(p.heldGroup === first, 'unchanged presence does not rebuild the peer hand');
    p.held = 157; sb.syncPeerHeld(p);
    ok(p.heldGroup !== first && first.parent === null, 'item change swaps the peer hand model');
    ok(p.heldGroup.children.length === 6, 'peer bucket = 4 form + 2 detail');
    p.held = 0; p.wpn = 'Iron sword'; sb.syncPeerHeld(p);
    ok(p.wpnGrip && p.g.userData.grip === p.wpnGrip, 'peer sword sits in the fist grip');
    ok(p.heldGroup === null, 'weapon replaces the held item');
    p.wpn = ''; sb.syncPeerHeld(p);
    ok(p.wpnGrip === null && p.g.userData.grip === null, 'weapon cleared: grip restored (was bare hand)');
  }
}

console.log('fun7k.test.cjs: ' + n + ' assertions passed');
