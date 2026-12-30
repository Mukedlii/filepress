'use strict';
// fun7n (2026-12-30, Mark's screenshot 15:09 + "Nem kell a vessző
// bele, elég hülyén néz ki"): in third person a HUGE light-blue held
// shape loomed in front of the character, between the camera and the
// hero, covering the lower-middle of the screen.
//
// ROOT CAUSE, measured with the game's own builders + vendor THREE
// (this file re-runs those measurements as assertions):
// the fun7m round raised the pixel sprite to 1.22 world units AND
// every TP scale with it (pickaxe .85, sword/axe/shovel .95, bow
// 1.02). A TP held sprite is a near-square flat panel: the diamond
// pickaxe's world bbox measured 0.77 x 0.79 x 0.78 — its long axis
// 1.04 world units = ~58% of the avatar's standing height (1.79),
// the sword 1.16 = ~65%, the bow 1.24 = ~69% — and the grip pose
// (GRIP_X .68 / GRIP_Z .45) turns that panel's face toward the rear
// TP camera, so beside the character it reads as a giant flat slab.
// In the photo the visible at-the-side pickaxe + shield match the
// builders exactly; the oversized panel class is what Mark flagged.
//
// FIX (TP only — every FP value stays at its fun7m pin):
//   pickaxe  L.PICK_SCALE_TP .85 -> .66  (long axis 1.04 -> 0.81)
//   sword    .95 -> .74 hero + peers     (1.16 -> 0.90)
//   axe/shovel (makeGearToolTP) .95 -> .74 (1.16 -> 0.90)
//   bow      (makeBowTP) 1.02 -> .78     (1.24 -> 0.95)
// Long axis now lands at 45-53% of avatar height — the reference
// proportion (a held tool reads full-length at the character's side
// but never rivals the character). The attachment does not move:
// every grip still sits at (0, L.GRIP_Y, 0.02) in armR — the fist —
// for the hero (makeCharacter + loadout) and peers (syncPeerHeld)
// alike, and swing/walk keep rotating the item around that point.
// Run: node fun7n.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('./logic.js');
const THREE = require('./vendor/three.min.js');
const gameSrc = fs.readFileSync(__dirname + '/game.js', 'utf8');
const indexSrc = fs.readFileSync(__dirname + '/index.html', 'utf8');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const near = (a, b, eps, msg) => { assert.ok(Math.abs(a - b) <= eps, msg + ' (' + a + ' vs ' + b + ')'); n++; };

// ================= 1. the TP scale ledger ==========================
function eq(a, b, msg) { assert.equal(a, b, msg); n++; }
eq(L.PICK_SCALE_TP, 0.66, 'TP pickaxe scale is 0.66 (fun7m: 0.85)');
ok(gameSrc.includes('sw.scale.setScalar(.74);a.add(sw)'), 'hero sword TP scale is .74 (fun7m: .95)');
ok(gameSrc.includes('model = makeSword(p.wpn); sc = 0.74;'), 'peer sword TP scale is 0.74 (fun7m: 0.95)');
{
  const gearTP = gameSrc.slice(gameSrc.indexOf('function makeGearToolTP('), gameSrc.indexOf('function makeShieldFP('));
  ok(gearTP.includes('setScalar(0.74)'), 'TP axe/shovel scale is 0.74 (fun7m: 0.95)');
  const bowTP = gameSrc.slice(gameSrc.indexOf('function makeBowTP('), gameSrc.indexOf('function makeGearToolTP('));
  ok(bowTP.includes('setScalar(0.78)'), 'TP bow scale is 0.78 (fun7m: 1.02)');
}
// no fun7m TP scale survives anywhere in game.js
ok(!gameSrc.includes('setScalar(.95);a.add(sw)') && !gameSrc.includes('sc = 0.95') &&
   !gameSrc.includes('setScalar(1.02)') && !gameSrc.includes('setScalar(0.95); // fun7m'),
   'no stale fun7m TP scale literal left in game.js');

// ================= 2. FP is untouched (fun7m pins) ===================
{
  const wh = gameSrc.match(/const PIXEL_WORLD_H = ([\d.]+);/);
  near(parseFloat(wh[1]), 1.22, 1e-9, 'PIXEL_WORLD_H stays 1.22 (shared with FP — the TP fix must not shrink FP)');
}
assert.deepEqual(L.fpGearPose('pickaxe'), { pos: [0.06, -0.09, -0.08], rot: [-0.30, 0.05, 0.80], scale: 0.75 });
n++;
eq(L.fpGearPose('Diamond sword').scale, 0.95, 'FP sword scale stays the fun7m 0.95');
{
  const toolFP = gameSrc.slice(gameSrc.indexOf('function makeToolFP('), gameSrc.indexOf('function makeBowTP('));
  ok(toolFP.includes('setScalar(0.88)'), 'FP axe/shovel scale stays 0.88');
}
near(L.heldPlacement(0.46).scale, 0.52, 1e-9, 'FP held-group scale stays 0.52');

// ================= 3. attachment: every grip at the fist ============
eq((gameSrc.match(/grip\.position\.set\(0, L\.GRIP_Y, 0?\.02\)/g) || []).length >= 2 ? 2 : 0, 2,
   'hero grips (makeCharacter + loadout) sit at (0, GRIP_Y, 0.02) — the fist');
ok(gameSrc.includes('u.grip.position.set(0,L.GRIP_Y,.02)'), 'loadout grip sits at the fist point');
ok(/grip\.position\.set\(0, L\.GRIP_Y, 0\.02\)/.test(gameSrc.slice(gameSrc.indexOf('function makeCharacter('), gameSrc.indexOf('function makeCharacter(') + 4000)),
   'makeCharacter grip sits at the fist point');

// ============ 4. geometry: real builders, real THREE ===============
// Extract the game's own builders (same technique as the fun7k/7l
// suites) and measure what the player actually sees in TP.
function extractFn(sig) {
  const a = gameSrc.indexOf(sig);
  assert.ok(a >= 0, 'builder found: ' + sig);
  let i = gameSrc.indexOf('{', a), depth = 0;
  for (let j = i; j < gameSrc.length; j++) {
    if (gameSrc[j] === '{') depth++;
    else if (gameSrc[j] === '}') { depth--; if (!depth) return gameSrc.slice(a, j + 1); }
  }
  throw new Error('unbalanced ' + sig);
}
function extract(from, to) {
  const a = gameSrc.indexOf(from), b = gameSrc.indexOf(to, a);
  assert.ok(a >= 0 && b > a, 'extract ' + from);
  return gameSrc.slice(a, b);
}
const S = { camp: null, owned: {}, tool: 'diamond', skin: 'royal', appearance: 'default' };
const camp = () => S.camp || {};
const shieldReady = () => false;
const SKINS = { default: { shirt: 0x2196f3, pants: 0x37474f, skin: 0xf2c79b, hat: null },
                royal: { shirt: 0x7b1fa2, pants: 0x4a148c, skin: 0xf2c79b, hat: 0xffd740 } };
const sandbox = { THREE, L, S, camp, shieldReady, SKINS, console };
const code = [
  extractFn('function box(w, h, d, color, x, y, z)'),
  extract('const PIXEL_WORLD_H', 'function pixelMesh'),
  extractFn('function pixelMesh('),
  extractFn('function makePickaxe('),
  extractFn('function makeSword('),
  extractFn('function makeCharacter('),
  extractFn('function poseTool('),
  extractFn('function makeBowTP('),
  extractFn('function makeGearToolTP('),
  extractFn('function loadout(g)'),
].join('\n');
const G = new Function(...Object.keys(sandbox), code + '\nreturn { makeCharacter, loadout };')(...Object.values(sandbox));

const bbox = obj => new THREE.Box3().setFromObject(obj);
const dims = bb => [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z];

// avatar reference: bare-fist royal hero, standing scale (heroModel)
const AV = (() => {
  const h = G.makeCharacter('royal', 'hand');
  h.scale.set(0.96, 0.96, 0.96);
  const d = dims(bbox(h));
  return d[1];
})();
ok(AV > 1.7 && AV < 1.9, 'avatar standing height measured from the real builder (' + AV.toFixed(2) + ')');

function checkHeld(label, hero) {
  hero.scale.set(0.96, 0.96, 0.96);
  hero.updateMatrixWorld(true);
  const grip = hero.userData.grip;
  ok(!!grip && grip.children.length >= 1, label + ': a held item sits in the grip');
  const item = grip.children[0];
  const bb = bbox(item), d = dims(bb);
  const longAxis = 1.22 * item.scale.x; // sprite height x the builder's TP scale
  ok(longAxis >= 0.75 && longAxis <= 1.0, label + ': TP long axis in the 0.75-1.00 band (' + longAxis.toFixed(2) + ', fun7m was 1.04-1.24)');
  const ratio = longAxis / AV;
  ok(ratio >= 0.40 && ratio <= 0.57, label + ': long axis is 40-57% of avatar height (' + (ratio * 100).toFixed(0) + '%)');
  ok(Math.max(...d) <= 0.90, label + ': no world-bbox dimension exceeds 0.90 (got ' + d.map(v => v.toFixed(2)).join('x') + '; the bow is the widest drawing at 0.87, fun7m pickaxe bbox was 0.79 in EVERY dimension at a 1.04 long axis)');
  // attachment: the fist point (the grip origin) lies ON the item —
  // the tool hangs on the hand, it does not float offset from it.
  const fist = new THREE.Vector3();
  grip.getWorldPosition(fist);
  const fistDist = bb.distanceToPoint(fist);
  ok(fistDist <= 0.03, label + ': the fist point lies on the held item (distance ' + fistDist.toFixed(3) + ' — measured 0.000 for every real kind)');
  return { hero, item };
}

// pickaxe tiers — the makeCharacter path (Mark's photo case: diamond)
for (const tier of ['wood', 'stone', 'iron', 'gold', 'diamond'])
  checkHeld('pickaxe/' + tier, G.makeCharacter('royal', tier));
// camp weapons — the loadout path (hero) and, via the same builders
// and the sc pin above, the peer path (syncPeerHeld)
for (const wpn of ['Wood sword', 'Stone sword', 'Iron sword', 'Gold sword', 'Diamond sword',
                   'Wood axe', 'Stone axe', 'Iron axe', 'Wood shovel', 'Stone shovel', 'Iron shovel', 'Longbow']) {
  S.camp = { weapon: wpn, armor: 0, shield: 0 };
  const hero = G.loadout(G.makeCharacter('royal', 'hand'));
  checkHeld('weapon/' + wpn, hero);
  S.camp = null;
}

// ============ 5. TP projection: never a foreground slab ============
// The game's TP camera (render()): anchor at eye+0.1, boom back along
// -lookDir; Mark's screenshot aspect, sneaking (as in the photo).
const ASPECT = 1170 / 2532;
const FOV = L.fovForAspect(ASPECT, false);
function screenBox(cam, obj) {
  const bb = bbox(obj), xs = [], ys = [];
  for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
    const c = new THREE.Vector3(x, y, z).project(cam);
    xs.push((c.x + 1) / 2); ys.push((1 - c.y) / 2);
  }
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys),
           w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}
function checkProjection(label, hero) {
  hero.rotation.y = Math.PI;
  hero.scale.set(0.96, 0.84, 0.96); // sneaking, as in Mark's photo
  const scene = new THREE.Scene();
  scene.add(hero);
  hero.updateMatrixWorld(true);
  const item = hero.userData.grip.children[0];
  for (const pitch of [0, -0.25]) for (const boom of [4.0, 2.5]) {
    const cam = new THREE.PerspectiveCamera(FOV, ASPECT, 0.05, 340);
    const eye = new THREE.Vector3(0, L.SNEAK_EYE_H + 0.1, 0);
    const ld = new THREE.Vector3(0, Math.sin(pitch), -Math.cos(pitch));
    cam.position.copy(eye).addScaledVector(ld, -boom);
    cam.lookAt(cam.position.clone().add(ld));
    cam.updateMatrixWorld(true);
    const H = screenBox(cam, hero), I = screenBox(cam, item);
    const tag = label + ' pitch ' + pitch + ' boom ' + boom;
    ok(I.h <= (boom === 4 ? 0.13 : 0.19), tag + ': held item screen height <= ' + (boom === 4 ? 0.13 : 0.19) + ' (got ' + I.h.toFixed(3) + '; fun7m pickaxe at boom 4 was 0.120 with a 0.25 width)');
    ok(I.w <= H.w + 0.02, tag + ': held item is never wider on screen than the hero (' + I.w.toFixed(3) + ' vs ' + H.w.toFixed(3) + ')');
    ok(I.x0 >= H.x0 - 0.06 && I.x1 <= H.x1 + 0.06 && I.y0 >= H.y0 - 0.06 && I.y1 <= H.y1 + 0.05,
       tag + ': held item stays within the hero silhouette (expanded 0.06) — no detached foreground slab');
  }
}
checkProjection('pickaxe/diamond', G.makeCharacter('royal', 'diamond'));
{
  S.camp = { weapon: 'Diamond sword', armor: 0, shield: 0 };
  checkProjection('sword/diamond', G.loadout(G.makeCharacter('royal', 'hand')));
  S.camp = null;
}

// ================= cache-bust ======================================
ok(indexSrc.includes('logic.js?v=fun7u') && indexSrc.includes('game.js?v=fun7u'), 'cache-bust is fun7n');

console.log('fun7n.test.cjs: ' + n + ' assertions passed');
