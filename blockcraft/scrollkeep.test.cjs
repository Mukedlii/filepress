'use strict';
// scroll-keep-v1 (2026-12-28): sheet lists rebuilt with innerHTML='' after
// every action used to lose their scroll position (craft list jumped to
// the top after every craft). No DOM in this environment, so the helpers
// are extracted verbatim from game.js and driven against a fake scroll
// body that mimics browser clamping; the wiring of every sheet render is
// asserted statically on the game.js source.
// Run: node scrollkeep.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const src = fs.readFileSync(__dirname + '/game.js', 'utf8');

// ---- extract the real helpers from game.js ----------------------------
const m = src.match(/function scrollKeep\(body\)[\s\S]*?function scrollRestore\(body, top\) \{[^}]*\}/);
ok(!!m, 'scrollKeep/scrollRestore helpers found in game.js');
const { scrollKeep, scrollRestore } = new Function(m[0] + '; return { scrollKeep, scrollRestore };')();
ok(typeof scrollKeep === 'function' && typeof scrollRestore === 'function', 'helpers callable');

// ---- fake scroll body with browser clamp semantics --------------------
// Setting content height smaller clamps scrollTop; reading after a
// rebuild only returns what was explicitly restored.
function fakeBody(contentH, viewH) {
  return {
    _top: 0, _h: contentH, _view: viewH,
    get scrollTop() { return this._top; },
    set scrollTop(v) { this._top = Math.max(0, Math.min(v, Math.max(0, this._h - this._view))); },
    clear() { this._h = 0; this.scrollTop = this._top; }, // innerHTML='' collapse
    fill(h) { this._h = h; },
  };
}
// one full render cycle exactly as the sheet renders do it
function renderCycle(body, newH) {
  const keepTop = scrollKeep(body);
  body.clear();
  body.fill(newH);
  scrollRestore(body, keepTop);
  return body.scrollTop;
}

// the bug itself: clear+rebuild WITHOUT restore lands at the top
{
  const b = fakeBody(4000, 600); b.scrollTop = 1500;
  b.clear(); b.fill(4000);
  ok(b.scrollTop === 0, 'bug reproduced: rebuild without restore clamps scrollTop to 0');
}
// the fix: same-height rebuild (a craft) keeps the exact position
{
  const b = fakeBody(4000, 600); b.scrollTop = 1500;
  ok(renderCycle(b, 4000) === 1500, 'scroll position preserved across a craft re-render');
  ok(renderCycle(b, 4000) === 1500, 'position preserved across repeated crafts');
}
// list got shorter: browser clamp wins, no overshoot past the end
{
  const b = fakeBody(4000, 600); b.scrollTop = 1500;
  ok(renderCycle(b, 900) === 300, 'shorter list clamps restored scroll to max (900-600=300)');
}
// already at the top stays at the top
{
  const b = fakeBody(4000, 600);
  ok(renderCycle(b, 4000) === 0, 'top stays top');
}
// hidden sheet (scrollTop reads 0, e.g. render-before-open): no restore, opens at top
{
  const b = fakeBody(4000, 600); b._top = 0;
  ok(renderCycle(b, 4000) === 0, 'hidden/zero body untouched');
}
// null-safety (renderSocial wrapper may see a missing body)
ok(scrollKeep(null) === 0, 'scrollKeep(null) is 0');
scrollRestore(null, 500); n++;
ok(true, 'scrollRestore(null) does not throw');

// ---- wiring: every sheet render snapshots before clearing, restores after
function fnSlice(name, sig) {
  const i = src.indexOf(sig || ('function ' + name + '('));
  ok(i >= 0, name + ' found');
  const j = src.indexOf('\nfunction ', i + 10);
  return src.slice(i, j < 0 ? undefined : j);
}
for (const name of ['renderCraft', 'renderInventory', 'renderShop', 'renderQuests',
                    'renderProfile', 'renderFun7Chest', 'renderFun7Trader']) {
  const s = fnSlice(name);
  ok(s.includes('scrollKeep('), name + ' snapshots scroll');
  ok(s.indexOf('scrollKeep(') < s.indexOf("innerHTML = ''") || s.indexOf('scrollKeep(') < s.indexOf("innerHTML=''"),
     name + ' snapshots BEFORE clearing');
  ok(s.includes('scrollRestore('), name + ' restores scroll');
  ok(s.indexOf('scrollRestore(') > s.indexOf("innerHTML = ''") || s.indexOf('scrollRestore(') > s.indexOf("innerHTML=''"),
     name + ' restores AFTER clearing');
}
{ // survival() renders into craft-body under several tab names
  const s = fnSlice('survival', "function survival(tab=");
  ok(s.includes('scrollKeep(') && s.includes('scrollRestore('), 'survival keeps craft-body scroll');
}
{ // renderSocial is a keep/restore wrapper around renderSocialInner
  const s = fnSlice('renderSocial');
  ok(s.includes('scrollKeep(') && s.includes('renderSocialInner()') && s.includes('scrollRestore('),
     'renderSocial wraps renderSocialInner with keep/restore');
  ok(src.includes('function renderSocialInner()'), 'renderSocialInner exists');
}
// deliberate navigation still resets: shop tabs, craft filter, survival tabs
ok(src.includes("tab.onclick = () => { shopTab = id; renderShop(); body.scrollTop=0; };"),
   'shop tab switch resets scroll explicitly');
ok(src.includes('renderCraft();body.scrollTop=0;'), 'craft filter switch resets scroll explicitly');
ok(src.includes('body.scrollTop=0;};\n  nav.appendChild(button);') || src.includes('survival(id);body.scrollTop=0;'),
   'survival tab switch resets scroll explicitly');
// the old quests hard-reset is gone (it forced the jump on every re-render)
ok(!src.includes("body.innerHTML = '';body.scrollTop=0;winterCard(body)"), 'quests hard scroll reset removed');

console.log('scrollkeep.test.cjs: ' + n + ' assertions passed');
