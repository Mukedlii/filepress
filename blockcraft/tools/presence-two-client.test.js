// Dev proof script (not a unit test): needs `npm i mqtt aedes@0.51.1` in a scratch dir.
// It starts a local broker and drives two protocol-faithful clients; see the fun5 report.
// fun5 two-client presence proof against a LOCAL aedes broker (the VM's
// egress proxy blocks MQTT-over-WSS to the public brokers — verified:
// direct TLS = EPROTO, via CONNECT proxy = CONNACK timeout on all 3).
// aedes enforces the same MQTT semantics that matter here, including
// clientId takeover (a second connection with the same clientId kicks
// the first). Protocol code mirrors game.js exactly: topic, payload,
// clientId scheme, receive filter, 0.55 s heartbeat, 7 s expiry.
const mqtt = require('mqtt');
const aedesFactory = require('aedes'); // 0.51 API: aedes()
const net = require('net');
const L = require('../logic.js');

const TOPIC = 'blockcraft/v3/meadow-20261220-bigworld160';
const PORT = 18883;
const URL = 'mqtt://127.0.0.1:' + PORT;
const mkStorage = () => { const m = new Map(); return {
  getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

function makeClient(label, storage, forcedId) {
  const id = forcedId || L.installId(storage);
  const clientId = 'bc-' + id + '-' + Math.random().toString(36).slice(2, 8);
  const c = { label, id, clientId, storage, mqtt: null,
    peers: Object.create(null), avatarCreations: 0, received: 0,
    closes: 0, reconnects: 0, x: 60 + Math.random() * 10, z: 60 + Math.random() * 10, hb: null };
  c.connect = (cidOverride) => new Promise((resolve, reject) => {
    const m = mqtt.connect(URL, { clientId: cidOverride || clientId, keepalive: 25,
      connectTimeout: 8000, reconnectPeriod: 2500, clean: true });
    c.mqtt = m;
    const to = setTimeout(() => reject(new Error(label + ' connect timeout')), 10000);
    m.on('connect', () => { clearTimeout(to); m.subscribe(TOPIC + '/#'); c.sendPresence(); resolve(); });
    m.on('close', () => { c.closes++; });
    m.on('reconnect', () => { c.reconnects++; });
    m.on('message', (topic, payload) => {
      if (topic !== TOPIC + '/presence') return;
      let msg; try { msg = JSON.parse(payload.toString()); } catch (e) { return; }
      if (!msg || typeof msg.from !== 'string' || !/^[A-Za-z0-9]{1,48}$/.test(msg.from) ||
          ['constructor', 'prototype'].includes(msg.from) || msg.from === c.id) return;
      if (![msg.x, msg.y, msg.z, msg.yaw].every(Number.isFinite) ||
          msg.x < -5 || msg.x > L.W + 5 || msg.z < -5 || msg.z > L.D + 5 ||
          msg.y < -10 || msg.y > L.H + 80) return;
      c.received++;
      let p = c.peers[msg.from];
      if (!p) { p = c.peers[msg.from] = { last: Date.now(), msgs: 0, avatarCreated: true, lastX: msg.x }; c.avatarCreations++; }
      p.msgs++; p.last = Date.now(); p.lastX = msg.x;
    });
  });
  c.sendPresence = () => {
    if (!c.mqtt || !c.mqtt.connected) return;
    c.x += 0.35;
    c.mqtt.publish(TOPIC + '/presence', JSON.stringify({
      from: c.id, level: 1, vip: false, name: 'Tester-' + label, skin: 'default',
      tool: 'hand', appearance: 'default',
      x: +c.x.toFixed(2), y: 14, z: +c.z.toFixed(2), yaw: 1.2 }), { qos: 0 });
  };
  c.startHeartbeat = () => { c.hb = setInterval(c.sendPresence, 550); };
  c.stopHeartbeat = () => { clearInterval(c.hb); };
  c.roster = () => { const now = Date.now();
    for (const k in c.peers) if (now - c.peers[k].last > 7000) delete c.peers[k];
    return Object.keys(c.peers).length; };
  return c;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const broker = aedesFactory();
  const server = net.createServer(broker.handle);
  await new Promise(r => server.listen(PORT, r));
  console.log('local broker up on', PORT);

  // ---- control case: the OLD failure mode ----
  // two clients sharing one identity ('guest' + identical clientId):
  // the broker kicks the first when the second connects, and the
  // from-filter makes each treat the other as itself -> 0 avatars.
  {
    const G1 = makeClient('G1', null, 'guest');
    const G2 = makeClient('G2', null, 'guest');
    const sharedCid = 'bc-guest-aaaaaa';
    await G1.connect(sharedCid);
    G1.startHeartbeat();
    await sleep(1200);
    await G2.connect(sharedCid);          // same clientId: broker takeover
    G2.startHeartbeat();
    await sleep(2500);
    console.log(`CONTROL (shared id+clientId): G1 closes=${G1.closes} reconnects=${G1.reconnects}, ` +
      `G1 avatars=${G1.avatarCreations}, G2 avatars=${G2.avatarCreations}, G1 received=${G1.received}, G2 received=${G2.received}`);
    if (G1.avatarCreations !== 0 || G2.avatarCreations !== 0)
      throw new Error('control case should produce ZERO avatars');
    if (G1.closes === 0) throw new Error('control case should show the takeover kick');
    console.log('PASS control: shared identity reproduces the reported failure (kick + invisible peers)');
    G1.stopHeartbeat(); G2.stopHeartbeat();
    try { G1.mqtt.end(true); } catch (e) {}
    try { G2.mqtt.end(true); } catch (e) {}
    await sleep(500);
  }

  // ---- the fixed protocol ----
  const A = makeClient('A', mkStorage());
  const B = makeClient('B', mkStorage());
  console.log('A id', A.id, '| clientId', A.clientId);
  console.log('B id', B.id, '| clientId', B.clientId);
  if (A.id === B.id || A.clientId === B.clientId) throw new Error('ID COLLISION');
  await A.connect(); await B.connect();
  A.startHeartbeat(); B.startHeartbeat();
  console.log('both connected; 65 s stability window…');
  await sleep(65000);
  console.log(`A: received=${A.received}, avatars=${A.avatarCreations}, closes=${A.closes}, reconnects=${A.reconnects}`);
  console.log(`B: received=${B.received}, avatars=${B.avatarCreations}, closes=${B.closes}, reconnects=${B.reconnects}`);
  if (!A.peers[B.id] || !B.peers[A.id]) throw new Error('peer missing from roster');
  if (A.avatarCreations < 1 || B.avatarCreations < 1) throw new Error('avatar not created');
  if (A.received < 60 || B.received < 60) throw new Error('too few presence messages');
  if (A.closes > 0 || B.closes > 0) throw new Error('unexpected disconnect during stability window');
  const movedA = A.peers[B.id].lastX - 60, movedB = B.peers[A.id].lastX - 60;
  console.log(`movement seen: A saw B at +${movedA.toFixed(1)}, B saw A at +${movedB.toFixed(1)}`);
  if (movedA < 5 || movedB < 5) throw new Error('positions not updating');
  console.log('PASS 65 s: both connected the whole time, mutual avatars + live movement');

  // ---- background / return ----
  // App killed/backgrounded = the JS stops entirely: no heartbeat AND
  // no auto-reconnect. (Destroying the stream alone would let mqtt.js
  // reconnect like a network flap and re-announce — not a kill.)
  B.stopHeartbeat();
  B.mqtt.end(true);
  console.log('B client ended (background/kill); waiting 8.5 s…');
  await sleep(8500);
  const after = A.roster();
  console.log('A roster after 8.5 s of B silence:', after, '(expect 0)');
  if (after !== 0) throw new Error('ghost not expired');
  const t0 = Date.now();
  await B.connect();
  B.startHeartbeat();
  let restoredMs = -1;
  for (let i = 0; i < 40; i++) { await sleep(250); if (A.peers[B.id]) { restoredMs = Date.now() - t0; break; } }
  console.log(`B returned (same id ${B.id}); A re-created the avatar after ${restoredMs} ms`);
  if (restoredMs < 0 || restoredMs > 4000) throw new Error('restore too slow');
  console.log('PASS background/return: ghost expires, avatar restores fast');

  A.stopHeartbeat(); B.stopHeartbeat();
  A.mqtt.end(true); B.mqtt.end(true);
  server.close();
  console.log('TWO-CLIENT PRESENCE TEST (local broker): ALL PASS');
  process.exit(0);
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
