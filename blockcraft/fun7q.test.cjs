'use strict';
// fun7q (2026-12-30 23:03, Mark): "Ne írja folyamatosan a nevem,
// vagyis én ne lássam, csak mások lássák. És ne írja, hogy mi
// micsoda folyamatosan, csak a kraftnál írja le, hogy mi mire való."
// Two display simplifications, nothing else moves:
//   1. The hero carries NO name plate of his own — the fun7o hero
//      staff tag (name + badge + level above his own head in TP)
//      is gone from HIS screen. Peers still render his badged,
//      glowing plate on THEIR screens (applyPeerStaff untouched),
//      and his AURA stays on the hero (he asked for the aura; only
//      the name was the complaint).
//   2. The world no longer narrates: the fun7l/fun7p target label
//      (aimed block's name + drop condition) and the explanatory
//      no-drop toast after a gated break are REMOVED. The drop
//      RULE (L.dropFor) is byte-for-byte the same — only the text
//      went away; a gated ore now breaks silently, like the
//      reference game. Descriptions ("mi mire való") live ONLY in
//      the craft/gear cards, whose texts are pinned unchanged here.
// Kept on purpose (gameplay feedback, not narration): the crack /
// break-progress bar, the durability bar, the tool-break toast
// ("💔 ... broke!" — an event, not a label), quest/gift signals.
// Run: node fun7q.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('./logic.js');
const THREE = require('./vendor/three.min.js');
const gameSrc = fs.readFileSync(__dirname + '/game.js', 'utf8');
const indexSrc = fs.readFileSync(__dirname + '/index.html', 'utf8');
const sheetSrc = fs.readFileSync(__dirname + '/icon-sheet.html', 'utf8');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const eq = (a, b, msg) => { assert.equal(a, b, msg); n++; };

function extractFn(src, sig) {
  const a = src.indexOf(sig); assert.ok(a >= 0, 'found: ' + sig);
  let i = src.indexOf('{', a), depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (!depth) return src.slice(a, j + 1); }
  }
  throw new Error('unbalanced ' + sig);
}

// ============ 1. the hero gets an aura but NO name plate ==========
{
  const heroSrc = extractFn(gameSrc, 'function applyHeroStaff(');
  ok(!heroSrc.includes('nameTag'), 'applyHeroStaff never builds a name plate for the hero himself');
  ok(heroSrc.includes('makeAura(role)'), 'applyHeroStaff still builds the staff aura for the hero');

  const auraCode = gameSrc.slice(gameSrc.indexOf('const staffAuras'), gameSrc.indexOf('function disposeTag('));
  let tagCalls = 0;
  const nameTagStub = () => { tagCalls++; return new THREE.Group(); };
  const hero = new THREE.Group();
  const H = new Function('THREE', 'hero', 'nameTag', 'console',
    auraCode + '\n' + heroSrc +
    '\nlet staffRole = null;\nreturn { applyHeroStaff, setRole: r => { staffRole = r; } };'
  )(THREE, hero, nameTagStub, console);

  H.setRole('gm'); H.applyHeroStaff();
  const wrap = hero.getObjectByName('staff-visuals');
  ok(wrap, 'a staff hero still gets his staff-visuals wrap');
  eq(wrap.children.length, 1, 'the wrap holds exactly ONE child — the aura, no plate');
  eq(wrap.children[0].name, 'staff-aura', 'the single child is the aura');
  eq(tagCalls, 0, 'nameTag was never called for the hero');
  H.applyHeroStaff();
  eq(hero.getObjectByName('staff-visuals'), wrap, 're-apply with the same role is a no-op (same wrap)');
  H.setRole(null); H.applyHeroStaff();
  ok(!hero.getObjectByName('staff-visuals'), 'losing the role removes the hero visuals entirely');
  H.setRole('gs'); H.applyHeroStaff();
  ok(hero.getObjectByName('staff-visuals'), 'a GS hero likewise gets visuals');
  eq(tagCalls, 0, 'still no name plate for a GS hero either');
}

// ============ 2. peers keep their plates, badges and auras =========
ok(gameSrc.includes("p.tag = nameTag(p.name + ' · Lv ' + (p.level || 1), role ? false : p.vip, role);"),
   'applyPeerStaff still re-badges the peer plate from the server roster');
ok(gameSrc.includes("const tag = nameTag(name+' · Lv '+level,vip);"),
   'peer creation still attaches a name plate');
ok(gameSrc.includes('function applyPeerStaff('), 'the peer staff path itself is untouched');
ok(gameSrc.includes("applyHeroStaff(); // fun7o: fresh hero group"), 'hero rebuilds still re-apply staff visuals');

// ============ 3. the target label is gone everywhere ==============
ok(!gameSrc.includes('targetlabel'), 'game.js never touches a target label');
ok(!indexSrc.includes('targetlabel'), 'index.html has no target label element or style');
ok(!gameSrc.includes('_tlTxt'), 'no target-label state lingers in the frame loop');
ok(!gameSrc.includes('hint.gated'), 'the frame loop no longer computes label gating');
ok(gameSrc.includes("$('breakbar')"), 'the break-progress bar (no text) still shows while mining');

// ============ 4. the no-drop toast is gone; the rule is not =======
ok(!gameSrc.includes('gateToastAt'), 'the gate-toast throttle is gone with the toast');
ok(!gameSrc.includes('— no drop: drop needs'), 'no explanatory no-drop toast text remains');
ok(!gameSrc.includes("toast('⛏️ '"), 'breakBlock raises no pickaxe-explanation toast');
ok(gameSrc.includes('const harvest = L.dropFor(S.tool, hit.id);'), 'breakBlock still computes the drop rule');
ok(gameSrc.includes('if (harvest) spawnPickup('), 'a passing harvest still spawns the drop');
const DROP = [
  ['gold', 12, true], ['iron', 12, true], ['wood', 12, false], ['stone', 13, false],
  ['hand', 10, false], ['wood', 10, true],
  ['hand', 3, false], ['wood', 3, true],
  ['hand', 5, true], ['hand', 28, true], ['diamond', 13, true], ['hand', 18, false],
];
for (const [tool, id, want] of DROP)
  eq(L.dropFor(tool, id), want, 'drop rule unchanged: ' + tool + ' on block ' + id + ' = ' + want);
{
  const h = L.mineHint('wood', '', 12);
  eq(h.gated, true, 'mineHint still resolves the gate as LOGIC (for the cards/tests)');
  eq(h.needName, 'Iron Pickaxe', 'mineHint still names the qualifying pickaxe');
}

// ============ 5. kept feedback: events, not narration =============
ok(gameSrc.includes("toast('💔 Your ' + name + ' broke!'"), 'the tool-break toast (an event) stays');
ok(gameSrc.includes('L.durabilityFrac('), 'the durability bar wiring stays');
ok(gameSrc.includes('durBarHtml('), 'the durability bar renderer stays');

// ============ 6. descriptions live in the craft/gear cards ========
eq(L.GEAR.find(g => g.id === 'Wood shovel').effect, 'Dig dirt, sand and snow 1.7x faster',
   'gear card text unchanged: wood shovel says what it is for');
eq(L.GEAR.find(g => g.id === 'Iron axe').effect, 'Chop wood and leaves 3x faster',
   'gear card text unchanged: iron axe');
ok(L.GEAR.find(g => g.id === 'Shield').effect.includes('block'), 'gear card text unchanged: shield');
ok(gameSrc.includes("g.effect+durTxt+'<br>Needs '"), 'the gear card still renders its effect description');
ok(gameSrc.includes('${offer.desc}'), 'shop cards still render their descriptions');

// ============ 7. cache-bust =======================================
ok(indexSrc.includes('logic.js?v=fun7v') && indexSrc.includes('game.js?v=fun7v') &&
   indexSrc.includes('itemicons.js?v=fun7v') && indexSrc.includes('turbo.css?v=fun7v'),
   'index.html cache-bust is fun7r');
ok(sheetSrc.includes('logic.js?v=fun7v'), 'icon-sheet cache-bust is fun7r');

console.log('fun7q: ' + n + ' assertions passed');
