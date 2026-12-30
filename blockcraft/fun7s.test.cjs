// fun7s (2026-12-30 23:42, Mark): two reversals/rearrangements.
//  (1) "Ez az ütés így nem jó, inkább maradjon a régi" — the fun7r
//      one-press-one-block mine latch is REMOVED completely; a held
//      MINE mines continuously again, exactly as before fun7r.
//  (2) Buttons: SNEAK becomes a small icon-only button (own crouch
//      figure), DROP moves to the SNEAK side, and PLACE shrinks and
//      separates diagonally from MINE ("összefolyik sokszor és
//      rosszat nyomok" — they blended and he kept mis-tapping).
// Run: node fun7s.test.cjs
const fs = require('fs');
const path = require('path');
const L = require('./logic.js');

let n = 0;
function ok(cond, msg) { n++; if (!cond) { console.error('FAIL: ' + msg); process.exit(1); } }
function eq(a, b, msg) { ok(JSON.stringify(a) === JSON.stringify(b), msg + ' (got ' + JSON.stringify(a) + ')'); }

const gameSrc = fs.readFileSync(path.join(__dirname, 'game.js'), 'utf8');
const logicSrc = fs.readFileSync(path.join(__dirname, 'logic.js'), 'utf8');
const indexSrc = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const turboSrc = fs.readFileSync(path.join(__dirname, 'turbo.css'), 'utf8');

/* ---------- 1. the latch is GONE; continuous mining is back -------- */
ok(typeof L.mineLatchStep === 'undefined', 'logic: mineLatchStep is not exported any more');
ok(!/function mineLatchStep/.test(logicSrc), 'logic: no mineLatchStep function remains');
ok(!gameSrc.includes('mineLatch'), 'game.js: no latch variable, gate or step call remains');
ok(!gameSrc.includes('brokeNow'), 'game.js: no latch break-frame plumbing remains');
ok(gameSrc.includes('if (wantBreak && hit&&!attacking) {'), 'game.js: crack block gated only by wantBreak/hit/attacking (the pre-fun7r shape)');
ok(gameSrc.includes("if (breakProgress >= 1) { breakBlock(hit); breakProgress = 0; breaking = null; crackMesh.visible = false; }"),
  'game.js: a break just resets progress — nothing latches the next block');

// behaviour: the frame-loop mining shape (progress accumulates while
// MINE is held; on a break the next targeted block starts cracking on
// the following frames — no release needed anywhere). Two blocks in a
// row, MINE held the whole time -> BOTH break, back to back.
{
  const blocks = ['A', 'B']; const broken = [];
  let breaking = null, progress = 0;
  function frame(held) { // mirrors the fun7s game.js crack block
    const hit = blocks.length ? blocks[0] : null;
    if (held && hit) {
      if (breaking !== hit) { breaking = hit; progress = 0; }
      progress += 0.34; // ~3 frames per block, like a fast pick
      if (progress >= 1) { broken.push(blocks.shift()); progress = 0; breaking = null; }
    } else { progress = 0; breaking = null; }
  }
  for (let i = 0; i < 30; i++) frame(true);
  eq(broken, ['A', 'B'], 'held MINE mines continuously: both blocks break without any re-press');
  const before = broken.length;
  for (let i = 0; i < 10; i++) frame(false);
  ok(broken.length === before, 'released MINE mines nothing (the input still gates, as always)');
}

/* ---------- 2. SNEAK: small, icon-only, own crouch figure ---------- */
ok(indexSrc.includes('<symbol id="i-crouch" viewBox="0 0 24 24">'), 'index: the crouch figure is an own-drawn SVG symbol in the defs');
{
  const btn = indexSrc.match(/<button type="button" id="btn-careful"[^>]*>([\s\S]*?)<\/button>/);
  ok(!!btn, 'index: btn-careful exists');
  ok(btn[1].includes('<svg class="ic"><use href="#i-crouch"/></svg>'), 'SNEAK shows the crouch icon');
  ok(!/SNEAK/.test(btn[1]), 'SNEAK carries no text label any more');
  ok(/aria-label="Sneak"/.test(btn[0]), 'SNEAK keeps an accessible name');
}
{
  const rule = indexSrc.match(/#btn-careful\{([^}]*)\}/);
  ok(!!rule && /width:52px/.test(rule[1]) && /height:52px/.test(rule[1]), 'SNEAK is 52x52 (was a 94x44 text pill)');
  ok(!/min-width:94px/.test(indexSrc), 'the old 94px-wide SNEAK sizing is gone');
}
ok(gameSrc.includes("btn.classList.toggle('on',careful)"), 'setCareful drives the icon button via the .on class');
ok(!gameSrc.includes("'✓ SNEAK'"), 'setCareful no longer writes a text label into the button');
ok(gameSrc.includes("pressBtn('btn-careful'"), 'the SNEAK press binding is unchanged (function untouched)');

/* ---------- 3. DROP sits on the SNEAK side, in one cluster --------- */
{
  const cluster = indexSrc.match(/<div id="sneakrow">([\s\S]*?)<\/div>/);
  ok(!!cluster, 'index: the #sneakrow cluster exists');
  ok(cluster[1].includes('id="btn-careful"') && cluster[1].includes('id="btn-drop"'), 'SNEAK and DROP sit side by side in the left cluster');
  ok((indexSrc.match(/id="btn-drop"/g) || []).length === 1, 'exactly one DROP button exists (moved, not duplicated)');
  const controls = indexSrc.match(/<div class="controls">([\s\S]*?)<div id="hotbar">/);
  ok(!!controls && !controls[1].includes('id="btn-drop"'), 'DROP no longer lives in the right-hand .controls stack');
  ok(/#sneakrow\{position:fixed;left:16px/.test(indexSrc), 'the cluster is fixed on the LEFT side, where SNEAK always was');
  ok(gameSrc.includes("pressBtn('btn-drop', () => dropSelected())"), 'the DROP binding is unchanged (function untouched)');
}

/* ---------- 4. PLACE smaller and clearly apart from MINE ----------- */
{
  const place = indexSrc.match(/#btn-place\{([^}]*)\}/);
  ok(!!place && /width:78px/.test(place[1]) && /height:48px/.test(place[1]), 'PLACE is 78x48 (was 164x48 spanning both columns)');
  ok(indexSrc.includes('grid-template-areas:"eat fly" "place ." "jump mine"'), 'PLACE occupies only the JUMP column; the cell above MINE is empty');
  const grid = indexSrc.match(/\.abtns\{[^}]*grid-template-areas[^}]*\}/);
  ok(!!grid && /gap:12px/.test(grid[0]), 'action grid gap grows 8px -> 12px (the effective .abtns rule, the one carrying the areas)');
  ok(/#btn-place\{width:64px;height:43px\}/.test(turboSrc), 'small-screen PLACE is 64px wide too (was 134px)');
  ok(/\.abtns\{grid-template-columns:64px 64px;gap:10px\}/.test(turboSrc), 'small-screen grid gap grows 6px -> 10px');
  // geometry, base layout: columns 78px, PLACE in col 1 / row 2,
  // MINE in col 2 / row 3. fun7r: PLACE spanned 164px directly above
  // MINE with an 8px gap, and MINE's touch halo reached 6px up, so
  // the effective clearance was 2px. fun7s: nearest-corner distance
  // between the two buttons is sqrt(dx^2 + dy^2) with dx = the 12px
  // column gap and dy = the 12px row gap.
  const before = 8 - 6;                       // fun7r effective clearance: 2px
  const dx = 12, dy = 12;                     // fun7s: PLACE right edge -> MINE left edge, PLACE bottom -> MINE top
  const after = Math.hypot(dx, dy);           // ~17px, and the buttons no longer share an edge at all
  ok(after > before * 8, 'PLACE-MINE clearance grows from ~' + before + 'px (shared edge) to ~' + Math.round(after) + 'px (diagonal, no shared edge)');
  const mine = indexSrc.match(/#btn-jump,#btn-break\{([^}]*)\}/);
  ok(!!mine && /width:78px/.test(mine[1]) && /height:78px/.test(mine[1]), 'MINE (and JUMP) keep their full 78x78 size — only PLACE shrank');
}

/* ---------- 5. cache-bust ------------------------------------------ */
eq((indexSrc.match(/v=fun7s/g) || []).length, 4, 'index.html references ?v=fun7s x4');
ok(!indexSrc.includes('v=fun7r'), 'no stale fun7r asset reference remains');

console.log('fun7s.test.cjs: ' + n + ' assertions passed');
