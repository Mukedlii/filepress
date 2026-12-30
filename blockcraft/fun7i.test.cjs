'use strict';
// fun7i (2026-12-30, Mark's playtest video 10:39 + "Magától nyomja
// jumpot" 10:42): building in FLY mode, the altitude counter walked
// 6 -> 7 -> 8 -> 11 blocks with no UP press, and the JUMP button
// visibly fired by itself. Four code-proven causes, all fixed:
//
//  1. PHANTOM JUMP — the joystick double-tap backup jump fired
//     pressJump() on ANY stick re-grab within 450 ms of the previous
//     grab. Building is constant short stick bursts, so the game kept
//     "pressing jump" on its own. Now L.makeTapGesture only counts
//     short, near-still touches as taps, and the joystick path never
//     fires pressJump while flying.
//  2. FLY ATE JUMP — the fly velocity took jumpHeld as a rise input,
//     so every (phantom) jump press climbed ~2 blocks in fly mode.
//     Altitude now comes only from L.flyTargetVy(UP, DOWN inputs).
//  3. AUTO-RESCUE IN FLY — the no-progress stuck rescue had no fly
//     exclusion (the pit rescue already had one): a flying builder
//     holding the stick against his own wall matched the stuck
//     signature and got surface-lifted onto his structure. Excluded.
//  4. DEPENETRATE POP-UP — the per-frame push-out could choose the
//     +Y exit inside his own build. While flying it is now FLAT
//     (horizontal exits only, L.depenetrate opts.flat).
//  Plus: the fly pill no longer says "hold JUMP to rise", and the
//  JUMP/MINE invisible hit-area no longer reaches up into PLACE.
//  Hypothesis NOT confirmed in code: look-drag pitch feeding fly
//  velocity — rotateLook only moves the camera targets; the fly
//  velocity never read pitch. No change made there.
// Run: node fun7i.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('./logic.js');
const gameSrc = fs.readFileSync(__dirname + '/game.js', 'utf8');
const indexSrc = fs.readFileSync(__dirname + '/index.html', 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

// ---- A. flyTargetVy: altitude is a pure function of UP/DOWN -----
{
  ok(L.FLY_SPEED === 7.5, 'fly speed unchanged at 7.5 b/s');
  ok(L.flyTargetVy(true, false) === 7.5, 'UP held -> rise');
  ok(L.flyTargetVy(false, true) === -7.5, 'DOWN held -> sink');
  ok(L.flyTargetVy(false, false) === 0, 'nothing held -> hover');
  ok(L.flyTargetVy(true, true) === 7.5, 'both held -> UP wins (old precedence)');
}

// ---- B. game.js fly branch: jumpHeld is NOT a fly input ----------
{
  const i = gameSrc.indexOf('if (player.fly) {', gameSrc.indexOf('const jumpWanted'));
  ok(i >= 0, 'fly branch found in the physics loop');
  const branch = gameSrc.slice(i, gameSrc.indexOf('} else if (swim) {', i))
    .replace(/\/\*[\s\S]*?\*\//g, ''); // strip comments: only CODE may not read jumpHeld
  ok(branch.includes('L.flyTargetVy(flyUpHeld || keys.Space'), 'fly branch rises via flyTargetVy(UP inputs)');
  ok(branch.includes('flyDownHeld || keys.KeyC || keys.ShiftLeft'), 'fly branch sinks via flyTargetVy(DOWN inputs)');
  ok(!branch.includes('jumpHeld'), 'fly branch code never reads jumpHeld — a jump press cannot move altitude');
  ok(!branch.includes('7.5'), 'fly branch has no hand-rolled velocity constant left');
}

// ---- C. tap gesture: drags are not taps, taps are taps -----------
{
  const g = L.makeTapGesture();
  // a building-style stick burst: 600 ms drag at high magnitude
  ok(g.start(1000) === false, 'first grab: no double-tap');
  g.move(0.9); ok(g.end(1600) === false, 'a 600 ms drag is not a tap');
  ok(g.start(1750) === false, 're-grab 150 ms after a DRAG: no double-tap (the old phantom-jump case)');
  g.move(0.85); ok(g.end(2300) === false, 'second drag is not a tap either');
  // a genuine double-tap: two short, near-still touches
  ok(g.start(3000) === false, 'tap 1 starts clean');
  g.move(0.1); ok(g.end(3150) === true, 'short still touch is a tap');
  ok(g.start(3400) === true, 'second touch 250 ms after a genuine TAP: double-tap');
  g.move(0.05); ok(g.end(3550) === true, 'second tap also registers as a tap');
  // a tap, then a touch long after the window
  ok(g.start(5000) === false, 'touch 1450 ms after the last tap: no double-tap');
  g.move(0.1); g.end(5150);
  // a short but hard flick is movement, not a tap
  const g2 = L.makeTapGesture();
  g2.start(0); g2.move(0.95); ok(g2.end(120) === false, 'short hard flick is not a tap');
  ok(g2.start(300) === false, 're-grab after a flick: no double-tap');
  // a long still press is a hold, not a tap
  const g3 = L.makeTapGesture();
  g3.start(0); g3.move(0.05); ok(g3.end(600) === false, '600 ms still press is a hold, not a tap');
  ok(g3.start(800) === false, 're-grab after a hold: no double-tap');
  g3.reset();
  ok(g3.start(900) === false, 'reset clears the gesture state');
}

// ---- D. simulated building session: zero phantom jumps ----------
{
  // Drive the REAL tap tracker with the exact event rhythm of
  // Mark's video: fly mode, building on a tower — stick bursts to
  // shuffle along the wall, releases, re-grabs, PLACE taps between.
  // game.js wiring (asserted in F) is: dbl = joyTap.start(); if
  // (dbl && !player.fly) pressJump(); altitude = flyTargetVy(up,dn).
  const sim = (fly) => {
    const g = L.makeTapGesture();
    let jumpPresses = 0, y = 6, vy = 0;
    const dt = 1 / 60;
    let t = 0; // ms clock for the gesture tracker
    for (let burst = 0; burst < 24; burst++) {
      const dbl = g.start(t);
      if (dbl && !fly) jumpPresses++;
      // hold the stick against the wall 300-800 ms, high magnitude
      const holdMs = 300 + (burst % 5) * 120;
      g.move(0.9);
      for (let f = 0; f < holdMs / (dt * 1000); f++) {
        vy += (L.flyTargetVy(false, false) - vy) * Math.min(1, dt * 10);
        y += vy * dt;
      }
      t += holdMs;
      g.end(t);
      t += 120 + (burst % 3) * 90; // short release, re-grab soon after
    }
    return { jumpPresses, y };
  };
  const flyRun = sim(true);
  ok(flyRun.jumpPresses === 0, 'fly building session: 0 phantom jump presses');
  ok(Math.abs(flyRun.y - 6) < 1e-9, 'fly building session: altitude EXACTLY unchanged (was 6 -> 11 in the video)');
  const groundRun = sim(false);
  ok(groundRun.jumpPresses === 0, 'ground building session: drags never fire the backup jump');
  // ...while a genuine double-tap on the ground still jumps once
  const g = L.makeTapGesture();
  let presses = 0;
  if (g.start(0)) presses++; g.move(0.08); g.end(140);
  if (g.start(320)) presses++; g.move(0.05); g.end(460);
  ok(presses === 1, 'genuine double-tap on ground: exactly 1 backup jump');
}

// ---- E. depenetrate: flat in fly, classic on land ----------------
{
  const world = cells => { const s = new Set(cells.map(c => c.join(',')));
    return (x, y, z) => s.has(x + ',' + y + ',' + z) ? 3 : 0; };
  // one solid cell overlapping the body's lower half; horizontal
  // exit needs ~0.85 (beyond the classic 0.65 ring), up exit is 0.8
  const w = world([[5, 10, 5]]);
  const pUp = { x: 5.5, y: 10.2, z: 5.5 };
  ok(L.aabbCollides(w, pUp), 'setup: body overlaps the cell');
  const dUp = L.depenetrate(w, pUp);
  ok(dUp > 0 && pUp.y > 10.9, 'classic depenetrate takes the UP exit here (the old pop-up): y=' + pUp.y);
  const pFlat = { x: 5.5, y: 10.2, z: 5.5 };
  const dFlat = L.depenetrate(w, pFlat, undefined, undefined, { flat: true });
  ok(dFlat > 0, 'flat depenetrate finds a horizontal exit');
  ok(pFlat.y === 10.2, 'flat depenetrate NEVER changes Y');
  ok(!L.aabbCollides(w, pFlat), 'flat depenetrate actually frees the body');
  // fully walled pocket: flat must give up WITHOUT moving him up
  const slab = []; for (let x = 3; x <= 7; x++) for (let z = 3; z <= 7; z++) slab.push([x, 10, z]);
  const w2 = world(slab);
  const pPocket = { x: 5.5, y: 10.2, z: 5.5 };
  ok(L.depenetrate(w2, pPocket, undefined, undefined, { flat: true }) === -1, 'flat: no horizontal exit in a walled slab -> -1');
  ok(pPocket.y === 10.2 && pPocket.x === 5.5, 'flat failure leaves the body exactly where it was');
  const pRescue = { x: 5.5, y: 10.2, z: 5.5 };
  ok(L.depenetrate(w2, pRescue) > 0 && pRescue.y >= 11, 'classic depenetrate still escapes upward (deliberate rescues keep their exit)');
  ok(L.depenetrate(w, { x: 5.5, y: 20, z: 5.5 }, undefined, undefined, { flat: true }) === 0, 'flat on a free body is a no-op');
}

// ---- F. game.js wiring of every fix ------------------------------
{
  ok(gameSrc.includes('const joyTap = L.makeTapGesture();'), 'joystick gesture runs on L.makeTapGesture');
  ok(gameSrc.includes('sprintArmed = joyTap.start(now);'), 'joyStart consults the tap tracker');
  ok(gameSrc.includes('if (sprintArmed && !player.fly) pressJump();'), 'backup jump: genuine double-tap only, never while flying');
  ok(gameSrc.includes('joyTap.move(mag);'), 'joyMove feeds the gesture magnitude');
  ok(gameSrc.includes('joyTap.end(performance.now())'), 'joyEnd closes the gesture touch');
  ok(gameSrc.includes('joyTap.reset();'), 'releaseInputs resets the gesture (blur/visibility)');
  ok(!gameSrc.includes('now - lastJoyTap < 450'), 'the old any-re-grab timestamp rule is gone');
  ok(gameSrc.includes('player.fly ? { flat: true } : undefined'), 'per-frame push-out is flat while flying');
  ok(gameSrc.includes('if (!working && !player.fly && st.stuck'), 'no-progress auto-rescue excludes fly mode');
  ok(gameSrc.includes('if (upHeld) {'), 'the deliberate long-press-UP fly rescue is still present');
  ok(gameSrc.includes("pressBtn('btn-jump',"), 'the real JUMP button binding is untouched');
}

// ---- G. index.html: hint text, hit-area, cache-bust --------------
{
  ok(indexSrc.includes('FLYING — hold UP to rise, DOWN to land'), 'fly pill teaches UP/DOWN, not JUMP');
  ok(!indexSrc.includes('hold JUMP to rise'), 'the old "hold JUMP to rise" hint is gone');
  ok(indexSrc.includes('inset:-6px -12px -12px -12px'), 'JUMP/MINE hit-area top reach (6px) stays inside the 8px gap below PLACE');
  ok(indexSrc.includes('logic.js?v=fun7t') && indexSrc.includes('game.js?v=fun7t'), 'cache-bust is fun7l (was fun7j at the fun7j round)');
  ok(!indexSrc.includes('?v=fun7h'), 'no stale fun7h cache-bust left');
}

console.log('fun7i.test.cjs: ' + n + ' assertions passed');
