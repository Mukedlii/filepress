'use strict';
// fun7h (2026-12-30, napi javítási kör 2. backlog-tétel): the game
// must open by stating its essence in ONE sentence — what BlockCraft
// is and what the player is here to do — before the how-to steps,
// modelled on Mark's starter tutorial video. The existing 5-step
// TUTORIAL stays untouched; L.INTRO is a separate first card and
// L.tutorialFlow() = [INTRO, ...TUTORIAL] is the single flow the
// game.js tutorial renderer walks.
// Run: node fun7h.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('./logic.js');
const gameSrc = fs.readFileSync(__dirname + '/game.js', 'utf8');
const indexSrc = fs.readFileSync(__dirname + '/index.html', 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

// ---- A. the intro sentence itself --------------------------------
{
  ok(L.INTRO && typeof L.INTRO === 'object', 'INTRO exists');
  ok(typeof L.INTRO.text === 'string' && L.INTRO.text.length > 20, 'INTRO has a real sentence');
  const sentences = L.INTRO.text.split(/[.!?]+/).map(s => s.trim()).filter(Boolean);
  ok(sentences.length === 1, 'INTRO is exactly ONE sentence, got: ' + sentences.length);
  const t = L.INTRO.text.toLowerCase();
  ok(/mine|mining|bány/.test(t), 'the sentence names mining');
  ok(/build/.test(t), 'the sentence names building');
  ok(/craft/.test(t), 'the sentence names crafting');
  ok(L.INTRO.target === null, 'INTRO has no ring target (nothing to point at yet)');
  ok(typeof L.INTRO.icon === 'string' && L.INTRO.icon.length > 0, 'INTRO has an icon');
  ok(typeof L.INTRO.title === 'string' && L.INTRO.title.length > 0, 'INTRO has a title');
}

// ---- B. the 5-step tutorial is untouched, the flow prepends INTRO -
{
  ok(Array.isArray(L.TUTORIAL) && L.TUTORIAL.length === 5, 'TUTORIAL still has exactly 5 steps');
  ok(L.TUTORIAL[0].title === 'Walk around', 'step 1 unchanged: Walk around');
  ok(L.TUTORIAL[4].title === 'Survive the night', 'step 5 unchanged: Survive the night');
  const flow = L.tutorialFlow();
  ok(flow.length === 6, 'flow = intro + 5 steps');
  ok(flow[0] === L.INTRO, 'flow opens with INTRO');
  for (let i = 0; i < 5; i++) ok(flow[i + 1] === L.TUTORIAL[i], 'flow step ' + (i + 2) + ' is TUTORIAL[' + i + '] verbatim');
  ok(L.tutorialFlow() !== flow && L.tutorialFlow()[0] === L.INTRO, 'tutorialFlow returns a fresh array each call');
}

// ---- C. game.js renders through the flow (the real render path) ---
{
  ok(gameSrc.includes('const flow = L.tutorialFlow();'), 'showTutorial walks L.tutorialFlow()');
  ok(gameSrc.includes("$('tut-text').textContent = t.text;"), 'the card text is the flow entry text (INTRO sentence on step 0)');
  ok(gameSrc.includes("step === flow.length - 1 ? '▶ Play!'"), 'Play! lands on the LAST flow card, not the old step count');
  ok(gameSrc.includes('L.tutorialFlow()[tutStep]'), 'resize handler resolves the ring target through the flow');
  ok(gameSrc.includes("if (!S.tutorialDone) showTutorial(0);"), 'a first-time player still auto-starts at step 0 — now the intro');
  ok(!gameSrc.includes('const t = L.TUTORIAL[step];'), 'the old direct-TUTORIAL indexing is gone');
}

// ---- D. cache-bust -------------------------------------------------
{
  ok(indexSrc.includes('logic.js?v=fun7l'), 'index loads logic.js?v=fun7l');
  ok(indexSrc.includes('game.js?v=fun7l'), 'index loads game.js?v=fun7l');
  ok(!indexSrc.includes('?v=fun7g'), 'no stale fun7g cache-bust left');
}

console.log('fun7h.test.cjs: ' + n + ' assertions passed');
