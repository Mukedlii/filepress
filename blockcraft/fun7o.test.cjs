'use strict';
// fun7o (2026-12-30, Mark): "Nekem mint GM legyen. Ott a nevemnél
// hogy GM és a nevem valami olyan színnel ami elég feltűnő és legyen
// valami izzó aurám" — the owner gets a [GM] badge, a conspicuous
// glowing-gold name and a glowing aura, on every name surface.
//
// DESIGN (the strongest binding this architecture allows):
// roles are DATA in logic.js (L.STAFF_IDS: gm = [owner], gs = [] —
// the GS/Game Sage list ships empty so 1-2 future appointees need
// no structural change; L.roleForId is the single resolver).
// Authority comes from the events server: it verifies the Telegram
// initData HMAC, resolves the role from the VERIFIED id, and pairs
// it with the install id the verified session announces in `pulse`.
// The pulse response carries my own role + the online-staff roster
// (install id -> role; no Telegram ids ever leave the server).
// MQTT presence carries NO role field at all — applyPeerStaff reads
// only the server roster, so a forged "gm" flag in a presence
// packet is worthless (asserted below: the client never reads one).
// Honest limit (same as the codebase's own presence note): the
// public broker is unauthenticated, so wholesale impersonation of
// the owner's install id itself stays a broker-level possibility;
// what is impossible is claiming staff looks under your OWN id.
// Run: node fun7o.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const L = require('./logic.js');
const THREE = require('./vendor/three.min.js');
const gameSrc = fs.readFileSync(__dirname + '/game.js', 'utf8');
const indexSrc = fs.readFileSync(__dirname + '/index.html', 'utf8');
const cssSrc = fs.readFileSync(__dirname + '/turbo.css', 'utf8');
const eventsSrc = fs.readFileSync(__dirname + '/api/events.js', 'utf8');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const eq = (a, b, msg) => { assert.equal(a, b, msg); n++; };

// ================= 1. role data in logic ==========================
eq(L.roleForId('5080373675'), 'gm', 'the owner id resolves to gm');
eq(L.roleForId(5080373675), 'gm', 'a numeric owner id resolves too');
eq(L.roleForId('12345'), null, 'a random id has no role');
eq(L.roleForId(''), null, 'empty id has no role');
eq(L.roleForId(null), null, 'null id has no role');
eq(L.roleForId('05080373675'), null, 'a look-alike id (leading zero) has no role');
assert.deepEqual(L.STAFF_IDS.gm, ['5080373675']); n++;
assert.deepEqual(L.STAFF_IDS.gs, [], 'the GS list ships EMPTY — nobody is GS yet'); n++;
eq(L.roleForId('9999999999'), null, 'no probed id resolves to gs while the list is empty');
eq(L.roleBadge('gm'), '[GM]', 'gm badge text');
eq(L.roleBadge('gs'), '[GS]', 'gs badge text (ready for appointees)');
eq(L.roleBadge(null), '', 'no badge without a role');
eq(L.roleName('Mark', 'gm'), '[GM] Mark', 'roleName prefixes the badge');
eq(L.roleName('Anna', null), 'Anna', 'roleName leaves plain names untouched');
{
  const m = L.staffRoleMap([{ mid: 'abc123', role: 'gm' }, { mid: 'bad id!', role: 'gm' },
                            { mid: 'ok2', role: 'admin' }, { mid: 'ok3', role: 'gs' }, null, 'x']);
  assert.deepEqual(m, { abc123: 'gm', ok3: 'gs' }); n++;
  assert.deepEqual(L.staffRoleMap(undefined), {}); n++;
  assert.deepEqual(L.staffRoleMap('gm'), {}); n++;
}

// ================= 2. events server: role from verified id only ====
const { makeHandler } = require('./api/events.js');
const NOW = 1730000000000, TOKEN = '<MASKED_SECRET_001>';
function signed(user, time = NOW / 1000) {
  const data = new URLSearchParams({ auth_date: String(time), query_id: 'test', user: JSON.stringify({ id: user }) });
  const check = [...data].sort(([a], [b]) => a < b ? -1 : 1).map(([k, v]) => k + '=' + v).join('\n');
  data.set('hash', crypto.createHmac('sha256', crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest()).update(check).digest('hex'));
  return data.toString();
}
function service() {
  const store = {
    lastPulse: null, lastStaffMap: null,
    async pulse(user, handle, name, level, mid) { this.lastPulse = { user, handle, name, level, mid }; return ''; },
    async staff(map) { this.lastStaffMap = map; return [{ mid: 'ownermid1', role: 'gm' }]; },
    async rate() { return true; }, async list() { return []; },
  };
  const handler = makeHandler({
    getConfig: () => ({ token: TOKEN, url: 'https://x.upstash.io', dbToken: 'y', gmIds: new Set(['777']), configured: true }),
    makeStore: () => store, clock: () => NOW,
  });
  const req = async (body, user) => {
    let response;
    await handler({ method: 'POST', body: { initData: signed(user), ...body } },
      { status(c) { this.code = c; return this; }, setHeader() {}, json(v) { response = { status: this.code, data: v }; return response; } });
    return response;
  };
  return { req, store };
}
(async () => {
  const app = service();
  const own = await app.req({ action: 'pulse', name: 'Mark', level: 34, mid: 'ownermid1' }, 5080373675);
  eq(own.status, 200, 'owner pulse succeeds');
  eq(own.data.role, 'gm', 'the owner pulse returns role gm (from the verified id)');
  assert.deepEqual(own.data.staff, [{ mid: 'ownermid1', role: 'gm' }]); n++;
  eq(app.store.lastPulse.mid, 'ownermid1', 'the announced install id reaches the store');
  eq(app.store.lastStaffMap['5080373675'], 'gm', 'the staff map given to the store contains the owner as gm');
  const forged = await app.req({ action: 'pulse', name: 'Fake', level: 1, mid: 'zzz', role: 'gm', gm: true }, 999);
  eq(forged.data.role, null, 'a forged role/gm claim in the request body is ignored — role comes from the verified id');
  eq(app.store.lastStaffMap['999'], undefined, 'a non-staff id never enters the staff map');
  const envGm = await app.req({ action: 'pulse', name: 'Env', level: 1, mid: 'envmid' }, 777);
  eq(envGm.data.role, 'gm', 'an env-listed GM (BLOCKCRAFT_GM_IDS) also resolves to the gm display role');
  eq((await app.req({ action: 'sync' }, 777)).data.gm, true, 'sync gm permission still env-driven (unchanged)');
  const badMid = await app.req({ action: 'pulse', name: 'X', level: 1, mid: 'bad id!' }, 999);
  eq(app.store.lastPulse.mid, '', 'a malformed install id is dropped, not stored');

  // ============ 3. gm-store: pulse record + staff filtering =======
  const { createStore } = require('./server/gm-store.cjs');
  const calls = [];
  const stub = async cmd => {
    calls.push(cmd);
    if (cmd[0] === 'EVAL' && String(cmd[1]).includes('staff[')) return JSON.stringify([
      { mid: 'good1', role: 'gm' }, { mid: 'bad id', role: 'gm' }, { mid: 'ok2', role: 'admin' }, { mid: 'ok3', role: 'gs' }]);
    return '';
  };
  const store = createStore(stub, () => NOW);
  await store.pulse('5080373675', 'h'.repeat(32), 'Mark', 34, 'mid123');
  const rec = JSON.parse(calls[0][calls[0].length - 1]);
  eq(rec.mid, 'mid123', 'the pulse record pairs the install id with the verified user');
  eq(rec.user, '5080373675', 'the pulse record keeps the verified user server-side');
  calls.length = 0;
  await store.pulse('999', 'h'.repeat(32), 'X', 1, 'bad id!');
  ok(!('mid' in JSON.parse(calls[0][calls[0].length - 1])), 'an invalid install id is not written into the record');
  const roster = await store.staff({ '5080373675': 'gm' });
  assert.deepEqual(roster, [{ mid: 'good1', role: 'gm' }, { mid: 'ok3', role: 'gs' }]); n++;
  ok(String(calls[calls.length - 1][1]).includes('p.mid'), 'the STAFF script only returns entries that announced an install id');

  // ============ 4. client wiring (source-level) ===================
  ok(indexSrc.includes('logic.js?v=fun7o') && indexSrc.includes('game.js?v=fun7o') &&
     indexSrc.includes('itemicons.js?v=fun7o') && indexSrc.includes('turbo.css?v=fun7o'), 'cache-bust is fun7o');
  const presencePub = gameSrc.slice(gameSrc.indexOf('function mpSendPresence('), gameSrc.indexOf('function mpTick('));
  ok(!presencePub.includes('role'), 'presence publishes NO role field — nothing to forge');
  ok(!gameSrc.includes('m.role'), 'the client never reads a role out of a presence packet');
  ok(gameSrc.includes("eventRequest('pulse',{name:L.cleanName(S.playerName)||defaultMpName,level:levelNow(),mid:mpMyId})"),
     'pulsePlayer announces the install id with the signed pulse');
  ok(gameSrc.includes('L.staffRoleMap(result.staff)'), 'the roster is adopted through the validating mapper');
  ok(gameSrc.includes("const role = staffPeers[p.mid] || null;"), 'peer staff visuals resolve from the server roster only');
  ok(gameSrc.includes("staffDisplayName(pendingReq.name, pendingReq.from)"), 'trade/duel requests badge the peer name');
  ok(gameSrc.includes("staffDisplayName(social.peerName, social.peerId)"), 'the trade sheet badges the peer name');
  ok(gameSrc.includes("staffDisplayName(duel.peerName, duel.peerId)"), 'the duel HUD badges the peer name');
  ok(gameSrc.includes("'staff-' + peerRole"), 'the trade header also takes the glowing staff class');
  ok(gameSrc.includes("class=\"staff-name staff-'"), 'the leaderboard badges staff rows');
  ok(gameSrc.includes("applyHeroStaff(); // fun7o: fresh hero group"), 'hero rebuilds re-attach staff visuals');
  ok((gameSrc.match(/dropAura\(p\.aura\)/g) || []).length >= 3, 'peer removal paths unregister the aura (rebuild / bye / expiry)');
  ok(gameSrc.includes('if (mpPeers[id].aura) dropAura(mpPeers[id].aura)'), 'multiplayer-off cleanup unregisters peer auras');
  ok(gameSrc.includes('updateAuras(performance.now() / 1000);'), 'mpTick drives the aura pulse');
  ok(cssSrc.includes('.staff-gm{color:#ffd23e'), 'turbo.css carries the glowing gold staff name');
  ok(eventsSrc.includes('STAFF_IDS') && eventsSrc.includes('role,staff'), 'events pulse returns role + staff roster');

  // ============ 5. nameTag: badge, gold, outline (fake DOM) ========
  function extractFn(sig) {
    const a = gameSrc.indexOf(sig); assert.ok(a >= 0, 'found: ' + sig);
    let i = gameSrc.indexOf('{', a), depth = 0;
    for (let j = i; j < gameSrc.length; j++) {
      if (gameSrc[j] === '{') depth++;
      else if (gameSrc[j] === '}') { depth--; if (!depth) return gameSrc.slice(a, j + 1); }
    }
    throw new Error('unbalanced ' + sig);
  }
  const drawCalls = [];
  const fakeCtx = {
    fillStyle: '', strokeStyle: '', font: '', textAlign: '', shadowColor: '', shadowBlur: 0, lineWidth: 0,
    beginPath() {}, roundRect() {}, fill() {},
    fillText(t) { drawCalls.push({ kind: 'fill', t, fillStyle: this.fillStyle, shadowBlur: this.shadowBlur }); },
    strokeText(t) { drawCalls.push({ kind: 'stroke', t }); },
  };
  const fakeDocument = { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
  const tagSandbox = { THREE, L, document: fakeDocument, console };
  const tagCode = gameSrc.slice(gameSrc.indexOf('const STAFF_TAG_COLORS'), gameSrc.indexOf('function nameTag(')) +
                  extractFn('function nameTag(');
  const { nameTag } = new Function(...Object.keys(tagSandbox), tagCode + '\nreturn { nameTag };')(...Object.values(tagSandbox));
  drawCalls.length = 0;
  const gmTag = nameTag('Mark · Lv 34', false, 'gm');
  const gmFill = drawCalls.find(c => c.kind === 'fill');
  eq(gmFill.t, '[GM] Mark · Lv 34', 'the GM plate carries the [GM] badge');
  eq(gmFill.fillStyle, '#ffd23e', 'the GM name is glowing gold');
  ok(gmFill.shadowBlur > 0, 'the GM name glows (shadow blur)');
  ok(drawCalls.some(c => c.kind === 'stroke' && c.t === '[GM] Mark · Lv 34'), 'the GM name gets a dark outline for readability');
  eq(gmTag.position.y, 2.2, 'the staff plate floats at the standard name height');
  drawCalls.length = 0;
  nameTag('Anna · Lv 3', false, null);
  const plainFill = drawCalls.find(c => c.kind === 'fill');
  eq(plainFill.t, 'Anna · Lv 3', 'a plain plate is unchanged');
  eq(plainFill.fillStyle, 'white', 'a plain name stays white');
  ok(!drawCalls.some(c => c.kind === 'stroke'), 'a plain name gets no staff outline');

  // ============ 6. aura: build, follow, pulse, no churn ============
  const auraCode = gameSrc.slice(gameSrc.indexOf('const staffAuras'), gameSrc.indexOf('function disposeTag(')) +
    ['makeAura', 'dropAura', 'updateAuras'].map(f => extractFn('function ' + f + '(')).join('\n');
  const A = new Function('THREE', 'console', auraCode + '\nreturn { makeAura, dropAura, updateAuras, staffAuras };')(THREE, console);
  const aura = A.makeAura('gm');
  ok(aura && aura.name === 'staff-aura', 'the GM aura builds');
  eq(aura.children.length, 2, 'the aura is a ground ring + a body shell');
  const [ring, shell] = aura.children;
  eq(ring.geometry.type, 'RingGeometry', 'the ground glow is a flat ring');
  eq(shell.geometry.type, 'CylinderGeometry', 'the body glow is an open shell');
  eq(ring.material.color.getHex(), 0xffc93e, 'the GM aura is gold');
  ok(ring.material.transparent && shell.material.transparent, 'the aura is translucent (never blinds)');
  ok(shell.material.opacity <= 0.2, 'the shell stays subtle');
  eq(A.makeAura('admin'), null, 'an unknown role gets no aura');
  eq(A.makeAura(null), null, 'no role, no aura');
  const gsAura = A.makeAura('gs');
  eq(gsAura.children[0].material.color.getHex(), 0x7be3ff, 'the GS aura uses the sage sky colour (ready, unused)');
  A.dropAura(gsAura);
  const avatar = new THREE.Group(); avatar.position.set(10, 3, -5); avatar.add(aura);
  avatar.position.set(24, 8, 40); avatar.updateMatrixWorld(true);
  const wp = new THREE.Vector3(); aura.getWorldPosition(wp);
  ok(wp.x === 24 && wp.y === 8 && wp.z === 40, 'the aura follows the character (it rides in the avatar group)');
  const ringMat = ring.material, shellMat = shell.material;
  let minO = 1, maxO = 0;
  for (let i = 0; i <= 40; i++) { A.updateAuras(i * 0.13); minO = Math.min(minO, ring.material.opacity); maxO = Math.max(maxO, ring.material.opacity); }
  ok(maxO > minO, 'the aura pulses (ring opacity oscillates)');
  ok(minO >= 0.3 && maxO <= 0.75, 'the pulse stays in a tasteful band (' + minO.toFixed(2) + '..' + maxO.toFixed(2) + ')');
  ok(ring.material === ringMat && shell.material === shellMat && aura.children[0] === ring && aura.children[1] === shell,
     '40 pulse frames allocate nothing — same meshes, same materials');
  eq(A.staffAuras.size, 1, 'the registry holds exactly the live aura');
  A.dropAura(aura);
  eq(A.staffAuras.size, 0, 'dropAura unregisters (peer leave / role loss leaves nothing behind)');
  A.updateAuras(1); // must not throw with an empty registry

  console.log('fun7o.test.cjs: ' + n + ' assertions passed');
})().catch(e => { console.error(e); process.exit(1); });
