
/* BlockCraft — voxel world Mini App. Original procedural game. */
(function () {
'use strict';
const L = window.BCLogic;
const $ = id => document.getElementById(id);
const tg = window.Telegram && window.Telegram.WebApp;
const inTelegram = !!(tg && tg.initData);
if (tg) { try { tg.ready(); tg.expand(); if (tg.disableVerticalSwipes) tg.disableVerticalSwipes(); } catch (e) {} }
/* swipe-fix-v1: stop Telegram sheet pull-down while dragging in game;
   sheet bodies keep their own internal scroll (overscroll contained).
   fun7u: the quick bar is EXEMPT — this handler used to preventDefault
   every touchmove outside a sheet body, including on #hotbar, which
   killed the strip's native pan-x scrolling outright (the slot drag
   path is mouse-only), so on touch the bar could not be swiped at
   all (Mark, since fun7d: "nem lapozható jobbra balra"). A hotbar
   touchmove now reaches the browser and pans the strip; the look
   controls never see it (isInteractiveTarget covers #hotbar). */
document.addEventListener('touchmove', e => {
  if (e.target.closest && e.target.closest('#hotbar')) return;
  if (!e.target.closest || !e.target.closest('.sheet .body')) e.preventDefault();
}, { passive: false });

// ---- config: invoice links drop in here after BotFather launch ----------
const CONFIG = {
  invoiceLinks: {
    "builder_pack": "https://t.me/$DRFsy0XhOVHwBwAA-FmCCqh3x08",
    "glow_pack": "https://t.me/$5whT6UXhOVHxBwAAfuKj1VaaJTY",
    "boom_pack": "https://t.me/$qMCUxEXhOVHyBwAAdb2IP2vm7lY",
    "diamond_tool": "https://t.me/$JRZ2iEXhOVHzBwAA0PibtQgQSaI",
    "skin_knight": "https://t.me/$9zapv0XhOVH0BwAAC2vRaGfVBZ0",
    "skin_ninja": "https://t.me/$Xaj-HkXhOVH1BwAAQqT8zSIp1Ac",
    "skin_royal": "https://t.me/$nCn4FkXhOVH2BwAAu8DtJmQkReE",
    "pet_fox": "https://t.me/$zT9el0XhOVH3BwAAidltdNuhA2Q",
    "sky_island": "https://t.me/$wFmSe0XhOVH4BwAAcO3CiHcun8c",
    "coin_chest": "https://t.me/$X1eqr0XhOVH5BwAAHszkQj5RjYk",
    "sky_wings": "https://t.me/$pe3EoM6cWVGMBQAA4eu-ZREb8lU",
    "dusk_cape": "https://t.me/$whAx1s6cWVGNBQAAQzRhswekAfE",
    "vip_aura": "https://t.me/$IEvnmM6cWVGOBQAAWNT-OEp5V2g",
    "pet_regal": "https://t.me/$IGv_Ts6cWVGPBQAAnQBy0IIGn34",
    "skin_solstice": "https://t.me/$RjLy686cWVGQBQAAWg1soGZMhjg",
    "second_realm": "https://t.me/$Z8yqd86cWVGRBQAA5PtqVv-mtck",
    "aurora_pick": "https://t.me/$78Otzs6cWVGSBQAAWKVBbmBwqRk",
    "cinder_pass": "https://t.me/$jiuDP86cWVGTBQAAFaiPeAKP3zM",
    "glacier_set": "https://t.me/$d7iVzc6cWVGUBQAAonQpb2phL8M",
    "skin_comet": "https://t.me/$wGrIxM6cWVGVBQAAPRvUz7ZdadU",
    "outfit_trail_moss": "https://t.me/$KgoLSM6cWVGWBQAATfY2x20hdPk",
    "outfit_trail_sand": "https://t.me/$B4VZvs6cWVGXBQAAyN6cIIdKaSE",
    "outfit_frost_guard": "https://t.me/$jb7cCs6cWVGYBQAAVPGl4zSkk04",
    "outfit_reef_ranger": "https://t.me/$0tpTTM6cWVGZBQAAOhmpTR7Tb4U",
    "outfit_void_weaver": "https://t.me/$MdbYzM6cWVGaBQAAr_jDljqHvnw",
    "outfit_ember_warden": "https://t.me/$FBOIf86cWVGbBQAA_PYVku4D4BU",
    "outfit_sunforged": "https://t.me/$o0NyIs6cWVGcBQAAcEtozfdR1WA",
    "outfit_astral_monarch": "https://t.me/$Ckq9Ys6cWVGdBQAAqSNQRHGWILI"
  },
};
// Preserve existing legacy local-only owner test access; never use it for server GM or new outfits.
const legacyOwner = tg?.initDataUnsafe?.user?.id===5080373675;

// ---- state ---------------------------------------------------------------
let S = L.defaultState();
let wardrobeReady=!(inTelegram&&tg.CloudStorage), cloudWardrobe=null;
let worldMigrated = false, localLoaded = false, cloudReady = !(inTelegram && tg.CloudStorage), startedPlaying = false;
/* world migration (v2: 112x112, v3/fun5: 160x160): a bigger world =
   new terrain layout, so old block edits (old coordinates) reset.
   Coins, inventory, tools, skins, pet, quests, XP and purchases are
   all kept. */
function adoptState(parsed) {
  const old = !parsed.worldVersion || parsed.worldVersion < L.WORLD_VERSION;
  S = Object.assign(L.defaultState(), parsed);
  L.ensureWardrobe(S);
  L.ensureDurability(S); // fun7p: owned picks/gear gain full durability on migration
  if(cloudWardrobe)mergeWardrobe(cloudWardrobe);
  if (old) {
    for (const k in S.worlds) if (S.worlds[k]) S.worlds[k].edits = {};
    S.worldVersion = L.WORLD_VERSION;
    worldMigrated = true;
  }
}
function loadLocal() {
  try { const raw = localStorage.getItem('blockcraft_v1'); if (raw) { adoptState(JSON.parse(raw)); localLoaded = true; } } catch (e) {}
}
loadLocal();
applyLocalInvSnapshot();
let saveTimer = null;
function saveNow() {
  clearTimeout(saveTimer); saveTimer = null;
  S.saveAt = Date.now();
  const raw = JSON.stringify(S.worldKind==='realm'?{...S,worldKind:'meadow'}:S);
  try { localStorage.setItem('blockcraft_v1', raw); } catch (e) {}
  if (cloudReady && inTelegram && tg.CloudStorage && raw.length < 4000) {
    try { tg.CloudStorage.setItem('blockcraft_v1', raw, () => {}); } catch (e) {}
  }
  /* fun7c-A: the main cloud save silently stops syncing past 4000
     chars, so a stale cloud copy can later roll back fresh crafting.
     The compact inventory snapshot always fits the limit — keep it
     mirrored locally AND in the cloud on every save. */
  try {
    const snap = JSON.stringify(L.invSnapshot(S));
    try { localStorage.setItem('blockcraft_inv1', snap); } catch (e) {}
    if (cloudReady && inTelegram && tg.CloudStorage && snap.length < 4000) {
      try { tg.CloudStorage.setItem('blockcraft_inv1', snap, () => {}); } catch (e) {}
    }
  } catch (e) {}
}
/* fun7c-A: if the loaded main state is older than the inventory
   snapshot, the snapshot's inv/coins/tool/xp win (see L.invSnapshot). */
function applyLocalInvSnapshot() {
  try {
    const raw = localStorage.getItem('blockcraft_inv1');
    if (raw && L.applyInvSnapshot(S, JSON.parse(raw))) return true;
  } catch (e) {}
  return false;
}
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); }
addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
if (inTelegram && tg.CloudStorage) {
  /* fun7c-A: cloud inventory snapshot — merged whenever it is newer
     than the main state (the main cloud save can be a stale copy from
     before it outgrew the 4000-char cloud limit). */
  try { tg.CloudStorage.getItem('blockcraft_inv1', (err, val) => {
    if (err || !val || startedPlaying) return;
    try {
      if (L.applyInvSnapshot(S, JSON.parse(val))) {
        if (world && !room) loadWorld(/^wild-[1-9]\d{0,6}$/.test(S.worldKind)&&S.worlds[S.worldKind]?S.worldKind:S.worldKind === 'sky' && S.unlockedSky ? 'sky' : 'meadow');
        refreshAvatar(); refreshAll();
      }
    } catch (e) {}
  }); } catch (e) {}
  try { tg.CloudStorage.getItem('blockcraft_v1', (err, val) => {
    cloudReady = true;
    if (!err && val && !startedPlaying) { try {
      const parsed = JSON.parse(val);
      if (!localLoaded || Number(parsed.saveAt || 0) > Number(S.saveAt || 0)) {
        adoptState(parsed);
        applyLocalInvSnapshot(); // fun7c-A: a newer inv snapshot beats a stale cloud main save
        if (world&&!room) loadWorld(/^wild-[1-9]\d{0,6}$/.test(S.worldKind)&&S.worlds[S.worldKind]?S.worldKind:S.worldKind === 'sky' && S.unlockedSky ? 'sky' : 'meadow');
        refreshAvatar();refreshAll();
      }
    } catch (e) {} }
  }); } catch (e) { cloudReady = true; }
}
// ---- sound (iOS unlock pattern from Crypto Miner) ------------------------
let AC = null;
const musicPlayer=window.BCMusic?.createPlayer({
  storage: (()=>{try{return localStorage;}catch{return null;}})(),
  makeAudio:()=>{const el=document.getElementById('soundtrack-player');return typeof el?.play==='function'?el:new Audio();},
  isHidden:()=>document.hidden,onChange:info=>updateMusicStatus(info)
});
function unlockAudio(force=false) {
  if (force!==true && !S.sound && !musicPlayer?.state().enabled) return;
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state !== 'running') Promise.resolve(AC.resume()).catch(()=>{});
    const b = AC.createBuffer(1, 1, 22050), s = AC.createBufferSource();
    s.buffer = b; s.connect(AC.destination); s.start(0);
  } catch (e) {}
  if(startedPlaying)musicPlayer?.resume(AC);
}
document.addEventListener('pointerdown', unlockAudio, { passive: true });
document.addEventListener('touchend', unlockAudio, { passive: true });
document.addEventListener('visibilitychange', () => {
  if(document.hidden){musicPlayer?.pause();return;}
  if(AC&&AC.state!=='running')Promise.resolve(AC.resume()).catch(()=>{});
  if(startedPlaying)musicPlayer?.resume(AC);
});
addEventListener('pagehide',()=>musicPlayer?.pause());
addEventListener('pageshow',()=>{if(startedPlaying)musicPlayer?.resume(AC);});
function tone(freq, dur, type, gain, slideTo) {
  if (!S.sound || !AC) return;
  const t = AC.currentTime + 0.01;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(gain || 0.18, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
}
let noiseBuf = null; // perf-fix-v1: one shared noise buffer, reused every hit
function noiseHit(dur, gain, freq) {
  if (!S.sound || !AC) return;
  const t = AC.currentTime + 0.01;
  if (!noiseBuf) {
    const n = AC.sampleRate, buf = AC.createBuffer(1, n, AC.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    noiseBuf = buf;
  }
  const src = AC.createBufferSource(); src.buffer = noiseBuf;
  src.playbackRate.value = 0.9 + Math.random() * 0.25;
  const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
  const g = AC.createGain(); g.gain.value = gain;
  src.connect(f).connect(g).connect(AC.destination); src.start(t, Math.random() * 0.4, dur + 0.05);
}
function matOf(id) {
  if ([3, 9, 10, 11, 12, 13, 18, 26, 29].includes(id)) return 'stone';
  if ([5, 7, 24, 30].includes(id)) return 'wood';
  if ([4, 19].includes(id)) return 'sand';
  if ([6, 21, 22, 23].includes(id)) return 'leaves';
  if (id === 8) return 'glass';
  if (id === 20 || id === 14) return 'crystal';
  return 'dirt';
}
const MAT_SND = {
  stone:   { f: 1150, g: 0.42, t: 190 },
  wood:    { f: 520,  g: 0.5,  t: 150 },
  sand:    { f: 2600, g: 0.2,  t: 0 },
  leaves:  { f: 3400, g: 0.16, t: 0 },
  glass:   { f: 4200, g: 0.3,  t: 1900 },
  crystal: { f: 3000, g: 0.3,  t: 1500 },
  dirt:    { f: 430,  g: 0.48, t: 120 },
};
const sfx = {
  hit: mat => { const m = MAT_SND[mat] || MAT_SND.dirt;
    noiseHit(0.09, m.g, m.f + Math.random() * m.f * 0.4);
    if (m.t) tone(m.t + Math.random() * 50, 0.07, 'triangle', 0.14, m.t * 0.55); },
  break: mat => { const m = MAT_SND[mat] || MAT_SND.dirt;
    noiseHit(0.24, 0.62, m.f * 0.7); tone(320, 0.16, 'triangle', 0.2, 90);
    if (mat === 'glass') [2400, 3100, 3900].forEach((f, i) => setTimeout(() => tone(f, 0.14, 'sine', 0.12), i * 45));
    if (mat === 'crystal') [1500, 2000, 2600].forEach((f, i) => setTimeout(() => tone(f, 0.18, 'sine', 0.12), i * 55)); },
  place: mat => { const m = MAT_SND[mat] || MAT_SND.dirt;
    tone(210, 0.08, 'square', 0.12, 140); noiseHit(0.06, 0.3, m.f); },
  step: mat => { const m = MAT_SND[mat] || MAT_SND.dirt; noiseHit(0.07, m.g * 0.34, m.f * 0.8); },
  splash: () => { noiseHit(0.35, 0.5, 1500); noiseHit(0.5, 0.3, 800); },
  hurt: () => tone(220, 0.16, 'sawtooth', 0.18, 110),
  eat: () => { [0, 130, 260].forEach(d => setTimeout(() => noiseHit(0.08, 0.4, 900), d));
    setTimeout(() => tone(520, 0.14, 'sine', 0.16, 780), 420); },
  levelup: () => [523, 659, 784, 1047, 1319].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle', 0.22), i * 95)),
  baa: () => tone(620 + Math.random() * 120, 0.28, 'sawtooth', 0.045, 480),
  oink: () => tone(240 + Math.random() * 60, 0.13, 'square', 0.05, 170),
  slimeSnd: () => tone(300, 0.16, 'sine', 0.07, 620),
  pop: () => tone(620, 0.12, 'sine', 0.22, 980),
  pickup: () => { tone(740, 0.09, 'sine', 0.18, 1180); setTimeout(()=>tone(1180,0.1,'sine',0.14,1560),55); },
  ui: () => tone(540, 0.05, 'triangle', 0.07, 720),
  coin: () => { tone(990, 0.1, 'sine', 0.2); setTimeout(() => tone(1320, 0.16, 'sine', 0.2), 70); },
  rare: () => [660, 880, 1100, 1320, 1760].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'sine', 0.2), i * 80)),
  buy: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.18, 'triangle', 0.22), i * 70)),
  boom: () => { noiseHit(0.7, 0.9, 140); tone(90, 0.6, 'sine', 0.5, 35); },
  jump: () => tone(300, 0.12, 'sine', 0.08, 520),
  chest: () => [523, 659, 784, 1047, 1319].forEach((f, i) => setTimeout(() => tone(f, 0.24, 'triangle', 0.24), i * 90)),
  kingHit: () => { tone(180, 0.14, 'sawtooth', 0.16, 90); noiseHit(0.12, 0.4, 500); },
  kingDown: () => [392, 523, 659, 784, 1047, 1319, 1568].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle', 0.24), i * 110)),
  star: () => [1568, 1319, 1047, 1568].forEach((f, i) => setTimeout(() => tone(f, 0.2, 'sine', 0.2), i * 90)),
  denied: () => tone(160, 0.1, 'square', 0.1, 120), // place-fix-v1 invalid placement feedback
};
function startMusic() { musicPlayer?.start(AC); }
function updateMusicStatus(info) {
  const title=$('music-title'),detail=$('music-detail'),selector=$('music-track'),label=$('music-state');
  if(label)label.textContent=!info.enabled?'MUSIC OFF':info.playing?'NOW PLAYING':info.failed?'TRACK UNAVAILABLE':info.blocked?'TAP TO RESUME':'SOUNDTRACK';
  if(title)title.textContent=info.track.name;
  if(detail)detail.textContent=info.failed?'Track unavailable — try Next':info.blocked?'Tap the game to resume':info.track.style+' · '+info.track.bpm+' BPM';
  if(selector)selector.value=info.mode;
}
function renderAudioSettings(){
  const info=musicPlayer?.state();
  $('audio-sfx').checked=!!S.sound;
  $('audio-music').checked=!!info?.enabled;
  $('music-volume').value=Math.round((info?.volume??.32)*100);
  $('music-volume-label').textContent=$('music-volume').value+'%';
  if(info)updateMusicStatus(info);
}
function connectAudioControls(){
  const chooser=$('music-track');
  if(!chooser)return;
  if(window.BCMusic){
    for(const track of window.BCMusic.TRACKS){
      const o=document.createElement('option');o.value=track.id;o.textContent=track.name+' · '+track.style;chooser.appendChild(o);
    }
  }
  $('audio-sfx').onchange=()=>{
    S.sound=$('audio-sfx').checked;
    if(S.sound){unlockAudio();sfx.coin();}
    setRainSound(weather==='rain');refreshHUD();save();
  };
  $('audio-music').onchange=()=>{
    const enabled=$('audio-music').checked;
    if(enabled)unlockAudio(true);
    musicPlayer?.setEnabled(enabled,AC);refreshHUD();renderAudioSettings();
  };
  $('music-volume').oninput=()=>{
    const n=Number($('music-volume').value);
    $('music-volume-label').textContent=n+'%';musicPlayer?.setVolume(n/100);
  };
  chooser.onchange=()=>{unlockAudio();musicPlayer?.select(chooser.value,AC);renderAudioSettings();};
  $('music-next').onclick=()=>{unlockAudio();musicPlayer?.next(AC);renderAudioSettings();};
}
let rainGain = null;
function setRainSound(on) {
  if (!AC) return;
  try {
    if (on && !rainGain) {
      const n = AC.sampleRate * 2, buf = AC.createBuffer(1, n, AC.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
      rainGain = AC.createGain(); rainGain.gain.value = 0;
      src.connect(f).connect(rainGain).connect(AC.destination); src.start();
    }
    if (rainGain) rainGain.gain.linearRampToValueAtTime(on && S.sound ? 0.055 : 0, AC.currentTime + 1.2);
  } catch (e) {}
}

// ---- procedural texture atlas --------------------------------------------
const TILE = 32, ATLAS_COLS = 8;
function makeAtlas() {
  // fun7e: the tile-canvas builder moved verbatim to itemicons.js
  // (BCIcons.buildAtlasCanvas) so the icon contact sheet renders with
  // the exact code the game runs; only the THREE wrap stays here.
  const c = BCIcons.buildAtlasCanvas();
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, canvas: c };
}

// ---- three setup ----------------------------------------------------------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
} catch (error) {
  console.error('BlockCraft renderer unavailable:', error);
  const play = $('playbtn');
  $('boot-status').textContent = '3D rendering (WebGL) is unavailable on this device or browser. Try opening the Mini App on a WebGL-capable phone or browser.';
  play.textContent = 'RETRY'; play.disabled = false;
  play.onclick = () => location.reload();
  return;
}
const mobile = matchMedia('(pointer:coarse)').matches || innerWidth < 700;
const maxPixelRatio = Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.75);
const minPixelRatio = Math.min(maxPixelRatio, 0.8);
let pixelRatio = maxPixelRatio, perfFrames = 0, perfElapsed = 0, slowWindows = 0, fastWindows = 0;
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
$('game').appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 42, 125); // view-distance fog for 112x112 world
const camera = new THREE.PerspectiveCamera(L.fovForAspect(innerWidth / innerHeight, false), innerWidth / innerHeight, L.NEAR_PLANE, 340); // mech-fix-v1 FOV 70 (portrait-widened), near 0.05
const sun = new THREE.DirectionalLight(0xffffff, 2.6);
scene.add(sun); scene.add(sun.target);
const amb = new THREE.AmbientLight(0xffffff, 0.75); scene.add(amb);
const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x6a8f5a, 0.5); scene.add(hemi);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.fov = L.fovForAspect(camera.aspect, false); camera.updateProjectionMatrix(); // mech-fix-v1
  if (typeof heldCamera !== 'undefined') { heldCamera.aspect = camera.aspect; heldCamera.updateProjectionMatrix(); }
  renderer.setSize(innerWidth, innerHeight);
});

const atlas = makeAtlas();
const matSolid = new THREE.MeshLambertMaterial({ map: atlas.tex, vertexColors:true });
const matWater = new THREE.MeshLambertMaterial({ map: atlas.tex, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }); // water-fix-v1

// ---- world ----------------------------------------------------------------
let world = null;
// Survival systems. Regions keep their own edit logs. Realm edits never enter local worlds.
let raidModel=null,nextStrike=0,room=null,queued=[],busyRoom=false,nextSync=0,combatUntil=0,adaptiveCombat=false;
const camp=()=>S.camp??={plots:[],flock:2,gear:{},harvest:0,depth:0};
// Adventure landmarks live only in newly generated regions. Edits are applied last.
function settlements(w){
 function pad(cx,cz,r){
  const at=(x,y,z,id)=>{w.data[L.idx(cx+x,y,cz+z)]=id};
  let h=11;
  for(let y=11;y<24;y++)if([1,2,3,4,9,19,26].includes(w.data[L.idx(cx,y,cz)]))h=y;
  for(let x=-r;x<=r;x++)for(let z=-r;z<=r;z++){
   for(let y=h+1;y<L.H;y++)at(x,y,z,0);
   at(x,h,z,Math.abs(x)<2||Math.abs(z)<2?29:1);
   for(let y=h-1;y>1&&!w.data[L.idx(cx+x,y,cz+z)];y--)at(x,y,z,3);
  }
  return (x,y,z,id)=>at(x,h+y,z,id);
 }
 const put=pad(28,81,12);
 for(const a of [-6,6])for(const b of [-6,6]){
  for(let x=-3;x<=3;x++)for(let z=-3;z<=3;z++){
   put(a+x,0,b+z,7);
   if(Math.abs(x)===3||Math.abs(z)===3)for(let y=1;y<=3;y++)
    put(a+x,y,b+z,x===0&&z===-3*Math.sign(b)&&y<3?0:Math.abs(x*z)===9?5:y===2&&x*z===0?8:7);
   put(a+x,4+Math.floor((3-Math.abs(x))/2),b+z,9);
  }
  put(a,1,b,28);
 }
 put(2,1,0,24);
 const keep=pad(86,83,9);
 for(let x=-8;x<=8;x++)for(let z=-8;z<=8;z++){
  let edge=Math.max(Math.abs(x),Math.abs(z)),corner=Math.min(Math.abs(x),Math.abs(z));
  if(edge!==8&&!(edge>=6&&corner===6))continue;
  const h=corner>=6?7:4;
  for(let y=1;y<=h;y++)if(!(z===-8&&Math.abs(x)<2&&y<=3)&&!(y===h&&(x+z)%2)&&!(y>2&&x===8&&z===3))
    keep(x,y,z,(x+y+z)%5?29:3);
 }
 for(const i of [-4,4]){keep(i,1,0,29);keep(i,2,0,14)}
 keep(0,1,4,24);
}
function enemy(kind){
 const g=new THREE.Group(),part=(...a)=>{const m=box(...a);g.add(m);return m;};
 if(kind==='Spider'){
  part(.69,.33,.79,0x382744,0,.4,0);
  for(const s of [-1,1]){
   part(.09,.08,.08,0xff463f,s*.15,.45,.4);
   for(let i=0;i<4;i++){const leg=box(.52,.09,.09,0x241933,s*.48,.24,i*.19-.29);leg.rotation.z=-s*.65;g.add(leg)}
  }
 }else{
  const c=kind==='Zombie'?0x7d9961:0xefdec0;
  part(.44,.45,.44,c,0,1.43,0);
  part(.45,.57,.28,kind==='Zombie'?0x512d55:0xb1a497,0,.94,0);
  const legs=[]; // mobmove-v1: tagged for the speed-synced leg swing
  for(const s of [-1,1]){
   part(.09,.07,.04,0x391038,s*.1,1.45,.23);
   legs.push(part(.15,.64,.16,c,s*.14,.33,0));part(.14,.14,.56,c,s*.29,1.13,.22);
  }
  g.userData.legs=legs;
  if(kind==='Skeleton')part(.08,.72,.08,0x9fe5ee,.29,1.38,.49);
 }
 return g;
}
function canine(g,legend){
 g.children.forEach((v,i)=>{v.material.color.setHex(legend?(i<2?0x322767:0xffbd52):(i<2?0xbcc4cc:0x626677))});
 g.add(box(.2,.14,.21,0x252338,.72,.59,0));
 for(const side of [-1,1])g.add(box(.04,.055,.05,0x111111,.684,.69,side*.1));
 if(legend)for(let i=-1;i<=1;i++)g.add(box(.06,.17,.065,0xffcf65,.52,1,i*.1));
}
function loadout(g){
 const c=camp(),u=g.userData;
 if(c.armor||c.shield){
  const metal=[0,0x8e94a5,0xd4e7ef,0x45d9ec][c.armor];
  if(c.armor)g.add(box(.59,.43,.35,metal,0,1.1,0));
  if(c.armor>=2)g.add(box(.54,.17,.54,metal,0,1.77,0)); // move-fix-v1 top in box
  if(shieldReady())u.armL.add(box(.1,.59,.44,metal||0xae783e,.04,-.39,.12),box(.12,.33,.3,0x24315a,.05,-.39,.12)) // chop-fix-v3 shield on anatomical left;
 }
 if(c.back==='cape'&&S.owned.dusk_cape){const cape=box(.6,1,.04,0xa31f53,0,.9,-.25);cape.rotation.x=.15;g.add(cape)}
 if(c.back==='wings'&&S.owned.sky_wings)for(const s of [-1,1])for(let i=0;i<4;i++){
  const feather=box(.19,.62-i*.08,.07,i%2?0x64ddf2:0xbfeeff,s*(.29+i*.16),1.2+i*.09,-.26);
  feather.rotation.z=-s*.48;g.add(feather);
 }
 if(c.weapon){
  if(u.grip&&u.grip.parent)u.grip.parent.remove(u.grip);
  u.grip=new THREE.Group();u.grip.position.set(0,L.GRIP_Y,.02);u.armR.add(u.grip); // mech-fix-v1: fist centre, straight arm
  const a=u.grip;
  if(c.weapon==='Longbow'){
   a.add(makeBowTP()); // fun7l: pixel bow, same builder as the peers
  }else if(c.weapon.endsWith('axe')||c.weapon.endsWith('shovel')){
   a.add(makeGearToolTP(c.weapon)); // fun7l: EVERY tier — a Wood axe used to fall into the sword branch here and wear a stone-sword lookalike on the hero too
  }else{
   const sw=makeSword(c.weapon);sw.scale.setScalar(.74);a.add(sw); // fun7l: pixel sword; fun7m: .95 fuller length; fun7n: TP re-sized to .74 (0.90 world, ~50% of avatar height) — the .95 panel loomed in front of the character
  }
  poseTool(u,0,0);
 }
 return g;
}
function heroModel(){return loadout(makeCharacter(S.skin,S.tool,S.appearance))}
function controls(){
 const scale=camp().scale||1;
 const buttons=document.querySelector('.controls');
 if(buttons){buttons.style.transformOrigin='bottom right';buttons.style.transform='scale('+scale+')'}
 $('joy').style.transformOrigin='bottom left';$('joy').style.transform='scale('+scale+')';
}
let bedMesh=null,castUntil=0,lightScan=0,sheltered=false,boltT=0;
const torchLight=new THREE.PointLight(0xffad56,0,9);
scene.add(torchLight);
function bedSpot(){
 if(S.fun7Bed&&S.fun7Bed.world===S.worldKind&&!room){
  const v=new THREE.Vector3(S.fun7Bed.x,S.fun7Bed.y,S.fun7Bed.z);
  if(!collides(v)&&!getB(Math.floor(v.x),Math.floor(v.y),Math.floor(v.z)))return v;
 }
 const b=camp().bed;if(!b||b.kind!==S.worldKind||room)return null;
 const v=new THREE.Vector3(b.x,b.y,b.z);
 return solidAt(v.x,v.y-.1,v.z)&&!collides(v)&&!getB(Math.floor(v.x),v.y,Math.floor(v.z))?v:null;
}
function showBed(){
 if(bedMesh){scene.remove(bedMesh);bedMesh.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});bedMesh=null}
 if(S.fun7Bed&&S.fun7Bed.world===S.worldKind)return; // block bed is already visible in the world
 const v=bedSpot();if(!v)return;
 bedMesh=new THREE.Group();bedMesh.position.copy(v);
 bedMesh.add(box(.86,.21,.97,0x67342a,0,.12,0),box(.86,.12,.94,0xc83352,0,.28,0),box(.76,.11,.29,0xfff3d9,0,.38,-.29));scene.add(bedMesh);
}
function nearWater(){
 const {x,y,z}=player.pos;
 for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++)for(let k=-2;k<=1;k++)
 if(getB(Math.floor(x)+i,Math.floor(y)+k,Math.floor(z)+j)===17)return true;
 return false;
}
// Winter lights live outside the voxel data. Nothing is written to players' builds.
let winterRoot=null,winterBoxes=[],winterDate=0,winterTick=0,treeLights=null,treePos=null,winterPhysKeys=[];
function winterSpot(x,z,tree=false){
 const cx=Math.max(5,Math.min(L.W-6,Math.floor(x))),cz=Math.max(5,Math.min(L.D-6,Math.floor(z)));
 for(let r=0;r<=10;r++)for(let dx=-r;dx<=r;dx++)for(let dz=-r;dz<=r;dz++){
  if(Math.max(Math.abs(dx),Math.abs(dz))!==r)continue;
  const i=cx+dx,k=cz+dz;
  if(i<3||k<3||i>=L.W-3||k>=L.D-3)continue;
  const y=surfaceY(i,k);
  if(![1,2,3,4,19,26].includes(getB(i,y-1,k))||getB(i,y,k))continue;
  if(tree&&[[-1,0],[1,0],[0,1],[0,-1]].some(([a,b])=>Math.abs(surfaceY(i+a,k+b)-y)>1))continue;
  return new THREE.Vector3(i+.5,y,k+.5);
 }
 return new THREE.Vector3(cx+.5,surfaceY(cx,cz),cz+.5);
}
// Merge opaque voxel parts into one instanced draw per group on mobile.
function packWinter(group){
 const parts=group.children.filter(o=>o.isMesh&&!o.isInstancedMesh&&!o.material.transparent&&o.geometry.type==='BoxGeometry'&&!o.material.emissive?.getHex());
 if(parts.length<2)return;
 const batch=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshLambertMaterial(),parts.length);
 parts.forEach((part,i)=>{
  const {width,height,depth}=part.geometry.parameters;
  part.updateMatrix();
  batch.setMatrixAt(i,part.matrix.clone().scale(new THREE.Vector3(width,height,depth)));
  batch.setColorAt(i,part.material.color);
  group.remove(part);part.geometry.dispose();part.material.dispose();
 });
 group.add(batch);
}
function holidayTree(){
 const g=new THREE.Group(),s=world.spawn;
 g.position.copy(winterSpot(s.x+6,s.z+5,true));
 treePos=g.position.clone();
 /* tree-fix-v1: the mesh tree gets real physics — solid trunk and
    canopy via the phys overlay, and the ground under the footprint
    is sealed so nobody falls into the earth at the tree again. */
 winterPhysKeys.push(...physAdd(L.treeCells(Math.floor(treePos.x),Math.floor(treePos.y),Math.floor(treePos.z))));
 sealTreeGround(Math.floor(treePos.x),Math.floor(treePos.y)-1,Math.floor(treePos.z));
 g.add(box(.66,2,.66,0x71412e,0,1,0));
 for(let i=0;i<5;i++){
  const w=4.4-i*.78,y=1.6+i*.91;
  const leaf=box(w,1.05,w,i%2?0x147058:0x0b5345,0,y,0);
  const frost=box(w+.04,.14,w+.04,0xe1f8ff,0,y+.54,0);
  g.add(leaf,frost);
 }
 const bulbs=[];
 for(let i=0;i<40;i++){
  const tier=Math.floor(i/8),side=Math.floor(i%8/2),r=2.24-tier*.39;
  const a=side*Math.PI/2,b=(i%2?1:-1)*r*.57;
  bulbs.push([Math.cos(a)*r+Math.sin(a)*b,1.67+tier*.91+.16*(i%2),Math.sin(a)*r-Math.cos(a)*b]);
 }
 treeLights=new THREE.InstancedMesh(new THREE.BoxGeometry(.21,.21,.21),new THREE.MeshBasicMaterial(),bulbs.length);
 bulbs.forEach(([x,y,z],i)=>{
  treeLights.setMatrixAt(i,new THREE.Matrix4().makeTranslation(x,y,z));
  treeLights.setColorAt(i,new THREE.Color([0xff335b,0xffcf43,0x48faff,0xff833c,0xffffff][i%5]));
 });
 g.add(treeLights);
 for(const a of [0,Math.PI/4]){
  const star=box(.23,1.24,.23,0xffd564,0,6.45,0);
  star.rotation.z=a;star.material.emissive.setHex(0xffb521);g.add(star);
  const cross=star.clone();cross.rotation.z=a+Math.PI/2;g.add(cross);
 }
 packWinter(g);winterRoot.add(g);
}
function winterParcel(i,point){
 const g=new THREE.Group(),colour=[0xcc183f,0x066dbb,0x00875c,0x953ac3,0xe74828][i];
 g.position.copy(point);
 const cube=box(.89,.73,.89,colour,0,0,0);cube.material.emissive.setHex(0x29121a);
 g.add(cube,box(.97,.16,.97,colour,0,.32,0));
 for(const sign of [-1,1]){
  const bow=box(.32,.16,.17,0xffda62,sign*.15,.54,0);
  bow.rotation.z=sign*.54;g.add(bow);
 }
 g.add(box(.16,.81,1,0xffda62,0,.026,0),box(1,.81,.16,0xffda62,0,.026,0));
 const light=new THREE.Mesh(new THREE.BoxGeometry(.095,6,.095),new THREE.MeshBasicMaterial({color:0xffe491,transparent:true,opacity:.65,depthWrite:false}));
 light.position.y=3.62;g.add(light);
 packWinter(g);winterRoot.add(g);
 const entry={g,i,point,keys:physAdd([L.presentCell(point.x,point.y,point.z)])};
 winterPhysKeys.push(...entry.keys);winterBoxes.push(entry);
}
function rebuildWinter(){
 if(winterRoot){
  scene.remove(winterRoot);
  winterRoot.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();if(o.isInstancedMesh)o.dispose()}});
 }
 winterRoot=null;winterBoxes=[];treeLights=null;
 physRemove(winterPhysKeys);winterPhysKeys=[];
 const p=L.winterProgress(S);winterDate=p?.day||0;
 $('btn-quests').classList.toggle('yuletide',!!p);
 if(!p||S.worldKind!=='meadow'||room)return;
 winterRoot=new THREE.Group();scene.add(winterRoot);holidayTree();
 const rand=L.mulberry32(62000+p.day),start=rand()*Math.PI*2;
 for(let i=0;i<5;i++){
  if(p.daily.mask&(1<<i))continue;
  const angle=start+2*Math.PI*i/5,r=12+i*4+rand()*2;
  winterParcel(i,winterSpot(world.spawn.x+Math.sin(angle)*r,world.spawn.z+Math.cos(angle)*r));
 }
 if(weather==='clear'){setWeather('snow');weatherT=L.weatherCycle('snow',true)}
}
function winterGuide(){
 if(!winterBoxes.length||!S.winter26?.track||room)return false;
 const p=player.pos;
 let best=Infinity,dir=0;
 for(const {point} of winterBoxes){
  const x=point.x-p.x,z=point.z-p.z,d=Math.hypot(x,z);
  if(d<best){best=d;dir=Math.atan2(x,-z)+player.yaw}
 }
 const arrow=['↑','↗','→','↘','↓','↙','←','↖'][((Math.round(dir*4/Math.PI)%8)+8)%8];
 const label='🎁 '+(5-winterBoxes.length)+'/5   ·   '+arrow+' '+Math.ceil(best)+' blocks'+'   ·   🎄';
 if($('goal').textContent!==label)$('goal').textContent=label;
 return true;
}
function updateWinter(now){
 if(treeLights)treeLights.material.color.setScalar(.78+.22*Math.sin(now*.004));
 for(const {g,point,i} of winterBoxes){g.rotation.y=now*.001+i;g.position.y=point.y+.89+.14*Math.sin(now*.003+i)}
 if(now<winterTick)return;
 winterTick=now+180;
 if(winterDate!==L.winterDay()){
  if(winterRoot&&weather==='snow')setWeather('clear');
  rebuildWinter();refreshHUD();
 }
 if(!winterRoot)return;
 for(const entry of winterBoxes){
  const {point,g,i}=entry;
  const dist=Math.hypot(player.pos.x-point.x,player.pos.z-point.z);
  if(dist<8)point.y=surfaceY(point.x,point.z);
  if(dist>1.85||Math.abs(player.pos.y-point.y)>2.35)continue;
  const reward=L.winterReward(S,winterDate,i);
  if(!reward)continue;
  g.visible=false;physRemove(entry.keys);winterBoxes.splice(winterBoxes.indexOf(entry),1);
  saveNow();refreshHUD();sfx.chest();
  burst(point.x,point.y+1,point.z,0xffd15a,28,4);
  banner('🎁 '+reward.count+'/5 · +'+reward.coins+' 🪙');
  if(reward.complete){
   [659,988,880,1175,1319,1568].forEach((freq,j)=>setTimeout(()=>tone(freq,.32,'sine',.13),180+j*115));
   burst(point.x,point.y+2,point.z,0x68ffdc,24,4);
  }
  if(reward.unlock)toast('🎄 Holly Courier unlocked! 🏆 → Equip',5500);
  break;
 }
 winterGuide();
}
function winterCard(body){
 const p=L.winterProgress(S);if(!p)return;
 const card=document.createElement('section');
 card.className='profile-card winter-card';body.appendChild(card);
 function row(kind,text){const e=document.createElement(kind);e.textContent=text;card.appendChild(e);return e}
 function action(label,fn,disabled=false){
  const b=row('button',label);b.className='profile-action';b.disabled=disabled;b.onclick=fn;
 }
 row('small','DEC 21 – JAN 3   •   '+p.day+'/14');
 row('h3','🎄 Lost presents');
 row('p','Follow the golden beams in the meadow and walk up to the gifts. Earn 20 coins each and 100 extra for all five.');
 row('strong',Array.from({length:5},(_,i)=>p.daily.mask&(1<<i)?'✅':'🎁').join(' ')+'   '+p.count+'/5');
 if(!p.daily.opened)action('Daily gift · 50 🪙 + 3 🍎',()=>{
  if(!L.winterReward(S,p.day,5))return renderQuests();
  saveNow();refreshAll();sfx.chest();renderQuests();banner('+50 🪙  +3 🍎');
 });
 else row('p','✓ Daily gift collected.');
 if(p.count<5){
  if(room)row('p','Leave the private realm to hunt.');
  else action(S.worldKind!=='meadow'?'Travel to meadow':'Track nearest present',()=>{
   if(L.winterDay()!==p.day)return renderQuests();
   p.event.track=true;if(S.worldKind!=='meadow')loadWorld('meadow');
   refreshHUD();save();closeSheets();
  });
  if((p.event.track||(!p.daily.opened&&!p.daily.dailyIgnored))&&winterRoot)action('Show expeditions instead',()=>{p.event.track=false;p.daily.dailyIgnored=true;refreshHUD();save();closeSheets()});
 }
 const preview=row('div','');preview.className='winter-prize';
 preview.innerHTML=outfitPreview(SKINS.holly);
 const name=document.createElement('b');name.textContent='Holly Courier';preview.appendChild(name);
 if(S.owned.skin_holly)action(S.skin==='holly'?'✓ Equipped':'Equip',()=>{
  S.skin='holly';refreshAvatar();persistWardrobe();renderQuests();sfx.pop();
 },S.skin==='holly');
 else row('p','Collect all five in one day to keep this outfit permanently.');
 row('p','New presents at midnight in Budapest.');
}
function survivalTabs(body,tab){
 if(L.winterDay()){
  const b=document.createElement('button');b.className='profile-action winter-link';
  b.textContent='🎄 Christmas treasure hunt  ›';
  b.onclick=()=>{renderQuests();openSheet('sheet-quests')};body.appendChild(b);
 }
 const nav=document.createElement('nav');nav.className='shop-tabs survival-tabs';
 nav.setAttribute('aria-label','Survival menus');
 const choices=room?[['Realms','🏰']]:[
  ['Explore','🧭'],['Trail','🗺️'],['Fishing','🎣'],
  ['Craft','🧰'],['Forge','⚒️'],['Farm','🌾'],
  ['Realms','🏰'],['Season','🏆'],['Settings','⚙️']];
 for(const [id,icon] of choices){
  const button=document.createElement('button'),symbol=document.createElement('span');
  symbol.textContent=icon;symbol.setAttribute('aria-hidden','true');
  button.className='shop-tab'+(id===tab?' active':'');
  button.setAttribute('aria-pressed',String(id===tab));button.dataset.page=id;
  button.textContent=id;button.appendChild(symbol);
  button.onclick=()=>{if(id==='Craft')renderCraft();else survival(id);body.scrollTop=0;};
  nav.appendChild(button);
 }
 body.appendChild(nav);body.scrollTop=0;
}
function waterHint(){
 const p=player.pos;let best=Infinity,spot;
 for(let x=0;x<L.W;x++)for(let z=0;z<L.D;z++){
  const d=(p.x-x-.5)**2+(p.z-z-.5)**2;
  if(d>=best)continue;
  for(let y=L.H-1;y>=0;y--){
   const id=getB(x,y,z);if(!id)continue;
   if(id===17){best=d;spot=[x,z]}
   break;
  }
 }
 if(!spot)return 'No surface water here. Try the home meadow.';
 return 'Nearest water'+' · X '+spot[0]+' / Z '+spot[1]+' · '+Math.ceil(Math.sqrt(best))+' blocks'+
  ' away. You'+' · X '+Math.floor(p.x)+' / Z '+Math.floor(p.z);
}
let fishTimer=null;
function fishingPanel({box,btn,el,note,title,done}){
 const c=camp();
 title('🎣 Fishing');
 const panel=el(box,'div','','fish-panel');
 const caption=el(panel,'strong','Fish'+' × '+(c.fish||0));
 const tip=t=>el(panel,'p',t);
 if(!c.rod){
  tip('Craft your fishing rod first.');
  const counts=el(panel,'div','','fish-counts');
  for(const [key,n,name] of [[101,3,'Sticks'],[6,2,'Leaves']]){
   const have=S.inv[key]||0;
   el(counts,'b',name+' '+have+'/'+n,have>=n?'enough':'short');
  }
  const needs={101:3,6:2};
  btn(panel,'Craft fishing rod',()=>{
   if(c.rod||!L.canCraft(S,{needs}))return;
   S.inv[101]-=3;S.inv[6]-=2;c.rod=true;done();
  },!L.canCraft(S,{needs})).className='profile-action fish-go';
  if((S.inv[101]||0)<3){
   const sticks=(S.inv[7]||0)>=2;
   const recipe=L.RECIPES.find(r=>r.id===(sticks?'sticks':'planks'));
   tip('1 log → 4 planks. 2 planks → 4 sticks.');
   btn(panel,sticks?'Make 4 sticks':'Make 4 planks',()=>{
    if(L.doCraft(S,recipe))done();
   },!L.canCraft(S,recipe));
  }
  if((S.inv[6]||0)<2)tip('Use MINE on tree leaves to collect them.');
 }else if(!nearWater()){
  castUntil=0;
  tip('Rod ready. Stand at the water’s edge, then reopen this tab.');
  tip(waterHint());
  btn(panel,'Back to game',closeSheets);
 }else{
  const status=el(panel,'b','','fish-status');status.setAttribute('role','status');
  const meter=el(panel,'div','','fish-meter'),bar=el(meter,'i','');
  const action=btn(panel,'',()=>{
   if(!nearWater()){castUntil=0;survival('Fishing');return}
   const now=Date.now();
   if(!castUntil){castUntil=now+10000;sfx.pop();paint();return}
   const left=castUntil-now;
   if(left<=0||left>7000){paint();return}
   castUntil=0;c.fish=(c.fish||0)+1;done();
   toast('🐟 Fish caught!');
  });
  action.className='profile-action fish-go';
  let previous='',next=0;
  function paint(){
   const now=Date.now(),left=castUntil-now;
   const phase=left>7000?'wait':left>0?'bite':castUntil?'miss':'ready';
   if(phase==='miss')castUntil=0;
   if(previous==='wait'&&phase==='bite'){
    sfx.coin();try{tg?.HapticFeedback?.impactOccurred('medium')}catch{}
   }
   if(previous!==phase){
    status.textContent=phase==='wait'?'Float in the water…':phase==='bite'?'Bite! Reel in!':phase==='miss'?'It got away! Try again.':'Ready by the water.';
    previous=phase;
   }
   action.disabled=phase==='wait';panel.dataset.phase=phase;
   action.textContent=phase==='wait'?'Wait '+Math.ceil((left-7000)/1000)+' s':phase==='bite'?'Reel in · '+Math.ceil(left/1000)+' s':'Cast';
   bar.style.width=(phase==='wait'?(10000-left)/30:phase==='bite'?left/70:0)+'%';
  }
  paint();
  fishTimer=()=>{
   if(!action.isConnected||!$('sheet-craft').classList.contains('open')){fishTimer=null;return}
   if(castUntil&&Date.now()>=next){paint();next=Date.now()+80}
  };
 }
 note('After casting, wait 3 seconds. When the fish bites, reel in within 7 seconds.');
 title('🐺 Wolf & food');
 note('Feed a nearby wolf two fish to tame it.');
 if(c.wolf)btn(box,'Call wolf',()=>{S.pet='wolf';done()});
 else btn(box,'Tame wolf · 2 fish',()=>{
  const wolf=mobs.find(m=>m.kind==='wolf'&&m.g.position.distanceTo(player.pos)<5);
  if(!wolf)return toast('Get closer to a grey wolf.');
  c.fish-=2;c.wolf=true;S.pet='wolf';scene.remove(wolf.g);mobs.splice(mobs.indexOf(wolf),1);done();
 },!(c.fish>=2));
 btn(box,'Eat fish · +4 hunger',()=>{c.fish--;S.hunger=Math.min(20,S.hunger+4);done()},!c.fish||S.hunger>=20);
}

function cabinPlan(){
 const cx=Math.floor(player.pos.x),y=Math.round(player.pos.y),cz=Math.floor(player.pos.z);
 if(!player.onGround||player.fly||S.worldKind==='meadow'&&!S.mpOff||room)return null;
 const plan=[];
 for(let dx=-2;dx<=2;dx++)for(let dz=-2;dz<=2;dz++){
  const x=cx+dx,z=cz+dz;
  if(!L.inBounds(x,y+3,z)||!solidAt(x,y-1,z))return null;
  for(let h=0;h<=3;h++){
   if(getB(x,y+h,z))return null;
   if(h===3)plan.push([x,y+h,z,7]);
   else if(Math.abs(dx)===2||Math.abs(dz)===2){
    if(dz===-2&&!dx&&h<2)continue;
    plan.push([x,y+h,z,h===1&&(!dx||!dz)?8:7]);
   }
  }
 }
 return plan;
}
function buildCabin(){
 const plan=cabinPlan();
 if(!plan)return toast('Clear a flat 5×5 area in solo play and stand at its centre.');
 const needs={7:0,8:0};for(const v of plan)needs[v[3]]++;
 if(!L.canCraft(S,{needs}))return toast('Need '+needs[7]+' planks and '+needs[8]+' glass');
 for(const id in needs)S.inv[id]-=needs[id];
 for(const [x,y,z,id] of plan){
  world.data[L.idx(x,y,z)]=id;
  S.worlds[S.worldKind].edits[[x,y,z]]=id;
 }
 rebuildMesh();refreshAll();saveNow();closeSheets();banner('Cabin built · door faces north');
}
function adventureUI({box,btn,el,note,title,trade,done}){
 const c=camp(),{x,y,z}=player.pos,b=c.bed;
 title('Trail map · '+S.worldKind);
 const map=document.createElement('canvas');map.width=map.height=L.W*2;
 if(map.style)map.style.cssText='touch-action:pan-y;width:100%;max-width:290px;display:block;margin:auto;border-radius:12px';
 box.appendChild(map);const ctx=map.getContext('2d');
 for(let i=0;i<L.W;i++)for(let j=0;j<L.D;j++){
  let h=L.H-1,id;while(h>0&&!(id=getB(i,h,j)))h--;
  ctx.fillStyle=({17:'#358dc8',19:'#cfe6f5',4:'#dfbc74',6:'#226153',9:'#b16c54',29:'#8f99a9',7:'#b88956',27:'#e34b20'})[id]||(h?'#579961':'#12213a');
  ctx.fillRect(i*2,j*2,2,2);
 }
 ctx.font='bold 14px sans-serif';ctx.fillStyle='white';ctx.fillText('N',6,16);
 if(world.outpost){ctx.fillText('V',52,162);ctx.fillText('K',168,166);note('V · Lantern village (28, 81)    K · Broken Keep (86, 83)')}
 if(b?.kind===S.worldKind)ctx.fillText('H',b.x*2,b.z*2);
 ctx.translate(x*2,z*2);ctx.rotate(-player.yaw);ctx.fillStyle='#ffde48';ctx.beginPath();ctx.moveTo(0,-8);ctx.lineTo(5,5);ctx.lineTo(-5,5);ctx.fill();
 note('Facing '+['N','NE','E','SE','S','SW','W','NW'][((Math.round(-player.yaw*4/Math.PI)%8)+8)%8]+' · X '+Math.floor(x)+' · Z '+Math.floor(z));
 title('Home camp');
 note('Solo build · stand at the centre of a flat, empty 5×5 patch. Door faces north.');
 btn(box,'Build cabin · 68 planks + 3 glass',buildCabin);
 if(!c.hasBed)trade('Craft travel bed',{7:3,109:2},()=>c.hasBed=true);
 else btn(box,'Set home here',()=>{
  if(!player.onGround||!solidAt(x,y-.1,z)||getB(Math.floor(x),Math.round(y),Math.floor(z)))return toast('Stand on clear solid ground');
  c.bed={kind:S.worldKind,x:Math.floor(x)+.5,y:Math.round(y),z:Math.floor(z)+.5};showBed();done();
 });
 if(b){
  note('H · '+b.kind+' · '+Math.floor(b.x)+', '+Math.floor(b.z));
  btn(box,'Return to bed',()=>{
   if(b.kind!==S.worldKind)loadWorld(b.kind);
   const p=bedSpot();if(p){player.pos.copy(p);player.vel.set(0,0,0);player.fly=false;flyUi()}else toast('Bed obstructed. Set a new home.');
   closeSheets();
  });
  btn(box,'Sleep until sunrise',()=>{dayT=.08;closeSheets()},!bedSpot()||player.pos.distanceTo(bedSpot())>3);
 }
 btn(box,'⚙️ Settings',()=>survival('Settings'));
 btn(box,'🎣 Fishing & taming',()=>survival('Fishing'));
}
// Response presets apply to both camera modes. Keep vertical aim unchanged.
const motionProfiles={
 classic:{turn:1,side:1,dead:.14},
 quick:{turn:1.30,side:1.16,dead:.085},
 swift:{turn:1.55,side:1.28,dead:.07}
};
function motionProfile(){
 const key=camp().motion;
 return Object.hasOwn(motionProfiles,key)?motionProfiles[key]:motionProfiles.quick;
}
function stickForce(mag,profile){
 const v=Math.max(0,Math.min(1,(mag-profile.dead)/(1-profile.dead)));
 return profile===motionProfiles.classic?v*v*(3-2*v):v*(1.24-.24*v);
}
let careful=false;
function setCareful(active){
 careful=!!active&&!player.fly;
 const btn=$('btn-careful');
 btn.setAttribute('aria-pressed',String(careful));
 btn.classList.toggle('on',careful); // fun7s: icon-only button — the active state is the .on / aria-pressed styling, no text label any more
 if(careful)sprinting=false;
}
function shieldReady(){return !!camp().shield||camp().armor>=3}
function canGuard(attacker){
 if(!attacker||!careful||player.fly||!shieldReady()||breakHeld||keys.KeyX)return false;
 const dx=attacker.x-player.pos.x,dz=attacker.z-player.pos.z;
 return -(dx*Math.sin(player.yaw)+dz*Math.cos(player.yaw))>=Math.hypot(dx,dz)*.34;
}
function safeStep(axis,delta){
 const {x,y,z}=player.pos;
 const nx=axis==='x'?x+delta:x,nz=axis==='z'?z+delta:z;
 for(const a of [-.24,.24])for(const b of [-.24,.24]) // move-fix-v1: probe near 0.6 box edge
  if(solidAt(nx+a,y-.09,nz+b))return true;
 return false;
}
function runesUI(c,title,note,btn,box,trade,done){
 title('Rune bench');
 note('Use crystals to learn a rune. Only one can be active at a time.');
 c.runes??={};
 for(const [id,label,needs] of [
  ['pulse','Pulse · +25% pickaxe speed',{20:3,105:1}],
  ['echo','Echo · every fourth ore drops double',{20:4,106:1}],
  ['drift','Drift · half fall damage',{20:2,109:3}]
 ]){
  if(c.runes[id])btn(box,(c.rune===id?'✓ ':'')+label,()=>{c.rune=id;done()},c.rune===id);
  else trade(label,needs,()=>{c.runes[id]=true;c.rune=id});
 }
 if(c.rune)btn(box,'Unequip rune',()=>{c.rune='';done()});
}
function mineBoost(){
 return camp().rune==='pulse'&&S.tool!=='hand'&&!camp().weapon?1.25:1;
}
function oreYield(id){
 const c=camp();
 if(c.rune!=='echo'||S.tool==='hand'||c.weapon||id<10||id>13)return 1;
 c.echoCount=((c.echoCount||0)+1)%4;
 return c.echoCount===0?2:1;
}
function settingsUI({box,btn,title,note,done}){
 const c=camp();
 title('Movement & turning');
 note('Classic restores the original response. Quick and Swift speed up sideways movement and horizontal swipes.');
 for(const [key,label] of [['classic','Classic'],['quick','Quick · default'],['swift','Swift']]){
  const active=motionProfile()===motionProfiles[key];
  btn(box,(active?'✓ ':'')+label,()=>{c.motion=key;done()},active);
 }
 note('SNEAK slows walking and stops you at edges. With a shield, face enemies to block while you are not attacking.');
 title('Appearance & controls');
 for(const [id,key,label] of [['sky_wings','wings','Sky wings'],['dusk_cape','cape','Dusk cape']])if(S.owned[id])btn(box,(c.back===key?'Remove ':'Wear ')+label,()=>{c.back=c.back===key?'':key;done()});
 if(S.owned.vip_aura)btn(box,'Gold name & aura · '+(c.vip?'on':'off'),()=>{c.vip=!c.vip;done()});
 for(const n of [.8,.9,1])btn(box,'Touch size · '+Math.round(n*100)+'%',()=>{c.scale=n;controls();done()},(c.scale||1)===n);
 btn(box,'Lightning · '+(c.noBolt?'off':'on'),()=>{c.noBolt=!c.noBolt;done()});
}
function atmosphere(dt,now){
 const p=player.pos;
 if(now>lightScan){
  lightScan=now+320;
  const x=Math.floor(p.x),y=Math.floor(p.y+1.6),z=Math.floor(p.z);
  sheltered=false;
  for(let i=y+1;i<L.H;i++)if(solidAt(x,i,z)){sheltered=true;break}
  let best=55;
  for(let i=x-6;i<=x+6;i++)for(let j=y-5;j<=y+5;j++)for(let k=z-6;k<=z+6;k++){
   if(getB(i,j,k)!==28)continue;
   const d=(i-x)**2+(j-y)**2+(k-z)**2;
   if(d<best){best=d;torchLight.position.set(i+.5,j+.85,k+.5)}
  }
  torchLight.intensity=best<55?16:0;
 }
 if(sheltered){
  if(p.y<13){sun.intensity*=.045;amb.intensity*=.12;hemi.intensity*=.09}
  rainPts.visible=false;
 }else rainPts.visible=weather!=='clear';
 if(weather==='rain'&&!sheltered&&!camp().noBolt){
  if(now>boltT){
   boltT=now+8500+Math.random()*18000;
   lightning.position.set(p.x+25*Math.sin(-player.yaw+.45),p.y,p.z-25*Math.cos(-player.yaw+.45));
   lightning.userData.until=now+280;
  }
 }
 lightning.visible=!sheltered&&!camp().noBolt&&weather==='rain'&&now<lightning.userData.until;
 if(lightning.visible)sun.intensity+=(lightning.userData.until-now)/180;
 if(camp().vip&&S.owned.vip_aura&&thirdPerson&&Math.random()<dt*4)burst(p.x,p.y+1,p.z,0xffcb43,2,1.3);
}
const lightning=new THREE.Line(new THREE.BufferGeometry().setFromPoints([[0,0],[2,8],[-1,7],[3,15],[1,14],[4,32]].map(([x,y])=>new THREE.Vector3(x,y,0))),new THREE.LineBasicMaterial({color:0xe1eaff}));
lightning.visible=false;scene.add(lightning);
const teamName=()=>L.cleanName(S.playerName)||'Builder';
const levelNow=()=>L.levelForXp(S.xp||0).level;
const vipNow=()=>!!(camp().vip&&S.owned.vip_aura);
const tagLevel=n=>Math.min(999,Math.max(1,Math.floor(Number(n)||1)));
const contactKey='bc-friends-'+(tg?.initDataUnsafe?.user?.id||'guest');
function contacts(){
 try{return JSON.parse(localStorage.getItem(contactKey)||'[]').filter(v=>/^[a-f0-9]{20}$/.test(v.code))}catch{return []}
}
function renderFeed(feed,data){
 const key=JSON.stringify(data.chat||[]);
 if(key===feed.dataset.last)return;
 feed.dataset.last=key;feed.textContent='';
 for(const m of Object.values(data.chat||{})){
  const row=document.createElement('p');row.textContent='#'+m.slot+' '+m.name+' · '+m.text;feed.appendChild(row);
 }
 feed.scrollTop=feed.scrollHeight;
}
function teamUI({box,note,title,el,btn}){
 title('Friends · saved on this device');
 for(const f of contacts()){
  if(!room)btn(box,'Join '+f.name+' · '+f.code.slice(-4),()=>realm('join',f.code),!inTelegram);
  btn(box,'Remove '+f.name+' · '+f.code.slice(-4),()=>saveFriends(contacts().filter(v=>v.code!==f.code||v.slot!==f.slot)));
 }
 function saveFriends(list){
  try{localStorage.setItem(contactKey,JSON.stringify(list.slice(-24)));survival('Realms')}catch{toast('Storage unavailable')}
 }
 if(!room){note('Join a private team by invite. Save a teammate to return to the same realm later.');return}
 title('Team · weekly build ranking');
 const roster=Array.from({length:room.size},(_,i)=>({slot:i+1,votes:room.scores[i],name:room.profiles?.[i+1]?.name||'Builder '+(i+1)})).sort((a,b)=>b.votes-a.votes);
 for(const f of roster){
  note('#'+(roster.findIndex(r=>r.votes===f.votes)+1)+' · '+f.name+' · Lv '+tagLevel(room.profiles?.[f.slot]?.level)+' · Plot '+f.slot+' · '+f.votes+' votes · '+(room.hits?.[f.slot]||0)+' raid damage');
  if(f.slot!==room.slot&&!contacts().some(v=>v.code===room.code&&v.slot===f.slot))btn(box,'Save friend · '+f.name,()=>saveFriends([...contacts(),{name:f.name,code:room.code,slot:f.slot}]));
 }
 title('Team chat');
 note('Only this realm · last 12 messages for 24 hours. Never share personal details.');
 const messages=el(box,'div','');messages.id='team-feed';messages.style.cssText='max-height:160px;overflow:auto;overflow-wrap:anywhere;user-select:text';
 renderFeed(messages,room);
 const field=el(box,'input','');field.placeholder='Message your team';field.maxLength=100;field.style.cssText='width:100%;padding:12px;border-radius:12px;font-size:16px;user-select:text';
 btn(box,'Send',()=>{if(field.value.trim())realm('chat',room.code,undefined,false,field.value)});
 btn(box,'Refresh ranking & chat',()=>realm('join'));
}

const regions=['Frostwood','Sunstone Dunes','Ember Grove','Bloom Highlands'];
function regionTerrain(w,n){
 const surface=[19,4,9,1][(n-1)%4],leaf=[19,25,22,21][(n-1)%4];
 for(let i=0;i<w.data.length;i++){
  const id=w.data[i];
  if(id===1)w.data[i]=surface;
  if([6,21,22].includes(id))w.data[i]=leaf;
 }
 // Branching mine with a stair entrance, a crystal trail and treasure chamber.
 for(let i=0;i<78;i++){
  const x=i+16,y=Math.max(4,26-i),z=42+Math.round(6*Math.sin(i/9));
  for(let dz=-2;dz<=2;dz++){
   w.data[L.idx(x,y-1,z+dz)]=dz===2&&i%5===0?14:29;
   for(let j=0;j<4;j++)w.data[L.idx(x,y+j,z+dz)]=0;
  }
  if(i>=30&&i%15===0){
   for(let a=-15;a<=15;a++)for(let dx=-1;dx<=1;dx++){
    w.data[L.idx(x+dx,3,z+a)]=a%6===0?20:3;
    for(let b=4;b<7;b++)w.data[L.idx(x+dx,b,z+a)]=0;
   }
   w.data[L.idx(x,4,z+15)]=24;
  }
 }
 w.data[L.idx(92,4,46)]=24;
}
function makeRealm(w){
 raidModel=new THREE.Group();
 raidModel.add(box(2.4,2.4,2.4,0x551d65,0,0,0));
 for(const side of [-1,1]){raidModel.add(box(.5,.4,.15,0xffc248,.55*side,.25,1.22));raidModel.add(box(.45,1.1,.45,0xf0714c,side,1.55,0));}
 raidModel.position.set(56,14,57);raidModel.visible=room.hp>0;scene.add(raidModel);
 w.data.fill(0);w.chests=[];w.cave=null;w.village=null;w.secrets=[];
 for(let x=0;x<112;x++)for(let z=0;z<112;z++)
 w.data[L.idx(x,11,z)]=z>=50&&z<64&&x>=32&&x<80?29:z>=38&&z<50&&x>=32&&x<80?[19,4,9,1][Math.floor((x-32)/12)]:18;
 w.spawn={x:38+(room.slot-1)*12,y:29,z:49};
 L.applyEdits(w.data,room.blocks);w.spawn.y=surfaceY(w.spawn.x,w.spawn.z)+1;
}
function roomEdit(x,y,z,id){
 if(x<32||x>=80||z<38||z>=64||y<12||y>=28||(z<50&&Math.floor((x-32)/12)+1!==room.slot)||!(id===0||L.PLACEABLE.includes(id)&&id!==16)){toast('Build on your plot or the shared stone floor');return;}
 if(queued.length>=32){toast('Wait for realm sync');return;}
 nextSync=Math.min(nextSync,Date.now()+3000);queued.push([x,y,z,id]);setB(x,y,z,id,false);sfx.place('stone');
}
const builders=new Map();
function showBuilders(data){
 for(const [id,g] of builders)if(!data?.positions?.[id]){scene.remove(g);builders.delete(id)}
 for(const [id,v] of Object.entries(data?.positions||{})){
  if(Number(id)===data.slot)continue;
  const p=data.profiles?.[id],label=(p?.vip?'✦ ':'')+(p?.name||'Builder '+id)+' · Lv '+tagLevel(p?.level);
  if(builders.has(id)&&builders.get(id).userData.label!==label){scene.remove(builders.get(id));builders.delete(id)}
  if(!builders.has(id)){
   const g=makeCharacter(['','comet','farmer','ninja','builder'][Number(id)],'wood');g.userData.label=label;g.add(nameTag(label,p?.vip));scene.add(g);builders.set(id,g);
  }
  builders.get(id).position.set(v[0],v[1],v[2]);
 }
}
async function realm(action,code=room?.code,vote,extra=false,message=''){
 if(busyRoom){if(action!=='sync')toast('Sync in progress');return;}
 busyRoom=true;const active=room, changes=active?queued.slice():[];
 try{
  const res=await fetch('./api/realms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,code,initData:tg?.initData,changes,vote,extra,message,name:teamName(),level:levelNow(),vip:vipNow(),pos:player.pos.toArray()}),signal:AbortSignal.timeout(8000)});
  const data=await res.json();if(!res.ok)throw Error(data.error);
  if(active!==room)return;showBuilders(data);
  if(!active){room=data;loadWorld('realm');closeSheets();banner('Plot '+room.slot+' · stone floor is shared');}
  else{
   queued.splice(0,changes.length);
   const blocks={...data.blocks};
   for(const [x,y,z,id] of queued)blocks[[x,y,z]]=id;
   const dirt=new Set();
   for(const key of new Set([...Object.keys(active.blocks),...Object.keys(blocks),...changes.map(v=>v.slice(0,3).join(','))])){
    const [x,y,z]=key.split(',').map(Number),id=blocks[key]||0;
    if(getB(x,y,z)!==id){world.data[L.idx(x,y,z)]=id;dirt.add(key);}
   }
   if(dirt.size>16)rebuildMesh();else for(const k of dirt){const [x,,z]=k.split(',').map(Number);rebuildChunkAt(x,z);}
   if(collides(player.pos))player.pos.y=surfaceY(player.pos.x,player.pos.z);
   room=data;if(raidModel)raidModel.visible=room.hp>0;if(action==='strike')toast('Citadel · '+room.hp+' HP');if(data.notice)toast(data.notice);
   if(active.hp&& !room.hp)banner('Raid won! The citadel is safe.');
   if(action==='sync'&&$('team-feed'))renderFeed($('team-feed'),data);
   else if($('sheet-craft').classList.contains('open')){
    survival('Realms'); // scroll-keep-v1: survival() now preserves craft-body scroll itself
   }
  }
 }catch(e){if(action!=='sync'||queued.length)toast(e.message||'Sync failed');}
 finally{busyRoom=false;nextSync=Date.now()+(room?.size>1||queued.length?4000:10000);}
}
function survival(tab='Explore'){
 const body=$('craft-body'),c=camp();const keepTop=scrollKeep(body);body.innerHTML='';
 const el=(parent,tag,t,cl='')=>{const a=document.createElement(tag);a.className=cl;a.textContent=t;parent.appendChild(a);return a};
 const btn=(p,t,f,disabled=false)=>{const a=el(p,'button',t,'profile-action secondary');a.disabled=disabled;a.onclick=f;return a};
 fishTimer=null;survivalTabs(body,tab);
 const box=el(body,'section','','profile-card');
 const title=t=>el(box,'h3',t),note=t=>el(box,'p',t);
 const done=()=>{if(tab==='Forge'||tab==='Trail'||tab==='Settings')refreshAvatar();refreshAll();saveNow();sfx.coin();survival(tab)};
 const trade=(label,needs,fn,disabled=false)=>{
  const cost=Object.entries(needs).map(([k,n])=>L.itemName(k)+' ×'+n).join(' + ');
  btn(box,label+(cost?' · '+cost:''),()=>{if(!L.canCraft(S,{needs}))return;for(const k in needs)S.inv[k]-=needs[k];fn();done()},disabled||!L.canCraft(S,{needs}));
 };
 if(room&&tab!=='Realms'){title('Creative realm');btn(box,'Manage realm or leave',()=>survival('Realms'));scrollRestore(body,keepTop);return;}
 if(tab==='Fishing')fishingPanel({box,btn,el,note,title,done});
 if(tab==='Settings')settingsUI({box,btn,title,note,done});
 if(tab==='Trail')adventureUI({box,btn,el,note,title,trade,done});
 if(tab==='Explore'){
  note('Trail shows your map and home. Change button sizes under Settings.');
  const n=Number(S.worldKind.split('-')[1])||0;
  title(n?regions[(n-1)%4]+' · '+n:S.worldKind==='sky'?'Sky Island':'Home meadow');
  note('Position '+Math.floor(player.pos.x)+' / '+Math.floor(player.pos.y)+' / '+Math.floor(player.pos.z)+' · X / Y / Z');
  note('Travel east past X 110 for the next region or use the buttons. Find the glowing mine stairs near X 30, Z 48. Search the side tunnels at depth 4.');
  const go=i=>{loadWorld(i?'wild-'+i:'meadow');closeSheets();banner(i?regions[(i-1)%4]+' · '+i:'Home meadow')};
  btn(box,'Explore '+regions[n%4]+' →',()=>go(n+1));
  if(n>1)btn(box,'← Previous region',()=>go(n-1));
  if(n)btn(box,'Return home',()=>go(0));
  const last=c.depth||0;if(last>n+1)btn(box,'Return to region '+last,()=>go(last));
  btn(box,'Challenge the Ember Warden',()=>{closeSheets();spawnKing(true)},!!king);
  note('Hold MINE while facing an enemy. Craft weapons in Forge.');
  btn(box,'Dynamic shadows · '+(c.shadow?'on':'off'),()=>{c.shadow=!c.shadow;shadows();done()});
  btn(box,'Adaptive soundtrack · '+(c.adaptive===false?'off':'on'),()=>{c.adaptive=c.adaptive===false;done()});
 }
 if(tab==='Forge'){
  title('Field forge');note('Active weapon · '+(c.weapon||'pickaxe')+' · armour '+((c.armor||0)?L.armorTier(c.armor).name+' ('+c.armor+'/3)':'none')+' · arrows '+(S.inv[108]||0));
  if(!c.furnace)trade('Build furnace',{3:8,5:1},()=>c.furnace=true);
  else for(const [ore,out] of [[11,105],[12,106],[4,8]])trade('Smelt '+L.itemName(out),{[ore]:1,10:1},()=>addInv(out,1,true));
  /* fun2: the full weapon line from L.GEAR (Wood → Diamond swords +
     the Longbow) — one source of truth for names, needs and damage. */
  for(const gdef of L.GEAR.filter(g=>g.damage)){
   const name=gdef.id, needs=gdef.needs;
   if(c.gear[name])btn(box,'Equip '+name+' · '+gdef.damage+' dmg'+(c.gdur&&c.gdur[name]!=null?' · ⛏ '+c.gdur[name]+'/'+L.gearDurability(name):''),()=>{c.weapon=name;done()},c.weapon===name);
   else trade(name+' · '+gdef.damage+' dmg',needs,()=>{L.ownGear(S,name);c.weapon=name});
  }
  trade('Arrows ×12',{3:1,101:2},()=>addInv(108,12,true));
  if((c.armor||0)<3){const at=L.armorTier((c.armor||0)+1);trade('Forge '+at.name+' · -'+Math.round(at.reduction*100)+'% damage taken',{105:2+(c.armor||0)*2},()=>c.armor=(c.armor||0)+1);}
  if(!shieldReady())trade('Forge shield · use SNEAK to guard',{7:5,105:2},()=>L.ownGear(S,'Shield'));
  else note('Shield equipped · face an enemy in SNEAK to block frontal hits.');
  btn(box,'Use pickaxe',()=>{c.weapon='';done()});
  if(S.owned.aurora_pick)btn(box,'Aurora pickaxe finish · '+(c.finish?'on':'off'),()=>{c.finish=!c.finish;heldKey='';refreshAvatar();done()});
 }
 if(tab==='Forge')runesUI(c,title,note,btn,box,trade,done);
 if(tab==='Farm'){
  title('Homestead · '+c.flock+' sheep');note('Wheat '+(S.inv[107]||0)+' · wool '+(S.inv[109]||0)+' · '+S.coins+' coins');
  const now=Date.now();
  trade('Plant wheat · 1 minute',{2:1},()=>c.plots.push(now+60000),c.plots.length>=6);
  c.plots.forEach((t,i)=>btn(box,t>now?'Plot '+(i+1)+' · '+Math.ceil((t-now)/1000)+'s':'Harvest wheat ×3',()=>{if(t>Date.now())return;c.plots.splice(i,1);c.harvest++;addInv(107,3,true);done()},t>now));
  btn(box,'Refresh farm',()=>survival(tab));
  trade('Breed sheep',{107:4},()=>c.flock++,c.flock>=12);
  trade('Feed & shear flock',{107:2},()=>addInv(109,c.flock,true));
  title('Mira · caravan trader');
  if(world.outpost&&Math.hypot(player.pos.x-28,player.pos.z-81)<14){
   title('Lantern village market');
   trade('Swap wheat for 6 torches',{107:2},()=>addInv(28,6,true));
   trade('Sell 2 iron bars for 30 coins',{105:2},()=>S.coins+=30);
  }
  trade('Sell wool for 24 coins',{109:3},()=>S.coins+=24);
  trade('Sell gold for 45 coins',{106:1},()=>S.coins+=45);
  btn(box,'Buy coal ×3 · 18 coins',()=>{if(S.coins<18)return;S.coins-=18;addInv(10,3,true);done()},S.coins<18);
 }
 if(tab==='Season'){
  title('Season 1 · Cinder Trail');
  note('Adventure challenges · explore a new region for the Broken Keep and Lantern village.');
  if(!c.keepReward)btn(box,'Defeat 6 night hunters · Dusk cape · '+(c.hunters||0)+'/6',()=>{
   S.owned.dusk_cape=true;c.back='cape';c.keepReward=true;refreshAvatar();done()
  },!(c.hunters>=6));
  note('Earn supplies and unlock the Aurora finish. Season progress is saved on this device.');
  for(const [id,label,v,goal] of [['depth','Explore regions',c.depth,3],['wheat','Harvest crops',c.harvest,4],['boss','Defeat the Warden',c.wins,1],['loot','Open treasure chests',S.stats.chests,5]]){
   btn(box,label+' '+Math.min(v||0,goal)+'/'+goal+(c[id+'Claim']?' ✓':' · 60 coins'),()=>{if(!c[id+'Claim']&&v>=goal){c[id+'Claim']=true;S.coins+=60;done()}},!!c[id+'Claim']||!(v>=goal));
  }
  if(c.depthClaim&&c.wheatClaim&&c.bossClaim&&c.lootClaim)btn(box,'Claim Aurora finish',()=>{S.owned.aurora_pick=true;c.finish=true;heldKey='';done()},!!S.owned.aurora_pick);
  if(S.owned.cinder_pass)trade('Pass mission · 10 wheat for 5 crystals',{107:10},()=>{addInv(20,5,true);c.passDone=true},!!c.passDone);
  else note('Cinder Pass adds a harvest mission and a spectral fox. Available through GM events.');
 }
 if(tab==='Realms'){
  title('Private build realm');
  if(!room){
   note('Up to 4 builders. Share the invite only with friends. Worlds expire after 30 inactive days. Creative blocks stay here.');
   btn(box,'Open my realm',()=>realm('host'),!inTelegram);
   if(S.owned.second_realm)btn(box,'Open second realm',()=>realm('host',undefined,undefined,true),!inTelegram);
   const input=el(box,'input','');input.placeholder='20-character invite';input.maxLength=20;
   btn(box,'Join by invite',()=>realm('join',input.value.trim().toLowerCase()),!inTelegram);
   if(!inTelegram)note('Open inside Telegram to join.');
  }else{
   note('Your plot '+room.slot+' · '+room.size+'/4 · '+queued.length+' unsaved edits. Sync every 4–10 seconds during play.');
   const input=el(box,'input','');input.value=room.code;input.readOnly=true;input.onclick=()=>input.select();
   note('Plots west to east: snow, sand, brick, grass. Build together on stone. Vote once per week. A new vote replaces the old one.');
   room.scores.slice(0,room.size).forEach((v,i)=>btn(box,'Plot '+(i+1)+' · '+v+' votes',()=>realm('vote',room.code,i+1),i+1===room.slot));
   btn(box,'Weekly raid · '+room.hp+'/120 HP · strike every 5s',()=>realm('strike'),!room.hp);
   btn(box,'Sync now',()=>realm('join'));
   if(queued.length)btn(box,'Discard unsynced edits & exit',()=>{if(!busyRoom&&window.confirm('Discard only your pending realm changes?')){queued=[];room=null;loadWorld('meadow');closeSheets()}});
   btn(box,'Leave realm',()=>{if(busyRoom||queued.length)return toast('Sync changes first');room=null;loadWorld('meadow');closeSheets()});
  }
  teamUI({box,note,title,el,btn});
 }
 scrollRestore(body,keepTop);
}
function shadows(){
 if(!renderer.shadowMap)return;
 renderer.shadowMap.enabled=!!camp().shadow;sun.castShadow=!!camp().shadow;
 Object.assign(sun.shadow.camera,{left:-22,right:22,top:22,bottom:-22,far:180});sun.shadow.camera.updateProjectionMatrix();
 sun.shadow.bias=-.0005;matSolid.needsUpdate=true;
}
function clearShot(p){ // perf-fix-v1: scalar, zero allocation
 const ox=player.pos.x, oy=player.pos.y+L.EYE_H, oz=player.pos.z;
 let dx=p.x-ox, dy=p.y+.7-oy, dz=p.z-oz;
 const distance=Math.hypot(dx,dy,dz); dx/=distance; dy/=distance; dz/=distance;
 return distance<=reach()+.5&&!L.raycast(getB,ox,oy,oz,dx,dy,dz,distance-.4);
}
/* fun7p: durability feedback — one toast per break, the equip slot
   has already fallen back inside L.applyWear; heldKey='' forces the
   hand model to rebuild around whatever is held now. */
function toolBrokeToast(name){
 toast('💔 Your ' + name + ' broke!', 2800);
 sfx.denied();
 if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('error');
 heldKey=''; refreshAvatar(); save();
}
function wearStrike(shot){
 const broke = L.applyWear(S, L.strikeWear(S.tool, camp().weapon, shot));
 if (broke) toolBrokeToast(broke);
}
function strikePower(dist){
 const w=camp().weapon;combatUntil=performance.now()+8000;
 if(w==='Longbow'&&S.inv[108]>0){S.inv[108]--;sfx.jump();wearStrike(true);return 3}
 wearStrike(false);
 return L.gearDamage(w);
}
function reach(){return camp().weapon==='Longbow'&&S.inv[108]>0?17:L.REACH} // mech-fix-v1 survival reach 4.5

function getB(x, y, z) {
  if (!L.inBounds(x, y, z)) return 0;
  return world.data[L.idx(x, y, z)];
}
/* fun7u: ONE source for the spawn-pad refusal, shared by setB and
   the mining frame loop. spawn-fix-v1 protected the pad column at
   EVERY height (the check ignored y), so a cave deep under spawn was
   uneditable — and breakBlock paid out for blocks that never went
   away (Mark's 2026-12-31 video: one gold ore under the pad column
   farmed +12 coins/XP forever). The refusal now covers exactly the
   band sealSpawnPad seals (pad.h-2 .. pad.h+4): the pad surface can
   still never become a pit, and everything above/below it is a
   normal editable world again. */
function padRefused(x, y, z) {
  if (!world || !world.spawn || !world.spawn.pad) return false;
  const pd = world.spawn.pad;
  return Math.abs(x - pd.x) <= pd.r && Math.abs(z - pd.z) <= pd.r &&
         Number.isFinite(pd.h) && y >= pd.h - 2 && y <= pd.h + 4;
}
function setB(x, y, z, id, record) {
  if (!L.inBounds(x, y, z)) return false;
  /* spawn-fix-v1: the spawn pad is protected — no mining or placing
     inside it, so the start/respawn point can never become a pit.
     (Direct world.data writes by world-gen/seal code are unaffected.)
     fun7u: setB REPORTS the refusal (false) instead of silently
     dropping the write, so callers can stay atomic — no removal,
     no reward; no placement, no consumption. */
  if (padRefused(x, y, z)) return false;
  world.data[L.idx(x, y, z)] = id;
  try { if (id !== 148 && id !== 151) fun7MetaForget(x, y, z); } catch (e) { /* meta store not up yet */ }
  if (record !== false) {
    /* fun6: the meadow is the shared world now — its edits live in the
       shared cache + the server delta, not in the personal save's
       per-world edit map (which stays for sky/wild/realm worlds). */
    if (S.worldKind !== 'meadow') {
      const w = S.worlds[S.worldKind];
      w.edits[x + ',' + y + ',' + z] = id;
    }
    save();
    if (!mpApplying) mpSendEdit(x, y, z, id);
  }
  rebuildChunkAt(x, z);
  /* stuck-fix-v1: a solid appearing ON the player (NPC/multiplayer edit,
     chest respawn, world regen) must never embed the body — push out
     immediately; the per-frame rescue is the backstop. */
  try {
    if (L.isSolidId(id) && typeof player !== 'undefined' && collides(player.pos) &&
        L.depenetrate(getPlayerPhys, player.pos) < 0)
      L.rescuePosition(getPlayerPhys, player.pos);
  } catch (e) { /* player not initialised yet during world load */ }
  return true;
}
/* tree-fix-v1: physics-only collider overlay. The winter decor
   (holiday tree, parcels, Grinch presents) is meshes, invisible to
   voxel physics — getPhys layers their collider cells over getB.
   Player physics (collides/moveBody/depenetrate/rescue, boss spawn
   check) uses getPhys; rendering and mining keep getB, so nothing
   is ever written into players' builds. */
const physCells = new Map();
const getPhys = L.overlayGet(getB, physCells);
/* void-fix-v1: the PLAYER body uses a border-wrapped getter — outside
   the world's square footprint (at body heights) reads as solid, so
   the swept body stops at the world face like at a wall and can never
   hop/walk off the rim into the void. Mobs/NPCs keep raw getPhys. */
const getPlayerPhys = L.borderGet(getPhys);
function physAdd(cells) {
  const keys = [];
  for (const [x, y, z, id] of cells) {
    const k = x + ',' + y + ',' + z;
    physCells.set(k, id); keys.push(k);
  }
  return keys;
}
function physRemove(keys) { for (const k of keys || []) physCells.delete(k); }
/* tree-fix-v1: seal the ground under the tree footprint in world
   data (dirt, session-only — NOT a recorded edit, never synced).
   Runs on every winter build, i.e. on every load while the event
   is active, so holes dug or blown under the tree in a saved world
   are patched on load and nobody falls into the earth there. */
function sealTreeGround(bx, baseTopY, bz) {
  const cells = L.groundSealCells(getB, bx, bz, 2, baseTopY);
  if (!cells.length) return;
  const chunks = new Set();
  for (const [x, y, z] of cells) {
    if (L.inBounds(x, y, z)) world.data[L.idx(x, y, z)] = 2;
    chunks.add(Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK));
  }
  for (const k of chunks) {
    const [cx, cz] = k.split(',').map(Number);
    rebuildChunk(cx, cz);
  }
}
const FACES = [
  { d: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.8 },
  { d: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], shade: 0.8 },
  { d: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1, top: true },
  { d: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.55, bottom: true },
  { d: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], shade: 0.68 },
  { d: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], shade: 0.68 },
];
/* chunked-mesh-v2: 16x16 columns, frustum-culled per chunk; edits rebuild
   only the touched chunk (+border neighbours), not the whole 112x112 world */
const CHUNK = 16;
const chunkMeshes = new Map();
let lastChunkRebuildMs = 0;
function buildGeometry(water, x0, z0, x1, z1) {
  const pos = [], norm = [], uv = [], col = [], ind = [];
  let vi = 0;
  /* fun7: shaped blocks (slabs, stairs, doors, fences, ladders, beds,
     signs) emit their own cell-local boxes instead of a full cube.
     A face is culled only when another box (own cell or neighbour)
     fully covers it at the same plane — partial overlaps still draw,
     which keeps every visible surface present. Original art only:
     the existing procedural atlas tiles + per-block tints. */
  function emitShape(x, y, z, def) {
    for (const b of def.boxes) {
      for (let fi = 0; fi < 6; fi++) {
        const f = FACES[fi];
        const axis = f.d[0] !== 0 ? 0 : f.d[1] !== 0 ? 1 : 2;
        const plane = f.d[axis] > 0 ? b[axis + 3] : b[axis];
        const others = [0, 1, 2].filter(a => a !== axis);
        const occ = [];
        for (const ob of def.boxes) if (ob !== b) occ.push(ob);
        const nid = getB(x + f.d[0], y + f.d[1], z + f.d[2]);
        const nd = nid ? L.BLOCKS[nid] : null;
        if (nd) {
          const nboxes = nd.boxes || ((nd.passable || nd.liquid) ? [] : [[0, 0, 0, 1, 1, 1]]);
          for (const nb of nboxes) {
            const t = nb.slice(0, 6);
            for (let a = 0; a < 3; a++) { t[a] = nb[a] + f.d[a]; t[a + 3] = nb[a + 3] + f.d[a]; }
            occ.push(t);
          }
        }
        let covered = false;
        for (const ob of occ) {
          if (ob[axis] <= plane + 1e-4 && ob[axis + 3] >= plane - 1e-4 &&
              others.every(a => ob[a] <= b[a] + 1e-4 && ob[a + 3] >= b[a + 3] - 1e-4)) { covered = true; break; }
        }
        if (covered) continue;
        const tileI = b.length > 6 ? b[6] : (f.top && def.top !== undefined ? def.top : f.bottom && def.bottom !== undefined ? def.bottom : def.tile);
        const tu = (tileI % ATLAS_COLS) / ATLAS_COLS, tv = 1 - (Math.floor(tileI / ATLAS_COLS) + 1) / 4;
        const ts = 1 / ATLAS_COLS, th = 1 / 4, pad = 0.002;
        const uvs = [[tu + pad, tv + pad], [tu + pad, tv + th - pad], [tu + ts - pad, tv + th - pad], [tu + ts - pad, tv + pad]];
        let shade = f.shade;
        if (def.glow) shade = 1.35;
        if (def.rainbow) shade = 1.15;
        for (let k = 0; k < 4; k++) {
          const c = f.c[k];
          pos.push(x + (c[0] ? b[3] : b[0]), y + (c[1] ? b[4] : b[1]), z + (c[2] ? b[5] : b[2]));
          norm.push(f.d[0], f.d[1], f.d[2]);
          uv.push(uvs[k][0], uvs[k][1]);
          if (def.tint) col.push(...def.tint.map(v => v * shade)); else col.push(shade, shade, shade);
        }
        ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
        vi += 4;
      }
    }
  }
  for (let y = 0; y < L.H; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
    const id = world.data[L.idx(x, y, z)];
    if (!id) continue;
    const def = L.BLOCKS[id];
    const isWater = id === 17;
    if (water !== isWater) continue;
    if (!water && def.boxes) { emitShape(x, y, z, def); continue; }
    for (const f of FACES) {
      const n = getB(x + f.d[0], y + f.d[1], z + f.d[2]);
      const nDef = n ? L.BLOCKS[n] : null;
      let visible = !n || (nDef.transparent && n !== id) || (isWater && n !== 17 && !nDef.liquid && false);
      if (!visible && !isWater && nDef && !nDef.transparent) {
        /* fun7f: a SHAPED neighbour (slab, stairs, flower, torch,
           ladder, door, sign…) only hides the part of this face its
           boxes actually cover at the shared plane. The old
           any-neighbour rule deleted the WHOLE face, leaving a
           see-through 1×1 patch in the floor/wall around every thin
           placed shape — with the flower becoming a real plant, the
           ground under it would have vanished entirely. */
        const nboxes = nDef.boxes || ((nDef.passable || nDef.liquid) ? [] : [[0, 0, 0, 1, 1, 1]]);
        const axis = f.d[0] !== 0 ? 0 : f.d[1] !== 0 ? 1 : 2;
        const plane = f.d[axis] > 0 ? 1 : 0;
        const covered = nboxes.some(nb =>
          nb[axis] + f.d[axis] <= plane + 1e-4 && nb[axis + 3] + f.d[axis] >= plane - 1e-4 &&
          [0, 1, 2].every(a => a === axis || (nb[a] <= 1e-4 && nb[a + 3] >= 1 - 1e-4)));
        visible = !covered;
      }
      if (isWater && f.d[1] !== 1 && n === 17) continue;
      if (!visible && !(isWater && !n)) continue;
      if (!isWater && nDef && nDef.liquid) { /* face against water: draw */ }
      else if (!visible) continue;
      const tileI = f.top && def.top !== undefined ? def.top : f.bottom && def.bottom !== undefined ? def.bottom : def.tile;
      const tu = (tileI % ATLAS_COLS) / ATLAS_COLS, tv = 1 - (Math.floor(tileI / ATLAS_COLS) + 1) / 4;
      const ts = 1 / ATLAS_COLS, th = 1 / 4, pad = 0.002;
      const uvs = [[tu + pad, tv + pad], [tu + pad, tv + th - pad], [tu + ts - pad, tv + th - pad], [tu + ts - pad, tv + pad]];
      let shade = f.shade;
      if (def.glow) shade = 1.35;
      if (def.rainbow) shade = 1.15;
      for (let k = 0; k < 4; k++) {
        const c = f.c[k];
        pos.push(x + c[0], y + c[1] - (isWater && c[1] === 1 ? 0.12 : 0), z + c[2]);
        norm.push(f.d[0], f.d[1], f.d[2]);
        uv.push(uvs[k][0], uvs[k][1]);
        if(def.tint)col.push(...def.tint.map(v=>v*shade));else col.push(shade, shade, shade);
      }
      ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
      vi += 4;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(ind);
  return geo;
}
matSolid.vertexColors = true; matWater.vertexColors = true;
function rebuildChunk(cx, cz) {
  const key = cx + ',' + cz;
  const old = chunkMeshes.get(key);
  if (old) {
    scene.remove(old.solid); old.solid.geometry.dispose();
    scene.remove(old.water); old.water.geometry.dispose();
  }
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  const x1 = Math.min(L.W, x0 + CHUNK), z1 = Math.min(L.D, z0 + CHUNK);
  const solid = new THREE.Mesh(buildGeometry(false, x0, z0, x1, z1), matSolid);
  const water = new THREE.Mesh(buildGeometry(true, x0, z0, x1, z1), matWater);
  solid.castShadow=true;solid.receiveShadow=true;solid.matrixAutoUpdate = false; water.matrixAutoUpdate = false;
  scene.add(solid); scene.add(water);
  chunkMeshes.set(key, { solid, water });
}
function rebuildMesh() {
  const t0 = performance.now();
  for (let cz = 0; cz < Math.ceil(L.D / CHUNK); cz++)
    for (let cx = 0; cx < Math.ceil(L.W / CHUNK); cx++) rebuildChunk(cx, cz);
  lastChunkRebuildMs = performance.now() - t0;
}
function rebuildChunkAt(x, z) {
  const t0 = performance.now();
  const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
  rebuildChunk(cx, cz);
  if (x % CHUNK === 0 && cx > 0) rebuildChunk(cx - 1, cz);
  if (x % CHUNK === CHUNK - 1 && cx < Math.ceil(L.W / CHUNK) - 1) rebuildChunk(cx + 1, cz);
  if (z % CHUNK === 0 && cz > 0) rebuildChunk(cx, cz - 1);
  if (z % CHUNK === CHUNK - 1 && cz < Math.ceil(L.D / CHUNK) - 1) rebuildChunk(cx, cz + 1);
  lastChunkRebuildMs = performance.now() - t0;
}
function loadWorld(kind) {
  if(room&&kind!=='realm'){toast('Leave your realm in Craft first');return}
  if(!room)showBuilders(null);
  if(weather!=='clear')setWeather('clear');
  if(raidModel){scene.remove(raidModel);raidModel=null;}
  S.worldKind = kind;
  const n=kind.startsWith('wild-')?Number(kind.slice(5)):0;
  if(n){camp().depth=Math.max(camp().depth,n);S.worlds[kind]??={seed:(20261220+Math.imul(n,7919))>>>0,edits:{},outpost:true}}
  if (!S.worlds[kind]) S.worlds[kind] = { seed: kind === 'sky' ? 777 : 20261220, edits: {} };
  const w = S.worlds[kind];
  world = L.generateWorld(w.seed, kind);
  if(n)regionTerrain(world,n);
  if(n&&w.outpost){settlements(world);world.outpost=true;}
  castUntil=0;lightScan=0;caveLight.intensity=lavaLight.intensity=0;
  if(kind==='realm')makeRealm(world);
  else if (kind !== 'meadow') L.applyEdits(world.data, w.edits);
  shadows();renderHotbar();
  /* fun6: the meadow IS the shared world — personal per-world edits
     no longer apply here; the shared delta (local cache + server)
     is the only edit layer, so everyone's builds stand for everyone. */
  if (kind === 'meadow') L.applySharedDelta(world.data, mpSharedEdits);
  /* spawn-fix-v1: saved/shared edits may have mined a pit at spawn in a
     previous session — always reseal the pad AFTER edits, then take
     spawn.y from the surface measured in the final block data. */
  if (kind !== 'realm') {
    L.sealSpawnPad(world.data, world.spawn);
    const sy = L.surfaceY(world.data, Math.floor(world.spawn.x), Math.floor(world.spawn.z));
    if (sy >= 0) world.spawn.y = sy + 1;
  }
  rebuildMesh();
  fun7MetaLoadForWorld();
  player.pos.set(world.spawn.x, world.spawn.y, world.spawn.z);
  lastSafePos = { x: world.spawn.x, y: world.spawn.y, z: world.spawn.z }; // void-fix-v1
  if (world.village) { // start facing the village / open view, not a wall
    player.yaw = Math.atan2(-(world.village.x - world.spawn.x), -(world.village.z - world.spawn.z));
    player.pitch = -0.12;
  }
  player.vel.set(0, 0, 0);
  mpPill();spawnMobs();showBed();controls();rebuildWinter();refreshHUD();
  spawnNPCs();
  if (king) { scene.remove(king.g); king = null; }
  if (golem) { scene.remove(golem.g); golem = null; hideBossBar(); }
  for (const mn of golemMinions) scene.remove(mn.g); golemMinions = [];
  if (fallStar) { scene.remove(fallStar.g); fallStar = null; }
  caveHintShown = false;
  save();
  if (kind === 'meadow') {
    if (!S.fun6SharedNote) {
      S.fun6SharedNote = true; save();
      setTimeout(() => banner('🌍 One shared world now — everything anyone builds here stays until someone breaks it. Builds from the old private worlds did not carry over.'), 900);
    }
    mpWorldSync();
    duelReconcile();
    tradeReconcile();
  }
  setTimeout(respawnChests, 600);
}

// ---- player ---------------------------------------------------------------
const player = {
  pos: new THREE.Vector3(56, 24, 56), vel: new THREE.Vector3(),
  yaw: 0.6, pitch: -0.25, onGround: false, fly: false,
};
/* void-fix-v1: last position where the body stood on solid ground,
   refreshed every grounded frame (and at world load). The void guard
   returns the player here — or to the spawn pad when this spot is no
   longer free — the instant the feet pass below y=0. */
let lastSafePos = null;
function solidAt(x, y, z) {
  const id = getB(Math.floor(x), Math.floor(y), Math.floor(z));
  return id && id !== 17 && !(L.BLOCKS[id] && L.BLOCKS[id].passable);
}
function collides(p) {  // collision-fix-v2: box covers the visible model
  return L.aabbCollides(getPlayerPhys, p);
}
function moveAxis(axis, amt) {
  /* collision-fix-v2: analytic swept AABB vs voxel grid (logic.js) —
     exact contact with a 1mm skin, no tunneling at walk/sprint/fly/fall
     speed, axis-separated so walls slide and corners never clip. */
  if (!amt) return true;
  const res = L.sweepAxis(getPlayerPhys, player.pos, axis, amt);
  if (res.hit && axis === 'y') { if (amt < 0) player.onGround = true; player.vel.y = 0; }
  return !res.hit;
}
function inWater() {   // water-fix-v1: feet or waist in water counts
  const x = Math.floor(player.pos.x), z = Math.floor(player.pos.z);
  return getB(x, Math.floor(player.pos.y + 0.2), z) === 17 ||
         getB(x, Math.floor(player.pos.y + 1.0), z) === 17;
}
function headInWater() {
  return getB(Math.floor(player.pos.x), Math.floor(player.pos.y + 1.55), Math.floor(player.pos.z)) === 17;
}
let airLeft = 20, airToastShown = false;   // friendly air: no drowning death

// ---- character (third-person toggle / pet / mobs) -------------------------
const SKINS = {
  holly:{shirt:0xc41c3f,pants:0x183f38,skin:0xdfa678,hat:0xc41c3f,trim:0xffe6a3,rarity:'common',name:'Holly Courier'},
  solstice:{shirt:0x287a95,pants:0x182849,skin:0xbd8053,hat:0xffae33,trim:0xaffbff},
  comet:{shirt:0x193568,pants:0x13182f,skin:0xe9b38a,hat:0x24f7ff},
  default: { shirt: 0x2196f3, pants: 0x37474f, skin: 0xf2c79b, hat: null },
  knight: { shirt: 0xb0bec5, pants: 0x78909c, skin: 0xf2c79b, hat: 0x90a4ae },
  ninja: { shirt: 0x212121, pants: 0x212121, skin: 0xf2c79b, hat: 0xd32f2f },
  royal: { shirt: 0x7b1fa2, pants: 0x4a148c, skin: 0xf2c79b, hat: 0xffd740 },
  miner: { shirt: 0x00838f, pants: 0x4e342e, skin: 0xe8b088, hat: 0xff9800 },
  farmer: { shirt: 0x689f38, pants: 0x33691e, skin: 0xf2c79b, hat: 0xffe082 },
  explorer: { shirt: 0xbcaaa4, pants: 0x5d4037, skin: 0xc68642, hat: 0x795548 },
  builder: { shirt: 0xfb8c00, pants: 0x263238, skin: 0xf2c79b, hat: 0xffd740 },
};
for(const o of L.OUTFITS) SKINS[o.id]=o;
function box(w, h, d, color, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color }));
  m.position.set(x, y, z); return m;
}
/* tiered pickaxe model: distinct material per tier, curved head + tips.
   Local space: grip at origin, handle up +Y, head at top. */
const PICKAXE_MAT = {
  wood:    { head: 0x9b5b29, hi: 0xe9aa56, emissive: 0x000000, collar: 0xb47c41, grip: 0x5d321a, inset: 0x673c1e, hex:'#d49b50' },
  stone:   { head: 0x686b78, hi: 0xbec5ce, emissive: 0x000000, collar: 0x777e89, grip: 0x51545b, inset: 0x454954, hex:'#b0bacb' },
  iron:    { head: 0xc3d0db, hi: 0xffffff, emissive: 0x111921, collar: 0x75889a, grip: 0x6a8292, inset: 0x506675, hex:'#e1edf9' },
  gold:    { head: 0xf6b900, hi: 0xffef8c, emissive: 0x442700, collar: 0xffca38, grip: 0x9d580e, inset: 0xffe6a5, hex:'#ffcf4d' },
  diamond: { head: 0x12d8db, hi: 0xb5ffff, emissive: 0x005765, collar: 0x41ffff, grip: 0x157c84, inset: 0x2bf7ff, hex:'#52f8e9' },
};
/* fun7l: PIXEL held models. L.pixelModel (logic.js) is the one
   source: our own 16x16 pixel drawings, merged into boxes. This
   builder turns them into a THREE group ONCE per build (materials
   and geometries cached on the function; per frame only transforms
   move). The group origin is the model's grip point (or its centre
   with {center:true}); +y is up the drawing, depth is the drawing's
   thin extrusion. No cylinders, no tapered smooth parts — every edge
   is a stepped pixel edge, the read Mark asked for. */
/* fun7m: the pixel sprite renders ~1.22 world units tall (was 1.06
   in fun7l) — with the bigger FP/TP scales the held item fills the
   lower-right of the view, reference-style. heldFormMesh divides by
   the same constant for the stick's fit scaling. */
const PIXEL_WORLD_H = 1.22;
function pixelMesh(kind, tier, opts) {
  const PX = 1.22 / 16; // world units per pixel (= PIXEL_WORLD_H / 16; kept a literal so this builder stays self-contained when tests extract it)
  const EMISSIVE = { 'Crystal sword': 0x0d4a46, 'Diamond sword': 0x0a2e33,
                     'Gold sword': 0x1a1206, 'Iron sword': 0x11161a,
                     diamond: 0x005765, gold: 0x442700, iron: 0x111921, aurora: 0x2a0a4a };
  pixelMesh._mats = pixelMesh._mats || new Map();
  pixelMesh._geos = pixelMesh._geos || new Map();
  const mat = (color, em) => {
    const k = color + '|' + em;
    if (!pixelMesh._mats.has(k)) pixelMesh._mats.set(k, new THREE.MeshLambertMaterial({ color, emissive: em }));
    return pixelMesh._mats.get(k);
  };
  const geo = (w, h, d) => {
    const k = w.toFixed(4) + 'x' + h.toFixed(4) + 'x' + d.toFixed(4);
    if (!pixelMesh._geos.has(k)) pixelMesh._geos.set(k, new THREE.BoxGeometry(w, h, d));
    return pixelMesh._geos.get(k);
  };
  const m = L.pixelModel(kind, tier, opts && opts.exclude);
  if (!m) return null;
  const g = new THREE.Group();
  const center = !!(opts && opts.center);
  const ox = center ? m.w / 2 : m.grip[0], oy = center ? m.h / 2 : m.grip[1];
  const em = EMISSIVE[tier] || 0;
  for (const b of m.boxes) {
    const mesh = new THREE.Mesh(geo((b[2] - b[0]) * PX, (b[3] - b[1]) * PX, m.depth * PX), mat(b[4], em));
    mesh.position.set(((b[0] + b[2]) / 2 - ox) * PX, ((b[1] + b[3]) / 2 - oy) * PX, 0);
    g.add(mesh);
  }
  g.userData.pixel = kind;
  return g;
}
function makePickaxe(tier) {
  const aurora = S.camp?.finish && S.owned?.aurora_pick;
  const g = pixelMesh('pickaxe', aurora ? 'aurora' : tier) || pixelMesh('pickaxe', 'wood') || new THREE.Group();
  g.userData.tier = tier;
  return g;
}
/* sword-visual-v2 (Mark 2026-12-22: FP sword "nagyon gagyi" — it was
   one flat slab). Proper voxel sword: tapered blade with fuller and
   bright edges, pointed tip, crossguard with gem, wrapped grip,
   pommel. Tier shading: stone matte, iron bright, crystal glowing.
   Grip centre at origin, blade up +y (same convention as pickaxe). */
const SWORD_MAT = {
  'Wood sword':    { blade: 0xb08954, edge: 0xd9b77c, fuller: 0x8a6a3e, guard: 0x6d4c2f, grip: 0x54381e, gem: 0xa8874f, emissive: 0x000000 },
  'Stone sword':   { blade: 0x9a9a96, edge: 0xc9c9c2, fuller: 0x6f6f6a, guard: 0x7a5a33, grip: 0x5d4023, gem: 0x8a8a84, emissive: 0x000000 },
  'Iron sword':    { blade: 0xd7e3ea, edge: 0xffffff, fuller: 0x9fb4c0, guard: 0xc9a24d, grip: 0x4a3421, gem: 0x3f7fbf, emissive: 0x11161a },
  'Crystal sword': { blade: 0x4fe8dc, edge: 0xc8fff6, fuller: 0x1fa8a0, guard: 0x8a5adf, grip: 0x3a2a5d, gem: 0xff5fd2, emissive: 0x0d4a46 },
  'Gold sword':    { blade: 0xffd54f, edge: 0xfff3b0, fuller: 0xd9a821, guard: 0x8a6d1f, grip: 0x4a3421, gem: 0xff7043, emissive: 0x1a1206 },
  'Diamond sword': { blade: 0x7df9ff, edge: 0xe6ffff, fuller: 0x37c8d9, guard: 0x546e7a, grip: 0x37474f, gem: 0xffffff, emissive: 0x0a2e33 },
};
function makeSword(name) {
  // fun7l: the sword is the pixel model now (L.pixelModel 'sword') —
  // a chunky stepped blade, not the old smooth tapered sections.
  // SWORD_MAT above stays as the tier palette record for HUD/tests.
  return pixelMesh('sword', name) || pixelMesh('sword', 'Stone sword') || new THREE.Group();
}
function makeCharacter(skinId, toolTier, appearance='default') {
  const base = Object.hasOwn(SKINS,skinId)?SKINS[skinId]:SKINS.default;
  const s = {...base,skin:L.APPEARANCES[L.cleanAppearance(appearance)]||base.skin};
  const g = new THREE.Group();
  const legL = box(0.20, 0.7, 0.22, s.pants, 0.13, 0.35, 0); // anatomical left (+x, faces +z)
  const legR = box(0.20, 0.7, 0.22, s.pants, -0.13, 0.35, 0);
  legL.geometry.translate(0, -0.35, 0); legL.position.y = 0.7;
  legR.geometry.translate(0, -0.35, 0); legR.position.y = 0.7;
  const torso = box(0.46, 0.65, 0.28, s.shirt, 0, 1.02, 0); // mech-fix-v1: narrower than shoulders so straight arms read from behind, inside 0.6 box
  const armL = box(0.12, 0.62, 0.18, s.shirt, 0.24, 1.32, 0); // model faces +z, anatomical LEFT = +x
  const armR = box(0.12, 0.62, 0.18, s.shirt, -0.24, 1.32, 0); // mech-fix-v1: ONE straight arm box, anatomical RIGHT = -x
  armL.geometry.translate(0, -0.28, 0); armR.geometry.translate(0, -0.28, 0); // shoulder pivot, hangs straight down
  const head = box(0.44, 0.44, 0.44, s.skin, 0, 1.56, 0);
  const eyeL = box(0.07, 0.09, 0.02, 0x212121, -0.11, 1.62, 0.24);
  const eyeR = box(0.07, 0.09, 0.02, 0x212121, 0.11, 1.62, 0.24);
  g.add(legL, legR, torso, armL, armR, head, eyeL, eyeR);
  if(skinId==='holly'){
   g.add(box(.56,.08,.56,0xfff8ea,0,1.80,0),box(.37,.12,.37,0xea254a,.04,1.86,0),
    box(.14,.14,.14,0xffffff,.25,1.85,0), // collision-fix-v2: top <= 1.92 < h 1.95box(.59,.12,.37,0x0c785b,0,1.31,0),
    box(.14,.37,.075,0x149a72,.14,1.13,-.19),box(.58,.095,.33,0x2d1f24,0,.91,0),
    box(.13,.105,.04,0xffcb45,0,.91,.18));
  }
  if (s.hat) g.add(box(0.48, 0.12, 0.48, s.hat, 0, 1.80, 0)); // top 1.86, hero scale .96 -> 1.79 < h 1.80
  if(s.trim) {
    g.add(box(0.53,0.07,0.33,s.trim,0,0.76,0));
    g.add(box(0.15,0.15,0.025,s.trim,0,1.14,0.165));
    if(s.rarity==='epic'||s.rarity==='legendary') {
      g.add(box(0.56,0.11,0.31,s.trim,0,1.33,0));
      g.add(box(0.43,0.56,0.055,s.trim,0,1.04,-0.18));
    }
    if(s.rarity==='legendary')for(const x of [-0.18,0,0.18])g.add(box(0.08,0.12,0.1,s.trim,x,1.86,0.18)); // top 1.92
  }
  // grip-fix-v1: visible skin fists at both arm ends (arm spans local
  // y -0.59..0.03, fist centre GRIP_Y=-0.52, extent x 0.30 = box r).
  armL.add(box(0.12, 0.17, 0.19, s.skin, 0, L.GRIP_Y, 0.02));
  armR.add(box(0.12, 0.17, 0.19, s.skin, 0, L.GRIP_Y, 0.02)); // fist = grip origin, at hip height
  let grip = null;
  if (toolTier && toolTier !== 'hand') {
    const pick = makePickaxe(toolTier);
    pick.scale.setScalar(L.PICK_SCALE_TP); // mech-fix-v1 handheld scale; fun7n: L.PICK_SCALE_TP .85 -> .66 (TP only, FP untouched)
    // fun7l: the pixel model's origin IS its grip point (the fist
    // wraps the handle there), so no extra offset — the old smooth
    // model needed -0.22 to pull its base-origin handle into the fist.
    grip = new THREE.Group();
    grip.position.set(0, L.GRIP_Y, 0.02);
    grip.add(pick); // rigid in fist: poseTool sets fixed handheld rotation
    armR.add(grip);
  }
  g.userData = { legL, legR, armL, armR, head, grip };
  poseTool(g.userData, 0, 0);
  return g;
}
function poseTool(u, walk, chop, phase, amp) {
  // mech-fix-v1: straight arm, shoulder-only swing, tool rigid in fist,
  // no elbow bend, no torso twist. amp = wall-clearance damping (TP).
  const a = L.poseAngles(walk, chop, phase, amp);
  u.armR.rotation.x = a.armX;
  if (u.grip) u.grip.rotation.set(a.gripX, 0, a.gripZ); // fixed handheld transform
  u.twist = 0;
}
let hero = heroModel();
let heroTool = S.tool;
let thirdPerson = false;
try { thirdPerson = localStorage.getItem('blockcraft_camera') === 'third'; } catch {}
hero.visible = thirdPerson; scene.add(hero);
/* mode-fix-v1 (Mark 2026-12-22): MINE = pickaxe + crack/outline, no
   ghost. PLACE = green/red ghost + held block, no pickaxe/crack.
   Persisted; buttons + hotbar switch it, HUD shows the active one. */
let actionMode = 'mine';
try { actionMode = L.cleanMode(localStorage.getItem('blockcraft_mode')); } catch {}
function setActionMode(m) {
  const next = L.cleanMode(m);
  if (next === actionMode && setActionMode._init) return;
  actionMode = next; setActionMode._init = true;
  try { localStorage.setItem('blockcraft_mode', actionMode); } catch {}
  const vis = L.modeVisibility(actionMode);
  if (!vis.ghost && typeof placeGhost !== 'undefined') placeGhost.visible = false;
  if (!vis.crack && typeof crackMesh !== 'undefined') { crackMesh.visible = false; breakProgress = 0; breaking = null; }
  if (!vis.outline && typeof highlight !== 'undefined') highlight.visible = false;
  if (typeof heldKey !== 'undefined') heldKey = '';
  const bm = document.getElementById('btn-break'), bp = document.getElementById('btn-place');
  if (bm) bm.classList.toggle('on', actionMode === 'mine');
  if (bp) bp.classList.toggle('on', actionMode === 'place');
  syncHeroHeld();
}
/* third-person hand: pickaxe grip vs held selected block cube */
let heroHeldKey = '';
function syncHeroHeld() {
  if (!hero || !hero.userData) return;
  const vis = L.modeVisibility(actionMode);
  if (hero.userData.grip) hero.userData.grip.visible = vis.pickaxe;
  const selId = (typeof HOTBAR !== 'undefined') ? HOTBAR[selSlot] : 0;
  const key = actionMode + ':' + selId;
  if (key === heroHeldKey && (!vis.heldBlock || hero.userData.heldBlock)) { if (hero.userData.heldBlock) hero.userData.heldBlock.visible = vis.heldBlock; return; }
  heroHeldKey = key;
  if (hero.userData.heldBlock) { hero.userData.armR.remove(hero.userData.heldBlock); hero.userData.heldBlock = null; }
  if (vis.heldBlock && selId && L.itemForm(selId)) {
    // fun7c-E: third-person hand shows the same true-to-scale form
    // fun7k: hand detail layer + the category's in-fist rotation
    const held = heldFormMesh(selId, 0.38);
    const pose = L.heldPose(selId);
    held.position.set(0, L.GRIP_Y + 0.05, 0.16);
    held.rotation.set(...(pose ? pose.tpRot : [0.3, 0.5, 0]));
    hero.userData.armR.add(held); hero.userData.heldBlock = held;
  }
}

// ---- mobs ------------------------------------------------------------------
let mobs = [];
function makeSheep() {
  const g = new THREE.Group();
  g.add(box(0.9, 0.6, 0.55, 0xf5f5f5, 0, 0.65, 0));
  g.add(box(0.4, 0.4, 0.4, 0x8d6e63, 0.6, 0.8, 0));
  const legs = []; // mobmove-v1: tagged for the speed-synced leg swing
  [[-0.3, -0.18], [0.3, -0.18], [-0.3, 0.18], [0.3, 0.18]].forEach(p => {
    const leg = box(0.14, 0.4, 0.14, 0x6d4c41, p[0], 0.2, p[1]);
    legs.push(leg); g.add(leg);
  });
  g.userData.legs = legs;
  return g;
}
function makePig() {
  const g = new THREE.Group();
  g.add(box(0.9, 0.55, 0.55, 0xf48fb1, 0, 0.6, 0));
  g.add(box(0.42, 0.42, 0.42, 0xf48fb1, 0.62, 0.72, 0));
  g.add(box(0.16, 0.14, 0.24, 0xec407a, 0.88, 0.68, 0));
  const legs = []; // mobmove-v1
  [[-0.3, -0.18], [0.3, -0.18], [-0.3, 0.18], [0.3, 0.18]].forEach(p => {
    const leg = box(0.14, 0.38, 0.14, 0xe5738f, p[0], 0.19, p[1]);
    legs.push(leg); g.add(leg);
  });
  g.userData.legs = legs;
  return g;
}
function makeSlime() {
  const g = new THREE.Group();
  const b = box(0.7, 0.55, 0.7, 0x69f0ae, 0, 0.3, 0);
  b.material.transparent = true; b.material.opacity = 0.85;
  g.add(b);
  g.add(box(0.09, 0.12, 0.02, 0x1b5e20, -0.14, 0.38, 0.36));
  g.add(box(0.09, 0.12, 0.02, 0x1b5e20, 0.14, 0.38, 0.36));
  return g;
}
/* fun2: Dusk Runner — low, long quadruped, crimson eyes, head at +z
   like every enemy model. Original box art, no borrowed assets. */
function makeRunner() {
  const g = new THREE.Group();
  g.add(box(0.55, 0.42, 1.05, 0x6d213c, 0, 0.52, 0));
  g.add(box(0.4, 0.36, 0.4, 0x8e2f4a, 0, 0.62, 0.68));
  g.add(box(0.07, 0.09, 0.02, 0xff5252, -0.11, 0.68, 0.89));
  g.add(box(0.07, 0.09, 0.02, 0xff5252, 0.11, 0.68, 0.89));
  g.add(box(0.1, 0.34, 0.1, 0xb03a55, 0, 0.92, 0.55));
  g.add(box(0.09, 0.5, 0.09, 0x8e2f4a, 0, 0.6, -0.62));
  const legs = [];
  [[-0.18, 0.38], [0.18, 0.38], [-0.18, -0.38], [0.18, -0.38]].forEach(p => {
    const leg = box(0.11, 0.42, 0.11, 0x4a1428, p[0], 0.21, p[1]);
    legs.push(leg); g.add(leg);
  });
  g.userData.legs = legs;
  return g;
}
/* fun2: Stone Brute — massive grey humanoid, amber eyes, a crystal
   shard grown out of one shoulder. Head top ~2.37 (body box h 2.2). */
function makeBrute() {
  const g = new THREE.Group();
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = box(0.34, 0.8, 0.36, 0x616161, s * 0.24, 0.4, 0);
    legs.push(leg); g.add(leg);
  }
  g.add(box(1.15, 1.0, 0.62, 0x757575, 0, 1.3, 0));
  g.add(box(1.3, 0.3, 0.7, 0x616161, 0, 1.85, 0));
  for (const s of [-1, 1]) g.add(box(0.3, 0.95, 0.32, 0x6d6d6d, s * 0.78, 1.32, 0));
  g.add(box(0.52, 0.5, 0.52, 0x8d8d8d, 0, 2.12, 0));
  g.add(box(0.09, 0.1, 0.02, 0xffb300, -0.13, 2.16, 0.27));
  g.add(box(0.09, 0.1, 0.02, 0xffb300, 0.13, 2.16, 0.27));
  const shard = box(0.3, 0.62, 0.3, 0x4fe8dc, 0.52, 2.2, -0.08); shard.rotation.z = -0.35; g.add(shard);
  g.userData.legs = legs;
  return g;
}
function groundY(x, z) {  // terrain surface, ignoring leaves/logs (NPCs don't climb trees)
  for (let y = L.H - 1; y >= 0; y--) {
    const id = getB(Math.floor(x), y, Math.floor(z));
    if (id && id !== 17 && id !== 6 && id !== 5) return y + 1;
  }
  return 12;
}
function surfaceY(x, z) {
  for (let y = L.H - 1; y >= 0; y--) {
    const id = getB(Math.floor(x), y, Math.floor(z));
    if (id && id !== 17) return y + 1;
  }
  return 12;
}
function spawnMobs() {
  mobs.forEach(m => scene.remove(m.g)); mobs = [];
  if(room)return;
  const rng = L.mulberry32(world.seed + 99);
  for (let i = 0; i < 14; i++) {
    const kind = i===0&&!camp().wolf?'wolf':i % 2 ? 'pig' : 'sheep';
    const g = kind === 'pig' ? makePig() : makeSheep();
    if(kind==='wolf'){
     g.children[1].position.x=.5;
     for(const z of [-.12,.12])g.add(box(.14,.21,.08,0x596171,.47,1.08,z));
     canine(g,false);g.add(nameTag('Wild wolf'));
    }
    const x = 6 + rng() * (L.W - 12), z = 6 + rng() * (L.D - 12);
    g.position.set(x, surfaceY(x, z), z);
    if(kind==='wolf'){const wx=world.spawn.x+4,wz=world.spawn.z;g.position.set(wx,surfaceY(wx,wz),wz)}
    scene.add(g);
    const dir0 = rng() * Math.PI * 2; // mobmove-v1: physics body from spawn on
    mobs.push({ g, kind, dir: dir0, t: rng() * 4, hop: 0, faceOff: -Math.PI / 2, steer: 0, steerT: 0,
      body: L.makeMobBody(g.position.x, g.position.y, g.position.z, { r: 0.34, h: 0.8, heading: dir0 }) });
  }
  /* fun2: 7 night hunters — the classic five plus the Dusk Runner
     (fast, fragile) and the Stone Brute (slow tank). Stats come from
     L.HOSTILES; hp scales with the night menace at spawn time and is
     re-rolled on every respawn, so deep night bites harder. */
  const spawnMenace = L.nightMenace(dayT);
  for (let i = 0; i < 7; i++) {
    const species=['Slime','Zombie','Spider','Slime','Skeleton','Runner','Brute'][i];
    const g = species==='Slime'?makeSlime():species==='Runner'?makeRunner():species==='Brute'?makeBrute():enemy(species);
    g.userData.species=species;
    if(i===0||i===3){g.userData.thorn=true;g.add(box(.68,.24,.68,0x542a79,0,.7,0));for(const x of [-.23,.23])g.add(box(.12,.32,.12,0xff7171,x,.95,0));}
    /* fun5: hunters never spawn on top of the player — sample until
       the spot is at least SPAWN_MIN_DIST from the spawn pad. */
    let x = 8 + rng() * (L.W - 16), z = 8 + rng() * (L.D - 16);
    for (let tries = 0; tries < 10 &&
         Math.hypot(x - world.spawn.x, z - world.spawn.z) < L.SPAWN_MIN_DIST; tries++) {
      x = 8 + rng() * (L.W - 16); z = 8 + rng() * (L.D - 16);
    }
    g.position.set(x, surfaceY(x, z), z);
    g.visible = false; scene.add(g);
    const hp=L.hostileHp(species, spawnMenace);
    const dims = species==='Slime' ? { r: 0.36, h: 0.6 } : species==='Spider' ? { r: 0.45, h: 0.7 } : species==='Runner' ? { r: 0.34, h: 0.85 } : species==='Brute' ? { r: 0.55, h: 2.2 } : { r: 0.34, h: 1.8 }; // mobmove-v1
    mobs.push({ g, kind: 'slime', dir: 0, t: rng() * 2, hop: 0, hp, maxHp:hp, hitCd: 0, flashT: 0, respawnT: 0, faceOff: 0, steer: 0, steerT: 0, aggro: false, walk: false,
      body: L.makeMobBody(g.position.x, g.position.y, g.position.z, dims) }); // combat-fix-v1 + mobmove-v1
  }
}
/* mobmove-v1 (Mark 2026-12-23 video): mobs used to be positioned by
   hand — x/z written toward the target, y snapped to surfaceY (the
   column TOP), so they teleported onto treetops/roofs, turned in one
   frame and stacked into each other. Now every mob is driven through
   L.mobStep (the player's swept physics): ground-bound, gravity,
   max 1-block step with a hop bob, turn/accel limits, obstacle
   steering (a held side-offset while blocked, so it slides along the
   wall and rounds the end) and separation from other mobs. The mesh
   is a pure render of the body: position + heading + speed-synced
   leg swing. */
function driveMob(m, baseDir, wantSpeed, maxSpeed, dt, opts) {
  opts = opts || {};
  const b = m.body;
  let dir = baseDir;
  if (dir !== null && dir !== undefined && !opts.noSep) {
    const others = [];
    for (const o of mobs) if (o !== m && o.body && o.g.visible) others.push(o.body.pos);
    if (grinch && grinch.body) others.push(grinch.body.pos);
    const f = L.separationForce(b.pos.x, b.pos.z, others, opts.sepD || 1.1);
    if (f.mag > 0.45) dir = Math.atan2(f.x, f.z);
    else if (f.mag > 0.05) dir = Math.atan2(Math.sin(dir) + f.x * 1.6, Math.cos(dir) + f.z * 1.6);
  }
  if (m.steerT > 0) { m.steerT -= dt; if (m.steerT <= 0) m.steer = 0; }
  const effDir = (dir === null || dir === undefined) ? dir : dir + (m.steer || 0);
  const res = L.mobStep(getPhys, b, { dt, wantDir: effDir, wantSpeed, maxSpeed,
    turnRate: opts.turnRate, accel: opts.accel, turnInPlace: opts.turnInPlace });
  if (res.blocked) {
    if (!m.steer) { m.steerSide = ((Math.floor(b.pos.x) + Math.floor(b.pos.z)) % 2 === 0) ? 1 : -1; m.steer = m.steerSide * 1.8; }
    m.steerT = 0.9;
    if (opts.onBlocked) opts.onBlocked(res);
  }
  m.walkPhase = (m.walkPhase || 0) + b.speed * dt * 3.6;
  const hop = b.hopT > 0 ? Math.sin((0.26 - b.hopT) / 0.26 * Math.PI) * (opts.hopH === undefined ? 0.16 : opts.hopH) : 0;
  m.g.position.set(b.pos.x, b.pos.y + hop, b.pos.z);
  m.g.rotation.y = b.heading + (m.faceOff || 0);
  const legs = m.g.userData.legs;
  if (legs) {
    const sw = Math.min(1, b.speed / Math.max(0.1, maxSpeed)) * 0.55;
    const s = Math.sin(m.walkPhase) * sw;
    for (let i = 0; i < legs.length; i++) if (legs[i]) legs[i].rotation.x = (i % 2 === 0 ? s : -s);
  }
  return res;
}
let petMesh = null, petKind = null;
function refreshPet() {
  if (petKind === S.pet && (!!petMesh === !!S.pet)) return;
  if (petMesh) { scene.remove(petMesh); petMesh.traverse(o => {
    if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); }
  }); petMesh = null; }
  petKind = S.pet;
  if (!S.pet) return;
  const g = new THREE.Group();
  g.add(box(0.7, 0.4, 0.4, 0xef6c00, 0, 0.45, 0));
  g.add(box(0.36, 0.36, 0.36, 0xef6c00, 0.5, 0.62, 0));
  g.add(box(0.12, 0.2, 0.05, 0xe65100, 0.42, 0.9, -0.1));
  g.add(box(0.12, 0.2, 0.05, 0xe65100, 0.42, 0.9, 0.1));
  g.add(box(0.34, 0.16, 0.16, 0xffccbc, -0.5, 0.55, 0));
  [[-0.24, -0.13], [0.24, -0.13], [-0.24, 0.13], [0.24, 0.13]].forEach(p =>
    g.add(box(0.11, 0.3, 0.11, 0xd84315, p[0], 0.15, p[1])));
  if(S.pet==='wolf'||S.pet==='regal')canine(g,S.pet==='regal');
  if(S.pet==='spectral')g.traverse(o=>{if(o.isMesh){o.material.color.setHex(0x69e4ff);o.material.emissive.setHex(0x175581)}});
  petMesh = g; scene.add(g);
}

// ---- NPC villagers (clearly labelled NPCs, NOT fake players) ---------------
const NPC_DEFS = [
  {name:'Mira',role:'Trader',skin:'comet',anchor:'spawn',act:'patrol',tool:'gold',tips:['Trade wool in Farm','Gold bars sell for 45 coins','Visit my stall in Farm']},
  { name: 'Bram', role: 'Miner', skin: 'miner', anchor: 'cave', act: 'mine', tool: 'gold',
    tips: ['Dig deep for diamond! 💎', 'The Crystal Cave glows at night ✨', 'Gold pickaxe = 7x faster!'] },
  { name: 'Flora', role: 'Farmer', skin: 'farmer', anchor: 'village', act: 'plant', tool: 'wood',
    tips: ['Apples fall from leaves 🍎', 'Plant flowers, earn coins!', 'Rain makes rainbows 🌈'] },
  { name: 'Sir Roland', role: 'Knight', skin: 'knight', anchor: 'village', act: 'patrol', tool: 'iron',
    tips: ['King Slime comes at night 👑', 'Bonk him with MINE!', 'Quests give free coins 🏆'] },
  { name: 'Kiko', role: 'Ninja', skin: 'ninja', anchor: 'forest', act: 'run', tool: 'stone',
    tips: ['Sprint: double-tap joystick!', 'Slide MINE finger to turn 👀', 'Chests hide in biomes 🎁'] },
  { name: 'Queen Lila', role: 'Royal', skin: 'royal', anchor: 'hill', act: 'fly', tool: 'diamond',
    tips: ['Build me a castle! 🏰', 'Glow blocks shine at night ✨', 'Daily chest in Quests 🎁'] },
  { name: 'Ezra', role: 'Explorer', skin: 'explorer', anchor: 'river', act: 'explore', tool: 'wood',
    tips: ['Follow the river south! 🏞️', 'A waterfall hides nearby…', 'Catch falling stars 🌠'] },
  { name: 'Berta', role: 'Builder', skin: 'builder', anchor: 'spawn', act: 'build', tool: 'iron',
    tips: ['Hold PLACE to build fast 🧱', 'Craft planks from logs!', 'Torches light your house 🔦'] },
  /* fun7: villager traders — plainly NPC, never attackable (NPCs are
     not combat targets in this game at all), in-game coins only. */
  { name: 'Piroska · Farmer', role: 'Farmer', skin: 'farmer', anchor: 'village', act: 'patrol', tool: 'wood', trader: 'farmer',
    tips: ['I buy wheat and wool 🌾', 'Tap USE near me to trade', 'Better offers as we trade more!'] },
  { name: 'Bruno · Blacksmith', role: 'Blacksmith', skin: 'miner', anchor: 'village', act: 'patrol', tool: 'iron', trader: 'smith',
    tips: ['Coal and iron wanted 🔥', 'Tap USE near me to trade', 'Regulars unlock my best offers'] },
  { name: 'Tilda · Builder', role: 'Builder', skin: 'builder', anchor: 'village', act: 'patrol', tool: 'iron', trader: 'builder',
    tips: ['Slabs, stairs, doors in stock 🧱', 'Tap USE near me to trade', 'I buy logs by the stack'] },
];
let npcs = [];
function speechSprite(text) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 110;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,.95)';
  g.beginPath(); g.roundRect(6, 6, 500, 78, 24); g.fill();
  g.beginPath(); g.moveTo(236, 84); g.lineTo(256, 106); g.lineTo(276, 84); g.fill();
  g.fillStyle = '#263238'; g.font = 'bold 37px system-ui'; g.textAlign = 'center';
  g.fillText(text, 256, 58, 480);
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true }));
  sp.scale.set(3.1, 0.67, 1); sp.position.y = 2.85; sp.visible = false;
  return sp;
}
function npcAnchor(kind) {
  const w = world;
  if (kind === 'cave' && w.cave) return { x: w.cave.x + 3, z: w.cave.z + 3 };
  if (kind === 'village' && w.village) return { x: w.village.x + (Math.random() * 6 - 3), z: w.village.z + 4 };
  if (kind === 'river') return { x: L.W * 0.35, z: L.D * 0.62 };
  if (kind === 'hill') return { x: L.W * 0.3, z: L.D * 0.3 };
  if (kind === 'forest') return { x: L.W * 0.62, z: L.D * 0.42 };
  return { x: w.spawn.x + 4, z: w.spawn.z + 3 };
}
function spawnNPCs() {
  npcs.forEach(n => scene.remove(n.g)); npcs = [];
  if(room)return;
  const defs = S.worldKind === 'sky' ? NPC_DEFS.slice(0, 3) : NPC_DEFS;
  defs.forEach((def, i) => {
    const g = makeCharacter(def.skin, def.tool);
    const tag = nameTag(def.name + ' · NPC'); g.add(tag);
    const bubble = speechSprite(def.tips[0]);
    g.add(bubble);
    const a = world.outpost&&def.name==='Mira'?{x:28,z:81}:npcAnchor(def.anchor);
    const x = Math.max(3, Math.min(L.W - 3, a.x + (i % 3 - 1) * 2));
    const z = Math.max(3, Math.min(L.D - 3, a.z + (i % 2) * 2));
    g.position.set(x, surfaceY(x, z), z);
    scene.add(g);
    npcs.push({ def, g, bubble, tag, trader: def.trader || null, home: { x, z }, tx: x, tz: z,
      state: 'idle', t: 0.6 + Math.random() * 2, walk: Math.random() * 6,
      tipIdx: 0, bubbleT: 0, actT: 0, vy: 0, onGround: true,
      flying: false, mineTarget: null, crack: 0, crackMesh: null,
      blueprint: null, bpIdx: 0, plot: null, steerSide: 0 });
  });
}
/* npc-actors-v2 (Mark 2026-12-20): NPCs act like real players — walk/run
   with steering + jumping, smooth turning, arm/leg/pickaxe swing, REAL
   mining (crack progress, debris, sound, block actually breaks) and REAL
   building (Berta raises a house block by block; Flora plants flowers;
   Roland places torches on patrol; Kiko sprints/hops; Lila levitates).
   Edits go through setB(record) so they persist + sync like player edits,
   globally rate-limited, only inside each NPC's own work area, never
   breaking placed/structure blocks or anything near the player.
   Name tags stay "Name · NPC" — not fake players. */
const npcStats = { mined: 0, placed: 0, edits: 0 };
let npcEditBudgetAt = 0;
function npcCanEdit() {
  const now = performance.now();
  if (now < npcEditBudgetAt) return false;
  npcEditBudgetAt = now + 2200;   // max ~1 NPC edit / 2.2 s across all NPCs
  return true;
}
const NPC_MINEABLE = new Set([1, 2, 3, 4, 10, 11, 12, 13, 19, 20]);
function npcHouseBlueprint() {
  // Berta's cottage: floor, walls with door/window gaps, roof, torch
  const b = [];
  for (let dx = 0; dx < 5; dx++) for (let dz = 0; dz < 4; dz++)
    b.push([dx, 0, dz, 7]);
  for (let dy = 1; dy <= 2; dy++) {
    for (let dx = 0; dx < 5; dx++) {
      if (!(dy <= 2 && dx === 2)) b.push([dx, dy, 0, 7]);        // front + door gap
      if (!(dy === 2 && dx === 2)) b.push([dx, dy, 3, 7]);       // back + window
    }
    for (let dz = 1; dz < 3; dz++) {
      if (!(dy === 2 && dz === 1)) b.push([0, dy, dz, 7]);
      b.push([4, dy, dz, 7]);
    }
  }
  b.push([2, 2, 3, 8]);                                            // glass window
  for (let dx = -1; dx < 6; dx++) for (let dz = -1; dz < 5; dz++)
    if (dx === -1 || dx === 5 || dz === -1 || dz === 4) b.push([dx, 3, dz, 9]);
  for (let dx = 0; dx < 5; dx++) for (let dz = 0; dz < 4; dz++)
    b.push([dx, 4, dz, 9]);
  b.push([1, 2, 1, 28]);                                           // torch inside
  return b;
}
function npcPickMineTarget(n) {
  // nearest exposed natural block in own area, not near the player
  let best = null, bestD = 1e9;
  const hx = Math.floor(n.home.x), hz = Math.floor(n.home.z);
  for (let dx = -11; dx <= 11; dx++) for (let dz = -11; dz <= 11; dz++) {
    const x = hx + dx, z = hz + dz;
    if (Math.hypot(x - player.pos.x, z - player.pos.z) < 3.5) continue;
    const gy = groundY(x, z);
    for (let y = gy - 1; y >= Math.max(2, gy - 3); y--) {
      const id = getB(x, y, z);
      if (!NPC_MINEABLE.has(id)) continue;
      const exposed = !getB(x + 1, y, z) || !getB(x - 1, y, z) ||
        !getB(x, y, z + 1) || !getB(x, y, z - 1) || !getB(x, y + 1, z);
      if (!exposed) continue;
      const d = Math.hypot(x - n.g.position.x, z - n.g.position.z) +
        (id >= 10 && id <= 13 ? -6 : 0);           // prefer ores
      if (d < bestD) { bestD = d; best = { x, y, z, id }; }
      break;
    }
  }
  return best;
}
function npcFace(n, tx, tz, dt, rate) {
  const want = Math.atan2(tx - n.g.position.x, tz - n.g.position.z);
  let d = want - n.g.rotation.y;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  n.g.rotation.y += d * Math.min(1, dt * (rate || 7));
  return Math.abs(d);
}
function npcMove(n, dt, speed) {
  // steering + jump physics toward (n.tx, n.tz); returns distance left
  const p = n.g.position;
  let dx = n.tx - p.x, dz = n.tz - p.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.35) return dist;
  dx /= dist; dz /= dist;
  // probe ahead: water / high wall -> steer aside; ledge -> jump
  const ax = p.x + dx * 1.15, az = p.z + dz * 1.15;
  const aheadGround = groundY(ax, az);
  const aheadWater = getB(Math.floor(ax), Math.floor(aheadGround), Math.floor(az)) === 17 ||
    aheadGround <= L.SEA;
  const rise = aheadGround - p.y;
  if ((aheadWater || rise > 2.3) && !n.flying) {
    const side = n.steerSide || (n.steerSide = Math.random() < 0.5 ? 1 : -1);
    const px = -dz * side, pz = dx * side;
    dx = dx * 0.35 + px * 0.95; dz = dz * 0.35 + pz * 0.95;
    const m = Math.hypot(dx, dz); dx /= m; dz /= m;
  } else if (rise > 0.55 && rise <= 2.3 && n.onGround && !n.flying) {
    n.vy = 8.4; n.onGround = false;                 // jump the obstacle
  }
  npcFace(n, p.x + dx, p.z + dz, dt, 8);
  p.x = Math.max(2.5, Math.min(L.W - 2.5, p.x + dx * speed * dt));
  p.z = Math.max(2.5, Math.min(L.D - 2.5, p.z + dz * speed * dt));
  n.walk += dt * speed * 3.4;
  // stuck detection -> hop + sidestep
  n.stuckT = (n.stuckT || 0) + dt;
  if (n.stuckT > 1.6) {
    if (Math.hypot(p.x - (n.lastX || 0), p.z - (n.lastZ || 0)) < 0.25 && n.onGround) {
      n.vy = 8.4; n.onGround = false; n.steerSide = -(n.steerSide || 1);
    }
    n.lastX = p.x; n.lastZ = p.z; n.stuckT = 0;
  }
  return dist;
}
function npcPhysics(n, dt, now) {
  const p = n.g.position;
  const gy = groundY(p.x, p.z);
  if (n.flying) {
    const targetY = gy + 3.2 + Math.sin(now * 0.0016 + n.walk) * 0.5;
    p.y += (targetY - p.y) * Math.min(1, dt * 2.2);
    n.vy = 0; n.onGround = false;
    if (Math.random() < dt * 6)
      burst(p.x, p.y + 0.4, p.z, 0xce93d8, 1, 0.7, 0.25);
    return;
  }
  const inWaterNpc = getB(Math.floor(p.x), Math.floor(p.y + 0.4), Math.floor(p.z)) === 17;
  if (inWaterNpc) {                                  // swim: bob + push to shore target
    p.y += ((L.SEA + 0.55 + Math.sin(now * 0.005 + n.walk) * 0.12) - p.y) * Math.min(1, dt * 4);
    n.vy = 0; n.onGround = false;
    return;
  }
  n.vy -= 26 * dt;
  p.y += n.vy * dt;
  if (p.y <= gy) {
    if (!n.onGround && n.vy < -3 && Math.hypot(player.pos.x - p.x, player.pos.z - p.z) < 13)
      sfx.step('dirt');
    p.y = gy; n.vy = 0; n.onGround = true;
  } else if (p.y - gy < 0.02) { p.y = gy; n.onGround = true; }
  else n.onGround = false;
  // smooth 1-block step-up while walking (no teleport snap)
  if (n.onGround && gy - p.y > 0.02 && gy - p.y <= 1.05) p.y = gy;
}
function npcSwing(n, dt, speedNorm, working) {
  const u = n.g.userData;
  if (working) {
    n.actT += dt;
    // mech-fix-v1: same straight-arm shoulder swing as the player
    u.armR.rotation.x = L.swingPose((n.actT / 0.42) % 1).armX;
    u.armL.rotation.x = Math.sin(n.actT * 8.2) * 0.08; // hangs by the body
    u.legL.rotation.x = 0.14; u.legR.rotation.x = -0.14;
    n.g.rotation.x = 0;
  } else if (speedNorm > 0.05) {
    const sw = Math.sin(n.walk) * (0.55 + speedNorm * 0.35);
    u.legL.rotation.x = sw; u.legR.rotation.x = -sw;
    u.armL.rotation.x = -sw * 0.9; u.armR.rotation.x = sw * 0.9;
    n.g.rotation.x = speedNorm * 0.09;               // run lean
    n.g.position.y += Math.abs(Math.sin(n.walk)) * 0.035 * speedNorm;
  } else {
    u.armL.rotation.x = Math.sin(performance.now() * 0.002 + n.walk) * 0.13;
    u.armR.rotation.x = -Math.sin(performance.now() * 0.002 + n.walk) * 0.13;
    u.legL.rotation.x *= 0.8; u.legR.rotation.x *= 0.8;
    n.g.rotation.x = 0;
  }
}
function npcWorkEdit(n, x, y, z, id) {
  if (!npcCanEdit()) return false;
  if (Math.hypot(x - player.pos.x, z - player.pos.z) < 2.2) return false;
  if (!setB(x, y, z, id)) return false;              // fun7u: a refused write (spawn pad) is no edit — the caller waits, no stats
  npcStats.edits++;
  if (id === 0) npcStats.mined++; else npcStats.placed++;
  return true;
}
function updateNPCs(dt, now) {
  for (const n of npcs) {
    if (n.frozen) continue;
    const p = n.g.position;
    const distP = Math.hypot(player.pos.x - p.x, player.pos.z - p.z);
    if (distP > 78) { n.skipT = (n.skipT || 0) + dt; if (n.skipT < 0.5) continue; dt = n.skipT; n.skipT = 0; }
    const u = n.g.userData;
    /* camera-fix-v1: name tag / bubble never fill the screen up close,
       and NPCs keep personal space so they cannot wedge the player */
    if (n.tag) n.tag.visible = distP > 3;
    if (distP <= 3) n.bubble.visible = false;
    if (distP < 1.7 && !n.flying) {
      const away = Math.atan2(p.x - player.pos.x, p.z - player.pos.z);
      p.x += Math.sin(away) * dt * 2.4;
      p.z += Math.cos(away) * dt * 2.4;
    }
    n.t -= dt; n.bubbleT -= dt;
    if (n.bubbleT <= 0) n.bubble.visible = false;
    const nearPlayer = distP < 6.5;
    if (nearPlayer && (n.state === 'idle' || n.state === 'walk')) {
      npcFace(n, player.pos.x, player.pos.z, dt, 6);
      u.armR.rotation.x = -2.6 + Math.sin(now * 0.012) * 0.55;   // wave
      u.armL.rotation.x = Math.sin(now * 0.004) * 0.12;
      u.legL.rotation.x = 0; u.legR.rotation.x = 0;
      npcPhysics(n, dt, now);
      if (!n.bubble.visible && Math.random() < dt * 0.2) {
        n.tipIdx = (n.tipIdx + 1) % n.def.tips.length;
        const fresh = speechSprite(n.def.tips[n.tipIdx]);
        n.g.remove(n.bubble); n.bubble = fresh; n.g.add(fresh);
        n.bubble.visible = true; n.bubbleT = 3.6;
      }
      continue;
    }
    let speedNorm = 0, working = false;
    if (n.t <= 0 && n.state !== 'mine' && n.state !== 'build') {
      const roll = Math.random();
      const act = n.def.act;
      n.state = roll < 0.34 ? 'walk' : act;
      n.t = 3 + Math.random() * 4;
      n.flying = false;
      if (n.state === 'walk' || n.state === 'patrol' || n.state === 'run' || n.state === 'explore') {
        const r = act === 'explore' ? 30 : 15;
        n.tx = Math.max(3, Math.min(L.W - 3, n.home.x + (Math.random() - 0.5) * 2 * r));
        n.tz = Math.max(3, Math.min(L.D - 3, n.home.z + (Math.random() - 0.5) * 2 * r));
        n.steerSide = 0;
      }
      if (n.state === 'fly') n.flying = true;
      if (n.state === 'mine') { n.mineTarget = null; n.crack = 0; }
      if (n.state === 'build' && !n.blueprint) {
        n.blueprint = npcHouseBlueprint(); n.bpIdx = 0;
        n.plot = { x: Math.floor(n.home.x) + 3, z: Math.floor(n.home.z) + 2 };
        n.plot.y = groundY(n.plot.x + 2, n.plot.z + 2);
      }
      if (n.state === 'plant' || n.state === 'patrol') n.actT = 0;
    }
    switch (n.state) {
      case 'walk': case 'patrol': case 'explore': case 'run': case 'fly': {
        const speed = n.state === 'run' ? 4.6 : n.state === 'explore' ? 3.6 :
          n.state === 'fly' ? 3.1 : 2.25;
        const left = npcMove(n, dt, speed);
        speedNorm = Math.min(1, speed / 4.6);
        if (n.state === 'run' && n.onGround && Math.random() < dt * 0.55) {
          n.vy = 8.6; n.onGround = false;           // parkour hops
        }
        if (left < 0.5) { n.state = 'idle'; n.t = 1.2 + Math.random() * 2; n.flying = false; }
        if (n.state === 'patrol' && Math.random() < dt * 0.16) {
          // Roland drops a torch on dark ground near his patrol
          const tx = Math.floor(p.x + Math.sin(n.g.rotation.y) * 1.4);
          const tz = Math.floor(p.z + Math.cos(n.g.rotation.y) * 1.4);
          const ty = groundY(tx, tz);
          if (!getB(tx, ty, tz) && getB(tx, ty - 1, tz) === 1)
            if (npcWorkEdit(n, tx, ty, tz, 28)) {
              burst(tx + 0.5, ty + 0.4, tz + 0.5, 0xffb74d, 5, 1.2);
              if (distP < 14) sfx.place('wood');
            }
        }
        break;
      }
      case 'mine': {
        if (!n.mineTarget || getB(n.mineTarget.x, n.mineTarget.y, n.mineTarget.z) !== n.mineTarget.id) {
          n.mineTarget = npcPickMineTarget(n); n.crack = 0;
          if (!n.mineTarget) { n.state = 'idle'; n.t = 2; break; }
        }
        const mt = n.mineTarget;
        const standD = Math.hypot(mt.x + 0.5 - p.x, mt.z + 0.5 - p.z);
        if (standD > 1.9) {
          n.tx = mt.x + 0.5; n.tz = mt.z + 0.5;
          npcMove(n, dt, 2.7); speedNorm = 0.6;
        } else {
          npcFace(n, mt.x + 0.5, mt.z + 0.5, dt, 9);
          working = true;
          const toolSpeed = { wood: 1.6, stone: 2.6, iron: 4, gold: 6.5, diamond: 9 }[n.def.tool] || 2;
          n.crack += dt * toolSpeed / (L.BLOCKS[mt.id].hard || 1);
          if (!n.crackMesh) {
            n.crackMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), crackMaterial(0)); // fun7u: face plane, like the player's
            n.crackMesh.renderOrder = 3;
            scene.add(n.crackMesh);
          }
          n.crackMesh.visible = true;
          /* fun7u: the plane sits on the face turned toward the NPC
             (dominant axis of block-centre -> NPC eye). */
          const cdx = p.x - (mt.x + 0.5), cdy = (p.y + 1.4) - (mt.y + 0.5), cdz = p.z - (mt.z + 0.5);
          const cax = Math.abs(cdx), cay = Math.abs(cdy), caz = Math.abs(cdz);
          const cn = cax >= cay && cax >= caz ? [Math.sign(cdx) || 1, 0, 0]
                   : cay >= caz ? [0, Math.sign(cdy) || 1, 0] : [0, 0, Math.sign(cdz) || 1];
          const ccf = L.crackFace(cn[0], cn[1], cn[2]);
          n.crackMesh.position.set(mt.x + 0.5 + ccf.ox, mt.y + 0.5 + ccf.oy, mt.z + 0.5 + ccf.oz);
          n.crackMesh.rotation.set(ccf.rx, ccf.ry, 0);
          n.crackMesh.material = crackMaterial(L.crackStage(n.crack)); // mech-fix-v1 10 stages
          if (Math.random() < dt * 7) {
            burst(mt.x + 0.5, mt.y + 0.6, mt.z + 0.5, BLOCK_COLOR[mt.id] || 0x999999, 3, 1.7);
            if (distP < 14) sfx.hit(matOf(mt.id));
          }
          if (n.crack >= 1) {
            if (npcWorkEdit(n, mt.x, mt.y, mt.z, 0)) {
              burst(mt.x + 0.5, mt.y + 0.5, mt.z + 0.5, BLOCK_COLOR[mt.id] || 0x999999, 14, 3.2);
              if (distP < 15) sfx.break(matOf(mt.id));
              n.mineTarget = null; n.crack = 0;
              if (n.crackMesh) n.crackMesh.visible = false;
              if (Math.random() < 0.3) { n.state = 'idle'; n.t = 1.6; }
            } else n.crack = 0.92;                    // wait for edit budget
          }
        }
        break;
      }
      case 'build': {
        if (!n.blueprint || n.bpIdx >= n.blueprint.length) {
          n.state = 'idle'; n.t = 7; n.blueprint = null;   // house done, admire it
          break;
        }
        const [dx, dy, dz, id] = n.blueprint[n.bpIdx];
        const bx = n.plot.x + dx, by = n.plot.y + dy, bz = n.plot.z + dz;
        if (getB(bx, by, bz) === id) { n.bpIdx++; break; }
        const standD = Math.hypot(bx + 0.5 - p.x, bz + 0.5 - p.z);
        if (standD > 2.4 || Math.abs(by - p.y) > 3.4) {
          n.tx = bx + 0.5; n.tz = bz + 0.5;
          npcMove(n, dt, 2.9); speedNorm = 0.65;
          if (by - p.y > 1.6 && n.onGround && standD < 3.2) { n.vy = 8.4; n.onGround = false; }
        } else {
          npcFace(n, bx + 0.5, bz + 0.5, dt, 9);
          working = true;
          n.actT += dt;
          if (n.actT > 0.85) {
            const cur = getB(bx, by, bz);
            if (!cur || cur === 17 || cur === 23) {
              if (npcWorkEdit(n, bx, by, bz, id)) {
                burst(bx + 0.5, by + 0.5, bz + 0.5, BLOCK_COLOR[id] || 0xffb74d, 6, 1.6);
                if (distP < 14) sfx.place(matOf(id));
                n.bpIdx++; n.actT = 0;
              }
            } else { n.bpIdx++; n.actT = 0; }       // something else there, skip
          }
        }
        break;
      }
      case 'plant': {
        n.actT += dt;
        if (n.actT > 1.4) {
          n.actT = 0;
          const tx = Math.floor(p.x + (Math.random() - 0.5) * 5);
          const tz = Math.floor(p.z + (Math.random() - 0.5) * 5);
          const ty = groundY(tx, tz);
          if (getB(tx, ty - 1, tz) === 1 && !getB(tx, ty, tz)) {
            npcFace(n, tx + 0.5, tz + 0.5, dt, 9);
            if (npcWorkEdit(n, tx, ty, tz, 23)) {
              burst(tx + 0.5, ty + 0.4, tz + 0.5, 0xf48fb1, 6, 1.3);
              if (distP < 12) sfx.place('leaves');
            }
          }
          n.tx = n.home.x + (Math.random() - 0.5) * 12;
          n.tz = n.home.z + (Math.random() - 0.5) * 12;
        }
        const left = npcMove(n, dt, 1.9); speedNorm = 0.42;
        if (left < 0.5) n.t = Math.min(n.t, 0.4);
        break;
      }
      default: break; // idle
    }
    if (n.state !== 'mine' && n.crackMesh) n.crackMesh.visible = false;
    npcPhysics(n, dt, now);
    npcSwing(n, dt, speedNorm, working);
  }
}

// ---- particles --------------------------------------------------------------
const particles = [], particleGeo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
const particleMats = new Map();
const particlePool = []; // perf-fix-v1: pooled meshes, zero alloc per burst
function burst(x, y, z, color, n, spread, vyScale) {
  if (!particleMats.has(color)) particleMats.set(color, new THREE.MeshBasicMaterial({ color }));
  const cap = mobile ? 90 : 160;
  const count = Math.min(cap, Math.max(1, Math.ceil((n || 14) * (mobile ? .6 : 1))));
  for (let i = 0; i < count && particles.length < cap; i++) {
    let p = particlePool.pop();
    if (!p) {
      const m = new THREE.Mesh(particleGeo, particleMats.get(color));
      m.visible = false; scene.add(m);
      p = { m, vx: 0, vy: 0, vz: 0, life: 0 };
    }
    p.m.material = particleMats.get(color);
    p.m.position.set(x, y, z);
    p.m.scale.set(1, 1, 1);
    p.m.visible = true;
    p.vx = (Math.random() - 0.5) * (spread || 3);
    p.vy = (Math.random() * 3.4 + 1) * (vyScale == null ? 1 : vyScale);
    p.vz = (Math.random() - 0.5) * (spread || 3);
    p.life = 0.7;
    particles.push(p);
  }
}
// gameplay-v1 pickup magnet + block pop
const pickups = [], popMeshes = [];
/* fun7c-E: true-to-scale forms — the SAME L.itemForm descriptor builds
   the ground pickup here and the hand viewmodel in buildHeld, so every
   craftable thing keeps its own proportions in both places (stick =
   thin rod, slab = half height, door/ladder = large, bread = small). */
const formTexCache = new Map();
function formTileMat(tileI, tint) {
  const key = tileI + '|' + (tint ? tint.join(',') : '');
  if (formTexCache.has(key)) return formTexCache.get(key);
  const tex = atlas.tex.clone();
  tex.repeat.set(1 / ATLAS_COLS, 1 / 4);
  tex.offset.set((tileI % ATLAS_COLS) / ATLAS_COLS, 1 - (Math.floor(tileI / ATLAS_COLS) + 1) / 4);
  tex.needsUpdate = true;
  const mat = new THREE.MeshLambertMaterial({ map: tex });
  if (tint) mat.color.setRGB(tint[0], tint[1], tint[2]);
  formTexCache.set(key, mat);
  return mat;
}
function formMesh(id, fit) {
  const f = L.itemForm(id);
  if (!f) return null;
  let x0 = 1, y0 = 1, z0 = 1, x1 = 0, y1 = 0, z1 = 0;
  for (const b of f.boxes) {
    x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); z0 = Math.min(z0, b[2]);
    x1 = Math.max(x1, b[3]); y1 = Math.max(y1, b[4]); z1 = Math.max(z1, b[5]);
  }
  const maxDim = Math.max(x1 - x0, y1 - y0, z1 - z0) || 1;
  const s = fit / maxDim, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  const g = new THREE.Group();
  for (const b of f.boxes) {
    const mat = b[6] != null ? new THREE.MeshLambertMaterial({ color: b[6] }) : formTileMat(f.tile, f.tint);
    const m = new THREE.Mesh(new THREE.BoxGeometry(
      Math.max(0.02, (b[3] - b[0]) * s), Math.max(0.02, (b[4] - b[1]) * s), Math.max(0.02, (b[5] - b[2]) * s)), mat);
    m.position.set(((b[0] + b[3]) / 2 - cx) * s, ((b[1] + b[4]) / 2 - cy) * s, ((b[2] + b[5]) / 2 - cz) * s);
    g.add(m);
  }
  return g;
}
/* fun7k: the HAND model = formMesh + the logic layer's detail boxes
   (door knob, chest latch, furnace grate, grip wraps...). The fit and
   centre come from the BASE form only, so the base boxes land exactly
   where formMesh puts them; the detail rides along in the same unit
   space. Ground pickups and placed blocks keep using formMesh — the
   detail exists only in a hand (FP viewmodel, hero, peers). */
function heldFormMesh(id, fit) {
  /* fun7l: the Stick's hand model is the pixel drawing (a diagonal
     wand with grip wraps) instead of its plain form rod — the ground
     pickup keeps the form, the hand gets the chunk. The pixel sprite
     is PIXEL_WORLD_H world units tall natively; fit scales it like a
     form. */
  const pk = L.pixelKindFor(id);
  if (pk) {
    const pg = pixelMesh(pk, 'stick', { center: true });
    if (pg) { pg.scale.setScalar(fit / 1.22); return pg; } // 1.22 = PIXEL_WORLD_H (literal: this builder is extracted standalone by tests)
  }
  const g = formMesh(id, fit);
  if (!g) return null;
  const detail = L.heldDetail(id);
  if (!detail.length) return g;
  const f = L.itemForm(id);
  let x0 = 1, y0 = 1, z0 = 1, x1 = 0, y1 = 0, z1 = 0;
  for (const b of f.boxes) {
    x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); z0 = Math.min(z0, b[2]);
    x1 = Math.max(x1, b[3]); y1 = Math.max(y1, b[4]); z1 = Math.max(z1, b[5]);
  }
  const maxDim = Math.max(x1 - x0, y1 - y0, z1 - z0) || 1;
  const s = fit / maxDim, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  for (const b of detail) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(
      Math.max(0.02, (b[3] - b[0]) * s), Math.max(0.02, (b[4] - b[1]) * s), Math.max(0.02, (b[5] - b[2]) * s)),
      new THREE.MeshLambertMaterial({ color: b[6] }));
    m.position.set(((b[0] + b[3]) / 2 - cx) * s, ((b[1] + b[4]) / 2 - cy) * s, ((b[2] + b[5]) / 2 - cz) * s);
    g.add(m);
  }
  return g;
}
function spawnPickup(x,y,z,id,n,opts){ let m=formMesh(id,0.55);
  if (!m) { m=new THREE.Mesh(new THREE.BoxGeometry(0.34,0.34,0.34),
    new THREE.MeshBasicMaterial({color:BLOCK_COLOR[id]||0xffd740})); }
  m.position.set(x,y,z); scene.add(m);
  pickups.push({m,id,n,t:0,mt:0,rest:!!(opts&&opts.rest)}); }
function spawnPop(x,y,z,id){ const m=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),
  new THREE.MeshBasicMaterial({color:BLOCK_COLOR[id]||0x999999,transparent:true,opacity:0.85}));
  m.position.set(x,y,z); scene.add(m); popMeshes.push({m,t:0}); }
function first60Event(ev){ const r=L.advanceFirst60(S,ev); if(r){ sfx.rare();
  banner(r.completed.icon+' '+r.completed.name.split('—')[0].trim()+' ✓ +'+r.reward+' 🪙'+(r.next?'  →  '+r.next.icon+' '+r.next.name:'  🎉 Tutorial complete!'));
  refreshHUD(); save(); } }
// excite-v1: main quest chain + daily challenge wiring
function milestoneCheck(){ const grants=L.ensureMilestones(S); if(!grants.length)return;
  banner('🏅 Level reward unlocked: '+grants.map(m=>m.icon+' '+m.name).join(' · ')+' — equip in Profile!');
  sfx.rare(); save(); }
function chainEvent(type,key){ const done=L.chainOnEvent(S,type,key); if(!done.length)return;
  const last=done[done.length-1]; sfx.rare();
  if(S.chain.done) banner('🏆 MAIN QUEST COMPLETE! +'+L.CHAIN_FINAL.coins+' 🪙 · +'+L.CHAIN_FINAL.xp+' XP');
  else { const nx=L.chainCurrent(S); banner('🧭 '+last.icon+' '+last.name+' ✓ +'+last.reward.coins+' 🪙'+(nx?'  →  '+nx.stage.icon+' '+nx.stage.name:'')); }
  if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');
  milestoneCheck();
  refreshHUD(); save(); }
function dailyCheck(){ const r=L.completeDailyChallenge(S); if(!r)return;
  sfx.rare(); banner('📅 Daily challenge ✓ +'+r.coins+' 🪙 · 🔥 '+r.streak+' day streak');
  if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');
  milestoneCheck();
  refreshHUD(); save(); }
const BLOCK_COLOR = { 1: 0x58a83c, 2: 0x7a5230, 3: 0x7d7d7d, 4: 0xe3d59b, 5: 0x6b4a2a,
  6: 0x3d7a2a, 7: 0xb08a4e, 8: 0xcfeef5, 9: 0x9a4a3a, 10: 0x424242, 11: 0xd8b28a,
  12: 0xffd93b, 13: 0x5ff2e0, 14: 0xffe082, 15: 0xe040fb, 16: 0xe64a19, 19: 0xffffff, 20: 0x9575cd,
  21: 0xf48fb1, 22: 0xef6c00, 23: 0xff69b4, 24: 0xffd740, 25: 0x2e7d32, 26: 0xd9c08a,
  28: 0xff9800, 29: 0x8a8a8a, 30: 0x8a5a33 };

// ---- held item (first-person viewmodel) -------------------------------------
/* swing-fix-v1: swingT is a 0..1 phase (1 = idle/done). Old code set
   swingT=1 and decayed it, so amplitude sin(swingT*PI) started at 0 on the
   hit frame and the whole chop lasted ~0.29s once per 0.42s hit cooldown —
   against slimes the pickaxe looked static (Mark, 2026-12-20). Now every
   hit restarts the phase (peak ~0.15s after the hit sound/flash) and holding
   MINE loops the swing continuously, exactly like block mining. */
let swingT = 1, swingAmt = 0, swingPeriodCur = 0.42, swingImpact = false;
/* swing-sync-v1 (Mark 2026-12-22): one swing cycle = one hit, and the
   cycle length comes from the total mining-speed multiplier (tool x
   outfit % x rune %) via L.swingPeriod — faster speed stat, visibly
   faster arm+pickaxe. The hit itself (sound/particles/crack) fires at
   the impact phase (visual peak), never at random. Combat passes its
   0.42s hit cooldown as the period so chop and damage align. */
/* fun7l: the tool part of mining speed comes from ONE logic source
   (L.toolSpeedFor): pickaxe tier x tool class x harvest gate. The
   rune boost and the outfit mining bonus stay game-side multipliers.
   fun7q: nothing in the world labels the aimed block any more —
   L.mineHint survives as logic (and for the craft-card texts), the
   HUD no longer narrates it. */
function miningSpeedMul(blockId) { return mineBoost() * L.outfitBonus(S).mining * L.toolSpeedFor(S.tool, camp().weapon, blockId); }
function triggerSwing(force, period) {
  if (period) swingPeriodCur = period;
  if (force || swingT >= 0.5) swingT = 0.38; // impact lands almost at once
}
function advanceSwing(dt) {
  if (swingT < 1) {
    const prev = swingT;
    swingT = Math.min(1, swingT + dt / swingPeriodCur);
    if (prev < L.SWING_IMPACT && swingT >= L.SWING_IMPACT) swingImpact = true;
  } else if (actionMode === 'mine' && (breakHeld || keys.KeyX)) {
    swingT = 0; // loop while held; impact at half period
  }
  swingAmt = swingT < 1 ? Math.sin(swingT * Math.PI) : 0;
}
/* fp-clip-fix-v1: the held item is a VIEWMODEL in its own scene/camera,
   rendered after clearing depth. Before, it sat 0.72-0.84 in front of the
   eye in world space: pressed against a wall (eye 0.46 from the face) the
   arm/pickaxe were INSIDE the block and the near plane sliced them into
   giant polygons filling the screen (Mark's 2026-12-22 video). A separate
   pass can never clip into world geometry. */
const heldScene = new THREE.Scene();
heldScene.add(new THREE.AmbientLight(0xffffff, 1.15));
const heldSun = new THREE.DirectionalLight(0xffffff, 1.6);
heldSun.position.set(0.6, 1.2, 0.4); heldScene.add(heldSun);
const heldCamera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.01, 8);
const heldGroup = new THREE.Group();
heldScene.add(heldGroup);
let heldMesh = null, heldKey = '';
const TOOL_COLOR = { hand: 0xf2c79b, wood: 0xa9834f, stone: 0x8d8d8d, iron: 0xd8d8d8, gold: 0xffd93b, diamond: 0x5ff2e0 };
/* fun7k: FP axe/shovel for EVERY gear tier. Before, only the iron
   pair had an FP model — a Wood/Stone axe fell into the sword branch
   and showed a stone-sword lookalike. Head material follows the tier
   (wood brown, stone grey, iron bright), same proportions as iron. */
const TOOLFP_HEAD = { Wood: 0x9b5b29, Stone: 0x8d8d8d, Iron: 0xc6deec };
function makeToolFP(name) {
  // fun7l: FP axe/shovel are the pixel models too (per-tier heads are
  // palettes in L.pixelModel now; TOOLFP_HEAD above stays as the
  // tier record). Framing keeps the old builder's placement: slightly
  // small, low, pushed a touch forward in the viewmodel.
  const kind = name.endsWith('axe') ? 'axe' : 'shovel';
  const g = pixelMesh(kind, name) || new THREE.Group();
  g.scale.setScalar(0.88); // fun7m: bigger in the fist (was 0.72)
  g.position.set(0, 0.05, -0.11);
  return g;
}
/* fun7k TP helpers for PEER hands (the hero's own loadout() has the
   same shapes for the local player; peers never run loadout, so
   their weapon models come from here — same proportions, tier heads
   for the axe/shovel family). */
function makeBowTP() {
  // fun7l: TP/peer bow = the pixel model (limb arc + string + nocked
  // arrow in one drawing). The FP bow keeps its own build in
  // buildHeld — its string/arrow are separate meshes the draw
  // animation moves, which a single merged drawing cannot do.
  const g = pixelMesh('bow', 'Longbow') || new THREE.Group();
  g.scale.setScalar(0.78); // fun7m: 1.02 fuller bow; fun7n: TP re-sized to 0.78 (0.95 world)
  return g;
}
function makeGearToolTP(name) {
  // fun7l: TP/peer axe/shovel = the pixel models, loadout proportions.
  const kind = name.endsWith('axe') ? 'axe' : 'shovel';
  const g = pixelMesh(kind, name) || new THREE.Group();
  g.scale.setScalar(0.74); // fun7m: 0.95 bigger in the fist; fun7n: TP re-sized to 0.74 (0.90 world)
  return g;
}
/* fun7k: FP off-hand shield mesh (own boxes, same palette as the TP
   loadout shield: bronze frame, deep-blue field, metal by armour). */
function makeShieldFP() {
  const metal = [0, 0x8e94a5, 0xd4e7ef, 0x45d9ec][camp().armor] || 0xae783e;
  const g = new THREE.Group();
  g.add(box(0.05, 0.52, 0.40, metal, 0, 0, 0));
  g.add(box(0.065, 0.34, 0.27, 0x24315a, -0.012, 0, 0));
  g.add(box(0.07, 0.10, 0.10, 0xd8d8d8, -0.02, 0, 0));
  return g;
}
/* fun7u: MEASURED first-person fit. The fun7m sizes were tuned by
   eye in landscape terms: in the portrait frustum (half-width ~0.20
   at the anchor plane) the pixel gear models project FAR outside
   the screen — measured with the real transform chain at aspect
   0.462, the FP pickaxe spanned NDC x[-0.85, +1.34] (219% of the
   screen width), the sword x[-0.93, +1.44], the axe to +2.52. Only
   slices of the models were ever in frame, sweeping the bottom of
   the screen as giant flat faces while swinging (Mark's 2026-12-31
   video: "a kép ugrál, a textúra bebuggosodik", the bottom of the
   screen darkening under the model's dark faces). The fit is now
   computed, not guessed: at build time the held mesh is projected
   through the real held camera over the whole swing cycle (phases
   x pitch extremes x bob/sway extremes) and the largest group
   scale (never above the design scale) plus the x-shift that keep
   every box inside FP_FIT_REGION are stored. updateHeldItem applies
   them per frame; an aspect change recomputes.
   fun7v (2026-12-31, Mark's photo minutes after fun7u went live):
   the fun7u fit CENTRED the swept box in that near-full-screen
   region — the Diamond Pickaxe sat next to the crosshair, centre
   screen, one big flat face of its head covering the view ("Most a
   kéz nagyon rossz helyen van"). The target is now the classic
   bottom-right corner, Minecraft-style: the swept volume is
   anchored by its bottom-right corner into FP_FIT_REGION (right
   half, bottom half), the resting pose's height is capped at restH
   (~a quarter to a third of the screen height), and the crosshair
   keep-out square (|x| < keepOut and |y| < keepOut) must stay empty
   at EVERY swing phase — if the anchored placement grazes it, the
   model is pushed right/down within the hard screen limits, or
   shrunk (which releases the corner anchor) until it clears. The
   scale acts about the held group's origin — the fist — so the
   grip is the anchor throughout. The returned fit is always a state
   the sampler actually measured (best-state fallback), never an
   unvalidated last step. The off-hand shield (its own group,
   bottom-left) and the eat overlay (food raised to the face — the
   one deliberate centre exception) stay outside the fit, as before. */
const FP_FIT_REGION = { minX: 0.12, maxX: 0.98, minY: -0.99, maxY: -0.02, keepOut: 0.27, restH: 0.78 };
let heldFit = { scale: 1, dx: 0, dy: 0 }, heldFitAspect = -1;
function computeHeldFit() {
  heldFitAspect = heldCamera.aspect;
  heldFit = { scale: 1, dx: 0, dy: 0 };
  if (!heldMesh) return;
  heldCamera.updateMatrixWorld();
  const probeMesh = heldMesh.clone(true);
  const probeGroup = new THREE.Group();
  probeGroup.add(probeMesh);
  const hp = L.heldPlacement(heldCamera.aspect);
  const v = new THREE.Vector3();
  const K = FP_FIT_REGION.keepOut, HARD = 0.995;
  /* one measured state: the swing-swept union box, the resting-pose
     box (phase 0, level gaze, no bob/sway) and the worst keep-out
     offenders, all projected through the real held camera */
  const sample = (f, dx, dy) => {
    let U = null, R = null, viol = 0, violMinX = Infinity, violMaxY = -Infinity;
    const run = (cp, pitch, bob, sway, rest) => {
      probeGroup.scale.setScalar(hp.scale * f);
      probeGroup.position.set(hp.x + dx, hp.y + dy + bob, hp.z);
      probeGroup.rotation.set(0, 0, 0);
      probeGroup.rotateY(-0.12 + cp.fpRotY);
      probeGroup.rotateX(pitch * 0.18 + cp.fpRotX);
      probeGroup.rotateZ(cp.fpRotZ + sway);
      probeGroup.updateMatrixWorld(true);
      probeMesh.traverse(o => {
        if (!o.isMesh || !o.geometry) return;
        const g = o.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        const bb = g.boundingBox; if (!bb) return;
        for (const cx of [bb.min.x, bb.max.x]) for (const cy of [bb.min.y, bb.max.y]) for (const cz of [bb.min.z, bb.max.z]) {
          v.set(cx, cy, cz).applyMatrix4(o.matrixWorld).project(heldCamera);
          if (!U) U = { minX: v.x, maxX: v.x, minY: v.y, maxY: v.y };
          else {
            if (v.x < U.minX) U.minX = v.x; if (v.x > U.maxX) U.maxX = v.x;
            if (v.y < U.minY) U.minY = v.y; if (v.y > U.maxY) U.maxY = v.y;
          }
          if (rest) {
            if (!R) R = { minX: v.x, maxX: v.x, minY: v.y, maxY: v.y };
            else {
              if (v.x < R.minX) R.minX = v.x; if (v.x > R.maxX) R.maxX = v.x;
              if (v.y < R.minY) R.minY = v.y; if (v.y > R.maxY) R.maxY = v.y;
            }
          }
          if (Math.abs(v.x) < K && Math.abs(v.y) < K) {
            viol++;
            if (v.x < violMinX) violMinX = v.x;
            if (v.y > violMaxY) violMaxY = v.y;
          }
        }
      });
    };
    run(L.swingPose(0), 0, 0, 0, true);
    for (let pi = 0; pi <= 20; pi++) {
      const cp = L.swingPose(pi / 20);
      for (const pitch of [-1.3, 0, 1.3]) for (const bob of [0, 0.018]) for (const sway of [-0.03, 0.03]) {
        run(cp, pitch, bob, sway, false);
      }
    }
    return U ? { U, R, viol, violMinX, violMaxY } : null;
  };
  const halfH = Math.tan(29 * Math.PI / 180) * Math.abs(hp.z);
  const halfW = halfH * heldCamera.aspect;
  let f = 1, dx = 0, dy = 0, anchored = false, pushed = false, released = false;
  let best = null, bestScore = Infinity;
  for (let iter = 0; iter < 20; iter++) {
    const s = sample(f, dx, dy);
    if (!s) return;
    const b = s.U;
    const hard = Math.max(0, b.maxX - HARD) + Math.max(0, -HARD - b.minX)
               + Math.max(0, b.maxY - HARD) + Math.max(0, -HARD - b.minY);
    const score = hard * 1000 + s.viol;
    if (score < bestScore) { bestScore = score; best = { scale: f, dx, dy }; }
    /* scale: swept box into the region and resting height under
       restH (never above the design scale) */
    const spanX = b.maxX - b.minX, spanY = b.maxY - b.minY;
    const restH = s.R ? s.R.maxY - s.R.minY : 0;
    const need = Math.min((FP_FIT_REGION.maxX - FP_FIT_REGION.minX) / Math.max(spanX, 1e-6),
                          (FP_FIT_REGION.maxY - FP_FIT_REGION.minY) / Math.max(spanY, 1e-6),
                          restH > 1e-6 ? FP_FIT_REGION.restH / restH : 1, 1);
    if (need < 0.999) { f *= need; anchored = false; pushed = false; continue; }
    /* clamps: left/top sides to the region; right/bottom sides to
       the region until a keep-out push or a shrink-release, then
       only to the hard screen edge (a clamp must never undo a push).
       The 0.002 epsilon matters: near-plane points answer a shift
       at ~2x the anchor-plane rate, so an un-epsiloned clamp creeps
       geometrically and starves every later step. */
    let moved = false;
    if (b.minX < FP_FIT_REGION.minX - 0.002) { dx += (FP_FIT_REGION.minX - b.minX) * halfW; moved = true; }
    if (b.maxY > FP_FIT_REGION.maxY + 0.002) { dy -= (b.maxY - FP_FIT_REGION.maxY) * halfH; moved = true; }
    const limR = (pushed || released) ? HARD : FP_FIT_REGION.maxX;
    const limB = (pushed || released) ? -HARD : FP_FIT_REGION.minY;
    if (b.maxX > limR + 0.002) { dx -= (b.maxX - limR) * halfW; moved = true; }
    if (b.minY < limB - 0.002) { dy += (limB - b.minY) * halfH; moved = true; }
    if (moved) continue;
    /* anchor: the swept box's bottom-right corner into the region's
       bottom-right corner, once per scale level — and never again
       after a shrink-release (re-anchoring both edges would pin the
       head tip onto the same keep-out graze forever) */
    if (!anchored && !released) {
      anchored = true;
      if (Math.abs(b.maxX - FP_FIT_REGION.maxX) > 0.004) { dx += (FP_FIT_REGION.maxX - b.maxX) * halfW; moved = true; }
      if (Math.abs(b.minY - FP_FIT_REGION.minY) > 0.004) { dy += (FP_FIT_REGION.minY - b.minY) * halfH; moved = true; }
      if (moved) continue;
    }
    if (!s.viol) { best = { scale: f, dx, dy }; break; }
    /* keep-out: push right or down (the smaller push) within the
       hard screen limits; if neither fits, shrink and release the
       anchor — the model contracts toward the grip, which sits
       outside the zone, so this always converges */
    const pushR = K - s.violMinX, pushD = s.violMaxY + K;
    const canR = b.maxX + pushR <= HARD, canD = b.minY - pushD >= -HARD;
    if (canR && (pushR <= pushD || !canD)) { dx += pushR * halfW; pushed = true; continue; }
    if (canD) { dy -= pushD * halfH; pushed = true; continue; }
    f *= 0.94; released = true; anchored = false; pushed = false;
  }
  if (best) heldFit = best;
}
function buildHeld() {
  const selId = HOTBAR[selSlot];
  const key = actionMode+':'+String(camp().finish)+':'+(camp().weapon||'')+':'+S.tool + ':' + selId + ':' + S.skin + ':' + S.appearance;
  if (key === heldKey) return;
  heldKey = key;
  if (heldMesh) { heldGroup.remove(heldMesh); heldMesh = null; }
  const g = new THREE.Group();
  // sleeve + hand gripping the handle
  const arm = box(0.13, 0.13, 0.42, (SKINS[S.skin] || SKINS.default).shirt, 0.02, -0.09, 0.14);
  arm.rotation.x = 0.35; g.add(arm);
  g.add(box(0.115, 0.13, 0.13, L.APPEARANCES[S.appearance] || (SKINS[S.skin]||SKINS.default).skin, 0, -0.02, -0.1));
  if (actionMode === 'place' && selId && L.itemForm(selId)) {
    // mode-fix-v1: held selected thing, pickaxe/weapon hidden.
    // fun7c-D/E: formMesh covers BLOCKS and ITEMS alike, true to scale —
    // a stick selected into the hotbar now shows as a thin rod in hand
    // (before, ITEM ids could not be held at all and the hand silently
    // kept showing the previous block).
    // fun7k: the grip is no longer one fixed pose for everything —
    // L.heldPose(selId) gives the category transform (sword-diagonal
    // is for swords; a panel stands flatter, a rod tilts like a wand,
    // an ingot lies in the palm) and heldFormMesh adds the hand-only
    // detail layer (knobs, latches, wraps) over the same base form.
    const pose = L.heldPose(selId);
    const held = heldFormMesh(selId, 0.34 * (pose ? pose.scale : 1));
    if (pose) { held.position.set(pose.pos[0], pose.pos[1], pose.pos[2]); held.rotation.set(pose.rot[0], pose.rot[1], pose.rot[2]); }
    else { held.position.set(0, 0.06, -0.30); held.rotation.set(0.4, 0.6, 0); }
    g.add(held);
  } else if(camp().weapon==='Longbow'){
    // fun7k: bow lives in its own subgroup; updateHeldItem drives the
    // draw (string + nocked arrow travel, bow tips back) from
    // L.bowDrawPose while MINE is held. Refs ride on the group so the
    // per-frame code never rebuilds geometry.
    const bowG = new THREE.Group();
    for(let i=-4;i<=4;i++)bowG.add(box(.045,.1,.05,0xa06a30,0,i*.085,-.23+.008*i*i)); // fun7m: same limb wood as the pixel bow palette
    const bowString = box(.009,.7,.009,0xffe6bc,0,0,-.10);
    const bowArrow = box(.02,.02,.58,0xffd989,0,0,-.26);
    bowG.add(bowString); bowG.add(bowArrow);
    g.add(bowG);
    g.userData.bow = { g: bowG, string: bowString, arrow: bowArrow };
  }else if(camp().weapon && L.fpGearPose(camp().weapon) && (camp().weapon.endsWith('axe')||camp().weapon.endsWith('shovel'))){
    g.add(makeToolFP(camp().weapon)); // fun7k: all tiers, not just iron
  }else if(camp().weapon){
    const sw=makeSword(camp().weapon); // sword-visual-v2 detailed FP blade
    const sp=L.fpGearPose(camp().weapon);
    if(sp){ sw.scale.setScalar(sp.scale); sw.position.set(sp.pos[0],sp.pos[1],sp.pos[2]); sw.rotation.set(sp.rot[0],sp.rot[1],sp.rot[2]); }
    g.add(sw);
  }else if (S.tool !== 'hand') {
    const pick = makePickaxe(S.tool);
    const pp = L.fpGearPose('pickaxe');
    pick.scale.setScalar(pp.scale);
    // mech-fix-v1: lower-right diagonal, head toward centre-up, hand
    // visible gripping the handle's lower third. Portrait frustum is
    // narrow, so the diagonal is steep and the model compact.
    pick.position.set(pp.pos[0], pp.pos[1], pp.pos[2]);
    pick.rotation.set(pp.rot[0], pp.rot[1], pp.rot[2]);
    g.add(pick);
  }
  heldMesh = g; heldGroup.add(g);
  computeHeldFit(); // fun7v: measure the corner-anchored FP fit for the new held mesh
}
/* fun7k held-model animation state. All three are transform-only:
   geometry is built by buildHeld/makeShieldFP on state change, the
   per-frame code below only moves groups (the ghost system's rule). */
let bowDrawT = 0;                    // 0..1 Longbow draw while MINE held
let eatFxT = 0, eatFxId = 0, eatMesh = null; // eat raise overlay timer
let shieldRaise = 0, offGroup = null, offKey = ''; // FP off-hand shield
function updateHeldItem(dt, now) {
  buildHeld(); syncHeroHeld();
  if (heroTool !== S.tool) {   // third-person avatar shows equipped tier too
    const vis = hero.visible;
    scene.remove(hero);
    hero = heroModel();
    heroTool = S.tool; hero.visible = vis; scene.add(hero);
    applyHeroStaff(); // fun7o: fresh hero group — re-attach staff visuals
  }
  heldGroup.visible = !thirdPerson;
  // swing-sync-v1: phase advanced in advanceSwing() before hit logic
  if (!heldGroup.visible) return;
  const swing = swingAmt;
  const cp = L.swingPose(swingT < 1 ? swingT : 0); // mech-fix-v1 FP swing offsets
  const bobY = (moving => moving)(Math.hypot(joyVec.x, joyVec.y) > 0.15) && player.onGround
    ? Math.sin(walkCycle * 2) * 0.018 : 0;
  // grip-fix-v1: aspect-aware placement (was fixed x=0.30, outside the
  // 0.20 half-width portrait frustum = invisible on iPhone). Separate
  // depth-cleared pass preserved, so walls still cannot clip it.
  const hp = L.heldPlacement(heldCamera.aspect);
  if (Math.abs(heldCamera.aspect - heldFitAspect) > 0.001) computeHeldFit(); // fun7v: refit on aspect change
  heldGroup.scale.setScalar(hp.scale * heldFit.scale);
  heldGroup.position.set(hp.x + heldFit.dx, hp.y + heldFit.dy + bobY, hp.z);
  heldGroup.rotation.set(0, 0, 0);
  heldGroup.rotateY(-0.12 + cp.fpRotY);
  heldGroup.rotateX(player.pitch * 0.18 + cp.fpRotX);
  heldGroup.rotateZ(cp.fpRotZ + ((moving => moving)(Math.hypot(joyVec.x, joyVec.y) > 0.15)
    ? Math.sin(walkCycle) * 0.03 : Math.sin(now * 0.0016) * 0.015));
  // fun7k: Longbow draw — holding MINE with the bow + arrows charges
  // the draw (string and nocked arrow travel, bow tips back); letting
  // go unwinds it. Damage timing is unchanged (the combat loop owns
  // hits); this is the visible draw the reference shows.
  const bow = heldMesh && heldMesh.userData ? heldMesh.userData.bow : null;
  const wantDraw = !!bow && actionMode === 'mine' && breakHeld && (S.inv[108] || 0) > 0;
  bowDrawT = Math.max(0, Math.min(1, bowDrawT + (wantDraw ? dt / 0.7 : -dt / 0.3)));
  if (bow) {
    const bp = L.bowDrawPose(bowDrawT);
    bow.string.position.z = -0.10 + bp.stringPull;
    bow.arrow.position.z = -0.26 + bp.arrowPull;
    bow.arrow.visible = (S.inv[108] || 0) > 0;
    bow.g.rotation.x = bp.rotX; bow.g.position.y = bp.posY; bow.g.position.z = bp.posZ;
  }
  // fun7k: eating raises the food to the face (eatFood arms the
  // overlay; the bite itself stays the existing instant eat).
  if (eatFxT > 0) {
    eatFxT += dt / 0.75;
    if (eatFxT >= 1) { eatFxT = 0; if (eatMesh) { heldGroup.remove(eatMesh); eatMesh = null; } }
  }
  if (heldMesh) heldMesh.visible = !(eatFxT > 0);
  if (eatFxT > 0) {
    if (!eatMesh) { eatMesh = heldFormMesh(eatFxId, 0.3); if (eatMesh) heldGroup.add(eatMesh); }
    if (eatMesh) {
      const pose = L.heldPose(eatFxId), ep = L.eatPose(Math.min(1, eatFxT));
      const bpos = pose ? pose.pos : [0, 0, -0.28], brot = pose ? pose.rot : [0.4, 0.5, 0];
      eatMesh.position.set(bpos[0] - 0.30 * ep.centre, bpos[1] + ep.dY, bpos[2] + ep.dZ);
      eatMesh.rotation.set(brot[0] + ep.dRotX, brot[1], brot[2]);
    }
  }
  // fun7k: off-hand shield in first person — rests low-left, raises
  // into the guard when SNEAK-blocking (same condition family as the
  // TP arm pose). Rebuilt only when the shield/armour state changes.
  const wantShield = shieldReady();
  const oKey = wantShield ? 's' + (camp().armor || 0) : '';
  if (oKey !== offKey) {
    offKey = oKey;
    if (offGroup) { heldScene.remove(offGroup); offGroup = null; }
    if (wantShield) { offGroup = makeShieldFP(); heldScene.add(offGroup); }
  }
  if (offGroup) {
    const blocking = careful && !breakHeld && !keys.KeyX;
    shieldRaise = Math.max(0, Math.min(1, shieldRaise + (blocking ? dt / 0.18 : -dt / 0.25)));
    const sp = L.shieldPose(shieldRaise);
    offGroup.position.set(sp.pos[0] * (hp.x / 0.30 || 1), sp.pos[1], sp.pos[2]);
    offGroup.rotation.set(sp.rot[0], sp.rot[1], sp.rot[2]);
  }
  // enchantment sparkle on diamond tools (world particles at the eye)
  if (actionMode === 'mine' && S.tool === 'diamond' && Math.random() < dt * 3.5) {
    const e = eyePos(), f = lookDir();
    burst(e.x + f.x * 0.7, e.y - 0.2, e.z + f.z * 0.7, 0xb388ff, 1, 0.2, 0.12);
  }
}

// ---- HUD / hotbar -----------------------------------------------------------
/* fun7d (Mark 2026-12-29 00:09, with his hotbar screenshot): the swipe
   he asked for belongs to the MAIN-SCREEN quick bar, not the bag. The
   strip now holds EVERY placeable block and hand item the player owns
   — not just the fixed 8 — and scrolls sideways. Order: the classic
   base order first (stable), then every other owned id ascending;
   the list is rebuilt deterministically from the inventory, and an id
   once shown stays for the session (a 0-count slot stays selectable,
   exactly like the base 8 always did), so the order never reshuffles
   across saves or actions. Selection is ID-based (selId); selSlot is
   only its current index in HOTBAR, kept in sync by syncHotbar(). */
const HOTBAR_BASE = [2, 3, 7, 5, 8, 9, 14, 16];
let HOTBAR = HOTBAR_BASE.slice();
let selSlot = 0;
let selId = HOTBAR[0];
let hotbarScroll = 0, hotbarReveal = false, hbDrag = null;
function hotbarEligible(id) {
  if (L.ITEMS[id]) return !L.ITEMS[id].food;   // food is eaten from the bag, not held
  return !!(L.BLOCKS[id] && L.PLACEABLE.includes(id));
}
function hotbarIds() {
  const out = [], seen = new Set();
  const push = id => { if (!seen.has(id) && hotbarEligible(id)) { seen.add(id); out.push(id); } };
  for (const id of HOTBAR_BASE) push(id);
  if (room) { for (const id of L.PLACEABLE) push(id); }
  else for (const id of Object.keys(S.inv).map(Number).filter(id => S.inv[id] > 0).sort((a, b) => a - b)) push(id);
  return out;
}
function syncHotbar() {
  for (const id of hotbarIds()) if (!HOTBAR.includes(id)) HOTBAR.push(id);
  let i = HOTBAR.indexOf(selId);
  if (i < 0) { selId = HOTBAR[0]; i = 0; }
  selSlot = i;
}
function selectHotbarId(id, reveal) {
  if (!HOTBAR.includes(id)) HOTBAR.push(id);
  selId = id; selSlot = HOTBAR.indexOf(id);
  if (reveal) hotbarReveal = true;
}
const tileCache = new Map();
function tileDataURL(tileI) {
  if (tileCache.has(tileI)) return tileCache.get(tileI);
  const c = document.createElement('canvas'); c.width = c.height = 48;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  g.drawImage(atlas.canvas, (tileI % ATLAS_COLS) * TILE, Math.floor(tileI / ATLAS_COLS) * TILE, TILE, TILE, 0, 0, 48, 48);
  const url = c.toDataURL(); tileCache.set(tileI, url); return url;
}
function renderHotbar() {
  syncHotbar();
  const hb = $('hotbar');
  /* fun7d: innerHTML='' resets the strip's scrollLeft too — snapshot
     it and put it back, so mining/placing/crafting never throw the
     strip back to its start (same disease as scroll-keep-v1, sideways). */
  const keepScroll = hb.scrollLeft || hotbarScroll;
  hb.innerHTML = '';
  HOTBAR.forEach((id) => {
    const d = document.createElement('div');
    d.className = 'slot' + (id === selId ? ' sel' : '');
    d.dataset.hbId = id;
    /* fun7c-D: ITEM ids (stick & co.) can sit in the hotbar too — they
       have no atlas tile, so the slot shows their emoji icon instead
       of a block face (the old code read BLOCKS[id].tile and would
       have thrown / shown the wrong thing).
       fun7e: the slot now shows the ONE unified icon (itemIconURL —
       the item's own form in its own material, same as the bag and
       the craft list); the emoji/tile paths remain only as the
       no-BCIcons fallback the Node render tests exercise. */
    const iconU = typeof itemIconURL === 'function' ? itemIconURL(id) : null;
    /* fun7f: the cell label is the item's FULL name — the old
       first-word label made Planks / Planks Slab / Planks Stairs all
       read "Planks" and two different stairs both read "Stone"
       (Mark's 2026-12-29 00:43 photo). The font shrinks with length
       and the label may wrap (see .slot .nm). */
    const nmFull = L.itemName(id);
    const nmFs = nmFull.length <= 10 ? 8 : nmFull.length <= 16 ? 7 : 6;
    const nmHtml = `<div class="nm" style="font-size:${nmFs}px">${nmFull}</div>`;
    if (iconU) {
      d.style.backgroundImage = `url(${iconU})`;
      d.style.backgroundSize = 'contain';
      d.style.backgroundRepeat = 'no-repeat';
      d.style.backgroundPosition = 'center';
      d.innerHTML = `${nmHtml}<div class="cnt">${room?'∞':S.inv[id] || 0}</div>`;
    } else if (L.ITEMS[id]) {
      d.innerHTML = `<div class="ic" style="font-size:25px;line-height:1.15">${L.ITEMS[id].icon}</div>${nmHtml}<div class="cnt">${room?'∞':S.inv[id] || 0}</div>`;
    } else {
      d.style.backgroundImage = `url(${tileDataURL(L.BLOCKS[id].tile)})`;
      d.innerHTML = `${nmHtml}<div class="cnt">${room?'∞':S.inv[id] || 0}</div>`;
    }
    /* fun7d: TAP selects, DRAG scrolls the strip. A press that moves
       >8px is a swipe, not a tap: mouse drags scroll the strip by
       hand; touch lets the browser's native pan-x scrolling take over
       (it ends in pointercancel, which clears the pending tap), so a
       swipe never selects and never reaches the look controls — the
       strip is in isInteractiveTarget() already, so it cannot rotate
       the camera or fire a game action either. */
    d.addEventListener('pointerdown', e => {
      hbDrag = { id, x: e.clientX, sl: hb.scrollLeft || 0, moved: false, mouse: e.pointerType === 'mouse' };
    });
    d.addEventListener('pointermove', e => {
      if (!hbDrag || hbDrag.id !== id) return;
      const dx = e.clientX - hbDrag.x;
      if (Math.abs(dx) > 8) hbDrag.moved = true;
      if (hbDrag.moved && hbDrag.mouse) { hb.scrollLeft = hbDrag.sl - dx; hotbarScroll = hb.scrollLeft; }
    });
    d.addEventListener('pointerup', () => {
      if (!hbDrag || hbDrag.id !== id) return;
      const wasDrag = hbDrag.moved; hbDrag = null;
      if (wasDrag) return;
      selectHotbarId(id); heldKey = ''; heroHeldKey = ''; setActionMode('place'); renderHotbar(); sfx.pop();
    });
    d.addEventListener('pointercancel', () => { if (hbDrag && hbDrag.id === id) hbDrag = null; });
    hb.appendChild(d);
  });
  /* fun7f: a selected HAND item (gold bar & co.) turns the PLACE
     button into a quiet IN HAND state — pressing it is no longer an
     "error" that fires a toast across the boss bar (Mark's photo:
     the hand-item toast sat on THE GRINCH bar, both unreadable). */
  const bpEl = $('btn-place');
  if (bpEl && bpEl.classList) {
    const handItem = !!L.ITEMS[selId];
    bpEl.classList.toggle('handitem', handItem && selId !== 158);
    const sm = bpEl.querySelector ? bpEl.querySelector('small') : null;
    if (sm) sm.textContent = selId === 158 ? 'POUR 💧' : handItem ? 'IN HAND' : 'PLACE';
  }
  /* fun7u: the intended offset is computed, not read back — on iOS a
     scrollLeft assigned in the same task as the innerHTML rebuild
     can be dropped before layout, and the read-back would then
     "preserve" 0. The reveal jump itself only ever comes from the
     bag tap (selectHotbarId with reveal); pickups/rewards re-render
     through here with keepScroll, so the strip never jumps on its
     own (Mark's 2026-12-31 video: the bar leaping around while the
     magnet streamed pickups in). */
  let intendedScroll = keepScroll;
  if (hotbarReveal) {
    hotbarReveal = false;
    const selEl = hb.children[selSlot];
    if (selEl && typeof selEl.offsetLeft === 'number') intendedScroll = Math.max(0, selEl.offsetLeft - 10);
  }
  hb.scrollLeft = intendedScroll;
  hotbarScroll = intendedScroll;
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => {
    if (Math.abs((hb.scrollLeft || 0) - intendedScroll) > 1 &&
        Math.abs((hotbarScroll || 0) - intendedScroll) <= 1) hb.scrollLeft = intendedScroll;
  });
}
/* fun7d: remember the strip's sideways scroll between re-renders
   (renderHotbar also snapshots it; this keeps it fresh while the
   player swipes without any action in between). */
$('hotbar').addEventListener('scroll', () => { hotbarScroll = $('hotbar').scrollLeft || 0; }, { passive: true });
function toolDef() { return L.TOOLS.find(t => t.id === S.tool) || L.TOOLS[0]; }
let hungerT = 0, regenT = 0, hurtCd = 0;
function addXp(n) {
  L.ensureExpeditions(S);
  const before = L.levelForXp(S.xp || 0).level;
  S.xp = (S.xp || 0) + n;
  const after = L.levelForXp(S.xp).level;
  if (after > before) {
    banner('⭐ Level ' + after + '!');
    sfx.levelup(); burst(player.pos.x, player.pos.y + 2, player.pos.z, 0x69f0ae, 36, 3);
    S.coins += 25 * after;
  }
  milestoneCheck();
  refreshHUD();
}
function damage(n, why, attacker) {
  if(room||n<=0)return; n=Math.ceil(n*(1-(camp().armor||0)*.16));
  if (n <= 0 || hurtCd > 0 || player.fly) return;
  if(canGuard(attacker)){hurtCd=.65;sfx.pop();toast('🛡 Blocked',750);
  /* fun7p: a blocked hit wears the Shield (only when the guard came
     from an actual shield — armour tier 3 can guard without one). */
  if(camp().shield){const sb=L.applyWear(S,{slot:'shield',n:1});if(sb)toolBrokeToast(sb);else save();}
  return}
  if(why==='fall'&&camp().rune==='drift')n=Math.ceil(n/2);
  /* fun5: a landed hunter hit buys 1.05s of hunter-invulnerability
     (HOSTILE_HURT_CD, +50% vs the general 0.7s) — chain-hits from a
     pack no longer drain hearts back to back. Bosses/king/fall/lava
     keep the classic 0.7s. */
  hurtCd = L.HOSTILES[why] ? L.HOSTILE_HURT_CD : 0.7;
  /* move-fix-v1: real knockback velocity (swept in physics, so walls
     stop it) — spider chain-hits in Mark's video just drained hp. */
  if (attacker && attacker.x !== undefined) {
    const kx = player.pos.x - attacker.x, kz = player.pos.z - attacker.z;
    const kd = Math.hypot(kx, kz) || 1;
    player.knock = { x: kx / kd * 5.5, z: kz / kd * 5.5 };
    if (player.onGround) player.vel.y = Math.max(player.vel.y, 3.2);
  }
  S.hp = Math.max(0, (S.hp ?? 20) - n);
  sfx.hurt();
  if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('error');
  if (S.hp <= 0) {
    S.hp = 20; S.hunger = Math.max(10, S.hunger);
    player.pos.set(world.spawn.x, world.spawn.y, world.spawn.z);
    player.vel.set(0, 0, 0);
    const home=bedSpot();if(home)player.pos.copy(home);banner(home?'Back at your bed':'💫 Ouch! Back to spawn');
    toast('Eat 🍎 to keep hearts full — apples drop from leaves!');
  } else toast('💔 -' + n + ' hp' + (why === 'lava' ? ' — lava burns!' : ''));
  refreshHUD(); save();
}
function eatFood() {
  const foodId = [103, 102].find(id => (S.inv[id] || 0) > 0);
  if (!foodId) { toast('No food — apples 🍎 drop from leaves, bread 🍞 from flowers (craft 🔨)'); return; }
  if (S.hunger >= 20 && S.hp >= 20) { toast('Full already 😋'); return; }
  S.inv[foodId]--;
  S.hunger = Math.min(20, S.hunger + L.ITEMS[foodId].food);
  S.hp = Math.min(20, S.hp + 2);
  sfx.eat(); triggerSwing(true);
  eatFxId = foodId; eatFxT = 0.0001; // fun7k: the eaten food rises to the face in the viewmodel
  toast(L.ITEMS[foodId].icon + ' Yum! Hunger ' + S.hunger + '/20');
  refreshHUD(); save();
}
function renderVitals() {
  const hp = Math.max(0, Math.min(20, Math.round(S.hp ?? 20)));
  const hu = Math.max(0, Math.min(20, Math.round(S.hunger ?? 20)));
  // one icon + count + slim bar (Mark: too many heart/apple icons)
  $('hearts').querySelector('span').textContent = '×' + Math.ceil(hp / 2);
  $('hunger').querySelector('span').textContent = '×' + Math.ceil(hu / 2);
  $('hpbar').firstElementChild.style.width = (hp / 20 * 100) + '%';
  $('hubar').firstElementChild.style.width = (hu / 20 * 100) + '%';
  const foodCount = (S.inv[102] || 0) + (S.inv[103] || 0);
  const ec = $('eat-count'); if (ec) { ec.textContent = foodCount; ec.style.display = foodCount ? 'grid' : 'none'; }
  const lv = L.levelForXp(S.xp || 0);
  $('xplevel').textContent = 'Lv ' + lv.level;
  $('xpfill').style.width = Math.min(100, lv.into / lv.need * 100) + '%';
}
// Original generated voxel inventory artwork, packed into one optimized atlas.
const ITEM_ART = { materials:0, builder_pack:1, glow_pack:2, lanterns:2, boom_pack:3, diamond_tool:4,
 skin_knight:5, skin_ninja:6, skin_royal:7, pet_fox:8, sky_island:9, coin_chest:10, rations:11,
 wood:12, stone:13, iron:14, gold:15, diamond:4 };
function artStyle(id) {
  const i=ITEM_ART[id];
  return Number.isInteger(i)?'--art-x:'+((i%4)*100/3)+'%;--art-y:'+(Math.floor(i/4)*100/3)+'%':'';
}
function craftArt(i){return '<div class="ic craft-art" style="--art-x:'+((i%4)*100/3)+'%;--art-y:'+(Math.floor(i/4)*100/3)+'%" aria-hidden="true"></div>'}
/* fun7j: generated portraits for the beginner-delta items, in their own
   4x4 atlas embedded in turbo.css (.rec-art, the same channel and
   dark-teal portrait style as the gear atlas). Cells: 0 Furnace, 1 Crafting Table, 2 Charcoal,
   3 Bucket, 4 Bucket of Water, 5 Raw Meat, 6 Cooked Meat, 7 Wood Axe,
   8 Stone Axe, 9 Wood Shovel, 10 Stone Shovel. Surfaces that feature
   generated art (craft cards, gear cards, the smelt sheet) show these;
   the quick bar and bag keep the unified form icon (fun7e) as before. */
function beginnerArt(i){return '<div class="ic rec-art" style="--art-x:'+((i%4)*100/3)+'%;--art-y:'+(Math.floor(i/4)*100/3)+'%" aria-hidden="true"></div>'}
const RECIPE_ART2={craftingtable:1,furnace:0,bucket:3};
const SMELT_ART={154:2,156:6};
const RECIPE_ART={planks:15,sticks:14,torches:9,bread:13,wheatbread:13};
function itemArt(id,fallback) {
  return Number.isInteger(ITEM_ART[id]) ? '<div class="ic item-art" style="'+artStyle(id)+'" aria-hidden="true"></div>' :
    '<div class="ic" aria-hidden="true">'+fallback+'</div>';
}
function refreshHUD() {
  renderVitals();
  for (const id of ['coins', 'shop-coins', 'inv-coins']) {
    const el = $(id); if (el) el.querySelector('span').textContent = S.coins;
  }
  const material = PICKAXE_MAT[S.tool], toolPill = $('toolpill');
  toolPill.querySelector('span').textContent = toolDef().name.replace(' Pickaxe', '');
  /* fun7p: the equipped pickaxe's durability bar under the pill. */
  const durEl = $('toolpill-dur');
  if (durEl) {
    const frac = L.durabilityFrac('pick', S.tool, S);
    if (frac == null) durEl.style.display = 'none';
    else {
      durEl.style.display = 'block';
      const fill = durEl.querySelector('i');
      fill.style.width = Math.max(2, Math.round(frac * 100)) + '%';
      fill.style.background = frac > 0.5 ? '#69f0ae' : frac > 0.25 ? '#ffd54f' : '#ff5252';
    }
  }
  toolPill.style.setProperty('--tier-color',material?.hex || '#c4e6d7');
  toolPill.dataset.tier=S.tool;
  const toolIcon = toolPill.querySelector('.ic');
  if (toolIcon && material) {
    toolIcon.classList.add('tier-icon'); toolIcon.setAttribute('style',artStyle(S.tool));
  } else if (toolIcon) { toolIcon.classList.remove('tier-icon'); toolIcon.removeAttribute('style'); }
  $('btn-sound').innerHTML = '<svg class="ic"><use href="#i-' + ((S.sound||musicPlayer?.state().enabled) ? 'sound' : 'mute') + '"/></svg>';
  const expedition = L.ensureExpeditions(S);
  if(winterGuide())return;
  // excite-v1: the main quest chain is the primary goal line; the daily
  // challenge takes over once the chain is finished. Winter tracking
  // (winterGuide above) and the panels below stay untouched.
  const ch = L.chainCurrent(S);
  if (ch) { $('goal').textContent = '🧭 Quest ' + (ch.index + 1) + '/' + ch.total + ': ' + ch.stage.name + ' · ' + ch.cur + '/' + ch.goal + ' · +' + ch.stage.reward.coins + ' 🪙'; return; }
  const dc = L.ensureDailyChallenge(S);
  if (!dc.state.claimed) { $('goal').textContent = '📅 Daily: ' + dc.def.name + ' · ' + L.dailyChallengeProgress(S) + '/' + dc.def.goal + ' · +' + dc.def.reward + ' 🪙'; return; }
  const ready = L.EXPEDITIONS.filter(q => !expedition.claimed[q.id] && L.expeditionProgress(S,q) >= q.goal);
  const pending = L.EXPEDITIONS.find(q => !expedition.claimed[q.id]);
  if (ready.length) { $('goal').textContent = '🎁 ' + ready.length + ' expedition reward' + (ready.length > 1 ? 's' : '') + ' ready — claim'; return; }
  if(winterRoot&&!S.winter26?.days[winterDate]?.dailyIgnored&&!S.winter26?.days[winterDate]?.opened){
    $('goal').textContent='🎄 Tap for a daily gift!';return;
  }
  if (pending) { $('goal').textContent = pending.icon + ' ' + pending.name + ' · ' + L.expeditionProgress(S,pending) + '/' + pending.goal + ' · +' + pending.reward + ' coins'; return; }
  const f60 = L.first60Next(S);
  if (f60) { $('goal').textContent = f60.icon+' '+f60.name+' · +'+f60.reward+' 🪙'; return; }
  const nq = L.nextQuest(S);
  $('goal').textContent = nq
    ? 'Goal: ' + nq.quest.name + ' (' + nq.cur + '/' + nq.quest.goal + ') · +' + nq.quest.reward + ' coins'
    : 'All quests done — free build!';
}
let toastTimer = null;
function toast(msg, ms) {
  const t = $('toast'); t.textContent = msg; t.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.style.display = 'none', ms || 2400);
}
function banner(msg) {
  const b = $('banner'); b.textContent = msg; b.style.display = 'block';
  setTimeout(() => b.style.display = 'none', 2200);
}
function refreshAll() { refreshHUD(); renderHotbar(); refreshPet(); }

// ---- quests / daily ---------------------------------------------------------
function checkQuests() {
  for (const q of L.QUESTS) {
    if (S.questsDone[q.id]) continue;
    if ((S.stats[q.stat] || 0) >= q.goal) {
      S.questsDone[q.id] = true; S.coins += q.reward;
      banner('🏆 Quest complete! +' + q.reward + ' 🪙');
      sfx.rare(); if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');
      refreshHUD(); save();
    }
  }
  dailyCheck();
}

// ---- mining / placing --------------------------------------------------------
/* mech-fix-v1 crack overlay: exactly 10 stages (0-9) synced to break
   progress, original procedural line art (same seeded cracks grow
   stage by stage). Shared materials, swapped per stage. */
let _crackMats = null;
function crackMaterial(stage) {
  if (!_crackMats) {
    _crackMats = [];
    for (let st = 0; st < 10; st++) {
      // crack-visual-v2: natural branching cracks on 128px canvas.
      // Seeded rng: same crack network every stage, it grows outward
      // (reach) and gains main cracks — never reshuffles.
      const style = L.crackStyle(st);
      const S = style.canvas;
      const c = document.createElement('canvas'); c.width = c.height = S;
      const g = c.getContext('2d');
      const rng = L.mulberry32(777);
      const segs = []; // [x1,y1,x2,y2,widthScale]
      function grow(x, y, ang, len, w, depth) {
        let px = x, py = y, a = ang;
        const steps = 3 + Math.floor(rng() * 3);
        for (let i = 0; i < steps; i++) {
          a += (rng() - 0.5) * 0.85;               // jagged wander
          const stepLen = len / steps * (0.7 + rng() * 0.6);
          const nx = Math.max(2, Math.min(S - 2, px + Math.cos(a) * stepLen));
          const ny = Math.max(2, Math.min(S - 2, py + Math.sin(a) * stepLen));
          segs.push([px, py, nx, ny, w * (1 - i / steps * 0.55)]); // taper
          if (depth > 0 && rng() < 0.55)           // side branch
            grow(nx, ny, a + (rng() < 0.5 ? -1 : 1) * (0.5 + rng() * 0.7),
                 len * 0.45, w * style.taper, depth - 1);
          px = nx; py = ny;
        }
      }
      for (let i = 0; i < style.lines; i++) {
        const cx = S * (0.32 + rng() * 0.36), cy = S * (0.32 + rng() * 0.36);
        const arms = 3 + Math.floor(rng() * 3);
        for (let k = 0; k < arms; k++)
          grow(cx, cy, (k / arms) * Math.PI * 2 + rng() * 0.9,
               S * style.reach * (0.65 + rng() * 0.5), 1, style.branchDepth);
      }
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (const [color, width] of [[style.haloColor, style.haloWidth],
                                    [style.coreColor, style.coreWidth]]) {
        g.strokeStyle = color;
        for (const [x1, y1, x2, y2, w] of segs) {
          g.lineWidth = Math.max(0.6, width * w);
          g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.anisotropy = 4;
      _crackMats.push(new THREE.MeshBasicMaterial({ map: tex, transparent: true,
        opacity: style.opacity, depthWrite: false, polygonOffset: true,
        polygonOffsetFactor: style.polygonOffsetFactor }));
    }
  }
  return _crackMats[Math.max(0, Math.min(9, stage | 0))];
}
/* fun7u: the crack overlay is a PLANE exactly the struck face's
   size (L.crackStyle().faceSize), placed by L.crackFace — the old
   1.012 box drew the web on all six faces, so wherever the next cell
   was air the cracks floated in space beside/above the block
   (Mark's 2026-12-31 video: webs hanging off the gold ore). */
const crackMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), crackMaterial(0));
crackMesh.renderOrder = 3; crackMesh.visible = false; scene.add(crackMesh);
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
  // stuck-fix-v1: target outline readable in the dark
  new THREE.LineBasicMaterial({ color: 0xfff176, transparent: true, opacity: 0.95 }));
highlight.visible = false; scene.add(highlight);
/* place-fix-v1: ghost preview of where the block will land.
   fun7g: the ghost is no longer one full-cube outline for everything
   (the fun7f audit's named leftover) — it is rebuilt from the SAME
   placement plan PLACE itself will run (L.placementPlan) and the
   SAME form boxes the world renderer emits (L.ghostGeometry over
   L.itemForm), so a bottom slab previews half-height, a stair shows
   its direction, a flower its plant shape, a door both of its cells.
   The group is rebuilt ONLY when the plan key (cells + ok) changes —
   never per frame — so aiming around costs no geometry churn. */
const ghostMat = new THREE.MeshBasicMaterial({ color: 0x69f0ae, transparent: true, opacity: 0.35, depthWrite: false });
const placeGhost = new THREE.Group();
placeGhost.renderOrder = 4; placeGhost.visible = false; scene.add(placeGhost);
let ghostKey = null;
function setGhost(cells, ok) {
  ghostMat.color.setHex(ok ? 0x69f0ae : 0xff5252);
  ghostMat.opacity = ok ? 0.35 : 0.22;
  const key = (ok ? '1' : '0') + '|' + cells.map(c => c.x + ',' + c.y + ',' + c.z + ',' + c.id).join(';');
  if (key !== ghostKey) {
    ghostKey = key;
    for (const m of [...placeGhost.children]) { placeGhost.remove(m); m.geometry.dispose(); }
    for (const b of L.ghostGeometry(cells)) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(
        Math.max(0.02, b[3] - b[0]), Math.max(0.02, b[4] - b[1]), Math.max(0.02, b[5] - b[2])), ghostMat);
      m.position.set((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2);
      m.renderOrder = 4;
      placeGhost.add(m);
    }
  }
  placeGhost.visible = true;
}
function hideGhost() { placeGhost.visible = false; }
let placeFlashUntil = 0, placeToastAt = 0;
let breaking = null, breakProgress = 0, breakHeld = false;
/* fun7s: NO mine latch (the fun7r one-press-one-block latch was
   reverted at Mark's word, 2026-12-30 23:42 — a held MINE mines
   continuously again, exactly as before fun7r). */
function lookDir() {
  return new THREE.Vector3(
    -Math.sin(player.yaw) * Math.cos(player.pitch),
    Math.sin(player.pitch),
    -Math.cos(player.yaw) * Math.cos(player.pitch));
}
function eyePos() { return new THREE.Vector3(player.pos.x, player.pos.y + (careful&&!player.fly?L.SNEAK_EYE_H:L.EYE_H), player.pos.z); } // mech-fix-v1 eye 1.62 / sneak 1.27
function aimedAt(pos) {   // combat-fix-v1: generous aim cone, like King bonk
  const d = { x: -Math.sin(player.yaw), z: -Math.cos(player.yaw) }; // perf-fix-v1: no Vector3
  const to = Math.atan2(player.pos.x - pos.x, player.pos.z - pos.z);
  const diff = Math.abs(((Math.atan2(-d.x, -d.z) - to) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
  return diff < 0.95;
}
function mobInReach() { // perf-fix-v1: scalar math, zero allocation
  const r = reach(), r2 = r * r;
  const test = m => {
    if (!m || !m.g.visible) return false;
    const dx = m.g.position.x - player.pos.x, dy = m.g.position.y - player.pos.y, dz = m.g.position.z - player.pos.z;
    return dx * dx + dy * dy + dz * dz < r2 && aimedAt(m.g.position);
  };
  if (test(king)) return true;
  for (const m of mobs) if (m.kind === 'slime' && test(m)) return true;
  return false;
}
function targetBlock() {
  // place-fix-v1: camera-ray primary in third person (the old
  // same-cell-from-eyes confirmation silently dropped most
  // ground/corner targets), eye fallback + aim-assist cone.
  return L.targetBlockAt(getB, eyePos(), camera.position, lookDir(), thirdPerson, L.REACH);
}
function explode(cx, cy, cz) {
  sfx.boom(); S.stats.booms++;
  burst(cx + 0.5, cy + 0.5, cz + 0.5, 0xff9800, 46, 7);
  burst(cx + 0.5, cy + 0.5, cz + 0.5, 0x616161, 30, 5);
  for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) {
    if (dx * dx + dy * dy + dz * dz > 6) continue;
    const x = cx + dx, y = cy + dy, z = cz + dz;
    const id = getB(x, y, z);
    if (id && id !== 18 && id !== 17) {
      world.data[L.idx(x, y, z)] = 0;
      S.worlds[S.worldKind].edits[x + ',' + y + ',' + z] = 0;
      if (Math.random() < 0.5) addInv(L.BLOCKS[id].drop || id, 1, true);
    }
  }
  rebuildChunkAt(cx, cz); rebuildChunkAt(cx - 2, cz - 2); rebuildChunkAt(cx + 2, cz + 2);
  rebuildChunkAt(cx - 2, cz + 2); rebuildChunkAt(cx + 2, cz - 2);
  save(); checkQuests();
  if (!mpApplying) mpSendEdit(cx, cy, cz, 0);
  if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred('heavy');
}
function addInv(id, n, silent) {
  S.inv[id] = (S.inv[id] || 0) + n;
  if (!silent) renderHotbar();
}
/* fun2: opening a shrine chest in the home world is a one-time
   discovery (banner + coins/xp from L.discoverSecret). The chest
   itself respawns daily like every chest; the discovery does not. */
function maybeDiscoverSecret(x, y, z) {
  if (S.worldKind !== 'meadow' || !world || !world.secrets) return;
  const idx = L.secretIndexAt(world.secrets, x, y, z);
  if (idx < 0) return;
  const d = L.discoverSecret(S, idx);
  if (!d) return;
  S.stats.secrets = (S.stats.secrets || 0) + 1;
  banner('🔮 Secret found: ' + world.secrets[idx].name + '! +' + d.coins + ' 🪙');
  sfx.rare();
  toast('A hidden shrine, found by exploring — ' + L.ensureSecrets(S).length + ' of ' + world.secrets.length + ' secrets', 3200);
}
/* fun2: Secret Compass HUD — while the crafted compass (item 110) is
   in the bag, a small pill under the goal line points at the nearest
   undiscovered shrine of the home world. DOM is touched only when
   the text actually changes. */
let compassText = '';
function updateCompass() {
  const el = $('compass'); if (!el) return;
  let txt = '';
  if ((S.inv[110] || 0) > 0 && S.worldKind === 'meadow' && world && world.secrets && !room) {
    const heading = Math.atan2(-Math.sin(player.yaw), -Math.cos(player.yaw));
    const c = L.compassFor(S, world.secrets, player.pos, heading);
    txt = c ? '🧭 ' + c.arrow + ' ' + Math.round(c.dist) + ' · ' + c.secret.name : '🧭 All secrets found ✨';
  }
  if (txt !== compassText) { compassText = txt; el.textContent = txt; el.style.display = txt ? 'block' : 'none'; }
}
/* fun7r: own-chest marker — while enabled (S.chestMark !== false,
   toggled in the chest sheet), a small pill under the compass
   points at the player's NEAREST OWN chest with an 8-way arrow +
   distance, exactly the compass pattern above. Other players'
   chests are never shown (L.nearestOwnChest filters by owner).
   Hidden while standing at the chest itself (< 2.5 blocks). */
let chestMarkText = '';
function updateChestMark() {
  const el = $('chestmark'); if (!el) return;
  let txt = '';
  if (S.chestMark !== false && !room) {
    const entries = [];
    for (const [k, e] of fun7MetaMap) {
      if (!e || !e.meta || e.meta.t !== 'chest') continue;
      const q = k.split(',').map(Number);
      if (q.length === 3) entries.push({ x: q[0], y: q[1], z: q[2], meta: e.meta });
    }
    const n = L.nearestOwnChest(entries, mpMyId, player.pos);
    if (n && n.dist > 2.5) {
      const heading = Math.atan2(-Math.sin(player.yaw), -Math.cos(player.yaw));
      txt = '🧰 ' + L.compassArrow(Math.atan2(n.dx, n.dz) - heading) + ' ' + Math.round(n.dist) + ' blocks';
    }
  }
  if (txt !== chestMarkText) { chestMarkText = txt; el.textContent = txt; el.style.display = txt ? 'block' : 'none'; }
}
/* fun7: paired blocks (door, bed) clear BOTH cells with a single
   canonical drop; a mined storage chest spills its whole contents as
   pickups (nothing is ever lost); a mined sign drops the sign and
   its text meta is tombstoned. */
/* fun7p: one wear call per block the PLAYER actually breaks (NPC
   mining runs through npcWorkEdit and never lands here). The wear
   table itself is L.mineWear — the same logic the tests drive. */
function wearMine(blockId) {
  const broke = L.applyWear(S, L.mineWear(S.tool, camp().weapon, blockId));
  if (broke) toolBrokeToast(broke);
}
function fun7BreakBlock(hit) {
  const { x, y, z } = hit, id = hit.id, def = L.BLOCKS[id];
  const spill = [];
  const di = L.doorInfo(id);
  /* fun7u: ATOMIC, like breakBlock — the removals are verified
     BEFORE any spill/XP/wear is paid and before chest/sign metadata
     is cleared (a refused setB must not eat a chest's contents
     record while the chest block itself stays). If the world refused
     the removal (spawn pad), nothing happens at all. */
  if (di) {
    const by = di.part === 'top' ? y - 1 : y;
    setB(x, by, z, 0); setB(x, by + 1, z, 0);
    if (getB(x, by, z) !== 0 || getB(x, by + 1, z) !== 0) return;
    spill.push([x + 0.5, by + 0.6, z + 0.5, 131, 1]);
  } else if (id === 149 || id === 150) {
    setB(x, y, z, 0);
    if (getB(x, y, z) !== 0) return;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nid = getB(x + dx, y, z + dz);
      if ((id === 149 && nid === 150) || (id === 150 && nid === 149)) { setB(x + dx, y, z + dz, 0); break; }
    }
    spill.push([x + 0.5, y + 0.6, z + 0.5, 149, 1]);
  } else if (id === 148) {
    const meta = fun7MetaGet(x, y, z);
    const inv = meta && meta.t === 'chest' ? L.cleanChestInv(meta.inv) : {};
    setB(x, y, z, 0);
    if (getB(x, y, z) !== 0) return;
    fun7MetaSet(x, y, z, null);
    for (const cid in inv) spill.push([x + 0.5, y + 0.7, z + 0.5, +cid, inv[cid]]);
    spill.push([x + 0.5, y + 0.6, z + 0.5, 148, 1]);
  } else if (id === 151) {
    setB(x, y, z, 0);
    if (getB(x, y, z) !== 0) return;
    fun7MetaSet(x, y, z, null);
    spill.push([x + 0.5, y + 0.6, z + 0.5, 151, 1]);
  }
  for (const [px, py, pz, pid, n] of spill) spawnPickup(px, py, pz, pid, n);
  spawnPop(x + 0.5, y + 0.5, z + 0.5, id);
  burst(x + 0.5, y + 0.5, z + 0.5, BLOCK_COLOR[id] || 0x999999, 26, 3.8);
  sfx.break(matOf(id)); triggerSwing(true);
  wearMine(id); // fun7p: doors/beds/chests/signs wear the tool too
  addXp(def.coins ? 4 + def.coins : 1);
  S.stats.mined++;
  chainEvent('mine', id);
  refreshHUD(); save(); checkQuests(); referralCheck();
  if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred('medium');
}
function breakBlock(hit) {
  if(room&&raidModel?.visible&&player.pos.distanceTo(raidModel.position)<reach()+1&&aimedAt(raidModel.position))return;
  if(room)return roomEdit(hit.x,hit.y,hit.z,0);
  L.ensureExpeditions(S);
  const def = L.BLOCKS[hit.id];
  /* fun7r: defense in depth — another player's owned chest never
     breaks through ANY path (the frame loop already refuses to
     crack it). Own and unclaimed chests fall through to the fun7
     spill below. */
  if (hit.id === 148 && L.chestAccess(fun7MetaGet(hit.x, hit.y, hit.z), mpMyId, levelNow(), Date.now()).protectedChest) return;
  if (L.doorInfo(hit.id) || hit.id === 149 || hit.id === 150 || hit.id === 148 || hit.id === 151) { fun7BreakBlock(hit); return; }
  if (hit.id === 24) { // treasure chest
    /* fun7u: atomic — a refused removal (spawn pad) pays no loot. */
    if (!setB(hit.x, hit.y, hit.z, 0) || getB(hit.x, hit.y, hit.z) !== 0) return;
    const loot = L.rollChest(Math.random);
    S.coins += loot.coins;
    for (const id in loot.blocks) addInv(+id, loot.blocks[id], true);
    S.stats.chests++; S.stats.mined++; addXp(30); chainEvent('chest');
    maybeDiscoverSecret(hit.x, hit.y, hit.z); // fun2: shrine chests are discoveries
    burst(hit.x + 0.5, hit.y + 0.8, hit.z + 0.5, 0xffd740, 42, 4.5);
    burst(hit.x + 0.5, hit.y + 0.8, hit.z + 0.5, 0xe040fb, 24, 3.5);
    sfx.chest();
    banner('🎁 ' + loot.label + ' +' + loot.coins + ' 🪙');
    toast('Found: ' + Object.keys(loot.blocks).map(id => L.BLOCKS[id].name + ' ×' + loot.blocks[id]).join(' · '), 3600);
    if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');
    refreshAll(); save(); checkQuests();
    return;
  }
  if (hit.id === 16) { setB(hit.x, hit.y, hit.z, 0); explode(hit.x, hit.y, hit.z); return; }
  /* fun7u: ATOMIC BREAK. The payout below (coins, XP, drop, tool
     wear, stats) only ever runs when the block actually went away.
     Before, setB could silently refuse (spawn pad) and every mining
     cycle paid out again on the same block — the infinite farm in
     Mark's 2026-12-31 video (one gold ore: +12 coins and XP per
     cycle, level 34 -> 36 in 25 s, the block never gone). */
  if (!setB(hit.x, hit.y, hit.z, 0) || getB(hit.x, hit.y, hit.z) !== 0) return;
  spawnPop(hit.x+0.5,hit.y+0.5,hit.z+0.5,hit.id);
  burst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, BLOCK_COLOR[hit.id] || 0x999999, 26, 3.8);
  sfx.break(matOf(hit.id)); triggerSwing(true); // swing-fix-v1: final chop (flowers too)
  wearMine(hit.id); // fun7p: the swing that broke it wears the tool in hand
  /* fun7l: HARVEST GATE — below the ore's pickaxe level the block
     still breaks (nobody soft-locks) but drops nothing and pays no
     coins. fun7p: the payout rule is L.dropFor — ores by level,
     stone-like blocks need any pickaxe at all, soft blocks always
     drop. Mining itself is never blocked (Mark: "mindennel lehet
     mindent"). fun7q: the empty break is silent — no toast, no
     label explains it (descriptions live in the craft cards). */
  const harvest = L.dropFor(S.tool, hit.id);
  const drops = harvest ? oreYield(hit.id) : 0;
  if (harvest) spawnPickup(hit.x+0.5,hit.y+0.6,hit.z+0.5,def.drop||hit.id,drops);
  if ((hit.id === 6 || hit.id === 21 || hit.id === 22) && Math.random() < 0.16) {
    spawnPickup(hit.x+0.5,hit.y+0.8,hit.z+0.5,102,1); toast('🍎 Apple dropped! Tap EAT when hungry');
  }
  addXp(harvest && def.coins ? 4 + def.coins : 1);
  S.stats.mined++;
  if (hit.id === 13) S.stats.diamonds++;
  if (hit.id === 12) S.stats.gold++;
  if (hit.id === 5) { S.stats.logs++; first60Event('log'); }
  chainEvent('mine', hit.id);
  if (hit.id === 3 || hit.id === 10) first60Event('stone');
  if (def.coins && harvest) {
    S.coins += def.coins;
    toast((drops===2?'Echo ×2 · ':'')+'+' + def.coins + ' 🪙 ' + def.name + '!');
    if (hit.id === 13 || hit.id === 12) sfx.rare(); else sfx.coin();
  }
  /* fun7q: a gated ore that breaks empty does so SILENTLY — the
     fun7l/fun7p explanatory "no drop" toast is gone (Mark,
     2026-12-30 23:03: no constant narration of what is what;
     descriptions live in the craft/gear cards only). The drop
     rule itself (L.dropFor above) is unchanged. */
  refreshHUD(); save(); checkQuests(); referralCheck();
  if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred('medium');
}
function placeFail(reason, cell) {
  // place-fix-v1: never silent — red ghost flash + sound + reason
  // fun7g: the flash shows the ATTEMPTED shape (the plan's cells),
  // not a cube at the first cell.
  placeFlashUntil = performance.now() + 260;
  const flashCells = cell && cell.cells ? cell.cells
    : (cell && cell.x !== undefined ? [{ x: cell.x, y: cell.y, z: cell.z, id: HOTBAR[selSlot] }] : null);
  if (flashCells) setGhost(flashCells, false);
  sfx.denied();
  if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('error');
  const now = performance.now();
  if (now - placeToastAt > 1600) {
    placeToastAt = now;
    toast({ 'no-target': '🎯 Aim at a block face to place',
            'occupied': '🧱 That spot is occupied',
            'player': 'Too close — step back to place there',
            'bounds': '🚧 Edge of the world' }[reason] || '🧱 Cannot place there', 1400);
  }
  return false;
}
/* fun7: multi-cell / variant placement plan. The inventory always
   holds the canonical id; the placed variant (slab half, stair
   direction, door plane + top cell, ladder side, bed head) is
   derived from the struck face and the player's facing.
   fun7g: the plan itself now lives in logic.js (L.placementPlan) as
   the SINGLE source shared by placeBlock and the PLACE-mode ghost —
   this wrapper only feeds it the live world + the player's facing. */
function fun7IsShaped(id) { return (id >= 79 && id <= 88) || (id >= 111 && id <= 151); }
function fun7Plan(hit, id) {
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  return L.placementPlan(hit, getB, player.pos, fx, fz, id);
}
function placeBlock() {
  L.ensureExpeditions(S);
  const hit = targetBlock();
  const id = HOTBAR[selSlot];
  /* fun7j: a Bucket of Water POURS instead of placing — the water cell
     goes where a block would (same placementFor rules), the bucket
     empties back into the bag. Checked before the hand-item early
     return below: 158 is an ITEM, but this one has a PLACE action. */
  if (id === 158) {
    if (!room && !(S.inv[158] > 0)) { toast('The bucket is empty — fill it at water 🪣'); return false; }
    const cell = L.placementFor(hit, getB, player.pos, 17);
    if (!cell.ok) return placeFail(cell.reason, cell);
    if (room) return roomEdit(cell.x, cell.y, cell.z, 17);
    /* fun7u: atomic — a refused pour (spawn pad) keeps the full bucket. */
    if (!setB(cell.x, cell.y, cell.z, 17)) return placeFail('occupied', cell);
    S.inv[158]--; addInv(157, 1, true); S.stats.placed++;
    sfx.place('water'); triggerSwing(true); refreshHUD(); renderHotbar(); save(); checkQuests();
    return true;
  }
  /* fun7f: a selected ITEM (stick, gold bar & co.) is simply HELD —
     never an error and never a toast. The PLACE button shows its
     IN HAND state for these (renderHotbar syncs it), so every entry
     path (button, hold-repeat, keyboard) just does nothing, quietly.
     (fun7c-D's toast sat on top of the boss bar — Mark 2026-12-29.) */
  if (L.ITEMS[id]) return false;
  if (!room && !(S.inv[id] > 0)) { toast('No ' + L.BLOCKS[id].name + ' left — mine or visit the shop 🛒'); return false; }
  if (fun7IsShaped(id)) {
    const plan = fun7Plan(hit, id);
    if (!plan || !plan.ok) return placeFail(plan ? plan.reason : 'occupied', plan || hit);
    if (room) return roomEdit(plan.cells[0].x, plan.cells[0].y, plan.cells[0].z, id);
    /* fun7u: atomic — the item is consumed only if at least one plan
       cell actually landed (a fully refused plan, e.g. inside the
       spawn-pad band, costs nothing). */
    let landed = 0;
    for (const c of plan.cells) if (setB(c.x, c.y, c.z, c.id)) landed++;
    if (!landed) return placeFail('occupied', plan);
    L.spendPaid(S, 0, { [id]: 1 }); // fun6: placing burns Stars-taint first
    S.inv[id]--; S.stats.placed++; first60Event('placed');
    sfx.place(matOf(id)); triggerSwing(true); refreshHUD(); renderHotbar(); save(); checkQuests();
    if (id === 148 && getB(plan.cells[0].x, plan.cells[0].y, plan.cells[0].z) === 148) fun7MetaSet(plan.cells[0].x, plan.cells[0].y, plan.cells[0].z, { t: 'chest', inv: {}, own: mpMyId }); // fun7r: a placed chest belongs to its placer; fun7u: only if the anchor cell really landed
    if (id === 151 && getB(plan.cells[0].x, plan.cells[0].y, plan.cells[0].z) === 151) fun7OpenSign(plan.cells[0].x, plan.cells[0].y, plan.cells[0].z);
    return true;
  }
  const cell = L.placementFor(hit, getB, player.pos, id);
  if (!cell.ok) return placeFail(cell.reason, cell);
  const { x, y, z } = cell;
  if(room)return roomEdit(x,y,z,id);
  /* fun7u: atomic — a refused placement (spawn pad) consumes nothing. */
  if (!setB(x, y, z, id)) return placeFail('occupied', cell);
  L.spendPaid(S, 0, { [id]: 1 }); // fun6: placing burns Stars-taint first
  S.inv[id]--; S.stats.placed++; first60Event('placed');
  sfx.place(matOf(id)); triggerSwing(true); refreshHUD(); renderHotbar(); save(); checkQuests();
  return true;
}

// ---- input -------------------------------------------------------------------
const keys = {};
addEventListener('keydown', e => { if(e.target?.matches?.('input,textarea,select,[contenteditable]')||document.querySelector('.sheet.open'))return; keys[e.code] = true; if(e.code==='KeyC'&&!e.repeat&&!player.fly)setCareful(!careful); if (e.code === 'KeyF') toggleFly(); if (e.code === 'KeyV') toggleCam(); if (e.code === 'KeyR' && !e.repeat) respawnToSpawn(); });
addEventListener('keyup', e => keys[e.code] = false);
let joyVec = { x: 0, y: 0 }, joyId = null, sprinting = false;
/* fun7i: the double-tap gesture (sprint arm + backup jump) runs on
   L.makeTapGesture — a touch only counts as a tap when it was short
   and near-still. The old lastJoyTap rule fired pressJump() on ANY
   stick re-grab within 450 ms, so ordinary building movement kept
   "pressing jump by itself" (Mark 2026-12-30). */
const joyTap = L.makeTapGesture();
const joy = $('joy'), knob = $('joyknob');
function joyMove(e) {
  const r = joy.getBoundingClientRect();
  let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  dx/=camp().scale||1;dy/=camp().scale||1;
  const m = Math.hypot(dx, dy), max = 42;
  if (m > max) { dx *= max / m; dy *= max / m; }
  knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  let jx = dx / max, jy = dy / max;
  const mag = Math.hypot(jx, jy);
  const force=stickForce(mag,motionProfile());
  if(!force){jx=0;jy=0}else{jx=jx/mag*force;jy=jy/mag*force}
  joyVec = { x: jx, y: jy };
  joyTap.move(mag);
  if (jy < -0.82 && sprintArmed) sprinting = true;
}
let sprintArmed = false;
function joyStart(id, e) {
  if (joyId !== null) return;
  const now = performance.now();
  sprintArmed = joyTap.start(now);        // double-TAP joystick = sprint
  /* jump-fix-v3 backup JUMP input, fun7i-gated: only on a genuine
     double-TAP (see makeTapGesture) and never while flying — in fly
     mode altitude belongs to UP/DOWN alone, and a buffered phantom
     press would otherwise fire the moment he lands. */
  if (sprintArmed && !player.fly) pressJump();
  joyId = id; joyMove(e);
}
joy.addEventListener('pointerdown', e => {
  e.preventDefault();
  /* jump-fix-v3: NO setPointerCapture anywhere — in Telegram iOS
     WKWebView capture can throw/swallow the matching up/cancel and
     wedge multi-touch tracking. Window-level move/up listeners below
     track the finger without capture. */
  joyStart('p' + e.pointerId, e);
});
joy.addEventListener('pointermove', e => { if ('p' + e.pointerId === joyId) joyMove(e); });
addEventListener('pointermove', e => { if ('p' + e.pointerId === joyId) joyMove(e); });
joy.addEventListener('touchstart', e => {
  e.preventDefault();
  for (const t of e.changedTouches) joyStart('t' + t.identifier, t);
}, { passive: false });
joy.addEventListener('touchmove', e => {
  for (const t of e.changedTouches) if ('t' + t.identifier === joyId) joyMove(t);
}, { passive: false });
const joyEnd = id => { if (id === joyId) { joyId = null; sprinting = false; joyVec = { x: 0, y: 0 }; knob.style.transform = 'translate(-50%,-50%)'; joyTap.end(performance.now()); } };
joy.addEventListener('pointerup', e => joyEnd('p' + e.pointerId));
joy.addEventListener('pointercancel', e => joyEnd('p' + e.pointerId));
addEventListener('pointerup', e => joyEnd('p' + e.pointerId));
addEventListener('pointercancel', e => joyEnd('p' + e.pointerId));
joy.addEventListener('touchend', e => { for (const t of e.changedTouches) joyEnd('t' + t.identifier); });
joy.addEventListener('touchcancel', e => { for (const t of e.changedTouches) joyEnd('t' + t.identifier); });

/* multitouch-look-v2: independent pointer tracking per control, so the
   player can hold MINE (or PLACE / joystick) with one finger and drag to
   turn in any direction with another — or slide the MINE finger itself
   (see pressBtn onDrag). Look drag starts anywhere that is not a button,
   sheet, joystick, hotbar or tutorial control. */
let yawT = null, pitchT = null;
const lookPointers = new Map();   // pointer key -> {x, y}
let lastPointerLookAt = 0;
function rotateLook(dx, dy) {
  if (yawT === null) { yawT = player.yaw; pitchT = player.pitch; }
  yawT -= dx * 0.0046 * motionProfile().turn;
  pitchT -= dy * 0.0046;
  pitchT = Math.max(-1.45, Math.min(1.45, pitchT));
}
function isInteractiveTarget(t) {
  return !!(t && t.closest && t.closest(
    'button, .sheet, #joy, #hotbar, #tutorial .trow, #loading, #mp-pill, .pill, a, input'));
}
function lookStart(key, x, y) {
  if (!lookPointers.has(key)) lookPointers.set(key, { x, y });
}
function lookMove(key, x, y) {
  const last = lookPointers.get(key);
  if (!last) return;
  rotateLook(x - last.x, y - last.y);
  last.x = x; last.y = y;
}
document.addEventListener('pointerdown', e => {
  if (isInteractiveTarget(e.target)) return;
  lastPointerLookAt = performance.now();
  lookStart('p' + e.pointerId, e.clientX, e.clientY);
});
addEventListener('pointermove', e => lookMove('p' + e.pointerId, e.clientX, e.clientY));
const lookEnd = key => lookPointers.delete(key);
addEventListener('pointerup', e => lookEnd('p' + e.pointerId));
addEventListener('pointercancel', e => lookEnd('p' + e.pointerId));
/* touch fallback for Telegram iOS quirks, deduped against pointer events */
document.addEventListener('touchstart', e => {
  if (isInteractiveTarget(e.target)) return;
  if (performance.now() - lastPointerLookAt < 600) return; // pointer path active
  for (const t of e.changedTouches) lookStart('t' + t.identifier, t.clientX, t.clientY);
}, { passive: true });
document.addEventListener('touchmove', e => {
  for (const t of e.changedTouches) lookMove('t' + t.identifier, t.clientX, t.clientY);
}, { passive: true });
document.addEventListener('touchend', e => {
  for (const t of e.changedTouches) lookEnd('t' + t.identifier);
});
document.addEventListener('touchcancel', e => {
  for (const t of e.changedTouches) lookEnd('t' + t.identifier);
});

/* jump-fix-v3 (2026-12-20, Mark iPhone regression): buttons bind to
   touchstart + pointerdown + click with dedupe and NO pointer capture
   (WKWebView capture can swallow up/cancel and wedge tracking).
   Releases are heard on window too, and a 4 s safety release stops a
   lost up-event leaving a button stuck. Presses flash visibly. */
function pressBtn(id, down, up, onDrag, holdMs) {   // combat-fix-v1: long holds allowed for MINE
  const el = $(id); if (!el) return;
  const active = new Set(); let lastDownAt = 0, lastUpAt = 0, safety = null;
  const dragLast = new Map();
  const start = (key, x, y) => {
    const now = performance.now();
    if (active.has(key)) return;
    if (active.size === 0 && now - lastDownAt < 120) return; // touch+pointer duplicate
    const first = active.size === 0;
    active.add(key); lastDownAt = now;
    if (x !== undefined) dragLast.set(key, { x, y });
    el.classList.add('pressed');
    clearTimeout(safety);
    safety = setTimeout(() => { active.clear(); dragLast.clear();
      el.classList.remove('pressed'); if (up) up(); }, holdMs || 4000);
    if (first && down) down();
  };
  const end = key => {
    dragLast.delete(key);
    if (!active.delete(key)) return;
    if (active.size === 0) {
      clearTimeout(safety); lastUpAt = performance.now();
      el.classList.remove('pressed'); if (up) up();
    }
  };
  el.addEventListener('touchstart', e => {
    e.preventDefault();
    for (const t of e.changedTouches) start('t' + t.identifier, t.clientX, t.clientY);
  }, { passive: false });
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    start('p' + e.pointerId, e.clientX, e.clientY);
  });
  el.addEventListener('click', e => {
    /* last-resort path: only if no touch/pointer press was just handled */
    const now = performance.now();
    if (now - lastDownAt < 700 || now - lastUpAt < 700) return;
    start('click', e.clientX, e.clientY);
    setTimeout(() => end('click'), 120);
  });
  const touchEnd = e => { for (const t of e.changedTouches) end('t' + t.identifier); };
  el.addEventListener('touchend', touchEnd);
  el.addEventListener('touchcancel', touchEnd);
  addEventListener('touchend', touchEnd);
  addEventListener('touchcancel', touchEnd);
  addEventListener('pointerup', e => end('p' + e.pointerId));
  addEventListener('pointercancel', e => end('p' + e.pointerId));
  addEventListener('blur', () => { [...active].forEach(end); });
  if (onDrag) {
    const drag = (key, x, y) => {
      if (!active.has(key)) return;
      const last = dragLast.get(key);
      if (!last) { dragLast.set(key, { x, y }); return; }
      onDrag(x - last.x, y - last.y);
      last.x = x; last.y = y;
    };
    addEventListener('pointermove', e => drag('p' + e.pointerId, e.clientX, e.clientY));
    el.addEventListener('touchmove', e => {
      for (const t of e.changedTouches) drag('t' + t.identifier, t.clientX, t.clientY);
    }, { passive: true });
  }
  el.addEventListener('contextmenu', e => e.preventDefault());
}
/* jump-fix-v3: jump impulse fires IMMEDIATELY in the press handler, not
   only on the next animation frame. The 112x112 world can drop a phone
   to a few fps; a 350 ms frame-polled buffer expired between frames and
   the tap vanished. Buffer is now 800 ms as backstop, coyote 250 ms,
   plus a standing-probe so slopes/leaves/shallow water still jump. */
let jumpHeld = false, jumpBufferUntil = 0, flyUpHeld = false, flyDownHeld = false;
/* stuck-fix-v2: no-progress tracker + manual unstuck state */
const stuckTracker = L.makeStuckTracker();
let unstuckCooldownUntil = 0, unstuckBtnShown = false;
let flyUpLatch = null; // {since, y} for the long-press-UP rescue
let lastGroundAt = 0, jumpPressCount = 0;
function standingProbe() {
  const p = player.pos, r = 0.24;
  for (const dx of [-r, 0, r]) for (const dz of [-r, 0, r])
    if (solidAt(p.x + dx, p.y - 0.4, p.z + dz)) return true;
  return false;
}
function tryJump() {
  if (player.fly) return false;
  if (inWater()) { player.vel.y = Math.max(player.vel.y, 5.6); return true; }
  const grounded = player.onGround || standingProbe() ||
    performance.now() - lastGroundAt < 250;
  if (!grounded || player.vel.y > 3) return false;
  player.vel.y = L.JUMP_VEL; player.onGround = false; jumpBufferUntil = 0; // audit-fix-v1 jump apex ~1.45
  lastGroundAt = 0;
  if (typeof step !== 'undefined') step._jumpDip = 0.09;
  sfx.jump();
  if (tg && tg.HapticFeedback) try { tg.HapticFeedback.impactOccurred('light'); } catch (e) {}
  return true;
}
let jumpBtnHeld = false;
function pressJump() {
  jumpPressCount++;
  jumpHeld = true;
  jumpBufferUntil = performance.now() + 800;
  /* double-tap-joystick path has no button release: auto-release so
     jumpHeld never sticks (would bunny-hop / fly up forever) */
  setTimeout(() => { if (!jumpBtnHeld) jumpHeld = false; }, 280);
  const btn = $('btn-jump');
  if (btn) { btn.classList.add('jumpflash');
    setTimeout(() => btn.classList.remove('jumpflash'), 180); }
  tryJump();
}
pressBtn('btn-jump',
  () => { jumpBtnHeld = true; pressJump(); },
  () => { jumpBtnHeld = false; jumpHeld = false; });
let placeHeld = false, placeTimer = 0;
pressBtn('btn-break', () => { setActionMode('mine'); breakHeld = true; triggerSwing(true, L.swingPeriod(miningSpeedMul())); }, // swing-fix-v1: chop starts on press
  () => { breakHeld = false; breakProgress = 0; },
  (dx, dy) => rotateLook(dx, dy), 20000);   // slide to turn; 20 s hold for hard blocks/combat
pressBtn('btn-place',
  () => { if (L.ITEMS[HOTBAR[selSlot]] && HOTBAR[selSlot] !== 158) return; // fun7f: hand item selected — PLACE stays quiet (button shows IN HAND); fun7j: 158 pours instead
          setActionMode('place'); placeHeld = true; placeTimer = 0.24; placeBlock(); },
  () => { placeHeld = false; },
  (dx, dy) => rotateLook(dx, dy), 20000);   // slide to turn while building
setActionMode(actionMode); // mode-fix-v1: HUD active state on load
pressBtn('btn-fly-up', () => flyUpHeld = true, () => flyUpHeld = false, null, 20000);
pressBtn('btn-unstuck', () => { doUnstuck(true); }, null, null, 20000);
pressBtn('btn-fly-down', () => flyDownHeld = true, () => flyDownHeld = false, null, 20000);
pressBtn('btn-use', () => fun7Use());
pressBtn('btn-drop', () => dropSelected());
/* fun5: flyUi is the single place that mirrors player.fly onto the
   screen (button state, label, UP/DOWN cluster, FLYING pill) — the
   bed-sleep path used to clear player.fly directly and left the UI
   claiming FLY ON. */
function flyUi() {
  $('btn-fly').classList.toggle('on', player.fly);
  $('fly-label').textContent = player.fly ? 'FLY ON' : 'FLY OFF';
  $('flybtns').classList.toggle('show', player.fly);
  if (!player.fly) { const pill = $('flypill'); if (pill) pill.classList.remove('show'); clearTimeout(flyHintTimer); }
}
function toggleFly() {
  player.fly = !player.fly;setCareful(false);
  player.vel.y = player.fly ? 3.2 : 0;   // visible lift so FLY clearly does something
  flyUi();
  if (player.fly) showFlyHint();
  sfx.pop();
  if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred('medium');
  toast(player.fly ? 'Fly ON — hold UP / DOWN' : 'Fly OFF');
}
/* fun5: FLY toggles on a deliberate LONG-PRESS (>=550 ms), never on a
   tap. The button sits in the same thumb cluster as JUMP/MINE/PLACE;
   a stray tap used to switch fly on unnoticed, and from then on
   every held JUMP (held constantly while building) climbed at
   7.5 blocks/s — "suddenly flying upward". A short tap now only
   explains itself. KeyF stays a plain press (desktop, deliberate). */
let flyPressAt = 0;
pressBtn('btn-fly',
  () => { flyPressAt = performance.now(); },
  () => {
    if (performance.now() - flyPressAt >= 550) toggleFly();
    else toast('🪽 Hold FLY to ' + (player.fly ? 'land' : 'fly'), 1100);
  });
pressBtn('btn-eat', () => eatFood());
pressBtn('btn-careful',()=>{
 if(player.fly)return toast('Land before sneaking');
 setCareful(!careful);
 if(careful)toast(shieldReady()?'Edge protection · shield up':'Edge protection on',1000);
});
function toggleCam() {
  thirdPerson = !thirdPerson; hero.visible = thirdPerson;
  try { localStorage.setItem('blockcraft_camera', thirdPerson ? 'third' : 'first'); } catch {}
  toast(thirdPerson ? '📷 Third person — see your character!' : '📷 First person');
  sfx.pop();
}
$('title').addEventListener('pointerdown', toggleCam);
pressBtn('btn-cam', () => toggleCam());

// ---- tutorial ------------------------------------------------------------------
let tutStep = -1;
function tutRing(targetId) {
  const ring = $('tut-ring'), el = $(targetId);
  if (!el) { ring.style.display = 'none'; return; }
  const r = el.getBoundingClientRect(), pad = 7;
  ring.style.display = 'block';
  ring.style.left = (r.left - pad) + 'px'; ring.style.top = (r.top - pad) + 'px';
  ring.style.width = (r.width + pad * 2) + 'px'; ring.style.height = (r.height + pad * 2) + 'px';
}
function showTutorial(step) {
  tutStep = step;
  // fun7h: the flow opens with L.INTRO (one sentence: what the game
  // is), then the unchanged 5 how-to steps of L.TUTORIAL.
  const flow = L.tutorialFlow();
  const t = flow[step];
  if (!t) { endTutorial(); return; }
  $('tutorial').classList.add('open');
  $('tut-icon').textContent = t.icon;
  $('tut-title').textContent = t.title;
  $('tut-text').textContent = t.text;
  $('tut-dots').textContent = flow.map((_, i) => i === step ? '●' : '○').join('');
  $('tut-next').textContent = step === flow.length - 1 ? '▶ Play!' : 'Next ▶';
  requestAnimationFrame(() => tutRing(t.target));
}
function endTutorial() {
  tutStep = -1;
  $('tutorial').classList.remove('open');
  $('tut-ring').style.display = 'none';
  if (!S.tutorialDone) { S.tutorialDone = true; save(); referralCheck(); }
}
$('tut-next').addEventListener('pointerdown', e => { e.preventDefault(); sfx.pop(); showTutorial(tutStep + 1); });
$('tut-skip').addEventListener('pointerdown', e => { e.preventDefault(); endTutorial(); toast('❓ Tap ? anytime to replay the guide'); });
pressBtn('btn-help', () => showTutorial(0));
addEventListener('resize', () => { if (tutStep >= 0) { const t = L.tutorialFlow()[tutStep]; if (t) tutRing(t.target); } });

// ---- sheets: shop / quests / craft -------------------------------------------
/* scroll-keep-v1 (Mark 2026-12-28 23:41): sheet lists are rebuilt with
   innerHTML='' after every action (craft, buy, trade, store/take, equip...).
   Emptying the body collapses its scroll height, so the browser clamps
   scrollTop to 0 and long lists (74 craft recipes) jump back to the top
   after every tap. Every sheet render now snapshots its scroll body with
   scrollKeep() BEFORE clearing and restores it at the end with
   scrollRestore(); if the list got shorter, the browser clamps the
   restored value itself. Deliberate navigation (shop tab switch, craft
   filter switch) still resets to the top explicitly at its call site. */
function scrollKeep(body) { return body ? body.scrollTop : 0; }
function scrollRestore(body, top) { if (body && top) body.scrollTop = top; }
function releaseInputs() {
  Object.keys(keys).forEach(k => keys[k] = false);
  joyId = null; joyVec = {x:0,y:0}; knob.style.transform = 'translate(-50%, -50%)';
  sprinting = breakHeld = placeHeld = jumpHeld = flyUpHeld = flyDownHeld = false;
  jumpBufferUntil = 0; lookPointers.clear(); joyTap.reset();
}
addEventListener('blur', releaseInputs);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseInputs(); });
function openSheet(id) { releaseInputs(); document.querySelectorAll('.sheet').forEach(s => s.classList.remove('open')); $(id).classList.add('open'); }
function closeSheets() { document.querySelectorAll('.sheet').forEach(s => s.classList.remove('open')); }
document.querySelectorAll('[data-close]').forEach(b => pressBtn(b.id || (b.id = 'close-' + Math.random().toString(36).slice(2, 7)), () => closeSheets()));

function grantItem(item) {
  const g = item.grant;
  if (g.blocks) for (const id in g.blocks) addInv(+id, g.blocks[id], true);
  if (g.tool) { L.ownPick(S, g.tool); S.tool = g.tool; } // fun7p: a granted pickaxe is OWNED, not a replacement
  if (g.skin) { S.skin = g.skin; scene.remove(hero); hero = heroModel(); heroTool = S.tool; hero.visible = thirdPerson; scene.add(hero); applyHeroStaff(); }
  if (g.pet) { S.pet = g.pet; refreshPet(); }
  if (g.coins) S.coins += g.coins;
  if (g.world === 'sky') { S.unlockedSky = true; }
  S.owned[item.id] = true;
  refreshAll(); saveNow();
}
let checkoutPending = false, shopTab = "stars";
function buyItem(item, btn) {
  if(gmReady&&!(S.owned[item.id]&&!item.grant.blocks&&!item.grant.coins)){claimGM(item.id);return;}
  if (S.owned[item.id] && !item.grant.blocks && !item.grant.coins) {
    if (item.grant.skin || item.grant.tool || item.grant.pet) {
      grantItem(item); sfx.buy(); toast(item.name + ' equipped'); renderShop();
    } else toast('Already yours');
    return;
  }
  const link = CONFIG.invoiceLinks[item.id];
  if (legacyOwner || !inTelegram) {
    grantItem(item); sfx.buy();
    banner(item.icon + ' ' + item.name + ' added!');
    if (!inTelegram) toast('DEMO mode — free outside Telegram');
    renderShop();
    return;
  }
  if (!link) { toast('⭐ Stars purchases open with the bot launch — coming soon!'); return; }
  if (checkoutPending) { toast('Finish the open invoice first'); return; }
  checkoutPending = true; renderShop();
  let handled = false;
  try {
    tg.openInvoice(link, status => {
      if (handled) return; handled = true; checkoutPending = false;
      if (status === 'paid') { sfx.buy(); L.paidGrant(S, item); saveNow(); banner('⭐ Payment received — delivering ' + item.name + '…'); deliverPaid(item); }
      else if (status === 'cancelled') toast('Payment cancelled');
      else if (status === 'pending') toast('Payment pending — check Telegram payment history before retrying', 5000);
      else toast('Payment not completed');
      renderShop();
    });
  } catch (err) { checkoutPending = false; renderShop(); toast('Unable to open invoice. Please try again later.'); }
  // Delivery is server-side: the payment bot records the verified
  // successful_payment and grants a receipt tied to the Telegram user id;
  // the client only syncs receipts (signed initData), never self-grants.
}
async function deliverPaid(item) {
  const before = Object.keys(S.eventReceipts || {}).length;
  for (let i = 0; i < 10; i++) {
    await syncEvents();
    if (Object.keys(S.eventReceipts || {}).length > before) {
      banner(item.icon + ' ' + item.name + ' added!'); renderShop(); return;
    }
    await new Promise(r => setTimeout(r, 3000));
  }
  toast('Payment received — reopen the shop in a minute to sync your item', 5000);
  renderShop();
}
function renderShop() {
  refreshHUD();
  const body = $('shop-body'); const keepTop = scrollKeep(body); body.innerHTML = '';
  const worldCard = document.createElement('div');
  worldCard.className = 'card';
  worldCard.innerHTML = `${itemArt("sky_island","🌍")}<div class="tx"><b>World: ${room?'Realm':S.worldKind.startsWith('wild-')?'Frontier':S.worldKind === 'sky' ? 'Sky Island 🏝️' : 'Meadow 🌳'}</b>
    <p>${S.unlockedSky ? 'Tap to travel between worlds' : 'Sky Island unlocks in the shop below'}</p></div>`;
  const travel = document.createElement('button');
  travel.className = 'buy'; travel.textContent = S.worldKind === 'sky' ? 'Go Meadow' : 'Go Sky';
  travel.disabled = !S.unlockedSky;
  travel.onclick = () => { if(room)return toast('Leave your realm in Survival'); loadWorld(S.worldKind === 'sky' ? 'meadow' : 'sky'); closeSheets(); banner(S.worldKind === 'sky' ? '🏝️ Sky Island' : '🌳 Meadow'); };
  worldCard.appendChild(travel); body.appendChild(worldCard);
  const tabs = document.createElement('div'); tabs.className = 'shop-tabs';
  for (const [id, name] of [['stars','⭐ Star upgrades'],['coins','🪙 Supply market'],['outfits','🧥 Outfits'],['events','🎁 Events']]) {
    const tab = document.createElement('button'); tab.className = 'shop-tab' + (shopTab === id ? ' active' : '');
    tab.textContent = name; tab.setAttribute('aria-pressed',String(shopTab === id));
    tab.onclick = () => { shopTab = id; renderShop(); body.scrollTop=0; };
    tabs.appendChild(tab);
  }
  body.appendChild(tabs);
  if (shopTab === 'events') { renderEventStore(body); }
  else if (shopTab === 'outfits') { renderOutfitStore(body); }
  else if (shopTab === 'coins') {
  const marketLabel = document.createElement('h3');
  marketLabel.className = 'section-label'; marketLabel.textContent = 'Supply market · earned coins';
  body.appendChild(marketLabel);
  for (const offer of L.MARKET) {
    const card = document.createElement('div'); card.className = "card item-card";
    card.innerHTML = `${itemArt(offer.id,offer.icon)}<div class="tx"><b>${offer.name}</b><p>${offer.desc}</p></div>`;
    const buy = document.createElement('button'); buy.className = 'buy'; buy.textContent = '🪙 ' + offer.cost;
    buy.disabled = S.coins < offer.cost;
    buy.onclick = () => { if (L.buyMarket(S, offer.id)) { sfx.buy(); toast(offer.name + ' added'); refreshAll(); saveNow(); renderShop(); } };
    card.appendChild(buy); body.appendChild(card);
  }
  } else {
  const label = document.createElement('h3'); label.className = 'section-label';
  label.textContent = 'Permanent upgrades & extras · Telegram Stars';
  body.appendChild(label);
  const ordered = [...L.SHOP].sort((a,b) => Number(b.id === 'pet_fox') - Number(a.id === 'pet_fox'));
  for (const item of ordered) {
    const card = document.createElement('div'); card.className = "card item-card premium-item";
    const owned = S.owned[item.id] && !item.grant.blocks && !item.grant.coins;
    const msHint = L.milestoneForGrant(item.grant);
    card.innerHTML = `${itemArt(item.id,item.icon)}<div class="tx"><b>${item.name}</b><p>${item.desc}${msHint && !owned ? ' · or free at Level ' + msHint.level + ' 🏅' : ''}</p></div>`;
    const btn = document.createElement('button'); btn.className = 'buy premium-buy';
    const equipable = owned && (item.grant.skin || item.grant.pet || item.grant.tool);
    const equipped = equipable && ((item.grant.skin && S.skin === item.grant.skin) ||
      (item.grant.pet && S.pet === item.grant.pet) || (item.grant.tool && S.tool === item.grant.tool));
    btn.disabled = checkoutPending || (owned && (!equipable || equipped));
    btn.innerHTML = owned ? (equipable ? (equipped ? 'Equipped' : 'Equip') : '✅ Owned') : `⭐ ${item.stars}` + (gmReady ? '<small>👑 FREE</small>' : (legacyOwner ? '<small>Local owner test</small>' : (!inTelegram ? '<small>DEMO free</small>' : '')));
    if(gmReady&&!owned){btn.textContent='👑 FREE';btn.disabled=eventBusy;}else if (checkoutPending && !owned) btn.textContent = 'Invoice open…';
    if (inTelegram && !gmReady && !owned && !CONFIG.invoiceLinks[item.id]) {
      btn.textContent = ['aurora_pick','dusk_cape'].includes(item.id) ? 'Season 1' : 'Event only';
      btn.disabled = true;
    }
    btn.onclick = () => buyItem(item, btn);
    card.appendChild(btn); body.appendChild(card);
  }
  }
  const note = document.createElement('p');
  note.style.cssText = 'opacity:.75;font-size:12px;text-align:center;margin-top:6px';
  note.textContent = 'All items are in-game only. Coins and items have no monetary value.';
  body.appendChild(note);
  scrollRestore(body, keepTop);
}
function renderQuests() {
  const body = $('quests-body'); const keepTop = scrollKeep(body); body.innerHTML = '';winterCard(body);
  const e = L.ensureExpeditions(S);
  const claimed = L.EXPEDITIONS.filter(q => e.claimed[q.id]).length;
  const heroCard = document.createElement('div'); heroCard.className = 'expedition-hero';
  heroCard.innerHTML = `<p>Daily expeditions · reset at 00:00 UTC</p><strong>${claimed}/${L.EXPEDITIONS.length} completed</strong><p>Mine, build and explore to earn coins. Spend them on supplies in the shop.</p>`;
  const market = document.createElement('button'); market.className = 'buy market-link'; market.textContent = 'Open coin market';
  market.onclick = () => { shopTab = 'coins'; renderShop(); openSheet('sheet-shop'); };
  heroCard.appendChild(market);
  body.appendChild(heroCard);
  for (const q of L.EXPEDITIONS) {
    const cur = L.expeditionProgress(S,q), done = Boolean(e.claimed[q.id]);
    const card = document.createElement('div'); card.className = 'card' + (cur >= q.goal ? ' complete' : '');
    card.innerHTML = `<div class="ic">${q.icon}</div><div class="tx"><b>${q.name}</b><p>${cur}/${q.goal} · +${q.reward} 🪙</p><div class="qbar"><div style="width:${100*cur/q.goal}%"></div></div></div>`;
    const claim = document.createElement('button'); claim.className = 'buy';
    claim.disabled = done || cur < q.goal; claim.textContent = done ? 'Claimed' : 'Claim';
    claim.onclick = () => { if (L.claimExpedition(S,q.id)) { sfx.rare(); toast('Expedition complete! +' + q.reward + ' coins'); refreshAll(); saveNow(); renderQuests(); } };
    card.appendChild(claim); body.appendChild(card);
  }
  // excite-v1: main quest chain card
  const chainCard = document.createElement('div'); chainCard.className = 'card';
  const chNow = L.chainCurrent(S);
  if (S.chain && S.chain.done) {
    chainCard.innerHTML = `<div class="ic">🏆</div><div class="tx"><b>Main Quest — complete!</b><p>You finished all ${L.CHAIN.length} stages. Free build, daily challenges and expeditions keep the coins coming.</p></div>`;
  } else if (chNow) {
    const steps = L.CHAIN.map((st, i) => (i < chNow.index ? '✅' : i === chNow.index ? '▶️' : '▫️') + ' ' + st.name).join('<br>');
    chainCard.innerHTML = `<div class="ic">🧭</div><div class="tx"><b>Main Quest · stage ${chNow.index + 1}/${chNow.total}</b><p>${chNow.stage.icon} ${chNow.stage.name} · ${chNow.cur}/${chNow.goal} · reward ${chNow.stage.reward.coins} 🪙 +${chNow.stage.reward.xp} XP</p><div class="qbar"><div style="width:${chNow.cur / chNow.goal * 100}%"></div></div><p>${steps}</p></div>`;
  }
  body.appendChild(chainCard);
  // excite-v1: daily challenge card (separate from the Daily Chest below)
  const dc = L.ensureDailyChallenge(S);
  const dcProg = L.dailyChallengeProgress(S);
  const dcStreak = L.dailyChallengeStreak(S);
  const dcCard = document.createElement('div'); dcCard.className = 'card' + (dc.state.claimed ? ' complete' : '');
  dcCard.innerHTML = `<div class="ic">📅</div><div class="tx"><b>Daily Challenge${dcStreak ? ' · 🔥 ' + dcStreak + ' day streak' : ''}</b><p>${dc.state.claimed ? '✅ Done today — a new challenge arrives at your midnight.' : dc.def.icon + ' ' + dc.def.name + ' · ' + dcProg + '/' + dc.def.goal + ' · +' + dc.def.reward + ' 🪙 (auto-claimed when done)'}</p><div class="qbar"><div style="width:${dcProg / dc.def.goal * 100}%"></div></div></div>`;
  body.appendChild(dcCard);
  const inv = document.createElement('div'); inv.className = 'card';
  const rewarded = S.referralRewards ? Object.keys(S.referralRewards).length : 0;
  inv.innerHTML = '<div class="ic">🎁</div><div class="tx"><b>Invite a friend</b>' +
    '<p>Your friend gets free in-game supplies after mining 20 blocks. Your invite bonus is best-effort while connected to the public multiplayer relay. No cash or Stars payout.' +
    (rewarded ? '<br>Friends rewarded so far: ' + rewarded : '') +
    (S.referralPending ? '<br>Your friend reward: mine ' + Math.max(0, 20 - (S.stats.mined || 0)) + ' more blocks!' : '') +
    '</p></div>';
  const ib = document.createElement('button'); ib.className = 'buy';
  ib.textContent = 'Invite';
  ib.onclick = () => shareInvite();
  inv.appendChild(ib); body.appendChild(inv);
  const today = new Date().toISOString().slice(0, 10);
  const daily = document.createElement('div'); daily.className = 'card';
  daily.innerHTML = `<div class="ic">🎁</div><div class="tx"><b>Daily Chest · ${S.dailyStreak || 0} / 7 day streak</b><p>100–190 🪙 + 16 Glow Blocks. Claim once a day; a streak adds bonus coins.</p></div>`;
  const db = document.createElement('button'); db.className = 'buy';
  db.textContent = S.lastDaily === today ? '✅ Claimed' : 'Claim';
  db.disabled = S.lastDaily >= today;
  db.onclick = () => {
    const reward = L.claimDaily(S);
    if (!reward) return;
    sfx.chest(); banner('🎁 Day '+reward.streak+' streak! +'+reward.coins+' 🪙 +16 Glow'+(reward.streak>=3?' +2 🍎':'')+(reward.streak>=5?' +32 Planks':'')+(reward.streak>=7?' +4 Crystal':'')); refreshAll(); saveNow(); renderQuests();
  };
  daily.appendChild(db); body.appendChild(daily);
  const f60n=L.first60Next(S);
  if(f60n){ const fc=document.createElement('div'); fc.className='card';
    fc.innerHTML='<div class="ic">'+f60n.icon+'</div><div class="tx"><b>Starter quest '+(S.first60.step+1)+'/5</b><p>'+f60n.name+' · +'+f60n.reward+' 🪙</p></div>';
    const sk=document.createElement('button'); sk.className='buy'; sk.textContent='Skip';
    sk.onclick=()=>{L.skipFirst60(S);saveNow();refreshHUD();renderQuests();};
    fc.appendChild(sk); body.appendChild(fc); }
  for (const q of L.QUESTS) {
    const cur = Math.min(S.stats[q.stat] || 0, q.goal);
    const card = document.createElement('div'); card.className = 'card';
    card.innerHTML = `<div class="ic">${q.icon}</div><div class="tx"><b>${q.name}</b>
      <p>${S.questsDone[q.id] ? '✅ Done' : cur + ' / ' + q.goal} · reward ${q.reward} 🪙</p>
      <div class="qbar"><div style="width:${cur / q.goal * 100}%"></div></div></div>`;
    body.appendChild(card);
  }
  const st = document.createElement('div'); st.className = 'card';
  st.innerHTML = `<div class="ic">📊</div><div class="tx"><b>Your stats</b>
    <p>Mined ${S.stats.mined} · Placed ${S.stats.placed} · Diamonds ${S.stats.diamonds} · Coins ${S.coins}</p></div>`;
  body.appendChild(st);
  scrollRestore(body, keepTop);
}
/* fun7e: ONE icon source — BCIcons draws every item's icon from
   L.itemIcon(id) (the item's own form + material), and every surface
   (bag, quick bar, craft list, chest, trader, trade window) goes
   through itemIconURL/invIcon. Guarded with typeof so the Node render
   tests, which extract these functions without BCIcons loaded, keep
   the old emoji/tile fallback instead of throwing. */
const itemIconCache = new Map();
function itemIconURL(id) {
  if (typeof BCIcons === 'undefined' || !BCIcons || !L.itemIcon || !L.itemIcon(id)) return null;
  if (!itemIconCache.has(id)) itemIconCache.set(id, BCIcons.iconURL(id, atlas.canvas));
  return itemIconCache.get(id);
}
function invIcon(id) {
  const u = typeof itemIconURL === 'function' ? itemIconURL(id) : null;
  if (u) return '<div class="ic"><img src="' + u + '"></div>';
  if (L.ITEMS[id]) return '<div class="ic">' + L.ITEMS[id].icon + '</div>';
  return '<div class="ic"><img src="' + tileDataURL(L.BLOCKS[id].tile) + '"></div>';
}
/* fun7d (Mark 2026-12-29 00:09): the fun7c PAGED bag is reverted at
   Mark's word — in the bag he wants ONE scrollable list with
   everything in one place ("inventoryban egy helyen látni lehet
   mindent"). The sideways swipe moved to the main-screen quick bar
   instead (see renderHotbar). Scroll-keep (fun7b) still applies:
   the list keeps its scroll position across action re-renders. */
function renderInventory() {
  const body = $('inv-body'); const keepTop = scrollKeep(body); body.innerHTML = '';
  const wardrobe=document.createElement('button');wardrobe.className='profile-action secondary';wardrobe.textContent='Profile & wardrobe';wardrobe.onclick=()=>{renderProfile();openSheet('sheet-profile');};body.appendChild(wardrobe);
  const info = document.createElement('p');
  info.style.cssText = 'opacity:.85;font-size:13px;margin-bottom:10px';
  info.textContent = 'Tap a block or item to select it in the quick bar — it then shows in your hand. ' +
    'The quick bar swipes sideways and holds everything you own. Tap food to eat.';
  body.appendChild(info);
  const grid = document.createElement('div'); grid.className = 'invgrid';
  const ids = (room?L.PLACEABLE.filter(id=>id!==16):Object.keys(S.inv).map(Number).filter(id => S.inv[id] > 0))
    .sort((a, b) => a - b);
  if (!ids.length) grid.innerHTML = '<p>Empty — go mine something ⛏️</p>';
  for (const id of ids) {
    const cell = document.createElement('div');
    cell.className = 'invcell' + (selId === id ? ' sel' : '');
    cell.dataset.invId = id;
    cell.innerHTML = invIcon(id) + '<b>' + L.itemName(id) + '</b>' +
      '<div class="cnt">×' + (room?'∞':S.inv[id]) + '</div>' +
      (L.ITEMS[id] && L.ITEMS[id].food ? '<small>tap to eat</small>' : '<small>tap → quick bar</small>');
    cell.onclick = () => {
      if (L.ITEMS[id] && L.ITEMS[id].food) { eatFood(); renderInventory(); return; }
      /* fun7c-D: ITEMS go to the hotbar like blocks (they used to DROP
         on tap, so a stick could never be taken in hand at all). Drop
         still exists — the DROP button drops the selected hotbar slot.
         fun7d: the tap SELECTS the id in the quick bar (id-based) and
         reveals it there, instead of overwriting a fixed slot. */
      if (L.ITEMS[id] || L.BLOCKS[id]) {
        selectHotbarId(id, true); heldKey = '';
        sfx.pop(); renderHotbar(); renderInventory();
        toast(L.itemName(id) + ' — in your hand 🖐️');
      }
    };
    grid.appendChild(cell);
  }
  body.appendChild(grid);
  const tool = document.createElement('div'); tool.className = 'card';
  tool.style.marginTop = '12px';
  tool.className = 'card item-card';
  tool.innerHTML = itemArt(S.tool,toolDef().icon) + '<div class="tx"><b>' +
    toolDef().name + '</b><p>Mining speed ×' + toolDef().speed +
    (S.tool !== 'hand' && S.picks && S.picks[S.tool] != null
      ? ' · Durability ' + S.picks[S.tool] + '/' + L.pickDurability(S.tool) + ' ' + durBarHtml(L.durabilityFrac('pick', S.tool, S))
      : '') +
    ' · Level ' + L.levelForXp(S.xp || 0).level + ' · ' + (S.xp || 0) + ' XP</p></div>';
  body.appendChild(tool);
  scrollRestore(body, keepTop);
}
/* fun7p: Minecraft-style durability bar (green -> yellow -> red). */
function durBarHtml(frac) {
  if (frac == null) return '';
  const pct = Math.max(2, Math.round(frac * 100));
  const col = frac > 0.5 ? '#69f0ae' : frac > 0.25 ? '#ffd54f' : '#ff5252';
  return '<span class="durbar"><i style="width:' + pct + '%;background:' + col + '"></i></span>';
}
function renderCraft() {
  const body = $('craft-body'); const keepTop = scrollKeep(body); body.innerHTML = '';
  fishTimer=null;survivalTabs(body,'Craft');
  const gridTitle = document.createElement('h3');
  gridTitle.textContent = '🧩 Recipes';
  gridTitle.style.margin = '2px 0 8px';
  body.appendChild(gridTitle);
  const filter=document.createElement('select');filter.className='profile-action secondary';
  for(const name of ['Essentials','Building colours']){const o=document.createElement('option');o.textContent=name;filter.appendChild(o)}
  filter.selectedIndex=renderCraft.decor?1:0;filter.onchange=()=>{renderCraft.decor=filter.selectedIndex===1;renderCraft();body.scrollTop=0;};body.appendChild(filter);
  for (const r of L.RECIPES.filter(r=>r.id.startsWith('decor')===!!renderCraft.decor)) {
    const card = document.createElement('div'); card.className = 'card';
    const needs = Object.keys(r.needs).map(id =>
      L.itemName(+id) + ' ×' + r.needs[id] + ' (have ' + (S.inv[id] || 0) + ')').join(' + ');
    /* fun7e: the recipe card shows the PRODUCT's unified icon
       (invIcon of the first gives id) — the old code showed the
       recipe def's stock emoji (every stair recipe the ladder emoji,
       every slab the same white bar, fence a log, gate a road
       barrier, chest a toolbox), which also disagreed with the bag. */
    const gid0 = Object.keys(r.gives)[0];
    /* fun7j: the beginner-delta recipes feature their generated
       portrait (RECIPE_ART2) instead of the form icon — the same
       treatment the gear cards give their atlas art. */
    card.innerHTML = (RECIPE_ART2[r.id] != null ? beginnerArt(RECIPE_ART2[r.id]) : invIcon(+gid0)) + '<div class="tx"><b>' + r.name +
      '</b><p>Needs ' + needs + '</p></div>';
    const btn = document.createElement('button'); btn.className = 'buy';
    btn.textContent = 'Craft';
    btn.disabled = !L.canCraft(S, r);
    btn.onclick = () => {
      if (L.doCraft(S, r)) {
        sfx.buy(); addXp(3); banner(r.icon + ' Crafted ' + r.name + '!'); if(r.id==='planks') first60Event('planks'); chainEvent('craft', r.id);
        /* fun7d: name the product + amount in a toast too — the item
           lands in the quick bar automatically (renderHotbar syncs
           every owned id), and Mark should SEE where it went. */
        const [gid, gcnt] = Object.entries(r.gives)[0] || [];
        if (gid !== undefined) toast('+' + gcnt + ' ' + L.itemName(+gid));
        refreshAll(); save(); renderCraft();
      }
    };
    card.appendChild(btn); body.appendChild(card);
  }
  const toolTitle = document.createElement('h3');
  toolTitle.textContent = '⛏️ Pickaxes';
  toolTitle.style.margin = '12px 0 8px';
  body.appendChild(toolTitle);
  for (const t of L.TOOLS.slice(1)) {
    /* fun7p: pickaxes are OWNED once crafted (S.picks) — switching to
       an owned one is free, only a first craft (or a re-craft after
       one broke) costs materials. The old button overwrote S.tool
       and silently destroyed the previous pickaxe. */
    const ownedPick = L.ownsPick(S, t.id);
    const card = document.createElement('div'); card.className = 'card';
    const cost = Object.keys(t.craft).map(id => L.itemName(+id) + ' ×' + t.craft[id] +
      ' (have ' + (S.inv[id] || 0) + ')').join(' + ');
    const can = Object.keys(t.craft).every(id => (S.inv[id] || 0) >= t.craft[id]);
    card.className = 'card item-card tier-card';
    card.style.setProperty('--tier-color',PICKAXE_MAT[t.id].hex);
    const durTxt = ownedPick ? '<br>Durability ' + S.picks[t.id] + '/' + L.pickDurability(t.id) +
      ' ' + durBarHtml(L.durabilityFrac('pick', t.id, S)) : '';
    card.innerHTML = itemArt(t.id,t.icon) + '<div class="tx"><b>' + t.name +
      '</b><p>Mine ' + t.speed + 'x faster' + (ownedPick ? durTxt : ' · needs ' + cost) + '</p></div>';
    const btn = document.createElement('button'); btn.className = 'buy';
    btn.textContent = S.tool === t.id ? '✅ Equipped' : ownedPick ? 'Equip' : 'Craft & equip';
    btn.disabled = S.tool === t.id || (!ownedPick && !can);
    btn.onclick = () => {
      if (!ownedPick) {
        for (const id in t.craft) S.inv[id] -= t.craft[id];
        L.ownPick(S, t.id);
        addXp(10); first60Event('pickaxe'); chainEvent('tool', t.id);
        banner(t.icon + ' ' + t.name + '!');
      }
      S.tool = t.id; heldKey = ''; sfx.buy();
      refreshAll(); save(); renderCraft();
    };
    card.appendChild(btn); body.appendChild(card);
  }
  // craft-items-v1: usable gear with generated icons, effect + equip
  const gearTitle=document.createElement('h3');gearTitle.textContent='⚔️ Gear — craft & equip';gearTitle.style.margin='12px 0 8px';body.appendChild(gearTitle);
  const c=camp();c.gear=c.gear||{};
  for(const g of L.GEAR){
    const card=document.createElement('div');card.className='card item-card';
    const needs=g.id==='Armour'?{105:2+(c.armor||0)*2}:g.needs;
    const cost=Object.keys(needs).map(id=>L.itemName(+id)+' ×'+needs[id]+' (have '+(S.inv[id]||0)+')').join(' + ');
    const owned=g.id==='Shield'?shieldReady():g.id==='Armour'?(c.armor||0)>=3:!!c.gear[g.id];
    const equipped=c.weapon===g.id||(g.id==='Shield'&&shieldReady())||(g.id==='Armour'&&(c.armor||0)>0);
    /* fun7p: owned gear with durability shows its remaining life —
       a broken one is simply not owned any more, so Craft returns. */
    const gMax=L.gearDurability(g.id), gLeft=c.gdur?c.gdur[g.id]:undefined;
    const durTxt=(gMax&&gLeft!=null)?'<br>Durability '+gLeft+'/'+gMax+' '+durBarHtml(L.durabilityFrac('gear',g.id,S)):'';
    card.innerHTML=(g.art2!=null?beginnerArt(g.art2):craftArt(g.art))+'<div class="tx"><b>'+g.id+(g.id==='Armour'?' Lv '+(c.armor||0)+'/3':'')+'</b><p>'+g.effect+durTxt+'<br>Needs '+cost+'</p></div>';
    const btn=document.createElement('button');btn.className='buy';
    btn.textContent=g.gives?'Craft':equipped&&owned?'✅ Equipped':owned?'Equip':'Craft & equip';
    btn.disabled=(equipped&&owned&&!g.gives)||(!owned&&!L.canCraft(S,{needs}));
    btn.onclick=()=>{
      if(!owned||g.gives){if(!L.canCraft(S,{needs}))return;for(const k in needs)S.inv[k]-=needs[k];}
      if(g.gives){for(const k in g.gives)addInv(+k,g.gives[k],true);
        const [gid, gcnt] = Object.entries(g.gives)[0] || [];
        if (gid !== undefined) toast('+' + gcnt + ' ' + L.itemName(+gid));}
      else if(g.id==='Shield')L.ownGear(S,'Shield'); // fun7p: owned + full durability
      else if(g.id==='Armour')c.armor=Math.min(3,(c.armor||0)+1);
      else{L.ownGear(S,g.id);c.weapon=g.id;}
      heldKey='';sfx.buy();addXp(5);banner('⚔️ '+g.id+' ready!');
      refreshAvatar();refreshAll();save();renderCraft();
    };
    card.appendChild(btn);body.appendChild(card);
  }
  const pickBtn=document.createElement('button');pickBtn.className='profile-action secondary';pickBtn.textContent='⛏️ Use pickaxe';pickBtn.onclick=()=>{c.weapon='';heldKey='';refreshAvatar();save();renderCraft()};body.appendChild(pickBtn);
  scrollRestore(body, keepTop);
}
pressBtn('btn-shop', () => { renderShop(); openSheet('sheet-shop'); syncEvents(); });
pressBtn('btn-quests', () => { renderQuests(); openSheet('sheet-quests'); });
pressBtn('goal', () => { renderQuests(); openSheet('sheet-quests'); });
pressBtn('btn-craft', () => { survival(room?'Realms':'Explore'); openSheet('sheet-craft'); });
pressBtn('btn-inv', () => { renderInventory(); openSheet('sheet-inv'); });
connectAudioControls();
pressBtn('btn-sound', () => { if($('sheet-audio')){renderAudioSettings();openSheet('sheet-audio');}else{S.sound=!S.sound;refreshHUD();save();} });

// ---- day/night -----------------------------------------------------------------
let dayT = 0.32; // 0..1, 0.25 sunrise-ish
const skyDay = new THREE.Color(0x87ceeb), skyNight = new THREE.Color(0x0d1b3e),
      skyDusk = new THREE.Color(0xff9e5e), tmpC = new THREE.Color();
function updateSky(dt) {
  dayT = (dayT + dt / 300) % 1;
  const ang = dayT * Math.PI * 2;
  const sunH = Math.sin(ang);
  sun.position.set(player.pos.x + Math.cos(ang) * 60, sunH * 70 + 8, player.pos.z + 25);
  sun.target.position.copy(player.pos);
  sun.intensity = Math.max(0.12, sunH) * 2.6;
  amb.intensity = 0.28 + Math.max(0, sunH) * 0.5;
  hemi.intensity = 0.18 + Math.max(0, sunH) * 0.4;
  if (sunH > 0.25) tmpC.copy(skyDay);
  else if (sunH > -0.08) tmpC.copy(skyDusk).lerp(skyDay, Math.max(0, sunH) / 0.25);
  else tmpC.copy(skyNight).lerp(skyDusk, Math.max(0, (sunH + 0.35)) / 0.27 * 0.5);
  scene.background.copy(tmpC); scene.fog.color.copy(tmpC);
  return sunH;
}


// ---- sky extras, weather, ambient life, events ---------------------------------
const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(4.5, 24),
  new THREE.MeshBasicMaterial({ color: 0xffec8b, fog: false, transparent: true, opacity: 0.95 }));
scene.add(sunDisc);
const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(3, 24),
  new THREE.MeshBasicMaterial({ color: 0xe8ecff, fog: false, transparent: true, opacity: 0.95 }));
scene.add(moonDisc);
const starGeo = new THREE.BufferGeometry();
{
  const pts = [], srng = L.mulberry32(4242);
  for (let i = 0; i < 420; i++) {
    const a = srng() * Math.PI * 2, e = Math.asin(srng() * 0.95);
    pts.push(Math.cos(a) * Math.cos(e) * 150, Math.sin(e) * 150 + 4, Math.sin(a) * Math.cos(e) * 150);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
}
const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.15, sizeAttenuation: false, fog: false, transparent: true, opacity: 0 });
const starField = new THREE.Points(starGeo, starMat);
scene.add(starField);
// rainbow arc (shown after rain)
const rainbow = new THREE.Group();
[0xff5252, 0xff9800, 0xffd740, 0x69f0ae, 0x40c4ff, 0xb388ff].forEach((c, i) => {
  const arc = new THREE.Mesh(new THREE.TorusGeometry(46 - i * 1.5, 0.72, 6, 42, Math.PI),
    new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, fog: false }));
  rainbow.add(arc);
});
rainbow.visible = false; scene.add(rainbow);
let rainbowT = 0;
// rain particles around the camera
const RAIN_N = 650, rainPos = new Float32Array(RAIN_N * 3);
for (let i = 0; i < RAIN_N; i++) {
  rainPos[i * 3] = (Math.random() - 0.5) * 42;
  rainPos[i * 3 + 1] = Math.random() * 26;
  rainPos[i * 3 + 2] = (Math.random() - 0.5) * 42;
}
const rainGeo = new THREE.BufferGeometry();
rainGeo.setAttribute('position', new THREE.Float32BufferAttribute(rainPos, 3));
const rainPts = new THREE.Points(rainGeo, new THREE.PointsMaterial({
  color: 0x9fd4ff, size: 0.14, transparent: true, opacity: 0.75 }));
rainPts.visible = false; rainPts.frustumCulled = false; scene.add(rainPts); // snow-fix-v1: relative positions, stale bounds culled flakes
let weather = 'clear', weatherT = 75 + Math.random() * 60;
function setWeather(w) {
  if(w==='rain'&&winterRoot)w='snow';
  if(w==='rain'&&S.worldKind.startsWith('wild-')&&Number(S.worldKind.slice(5))%4===1)w='snow';
  weather = w;
  rainPts.material.color.setHex(w==='snow'?0xffffff:0x9fd4ff);
  rainPts.material.size=w==='snow'?L.SNOW.size:.14;
  rainPts.material.opacity=w==='snow'?L.SNOW.opacity:.75;
  if(w==='snow'&&!winterRoot)toast('Snow over Frostwood');
  rainPts.visible = L.precipVisible(w,sheltered); // snow-fix-v1: was rain-only, snow invisible
  setRainSound(w === 'rain');
  if (w === 'rain') toast('🌧️ Rain! Cozy mining weather…');
  if (w === 'clear' && rainbowT <= 0 && lastWeatherWasRain) {
    rainbowT = 34; rainbow.visible = true;
    banner('🌈 Rainbow!');
  }
  lastWeatherWasRain = w === 'rain';
}
let lastWeatherWasRain = false;
// butterflies by day, fireflies by night
const ambient = [];
{
  const cols = [0xff80ab, 0x40c4ff, 0xffd740, 0xb388ff, 0xff9800];
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.22),
      new THREE.MeshBasicMaterial({ color: cols[i % cols.length] }));
    scene.add(m);
    ambient.push({ m, a: Math.random() * 6.28, r: 3 + Math.random() * 9,
                   h: 1 + Math.random() * 2.2, sp: 0.35 + Math.random() * 0.5, ph: Math.random() * 6.28 });
  }
}
const caveLight = new THREE.PointLight(0xb39ddb, 0, 13);
scene.add(caveLight);
const lavaLight = new THREE.PointLight(0xff5722, 0, 12);
scene.add(lavaLight);
// King Slime event
let king = null, kingCooldown = 20;
function spawnKing(warden=false) {
  const g = new THREE.Group();
  const body = box(2.1, 1.6, 2.1, 0x00c853, 0, 0.85, 0);
  body.material.transparent = true; body.material.opacity = 0.9;
  g.add(body);
  g.add(box(0.24, 0.32, 0.04, 0x1b5e20, -0.42, 1.05, 1.06));
  g.add(box(0.24, 0.32, 0.04, 0x1b5e20, 0.42, 1.05, 1.06));
  g.add(box(0.9, 0.28, 0.9, 0xffd740, 0, 1.82, 0));           // crown base
  [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32], [0, 0]].forEach(p =>
    g.add(box(0.2, 0.42, 0.2, 0xffd740, p[0], 2.12, p[1])));
  const a = Math.random() * Math.PI * 2;
  const x = Math.max(4, Math.min(L.W - 4, player.pos.x + Math.sin(a) * 15));
  const z = Math.max(4, Math.min(L.D - 4, player.pos.z + Math.cos(a) * 15));
  g.position.set(x, surfaceY(x, z), z);
  scene.add(g);
  king = { g, hp: 12, maxHp: 12, t: 0, hop: 0, dir: 0, hitCd: 0, steer: 0, steerT: 0, // mobmove-v1: physics body like every mob
    body: L.makeMobBody(g.position.x, g.position.y, g.position.z, { r: 1.0, h: 1.9 }) };
  if(warden){king.warden=true;king.hp=king.maxHp=32;body.material.color.setHex(0x9d302a);for(const x of [-.8,.8])g.add(box(.25,1,.25,0xff8844,x,1.9,0));}
  banner(warden?'Ember Warden · 32 HP':'👑 KING SLIME appeared!');
  toast('Hold ⛏️ MINE while aiming at him to bonk him — big reward!', 4200);
  sfx.kingDown();
  if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('warning');
}
function despawnKing(reward) {
  if (!king) return;
  burst(king.g.position.x, king.g.position.y + 1, king.g.position.z, 0x69f0ae, 60, 6);
  burst(king.g.position.x, king.g.position.y + 1.4, king.g.position.z, 0xffd740, 36, 4.5);
  const warden=king.warden;if(warden&&reward)camp().wins=(camp().wins||0)+1;
  scene.remove(king.g); king = null; kingCooldown = 150;
  if (reward) {
    S.coins += 300; S.stats.kings++; chainEvent('king');
    addInv(20, 6, true); addInv(14, 8, true);
    banner(warden?'Warden defeated! +300 🪙':'👑 King Slime defeated! +300 🪙');
    sfx.kingDown(); refreshAll(); save(); checkQuests();
  }
}
/* fun2: Crystal Golem — the second boss. Guardian of the Crystal
   Cave chamber: it wakes when a player steps into the chamber, and
   fights with a telegraphed ground slam (jump or get out of the
   ring) plus crystal-slime minions below half HP. The King Slime
   stays the roaming night boss; this one holds a place. */
let golem = null, golemCooldown = 20, golemMinions = [], bossBar = null;
/* bossbar-fix-v1: BOTH boss bars (Grinch + Crystal Golem) share this
   placement. Mark's 2026-12-28 screenshot: the old top:64px bar sat on
   the top HUD's second button row and covered the menu buttons. The
   phone HUD stack ends at safe-area + ~160px (topbar rows ~85, goal
   pill ~124, Online/Invite row ~160), so the bars now hang BELOW all
   of it at safe-area + 168px, narrower (min(340px,78vw)) and shorter,
   pointer-events:none and z-index 9 — under every HUD menu (z>=10),
   so they can never cover or swallow a menu tap in any state. */
const BOSSBAR_CSS = 'position:fixed;top:calc(env(safe-area-inset-top,0px) + 168px);left:50%;transform:translateX(-50%);width:min(340px,78vw);z-index:9;pointer-events:none;border-radius:10px;padding:4px 8px;color:#fff;font:600 12px system-ui;text-align:center;display:none';
function bossBarEl() {
  if (bossBar) return bossBar;
  const d = document.createElement('div');
  d.id = 'bossbar';
  d.style.cssText = BOSSBAR_CSS + ';background:rgba(16,10,28,.72);border:1.5px solid #4fe8dc';
  d.innerHTML = '<div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><span class="bb-name"></span></div><div style="height:7px;background:#2b2140;border-radius:4px;margin-top:3px;overflow:hidden"><div class="bb-fill" style="height:100%;width:100%;background:linear-gradient(90deg,#4fe8dc,#b388ff);transition:width .15s"></div></div>';
  document.body.appendChild(d);
  bossBar = d; return d;
}
function showBossBar(name, frac) {
  const el = bossBarEl();
  el.style.display = 'block';
  el.querySelector('.bb-name').textContent = name;
  el.querySelector('.bb-fill').style.width = Math.max(0, frac * 100) + '%';
}
function hideBossBar() { if (bossBar) bossBar.style.display = 'none'; }
function makeGolemMesh() {
  const g = new THREE.Group();
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = box(0.42, 0.9, 0.44, 0x5e35b1, s * 0.3, 0.45, 0);
    legs.push(leg); g.add(leg);
  }
  const torso = box(1.5, 1.3, 0.9, 0x7e57c2, 0, 1.55, 0); torso.material.emissive.setHex(0x1d0b38); g.add(torso);
  const core = box(0.5, 0.5, 0.2, 0x4fe8dc, 0, 1.6, 0.48); core.material.emissive.setHex(0x1a5a54); g.add(core);
  for (const s of [-1, 1]) {
    g.add(box(0.36, 1.15, 0.38, 0x673ab7, s * 0.98, 1.5, 0));
    const spike = box(0.26, 0.8, 0.26, 0x4fe8dc, s * 0.62, 2.5, 0); spike.rotation.z = -s * 0.4; g.add(spike);
  }
  g.add(box(0.66, 0.6, 0.66, 0x9575cd, 0, 2.5, 0));
  g.add(box(0.1, 0.12, 0.02, 0x80ffff, -0.16, 2.56, 0.34));
  g.add(box(0.1, 0.12, 0.02, 0x80ffff, 0.16, 2.56, 0.34));
  g.userData.legs = legs;
  return g;
}
function spawnGolem() {
  const c = world.cave && world.cave.chamber; if (!c || golem) return;
  const g = makeGolemMesh();
  g.position.set(c.x, c.y, c.z);
  scene.add(g);
  golem = { g, hp: L.GOLEM.hp, maxHp: L.GOLEM.hp, hitCd: 0, slamT: 3.5, telegraphT: 0, minionsSpawned: false, steer: 0, steerT: 0, faceOff: 0, dir: 0, t: 0, walkPhase: 0,
    body: L.makeMobBody(c.x, c.y, c.z, { r: 0.8, h: 2.7 }) };
  banner('🔮 The Crystal Golem wakes!');
  toast('It guards the cave crystals — when it rises, JUMP or run from the slam!', 4200);
  sfx.kingDown();
  if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('warning');
}
function despawnGolem(reward) {
  if (!golem) return;
  for (const mn of golemMinions) scene.remove(mn.g);
  golemMinions = [];
  burst(golem.g.position.x, golem.g.position.y + 1.4, golem.g.position.z, 0x4fe8dc, 70, 6);
  burst(golem.g.position.x, golem.g.position.y + 1.8, golem.g.position.z, 0xb388ff, 40, 4.5);
  scene.remove(golem.g); golem = null; golemCooldown = 240;
  hideBossBar();
  if (reward) {
    const r = L.GOLEM.reward;
    S.coins += r.coins; S.stats.golems = (S.stats.golems || 0) + 1; chainEvent('golem');
    addInv(20, r.crystals, true); addInv(14, r.glow, true);
    addXp(120);
    banner('🔮 Crystal Golem shattered! +' + r.coins + ' 🪙');
    sfx.kingDown(); refreshAll(); save(); checkQuests();
  }
}
function updateGolem(dt, now, night) {
  if (!world || S.worldKind !== 'meadow' || room) { if (golem) despawnGolem(false); return; }
  const c = world.cave && world.cave.chamber; if (!c) return;
  const inChamber = Math.hypot(player.pos.x - c.x, player.pos.z - c.z) < 6.5 && Math.abs(player.pos.y - c.y) < 5;
  if (!golem) {
    if (inChamber && golemCooldown <= 0 && startedPlaying) spawnGolem();
    return;
  }
  const gl = golem;
  const dx = player.pos.x - gl.body.pos.x, dz = player.pos.z - gl.body.pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist > 34) { despawnGolem(false); toast('🔮 The Golem crumbles back into the cave wall…', 2400); return; }
  gl.hitCd -= dt;
  const enraged = L.golemEnraged(gl.hp, gl.maxHp);
  if (enraged && !gl.minionsSpawned) {
    gl.minionsSpawned = true;
    for (let i = 0; i < 2; i++) {
      const mg = makeSlime(); mg.children[0].material.color.setHex(0x4fe8dc);
      const mx = gl.body.pos.x + (i ? 2 : -2), mz = gl.body.pos.z + (i ? -1 : 1);
      mg.position.set(mx, surfaceY(mx, mz), mz); scene.add(mg);
      golemMinions.push({ g: mg, hp: 3, maxHp: 3, hitCd: 0, flashT: 0, steer: 0, steerT: 0, faceOff: 0, dir: 0, t: 0, walkPhase: 0,
        body: L.makeMobBody(mx, mg.position.y, mz, { r: 0.36, h: 0.6 }) });
    }
    toast('🔮 The Golem cracks — crystal slimes spill out!', 2600);
  }
  if (gl.telegraphT > 0) {
    gl.telegraphT -= dt;
    gl.g.position.y = gl.body.pos.y + Math.sin(Math.min(1, 1 - gl.telegraphT / L.GOLEM.telegraph) * Math.PI) * 0.35;
    if (gl.telegraphT <= 0) {
      burst(gl.body.pos.x, gl.body.pos.y + 0.3, gl.body.pos.z, 0x4fe8dc, 42, 5);
      sfx.boom();
      if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('warning');
      if (player.onGround && dist <= L.GOLEM.slamRadius) {
        damage(L.GOLEM.slamDmg, 'golem slam', gl.g.position);
        player.vel.y = Math.max(player.vel.y, 6);
      } else if (dist <= L.GOLEM.slamRadius + 1.6) toast('💥 The slam shakes the cave!', 1200);
      gl.slamT = L.golemSlamInterval(gl.hp, gl.maxHp);
    }
  } else {
    gl.slamT -= dt;
    const speed = enraged ? L.GOLEM.enrageSpeed : L.GOLEM.speed;
    driveMob(gl, Math.atan2(dx, dz), dist > 2.3 ? speed : 0, speed, dt, { hopH: 0.05, turnInPlace: true, noSep: true });
    if (gl.slamT <= 0 && dist <= L.GOLEM.slamRadius + 1.6) {
      gl.telegraphT = L.GOLEM.telegraph;
      toast('🔮 The Golem rises — JUMP or run!', 1500);
      sfx.pop();
    }
    if (dist < 2.3 && gl.hitCd <= 0 && Math.abs(player.pos.y - gl.body.pos.y) < 2.6) {
      damage(L.GOLEM.meleeDmg, 'golem', gl.g.position); gl.hitCd = 1.1;
    }
  }
  // bonk: hold MINE while aiming at the golem, in range (King pattern)
  if ((breakHeld || keys.KeyX) && dist < reach() + 1.2 && gl.hitCd <= 0) {
    const d = lookDir();
    const toG = Math.atan2(dx, dz);
    const diff = Math.abs(((Math.atan2(-d.x, -d.z) - toG) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
    if (diff < 0.85 && clearShot(gl.g.position)) {
      gl.hp = Math.max(0, gl.hp - strikePower(dist)); gl.hitCd = 0.42;
      sfx.kingHit(); triggerSwing(true, 0.42);
      burst(gl.g.position.x, gl.g.position.y + 1.8, gl.g.position.z, 0x4fe8dc, 16, 3.6);
      L.moveBody(getPhys, gl.body.pos, -Math.sin(toG) * 0.3, 0, -Math.cos(toG) * 0.3, { r: gl.body.r, h: gl.body.h });
      gl.body.speed = 0;
      gl.g.position.set(gl.body.pos.x, gl.body.pos.y, gl.body.pos.z);
      toast('🔮 Crystal Golem HP ' + gl.hp + ' / ' + gl.maxHp, 900);
      if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred('medium');
      if (gl.hp <= 0) { despawnGolem(true); return; }
    }
  }
  showBossBar('🔮 CRYSTAL GOLEM', gl.hp / gl.maxHp);
  for (let i = golemMinions.length - 1; i >= 0; i--) {
    const mn = golemMinions[i];
    mn.hitCd -= dt; if (mn.flashT > 0) mn.flashT -= dt;
    const mdx = player.pos.x - mn.body.pos.x, mdz = player.pos.z - mn.body.pos.z;
    const mdist = Math.hypot(mdx, mdz);
    if ((breakHeld || keys.KeyX) && mdist < reach() && mn.hitCd <= 0 && aimedAt(mn.g.position) && clearShot(mn.g.position)) {
      mn.hp = Math.max(0, mn.hp - strikePower(mdist)); mn.hitCd = 0.42; mn.flashT = 0.22;
      sfx.kingHit(); triggerSwing(true, 0.42);
      L.moveBody(getPhys, mn.body.pos, -(mdx / Math.max(0.4, mdist)) * 0.55, 0, -(mdz / Math.max(0.4, mdist)) * 0.55, { r: mn.body.r, h: mn.body.h });
      mn.body.speed = 0; mn.g.position.copy(mn.body.pos);
      if (mn.hp <= 0) {
        burst(mn.g.position.x, mn.g.position.y + 0.5, mn.g.position.z, 0x4fe8dc, 24, 4);
        scene.remove(mn.g); golemMinions.splice(i, 1);
        S.coins += 15; toast('Crystal slime shattered! +15 🪙', 1200); refreshHUD(); save();
      }
      continue;
    }
    driveMob(mn, Math.atan2(mdx, mdz), mdist > 1.1 ? 2.8 : 0, 2.8, dt, { hopH: 0.3 });
    if (mdist < 1.15 && mn.body.grounded && Math.abs(player.pos.y - mn.body.pos.y) < 1.5) {
      damage(2, 'crystal slime', mn.g.position);
      L.moveBody(getPhys, mn.body.pos, -(mdx / Math.max(0.4, mdist)) * 1.2, 0, -(mdz / Math.max(0.4, mdist)) * 1.2, { r: mn.body.r, h: mn.body.h });
      mn.body.speed = 0; mn.g.position.copy(mn.body.pos);
    }
  }
}
// grinch-raid-v1: giant Grinch boss steals the presents under the tree.
let grinch = null, grinchCooldown = 25, snowballs = [], grinchBar = null;
function grinchBarEl() {
  if (grinchBar) return grinchBar;
  const d = document.createElement('div');
  d.id = 'grinchbar';
  d.style.cssText = BOSSBAR_CSS + ';background:rgba(20,12,16,.72);border:1.5px solid #7bc47f';
  d.innerHTML = '<div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">🎄 THE GRINCH <span class="gb-count"></span></div><div style="height:7px;background:#3a2b2b;border-radius:4px;margin-top:3px;overflow:hidden"><div class="gb-fill" style="height:100%;width:100%;background:linear-gradient(90deg,#69f0ae,#c62828);transition:width .15s"></div></div>';
  document.body.appendChild(d);
  grinchBar = d; return d;
}
function grinchPresentMesh(i, home) {
  const g = new THREE.Group();
  const colour = [0xcc183f, 0x066dbb, 0x00875c, 0x953ac3, 0xe74828, 0xffb300, 0x00acc1, 0xec407a][i % 8];
  g.add(box(.62, .5, .62, colour, 0, .25, 0));
  g.add(box(.66, .1, .66, colour, 0, .5, 0));
  g.add(box(.11, .52, .68, 0xffda62, 0, .26, 0), box(.68, .52, .11, 0xffda62, 0, .26, 0));
  g.position.copy(home);
  scene.add(g);
  return { g, home: home.clone(), state: 'tree', keys: physAdd([L.presentCell(home.x, home.y, home.z)]) };
}
function spawnGrinch() {
  if (!treePos) return;
  const G = L.GRINCH, g = new THREE.Group();
  const green = 0x43a047, dark = 0x2e7d32;
  g.add(box(.52, 1.15, .52, dark, -.42, .58, 0));            // legs
  g.add(box(.52, 1.15, .52, dark, .42, .58, 0));
  g.add(box(1.5, 1.7, .85, 0xc62828, 0, 1.95, 0));           // red coat torso
  g.add(box(1.54, .22, .89, 0xffffff, 0, 1.18, 0));          // coat trim
  g.add(box(.18, 1.6, .9, 0xffffff, 0, 1.98, 0));            // chest trim
  const armL = box(.4, 1.5, .4, 0xc62828, -1.0, 2.1, 0); g.add(armL);
  const armR = box(.4, 1.5, .4, 0xc62828, 1.0, 2.1, 0); g.add(armR);
  g.add(box(.34, .34, .34, green, -1.0, 1.28, 0));           // hands
  g.add(box(.34, .34, .34, green, 1.0, 1.28, 0));
  g.add(box(.95, .95, .95, green, 0, 3.35, 0));              // head
  g.add(box(.16, .16, .05, 0xffeb3b, -.22, 3.45, .49));      // eyes
  g.add(box(.16, .16, .05, 0xffeb3b, .22, 3.45, .49));
  g.add(box(.5, .1, .05, 0x1b5e20, 0, 3.12, .49));           // grin
  g.add(box(1.0, .22, 1.0, 0xffffff, 0, 3.86, 0));           // hat trim
  const hat = box(.62, .8, .62, 0xc62828, .12, 4.3, 0); hat.rotation.z = .28; g.add(hat);
  g.add(box(.26, .26, .26, 0xffffff, .5, 4.62, 0));          // pompom
  const sack = box(1.05, 1.25, .6, 0x8d6e63, 0, 2.2, -.78); g.add(sack); // loot sack on his back
  const legL = g.children[0], legR = g.children[1]; // mobmove-v1: first two boxes are the legs
  /* stuck-fix-v2: verified spawn — >=6 blocks from the player, on a
     free surface cell (logic pickBossSpawn); the old fixed ring could
     drop him on top of the player / into terrain. Fallbacks keep the
     >=6 rule: far side of the tree ring, then world spawn column. */
  let spot = L.pickBossSpawn(getPhys, treePos, player.pos);
  if (!spot) {
    const away = Math.atan2(treePos.x - player.pos.x, treePos.z - player.pos.z);
    for (const rad of [18, 22, 10]) {
      const x = Math.max(4, Math.min(L.W - 4, treePos.x + Math.sin(away) * rad));
      const z = Math.max(4, Math.min(L.D - 4, treePos.z + Math.cos(away) * rad));
      if (Math.hypot(x - player.pos.x, z - player.pos.z) >= 6 && !collides({ x, y: surfaceY(x, z), z })) { spot = { x, y: surfaceY(x, z), z }; break; }
    }
  }
  if (!spot) spot = { x: world.spawn.x, y: world.spawn.y, z: world.spawn.z };
  g.position.set(spot.x, spot.y, spot.z);
  scene.add(g);
  const presents = [];
  for (let i = 0; i < G.presents; i++) {
    const pa = i / G.presents * Math.PI * 2 + .4, pr = 2.4 + (i % 2) * .8;
    presents.push(grinchPresentMesh(i, new THREE.Vector3(treePos.x + Math.sin(pa) * pr, surfaceY(treePos.x + Math.sin(pa) * pr, treePos.z + Math.cos(pa) * pr), treePos.z + Math.cos(pa) * pr)));
  }
  let ex = treePos.x - world.spawn.x, ez = treePos.z - world.spawn.z;
  const el = Math.hypot(ex, ez) || 1; ex /= el; ez /= el;
  const exit = new THREE.Vector3(
    Math.max(3, Math.min(L.W - 3, treePos.x + ex * 20)), 0,
    Math.max(3, Math.min(L.D - 3, treePos.z + ez * 20)));
  exit.y = surfaceY(exit.x, exit.z);
  grinch = { g, armL, armR, sack, legL, legR, hp: G.hp, maxHp: G.hp, presents, exit, stolen: 0,
    mode: 'steal', carrying: null, grabT: 0, meleeCd: 0, snowCd: 1.5, chargeCd: 3,
    teleT: 0, chargeT: 0, chargeDir: 0, chargeHit: false, hitCd: 0, flashT: 0,
    aggroT: 0, atkT: 0, enraged: false, barHp: -1, barTxt: '', steer: 0, steerT: 0, walkPhase: 0,
    // mobmove-v1: giant body (r=0.75, h=3.6) through the same physics
    body: L.makeMobBody(spot.x, spot.y, spot.z, { r: 0.75, h: 3.6, heading: Math.atan2(treePos.x - spot.x, treePos.z - spot.z) }) };
  g.rotation.y = grinch.body.heading;
  grinchBarEl().style.display = 'block';
  banner('🎄 THE GRINCH is here to steal Christmas!');
  toast('Stop him before he steals all ' + G.presents + ' presents under the tree! ⚔️🎁', 4600);
  sfx.kingDown();
  if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('warning');
}
function endGrinch(won) {
  if (!grinch) return;
  const b = grinch;
  burst(b.g.position.x, b.g.position.y + 2, b.g.position.z, 0x69f0ae, 60, 6);
  burst(b.g.position.x, b.g.position.y + 2.4, b.g.position.z, 0xffd740, 36, 4.5);
  scene.remove(b.g);
  for (const p of b.presents) { if (p.state !== 'stolen') scene.remove(p.g); if (p.state === 'tree') { physRemove(p.keys); p.keys = []; } }
  if (b.carrying) scene.remove(b.carrying.g);
  if (grinchBar) grinchBar.style.display = 'none';
  grinch = null; grinchCooldown = won ? 180 : 240;
  if (won) {
    const saved = L.GRINCH.presents - b.stolen;
    const r = L.grinchReward(saved, L.GRINCH.presents);
    S.coins += r.coins; S.stats.grinch = (S.stats.grinch || 0) + 1;
    if (r.crystals) addInv(20, r.crystals, true);
    if (r.glow) addInv(14, r.glow, true);
    banner('🎄 GRINCH DEFEATED! Christmas saved · +' + r.coins + ' 🪙');
    toast('Presents saved: ' + saved + '/' + L.GRINCH.presents + ' · outcome: ' + L.grinchOutcome(b.stolen, L.GRINCH.presents), 4200);
    sfx.kingDown(); refreshAll(); save(); checkQuests();
  } else {
    banner('💨 The Grinch stole Christmas… the presents are gone!');
    toast('He will be back another night — be ready! ⚔️', 4200);
    sfx.pop();
  }
}
/* mobmove-v1: the Grinch walks through the same swept physics as
   every mob (L.mobStep on his giant body) — gravity, max 1-block
   step, no treetop/roof teleports (his old grinchMove snapped
   y = surfaceY, the column top, which is exactly why Mark's video
   showed him hopping across the canopy). Steering offset while
   blocked slides him along walls; the steal route and the charge
   are ground-bound through this same path. Returns the REMAINING
   distance to the target after the step. */
function syncGrinchMesh(b) {
  const hop = b.body.hopT > 0 ? Math.sin((0.26 - b.body.hopT) / 0.26 * Math.PI) * 0.12 : 0;
  b.g.position.set(b.body.pos.x, b.body.pos.y + hop, b.body.pos.z);
  b.g.rotation.y = b.body.heading;
  if (b.legL) { // leg swing synced to distance travelled, amplitude to speed
    const s = Math.sin(b.walkPhase || 0) * Math.min(1, b.body.speed / 3) * 0.5;
    b.legL.rotation.x = s; b.legR.rotation.x = -s;
  }
}
function grinchMove(b, tx, tz, speed, dt) {
  const dx = tx - b.body.pos.x, dz = tz - b.body.pos.z, d = Math.hypot(dx, dz);
  let dir = d > .05 ? Math.atan2(dx, dz) : null;
  if (dir !== null) { // separation from the mob crowd, same rule as mobs
    const others = [];
    for (const o of mobs) if (o.body && o.g.visible) others.push(o.body.pos);
    const f = L.separationForce(b.body.pos.x, b.body.pos.z, others, 1.6);
    if (f.mag > 0.05) dir = Math.atan2(Math.sin(dir) + f.x * 1.2, Math.cos(dir) + f.z * 1.2);
  }
  if (b.steerT > 0) { b.steerT -= dt; if (b.steerT <= 0) b.steer = 0; }
  const want = d > 0.35 ? Math.min(speed, Math.max(0.7, d / Math.max(dt, 0.001))) : 0;
  const res = L.mobStep(getPhys, b.body, { dt, wantDir: dir === null ? null : dir + (b.steer || 0),
    wantSpeed: want, maxSpeed: speed });
  if (res.blocked) {
    if (!b.steer) { b.steerSide = ((Math.floor(b.body.pos.x) + Math.floor(b.body.pos.z)) % 2 === 0) ? 1 : -1; b.steer = b.steerSide * 1.8; }
    b.steerT = 0.9;
  }
  b.walkPhase = (b.walkPhase || 0) + b.body.speed * dt * 2.0;
  syncGrinchMesh(b);
  return Math.hypot(tx - b.body.pos.x, tz - b.body.pos.z);
}
function updateGrinch(dt, now, night) {
  const G = L.GRINCH;
  grinchCooldown -= dt;
  if (!grinch) {
    if (winterRoot && treePos && night && grinchCooldown <= 0 && Math.random() < dt / 18) spawnGrinch();
  }
  // snowballs fly even while the boss is being resolved
  for (let i = snowballs.length - 1; i >= 0; i--) {
    const s = snowballs[i];
    s.life -= dt; s.vel.y -= 6 * dt;
    s.g.position.addScaledVector(s.vel, dt);
    const pd = Math.hypot(player.pos.x - s.g.position.x, (player.pos.y + 1) - s.g.position.y, player.pos.z - s.g.position.z);
    if (pd < 1.15) { damage(G.snowDmg, 'grinch', grinch ? grinch.g.position : s.g.position); burst(s.g.position.x, s.g.position.y, s.g.position.z, 0xffffff, 8, 1.6); scene.remove(s.g); snowballs.splice(i, 1); }
    else if (s.life <= 0 || s.g.position.y < surfaceY(s.g.position.x, s.g.position.z)) { burst(s.g.position.x, s.g.position.y, s.g.position.z, 0xe1f5fe, 5, 1.1); scene.remove(s.g); snowballs.splice(i, 1); }
  }
  if (!grinch) return;
  const b = grinch, bp = b.g.position;
  const dxp = player.pos.x - bp.x, dzp = player.pos.z - bp.z;
  const distP = Math.hypot(dxp, dzp);
  b.meleeCd -= dt; b.snowCd -= dt; b.chargeCd -= dt; b.hitCd -= dt; b.aggroT -= dt;
  if (b.flashT > 0) { b.flashT -= dt; if (b.flashT <= 0) b.g.traverse(o => { if (o.isMesh && o.material.emissive) o.material.emissive.setHex(0x000000); }); }
  if (!b.enraged && L.grinchEnraged(b.hp, b.maxHp)) {
    b.enraged = true;
    banner('😤 THE GRINCH IS FURIOUS!');
    toast('He is faster now — finish him! ⚔️', 3000); sfx.kingHit();
  }
  const cdMul = L.grinchCdMul(b.hp, b.maxHp), spMul = L.grinchSpeedMul(b.hp, b.maxHp);
  // carried present rides on the sack
  if (b.carrying) b.carrying.g.position.set(bp.x, bp.y + 3.1, bp.z);
  let target = null, speed = G.speed * spMul;
  if (b.mode === 'telegraph') {
    b.teleT -= dt;
    syncGrinchMesh(b); // shake is a mesh-only jitter; the body stays put
    bp.x += (Math.random() - .5) * .09; bp.z += (Math.random() - .5) * .09; // charging up, shaking
    if (b.teleT <= 0) { b.mode = 'charge'; b.chargeT = .55; b.chargeHit = false; sfx.pop(); }
  } else if (b.mode === 'charge') {
    b.chargeT -= dt;
    // mobmove-v1: the charge is ground-bound too — same swept body,
    // heading locked, high accel; a >1-block wall stops it dead.
    const cres = L.mobStep(getPhys, b.body, { dt, wantDir: b.chargeDir, wantSpeed: 13, maxSpeed: 13, turnRate: 0.05, accel: 30 });
    b.walkPhase = (b.walkPhase || 0) + b.body.speed * dt * 2.0;
    syncGrinchMesh(b);
    if (!b.chargeHit && distP < 2.3) { b.chargeHit = true; damage(G.chargeDmg, 'grinch', bp); }
    if (b.chargeT <= 0 || cres.blocked) { b.mode = b.carrying ? 'carry' : 'steal'; b.chargeCd = G.chargeCd * cdMul; }
  } else if (b.carrying) {
    b.mode = 'carry';
    const d = grinchMove(b, b.exit.x, b.exit.z, G.carrySpeed * spMul, dt);
    if (d < 2) {
      b.carrying.state = 'stolen'; scene.remove(b.carrying.g); b.carrying = null; b.stolen++;
      burst(bp.x, bp.y + 2, bp.z, 0xb0bec5, 14, 2.5); sfx.pop();
      toast('🎁 Stolen: ' + b.stolen + '/' + G.presents + ' presents!', 2200);
      if (b.stolen >= G.presents) { endGrinch(false); return; }
      b.mode = 'steal';
    }
  } else if (distP < 7 || b.aggroT > 0) {
    // chase + fight the player
    if (distP > G.meleeRange) grinchMove(b, player.pos.x, player.pos.z, speed, dt);
    else { // mobmove-v1: face the player with a capped turn, feet planted
      L.mobStep(getPhys, b.body, { dt, wantDir: Math.atan2(dxp, dzp), wantSpeed: 0, maxSpeed: speed, turnInPlace: true });
      syncGrinchMesh(b);
    }
    if (distP <= G.meleeRange && b.meleeCd <= 0) {
      b.meleeCd = G.meleeCd * cdMul; b.atkT = .3;
      damage(G.meleeDmg, 'grinch', bp); sfx.pop();
    }
    if (distP >= G.chargeMin && distP <= G.chargeMax && b.chargeCd <= 0) {
      b.mode = 'telegraph'; b.teleT = G.telegraph; b.chargeDir = Math.atan2(dxp, dzp);
      toast('⚠️ The Grinch is about to CHARGE — move!', 1600); sfx.hurt();
    }
  } else {
    // steal: head to the tree, grab the nearest remaining present
    const dTree = grinchMove(b, treePos.x, treePos.z, speed, dt);
    if (dTree < G.grabRange + 1.4) {
      b.g.rotation.y = Math.atan2(treePos.x - bp.x, treePos.z - bp.z);
      b.grabT += dt;
      if (b.grabT >= G.stealTime) {
        b.grabT = 0;
        const p = b.presents.find(p => p.state === 'tree');
        if (p) { p.state = 'carried'; physRemove(p.keys); p.keys = []; b.carrying = p; b.mode = 'carry'; toast('🎁 The Grinch grabbed a present!', 1800); sfx.pop(); }
      }
    } else b.grabT = 0;
  }
  if (b.mode !== 'telegraph' && b.mode !== 'charge') {
    if (distP >= G.snowMin && distP <= G.snowMax && b.snowCd <= 0) {
      b.snowCd = G.snowCd * cdMul;
      const m = new THREE.Mesh(new THREE.BoxGeometry(.34, .34, .34), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      m.position.set(bp.x, bp.y + 3.2, bp.z); scene.add(m);
      const tv = new THREE.Vector3(player.pos.x - bp.x, 0, player.pos.z - bp.z);
      const td = tv.length() || 1; tv.multiplyScalar(16 / td); tv.y = 4.5;
      snowballs.push({ g: m, vel: tv, life: 2.6 });
      sfx.jump();
    }
    if (b.atkT > 0) { b.atkT -= dt; b.armR.rotation.x = -2.2 * Math.sin(Math.min(1, b.atkT / .3) * Math.PI); }
    else b.armR.rotation.x = Math.sin(now * .003) * .12;
    b.armL.rotation.x = -Math.sin(now * .003) * .12;
    syncGrinchMesh(b); // mobmove-v1: mesh is a render of the body…
    b.g.position.y += Math.abs(Math.sin(now * .006)) * .06 * Math.min(1, b.body.speed / 2); // …plus a stompy bob only while actually walking
  }
  // player hits the boss: MINE held, aimed, in reach (sword/bow via strikePower)
  if ((breakHeld || keys.KeyX) && distP < reach() + 1.2 && b.hitCd <= 0) {
    const d = lookDir();
    const toBoss = Math.atan2(dxp, dzp);
    let diff = Math.abs(((Math.atan2(-d.x, -d.z) - toBoss) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
    if (diff < 0.8 && clearShot(bp)) {
      b.hp = Math.max(0, b.hp - strikePower(distP)); b.hitCd = 0.42; b.aggroT = 6;
      sfx.kingHit(); triggerSwing(true, 0.42);
      b.flashT = .12;
      b.g.traverse(o => { if (o.isMesh && o.material.emissive) o.material.emissive.setHex(0x661111); });
      burst(bp.x, bp.y + 2.2, bp.z, 0x69f0ae, 14, 3.2);
      if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred('medium');
      if (b.carrying && Math.random() < .25) {
        const p = b.carrying; b.carrying = null; p.state = 'tree';
        p.keys = physAdd([L.presentCell(p.home.x, p.home.y, p.home.z)]);
        p.g.position.copy(p.home); b.mode = 'steal';
        toast('🎁 He dropped the present!', 1800);
      }
      if (b.hp <= 0) { endGrinch(true); return; }
    }
  }
  // boss bar (DOM writes only on change)
  if (grinchBar) {
    const pct = Math.round(b.hp / b.maxHp * 100);
    if (pct !== b.barHp) { b.barHp = pct; grinchBar.querySelector('.gb-fill').style.width = pct + '%'; }
    const txt = '🎁 ' + (G.presents - b.stolen) + '/' + G.presents + ' safe';
    if (txt !== b.barTxt) { b.barTxt = txt; grinchBar.querySelector('.gb-count').textContent = '· HP ' + b.hp + ' · ' + txt; }
  }
}
// falling star event
let fallStar = null, starCooldown = 35;
function spawnStar() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42),
    new THREE.MeshBasicMaterial({ color: 0xfff59d }));
  g.add(core);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.3, 15, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe082, transparent: true, opacity: 0.4 }));
  beam.position.y = 7.5; g.add(beam);
  const a = Math.random() * Math.PI * 2, d = 7 + Math.random() * 10;
  const tx = Math.max(3, Math.min(L.W - 3, player.pos.x + Math.sin(a) * d));
  const tz = Math.max(3, Math.min(L.D - 3, player.pos.z + Math.cos(a) * d));
  g.position.set(tx - 14, surfaceY(tx, tz) + 17, tz);
  scene.add(g);
  fallStar = { g, core, tx, tz, ty: surfaceY(tx, tz) + 0.7, landed: false, life: 45 };
  banner('🌠 A falling star!');
  toast('Run to the glowing star to collect it!', 3600);
  sfx.star();
}
let caveHintShown = false;
function respawnChests() {
  const today = new Date().toISOString().slice(0, 10);
  if (S.chestDay === today || !world.chests || !world.chests.length) return;
  S.chestDay = today;
  let restored = 0;
  for (const c of world.chests) {
    if (getB(c.x, c.y, c.z) !== 24) { setB(c.x, c.y, c.z, 24); restored++; }
  }
  if (restored) toast('🎁 Treasure chests have respawned somewhere in the world…', 4200);
  save();
}
function updateEvents(dt, sunH, now) {
  if(room)return;
  // sun / moon / stars follow the player
  const ang = dayT * Math.PI * 2;
  sunDisc.position.set(player.pos.x + Math.cos(ang) * 130, Math.sin(ang) * 130 + 6, player.pos.z - 55);
  sunDisc.lookAt(camera.position);
  sunDisc.material.opacity = sunH > -0.12 ? 0.95 : 0;
  moonDisc.position.set(player.pos.x - Math.cos(ang) * 130, -Math.sin(ang) * 130 + 6, player.pos.z - 55);
  moonDisc.lookAt(camera.position);
  moonDisc.material.opacity = sunH < 0.12 ? 0.95 : 0;
  starField.position.set(player.pos.x, 0, player.pos.z);
  starMat.opacity = Math.max(0, Math.min(1, -sunH * 2.4));
  // weather cycle
  weatherT -= dt;
  if (weatherT <= 0) {
    if (winterRoot) { // Christmas event stays: mostly snow, brief clear breaks
      setWeather(weather === 'snow' ? 'clear' : 'snow');
      weatherT = L.weatherCycle(weather, true);
    } else if (weather === 'clear') { setWeather('rain'); weatherT = L.weatherCycle(weather, false); }
    else { setWeather('clear'); weatherT = L.weatherCycle('clear', false); }
  }
  rainPts.visible = L.precipVisible(weather, sheltered); // stops underground/indoors
  if (weather !== 'clear') {
    rainPts.position.set(player.pos.x, player.pos.y + 4, player.pos.z);
    const p = rainGeo.attributes.position.array;
    for (let i = 0; i < RAIN_N; i++) {
      p[i * 3 + 1] -= dt * (weather==='snow'?L.SNOW.fall:19);
      if (weather==='snow') p[i * 3] += Math.sin(now * 0.0011 + i * 1.7) * dt * L.SNOW.sway;
      if (p[i * 3] > 21) p[i * 3] -= 42; else if (p[i * 3] < -21) p[i * 3] += 42;
      if (p[i * 3 + 1] < -6) p[i * 3 + 1] = 20;
    }
    rainGeo.attributes.position.needsUpdate = true;
    if (!sheltered&&weather==='rain'&&Math.random() < dt * 2.2)
      burst(player.pos.x + (Math.random() - 0.5) * 16, player.pos.y + 2.5,
            player.pos.z + (Math.random() - 0.5) * 16, 0x9fd4ff, 4, 1.2);
  }
  if (rainbowT > 0) {
    rainbowT -= dt;
    const fade = Math.min(1, rainbowT / 6, (34 - rainbowT) / 3 + 0.2);
    rainbow.children.forEach(arc => arc.material.opacity = 0.5 * Math.max(0, fade));
    rainbow.position.set(player.pos.x, player.pos.y - 17, player.pos.z - 50);
    if (rainbowT <= 0) rainbow.visible = false;
  }
  // butterflies / fireflies
  const night = sunH < -0.05;
  for (const b of ambient) {
    b.a += dt * b.sp;
    const x = player.pos.x + Math.cos(b.a) * b.r;
    const z = player.pos.z + Math.sin(b.a) * b.r;
    b.m.position.set(x, surfaceY(x, z) + b.h + Math.sin(now * 0.004 + b.ph) * 0.45, z);
    b.m.rotation.y = -b.a;
    b.m.rotation.z = Math.sin(now * 0.03 + b.ph) * (night ? 0.15 : 0.75);
    b.m.material.color.setHex(night ? 0xfff59d : [0xff80ab, 0x40c4ff, 0xffd740, 0xb388ff, 0xff9800][ambient.indexOf(b) % 5]);
    const sc = night ? 0.55 + Math.sin(now * 0.006 + b.ph) * 0.3 : 1;
    b.m.scale.set(sc, sc, sc);
  }
  // cave glow light + discovery
  if (world.cave) {
    const c = world.cave.chamber;
    const dCave = Math.hypot(player.pos.x - c.x, player.pos.y - c.y, player.pos.z - c.z);
    caveLight.intensity = dCave < 16 ? 26 : 0;
    if (dCave < 16) caveLight.position.set(c.x, c.y + 2.4, c.z);
    const dDoor = Math.hypot(player.pos.x - world.cave.x, player.pos.z - world.cave.z);
    if (!caveHintShown && dDoor < 13) {
      caveHintShown = true;
      toast('✨ Something glows in that hillside… a Crystal Cave!', 4200);
    }
    if (!S.stats.cave && dCave < 5) {
      S.stats.cave = 1; banner('🕳️ Crystal Cave discovered!');
      sfx.rare(); save(); checkQuests();
    }
  }
  // lava glow + waterfall spray + village discovery
  if (world.cave) {
    const c = world.cave.chamber;
    const dLava = Math.hypot(player.pos.x - (c.x - 2), player.pos.y - c.y, player.pos.z - (c.z + 2));
    if (dLava < 14) {
      lavaLight.intensity = 20 + Math.sin(now * 0.01) * 5;
      lavaLight.position.set(c.x - 2, c.y + 0.6, c.z + 2);
      if (Math.random() < dt * 3)
        burst(c.x - 2 + (Math.random() - 0.5) * 2, c.y + 0.2, c.z + 2 + (Math.random() - 0.5) * 2, 0xff7043, 2, 0.7);
    } else lavaLight.intensity = 0;
  }
  if (world.waterfall) {
    const wf = world.waterfall;
    const dWf = Math.hypot(player.pos.x - wf.x, player.pos.z - wf.z);
    if (dWf < 26 && Math.random() < dt * 26)
      burst(wf.x + (Math.random() - 0.5) * 0.7, wf.y - Math.random() * 5, wf.z + 0.6, 0x9fd4ff, 2, 0.5);
    if (dWf < 9 && Math.random() < dt * 1.4) noiseHit(0.4, 0.1, 1200);
  }
  if (world.village && !step._villageSeen) {
    const dV = Math.hypot(player.pos.x - world.village.x, player.pos.z - world.village.z);
    if (dV < 14) {
      step._villageSeen = true;
      toast('🏠 A village! Check the huts for loot chests 🎁', 4200);
    }
  }
  // king slime
  kingCooldown -= dt;
  if (!king && night && kingCooldown <= 0 && Math.random() < dt / 26) spawnKing();
  if (king) {
    if (!night&&!king.warden) { despawnKing(false); toast('👑 The King Slime hops away at dawn…'); }
    else {
      const k = king, dx = player.pos.x - k.g.position.x, dz = player.pos.z - k.g.position.z;
      const dist = Math.hypot(dx, dz);
      k.t -= dt; k.hitCd -= dt;
      if (k.t <= 0) { k.t = k.warden&&k.hp<=16?.52:.95; k.hop = 1; k.dir = Math.atan2(dx, dz); }
      if (k.hop <= 0) { // mobmove-v1: keep the body grounded between hops
        L.mobStep(getPhys, k.body, { dt, wantDir: null, wantSpeed: 0, maxSpeed: 3.1 });
        k.g.position.set(k.body.pos.x, k.body.pos.y, k.body.pos.z);
      }
      if (k.hop > 0) {
        k.hop -= dt * 2.1;
        const jumpH = Math.sin(Math.max(0, k.hop) * Math.PI) * 1.5;
        // mobmove-v1: the hop is visual only — the body walks on the
        // ground through swept physics, never y = surfaceY (treetops).
        driveMob(k, k.dir, dist > 2.0 ? 3.1 : 0, 3.1, dt, { hopH: 0, noSep: true });
        k.g.position.y = k.body.pos.y + jumpH;
        const squash = 1 + Math.sin(Math.max(0, k.hop) * Math.PI) * 0.12;
        k.g.scale.set(squash, 2 - squash, squash);
        if (dist < (k.warden?2.45:1.9) && jumpH < 0.3 && k.hitCd <= 0) {
          if(k.warden)damage(k.hp<16?6:4,'warden',k.g.position);player.vel.y = 9.5; k.hitCd = 1.2; sfx.pop();
          toast('👑 King Slime BOUNCE! Bonk him with ⛏️ MINE!');
          if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred('heavy');
        }
      }
      // bonk: hold MINE while roughly aiming at the king, in range
      if ((breakHeld || keys.KeyX) && dist < reach() && k.hitCd <= 0) {
        const d = lookDir();
        const toKing = Math.atan2(dx, dz);
        let diff = Math.abs(((Math.atan2(-d.x, -d.z) - toKing) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
        if (diff < 0.75&&clearShot(k.g.position)) {
          k.hp=Math.max(0,k.hp-strikePower(dist)); k.hitCd = 0.42;
          sfx.kingHit(); triggerSwing(true, 0.42); // swing-sync-v1
          burst(k.g.position.x, k.g.position.y + 1.6, k.g.position.z, 0x69f0ae, 16, 3.6);
          L.moveBody(getPhys, k.body.pos, -Math.sin(k.dir) * 0.7, 0, -Math.cos(k.dir) * 0.7, { r: k.body.r, h: k.body.h }); // mobmove-v1: swept knockback
          k.body.speed = 0;
          k.g.position.set(k.body.pos.x, k.g.position.y, k.body.pos.z);
          toast((k.warden?'Ember Warden HP ':'👑 King Slime HP ') + k.hp + ' / ' + k.maxHp, 900);
          if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred('medium');
          if (k.hp <= 0) despawnKing(true);
        }
      }
    }
  }
  updateGrinch(dt, now, night);
  golemCooldown -= dt;
  updateGolem(dt, now, night);
  // falling star
  starCooldown -= dt;
  if (!fallStar && night && starCooldown <= 0 && Math.random() < dt / 30) spawnStar();
  if (fallStar) {
    const f = fallStar;
    if (!night) { scene.remove(f.g); fallStar = null; starCooldown = 60; }
    else if (!f.landed) {
      f.g.position.x += (f.tx - f.g.position.x) * Math.min(1, dt * 1.7);
      f.g.position.y += (f.ty - f.g.position.y) * Math.min(1, dt * 1.7);
      f.g.position.z += (f.tz - f.g.position.z) * Math.min(1, dt * 1.7);
      burst(f.g.position.x, f.g.position.y, f.g.position.z, 0xfff59d, 2, 0.8);
      if (Math.abs(f.g.position.y - f.ty) < 0.25) { f.landed = true; sfx.star(); }
    } else {
      f.life -= dt;
      f.core.rotation.y += dt * 3;
      f.core.position.y = Math.sin(now * 0.005) * 0.22;
      if (Math.random() < dt * 7)
        burst(f.g.position.x, f.g.position.y + 0.4, f.g.position.z, 0xffe082, 3, 1.4);
      const d = Math.hypot(player.pos.x - f.g.position.x, player.pos.z - f.g.position.z);
      if (d < 1.7 && Math.abs(player.pos.y - f.g.position.y) < 3) {
        S.coins += 100; S.stats.stars++;
        addInv(20, 4, true); addInv(15, 4, true);
        banner('🌠 Falling star caught! +100 🪙');
        burst(f.g.position.x, f.g.position.y + 0.6, f.g.position.z, 0xfff59d, 44, 4.5);
        sfx.rare(); refreshAll(); save(); checkQuests();
        scene.remove(f.g); fallStar = null; starCooldown = 110;
      } else if (f.life <= 0) {
        toast('🌠 The star faded away…');
        scene.remove(f.g); fallStar = null; starCooldown = 80;
      }
    }
  }
}


// ---- friend invite / referral ---------------------------------------------
/* Invite supplies are local game items, not paid entitlements.
   Public relay awards are best-effort, opt-in and not authoritative. */
/* fun5: id generation lives in logic (L.installId) — the old inline
   version fell back to the shared constant 'guest' when localStorage
   threw, and two 'guest' clients filtered each other out of presence
   entirely (same `from` id = treated as self). Never a constant now. */
const myRefId = L.installId(typeof localStorage !== 'undefined' ? localStorage : null);
function inviteLink() {
  return 'https://t.me/BlockCraftGame_bot?startapp=ref_' + myRefId;
}
function shareInvite() {
  const text = '⛏️ Come play BlockCraft with me — mine, build and explore a voxel world in Telegram! ' +
    'Start an expedition and get free in-game supplies 🎁';
  const url = 'https://t.me/share/url?url=' + encodeURIComponent(inviteLink()) +
              '&text=' + encodeURIComponent(text);
  sfx.pop();
  if (tg && tg.openTelegramLink) tg.openTelegramLink(url);
  else window.open(url, '_blank');
}
function parseReferral() {
  const q = new URLSearchParams(location.search);
  let raw = (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) ||
            q.get('tgWebAppStartParam') || q.get('startapp') || q.get('ref') || '';
  raw = String(raw);
  if (raw && !raw.startsWith('ref_')) raw = 'ref_' + raw;  // bare ?ref=<id> fallback
  const m = raw.match(/^ref_([A-Za-z0-9]+)$/);
  if (!m) return null;
  if (m[1] === myRefId) return null;              // no self-invite
  return m[1];
}
function referralInit() {
  const ref = parseReferral();
  if (ref && !S.referredBy && !S.referralRewarded) {
    S.referredBy = ref;
    S.referralPending = true;
    save();
    setTimeout(() => toast('🎁 Friend invite! Mine 20 blocks to claim your free supplies', 5200), 1600);
  }
  referralCheck();
}
function grantFriendPack() {
  // Public broker is untrusted: grant only non-paid, local progression items.
  S.coins += 120; addInv(7, 24, true); addInv(102, 3, true);
  refreshAll(); saveNow();
  return '120 coins + 24 planks + 3 apples';
}
function referralCheck() {
  if (!S.referralPending || S.referralRewarded) return;
  if ((S.stats.mined || 0) >= 20) {
    S.referralPending = false;
    S.referralRewarded = true;
    S.referralClaimedAt = Date.now();
    const got = grantFriendPack('knight');
    banner('🎁 Friend reward: ' + got + '!');
    toast('In-game reward only — thanks for joining your friend!', 4200);
    sfx.rare(); refreshAll(); save();
    mpPublish('referral', { from: myRefId, to: S.referredBy, ts: Date.now() });
  }
}
function referralRepublish() {
  // invitee: keep announcing the claim (max 7 days) until inviter acks
  if (S.referralRewarded && S.referredBy && !S.referralAcked &&
      Date.now() - (S.referralClaimedAt || 0) < 7 * 864e5)
    mpPublish('referral', { from: myRefId, to: S.referredBy, ts: S.referralClaimedAt });
}
function handleReferralMsg(m) {
  if (!m || typeof m.from !== 'string' || !/^[A-Za-z0-9]{1,48}$/.test(m.from) || String(m.to) !== myRefId || m.from === myRefId) return;
  S.referralRewards = S.referralRewards || {};
  if (S.referralRewards[m.from]) {           // already granted: just ack again
    mpPublish('referral-ack', { from: myRefId, to: String(m.from) });
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  if (S.referralDay !== today) { S.referralDay = today; S.referralDayCount = 0; }
  if ((S.referralDayCount || 0) >= 5) {       // daily cap
    toast('🎁 Friend joined! Daily invite reward cap reached (5)');
    return;
  }
  S.referralRewards[m.from] = Date.now();
  S.referralDayCount = (S.referralDayCount || 0) + 1;
  const got = grantFriendPack('knight');
  banner('🎁 Friend joined! Reward: ' + got);
  toast('In-game invite reward (' + S.referralDayCount + '/5 today)', 4200);
  sfx.rare(); refreshAll(); save();
  mpPublish('referral-ack', { from: myRefId, to: String(m.from) });
}
function handleReferralAck(m) {
  if (m && String(m.to) === myRefId && String(m.from) === String(S.referredBy)) {
    S.referralAcked = true; save();
  }
}
$('invite-pill').addEventListener('pointerdown', e => { e.preventDefault(); shareInvite(); });

// ---- multiplayer: shared meadow world via public MQTT broker --------------
// Presence + block-edit sync over MQTT-over-WebSocket (free public brokers,
// no signup). Shared seed world; since fun6 the edits are ALSO a durable
// server-side delta (api/world.js, signed Telegram identity), so builds
// persist for everyone until someone breaks them; the local cache mirrors
// it and MQTT relays edits live between online players.
// Honest limits: public broker = anyone who knows the topic could publish;
// messages are validated + rate-limited, points/items stay local. Falls back
// to single-player silently when unreachable.
// PRESENCE (fun5, documented): identity = L.installId — a per-device
// random id persisted in localStorage (session-random if storage is
// unavailable; never a shared constant). clientId = 'bc-<id>-<random6>',
// unique per connection. All clients meet on broker[0]; mqtt.js
// auto-reconnects to the SAME broker (2.5 s period, keepalive 25 s);
// the broker rotates only after 5 consecutive errors. Presence is
// published every 0.55 s (mpTick) on MP_TOPIC/presence with position +
// look + name/skin/tool (+ fun7k: held item id and gear weapon name,
// validated on receipt, ignored by older clients); a peer is dropped
// after 7 s of silence and
// re-created by its next presence message. Returning to the foreground
// (visibilitychange/focus/online) re-subscribes, re-announces and
// requests a sync immediately (mpForeground). The pill count is
// 1 + live peers; peers render as avatars via mpPeerMesh in mpTick.
const MP_TOPIC = 'blockcraft/v3/meadow-20261220-bigworld160'; // v3 (fun5): 160x160 world — v2 clients' terrain differs, so edits stay on separate topics per world version
const MP_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];
let mpClient = null, mpConnected = false, mpApplying = false, mpBrokerIdx = 0;
/* fun6: shared-world edits are { "x,y,z": [blockId, tsMs] } — the
   newest timestamp wins per cell (last write wins). The local cache
   (blockcraft_mp_edits_v3) mirrors the server delta in api/world.js;
   the server is the durable store, so builds survive everyone
   logging off. The fun5 cache (v2, no timestamps, mixed private and
   relayed edits) is deliberately NOT carried over: the shared world
   starts from the server delta only. */
let mpSharedEdits = {};
try { mpSharedEdits = JSON.parse(localStorage.getItem('blockcraft_mp_edits_v3') || '{}'); } catch (e) {}
try { localStorage.removeItem('blockcraft_mp_edits_v2'); } catch (e) {}
let mpWorldVer = 0;
try { mpWorldVer = Number(localStorage.getItem('blockcraft_mp_ver') || 0) || 0; } catch (e) {}
const mpServerTs = Object.create(null); // key -> ts the server is known to hold
let mpSyncBusy = false, mpSyncAt = 0;
// The broker is public: never publish Telegram IDs or names.
const mpMyId = myRefId;
const defaultMpName = 'Explorer-' + mpMyId.slice(-4);
if (typeof S.mpOff !== 'boolean') S.mpOff = true;
const mpPeers = Object.create(null);   // id -> {g, tag, tx,ty,tz,tyaw, last, name, editsWindow:[]}
/* fun7o: staff appearance state (GM badge / gold name / aura). Both
   values come ONLY from the events server: pulsePlayer sends signed
   initData + this install id, and the server — which verified the
   Telegram id — answers with my own role and the online-staff
   roster (install id -> role). MQTT presence itself carries NO role
   field at all: a peer is staff here iff the server roster says so,
   so a hand-crafted "gm" flag in a presence packet is worthless. */
let staffRole = null;        // my own server-verified role: 'gm' | 'gs' | null
let staffPeers = {};         // installId -> role, server-issued roster
function staffRoleFor(mid) { return mid === mpMyId ? staffRole : (staffPeers[mid] || null); }
function staffDisplayName(name, mid) { return L.roleName(name, staffRoleFor(mid)); }
let mpPresenceT = 0, mpSyncSent = 0;
function mpSaveEdits() {
  try { localStorage.setItem('blockcraft_mp_edits_v3', JSON.stringify(mpSharedEdits)); } catch (e) {}
}
async function worldApi(action, body) {
  if (!inTelegram || !tg.initData) return null;
  try {
    const r = await fetch('./api/world', { method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
      body: JSON.stringify({ action, initData: tg.initData, ...body }), signal: AbortSignal.timeout(12000) });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) { return null; }
}
/* fun6: pull the server delta (incremental by version when possible),
   merge it over the local cache + the live world, then push any local
   edits the server has not seen yet. Best-effort like the player
   counter: outside Telegram there is no signed identity, so the game
   simply plays on the local cache + MQTT relay, exactly as fun5 did. */
async function mpWorldSync() {
  if (S.worldKind !== 'meadow' || mpSyncBusy) return;
  const now = performance.now();
  if (now - mpSyncAt < 4000) return;
  mpSyncBusy = true; mpSyncAt = now;
  try {
    const out = await worldApi('sync', { since: mpWorldVer });
    if (out && Array.isArray(out.edits)) {
      let applied = 0;
      for (const [x, y, z, id, ts] of out.edits) {
        const k = x + ',' + y + ',' + z;
        if (L.editBeats(mpServerTs[k] === undefined ? undefined : [0, mpServerTs[k]], [id, ts])) mpServerTs[k] = ts;
        if (L.editBeats(mpSharedEdits[k], [id, ts])) { mpApplyEdit(x, y, z, id, ts); applied++; }
      }
      if (Number.isSafeInteger(out.ver)) {
        mpWorldVer = out.ver;
        try { localStorage.setItem('blockcraft_mp_ver', String(mpWorldVer)); } catch (e) {}
      }
      if (applied) toast('🌍 Shared world synced: ' + applied + ' edits');
    }
    await mpFlushUploads();
  } finally { mpSyncBusy = false; }
}
async function mpFlushUploads() {
  const pending = [];
  for (const k in mpSharedEdits) {
    const e = mpSharedEdits[k];
    if (Array.isArray(e) && (mpServerTs[k] === undefined || e[1] > mpServerTs[k])) {
      const p = k.split(',').map(Number);
      if (p.length === 3) pending.push([p[0], p[1], p[2], e[0], e[1]]);
    }
  }
  for (let i = 0; i < pending.length; i += 32) {
    const batch = pending.slice(i, i + 32);
    const out = await worldApi('edit', { edits: batch });
    if (!out) return; // offline / not in Telegram: keep the local cache, retry next sync
    for (const [x, y, z, id, ts] of batch) mpServerTs[x + ',' + y + ',' + z] = ts;
    if (Number.isSafeInteger(out.ver)) {
      mpWorldVer = Math.max(mpWorldVer, out.ver);
      try { localStorage.setItem('blockcraft_mp_ver', String(mpWorldVer)); } catch (e) {}
    }
  }
}
setInterval(() => { if (S.worldKind === 'meadow' && !S.mpOff) mpWorldSync(); }, 20000);

/* ---- fun7: chest / sign metadata store --------------------------------
   Shared world (meadow): the server side-store in api/world.js is the
   durable copy (metaset/metasync, ts last-write-wins), the local
   localStorage cache mirrors it for instant display, and an MQTT
   'meta' relay makes changes appear immediately on other clients.
   Other worlds: the meta lives on the world record itself
   (S.worlds[kind].meta) and is saved with the normal save. */
const fun7MetaMap = new Map();       // "x,y,z" -> {meta, ts}
const fun7SignSprites = new Map();   // "x,y,z" -> THREE.Sprite
let fun7MetaVer = 0;
const fun7MetaPending = new Map();
let fun7MetaPushTimer = null;
const fun7Key = (x, y, z) => x + ',' + y + ',' + z;
function fun7MetaGet(x, y, z) { const e = fun7MetaMap.get(fun7Key(x, y, z)); return e ? e.meta : null; }
function fun7MetaSaveLocal() {
  if (S.worldKind !== 'meadow') return;
  try {
    const entries = [];
    for (const [k, v] of fun7MetaMap) { const q = k.split(',').map(Number); entries.push({ x: q[0], y: q[1], z: q[2], m: v.meta, ts: v.ts }); }
    localStorage.setItem('blockcraft_mp_meta_v1', JSON.stringify({ ver: fun7MetaVer, entries }));
  } catch (e) {}
}
function fun7SignSpriteRemove(x, y, z) {
  const k = fun7Key(x, y, z), sp = fun7SignSprites.get(k);
  if (!sp) return;
  scene.remove(sp);
  if (sp.material.map) sp.material.map.dispose();
  sp.material.dispose();
  fun7SignSprites.delete(k);
}
function fun7SignSpriteRefresh(x, y, z) {
  fun7SignSpriteRemove(x, y, z);
  const meta = fun7MetaGet(x, y, z);
  if (!meta || meta.t !== 'sign' || !meta.text) return;
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(38,24,12,0.92)';
  g.beginPath(); g.roundRect(4, 14, 504, 100, 14); g.fill();
  g.strokeStyle = '#d8b28a'; g.lineWidth = 5; g.beginPath(); g.roundRect(4, 14, 504, 100, 14); g.stroke();
  g.fillStyle = '#fff7e6'; g.font = '800 46px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(meta.text, 256, 66, 470);
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true }));
  sp.scale.set(0.98, 0.245, 1);
  sp.position.set(x + 0.5, y + 0.76, z + 0.5);
  scene.add(sp);
  fun7SignSprites.set(fun7Key(x, y, z), sp);
}
function fun7ApplyMeta(x, y, z, meta, ts) {
  if (![x, y, z].every(Number.isInteger) || !L.inBounds(x, y, z)) return false;
  const stamp = Number.isFinite(ts) && ts > 0 ? ts : Date.now();
  const cur = fun7MetaMap.get(fun7Key(x, y, z));
  if (cur && !L.metaBeats(cur.ts, stamp)) return false;
  const clean = meta ? L.cleanMeta(meta) : null;
  if (meta && !clean) return false;
  if (clean) fun7MetaMap.set(fun7Key(x, y, z), { meta: clean, ts: stamp });
  else fun7MetaMap.delete(fun7Key(x, y, z));
  if (clean && clean.t === 'sign') fun7SignSpriteRefresh(x, y, z); else fun7SignSpriteRemove(x, y, z);
  return true;
}
function fun7MetaForget(x, y, z) {
  const k = fun7Key(x, y, z);
  if (!fun7MetaMap.has(k)) return;
  fun7MetaMap.delete(k);
  fun7SignSpriteRemove(x, y, z);
  if (S.worldKind === 'meadow') fun7MetaSaveLocal();
  else { const w = S.worlds[S.worldKind]; if (w && w.meta) { delete w.meta[k]; save(); } }
}
function fun7QueueMetaPush(entry) {
  fun7MetaPending.set(fun7Key(entry.x, entry.y, entry.z), entry);
  clearTimeout(fun7MetaPushTimer);
  fun7MetaPushTimer = setTimeout(async () => {
    const entries = [...fun7MetaPending.values()]; fun7MetaPending.clear();
    if (!entries.length) return;
    const out = await worldApi('metaset', { entries });
    if (out && Number.isSafeInteger(out.ver)) { fun7MetaVer = Math.max(fun7MetaVer, out.ver); fun7MetaSaveLocal(); }
  }, 350);
}
function fun7MetaSet(x, y, z, meta) {
  const ts = Date.now();
  if (!fun7ApplyMeta(x, y, z, meta, ts)) return false;
  if (S.worldKind === 'meadow') {
    fun7MetaSaveLocal();
    fun7QueueMetaPush({ x, y, z, m: meta, ts });
    mpPublish('meta', { from: mpMyId, entries: [{ x, y, z, m: meta, ts }] });
  } else {
    const w = S.worlds[S.worldKind];
    if (w) {
      w.meta = w.meta || {};
      const clean = meta ? L.cleanMeta(meta) : null;
      if (clean) w.meta[fun7Key(x, y, z)] = { meta: clean, ts }; else delete w.meta[fun7Key(x, y, z)];
      save();
    }
  }
  return true;
}
async function fun7MetaSync() {
  if (S.worldKind !== 'meadow') return;
  const out = await worldApi('metasync', { since: fun7MetaVer });
  if (!out || !Array.isArray(out.entries)) return;
  if (out.full) {
    for (const k of [...fun7MetaMap.keys()]) { const q = k.split(',').map(Number); fun7SignSpriteRemove(q[0], q[1], q[2]); }
    fun7MetaMap.clear();
  }
  for (const e of out.entries) fun7ApplyMeta(e.x, e.y, e.z, e.m === undefined ? null : e.m, e.ts);
  if (Number.isSafeInteger(out.ver)) { fun7MetaVer = out.ver; fun7MetaSaveLocal(); }
}
function fun7MetaLoadForWorld() {
  for (const k of [...fun7SignSprites.keys()]) { const q = k.split(',').map(Number); fun7SignSpriteRemove(q[0], q[1], q[2]); }
  fun7MetaMap.clear();
  if (S.worldKind === 'meadow') {
    try {
      const cache = JSON.parse(localStorage.getItem('blockcraft_mp_meta_v1') || 'null');
      if (cache && Array.isArray(cache.entries)) {
        fun7MetaVer = Number(cache.ver) || 0;
        for (const e of cache.entries) if (e && e.m) fun7ApplyMeta(e.x, e.y, e.z, e.m, e.ts);
      }
    } catch (e) {}
    fun7MetaSync();
  } else {
    const w = S.worlds[S.worldKind];
    const meta = (w && w.meta) || {};
    for (const k in meta) {
      const q = k.split(',').map(Number), e = meta[k];
      if (q.length === 3 && e && e.meta) fun7ApplyMeta(q[0], q[1], q[2], e.meta, e.ts);
    }
  }
}
setInterval(() => { if (S.worldKind === 'meadow' && !S.mpOff && !document.hidden) fun7MetaSync(); }, 20000);

/* ---- fun7: sheets (storage chest / sign / trader) --------------------- */
let fun7ChestCell = null, fun7UseAction = null, flyHintTimer = null;
function fun7OpenSheet(title) { $('fun7-title').textContent = title; openSheet('sheet-fun7'); }
function fun7Card(iconHtml, title, sub, btnText, onClick, disabled) {
  const card = document.createElement('div'); card.className = 'card';
  card.innerHTML = iconHtml + '<div class="tx"><b></b><p></p></div>';
  card.querySelector('b').textContent = title;
  card.querySelector('p').textContent = sub || '';
  if (btnText) {
    const b = document.createElement('button'); b.className = 'buy'; b.textContent = btnText;
    b.disabled = !!disabled; b.onclick = onClick; card.appendChild(b);
  }
  return card;
}
/* fun7r: chest meta writes go through ONE merge-preserving helper —
   contents, owner and the robbery stamp always travel together, so
   a store/take can never silently wipe the ownership. */
let fun7RobSession = null; // {key, taken} — the running robbery on the currently open chest
function fun7ChestWrite(x, y, z, inv, extra) {
  const cur = fun7MetaGet(x, y, z);
  const m = { t: 'chest', inv: L.cleanChestInv(inv) };
  const own = (extra && extra.own) || (cur && cur.own);
  if (own) m.own = own;
  const robAt = extra && extra.robAt !== undefined ? extra.robAt : (cur && cur.robAt);
  if (robAt) { m.robAt = robAt; const rb = (extra && extra.robBy) || (cur && cur.robBy); if (rb) m.robBy = rb; }
  fun7MetaSet(x, y, z, m);
}
function fun7ChestCdText(ms) {
  const mins = Math.ceil(ms / 60000);
  return mins >= 60 ? Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm' : mins + 'm';
}
function renderFun7Chest() {
  if (!fun7ChestCell) return;
  const [x, y, z] = fun7ChestCell;
  if (getB(x, y, z) !== 148) { closeSheets(); return; }
  const meta = fun7MetaGet(x, y, z);
  const chest = L.cleanChestInv(meta && meta.t === 'chest' ? meta.inv : {});
  const access = L.chestAccess(meta, mpMyId, levelNow(), Date.now());
  const key = x + ',' + y + ',' + z;
  if (!fun7RobSession || fun7RobSession.key !== key) fun7RobSession = { key, taken: 0 };
  const body = $('fun7-body'); const keepTop = scrollKeep(body); body.innerHTML = '';
  const note = document.createElement('p');
  note.style.cssText = 'opacity:.85;font-size:13px;margin-bottom:10px';
  if (access.owner) {
    note.textContent = '🔐 Your chest. Only you can mine it up. Other players may open it and take a level-sized share (their level × ' + L.CHEST_ROB_PER_LEVEL + ' items) — their first take then locks it for ' + (L.CHEST_ROB_COOLDOWN_MS / 3600000) + ' hours. Tap a stack to move the whole stack.';
  } else if (access.canRob) {
    note.textContent = '🧰 Another player\'s chest. You may take up to ' + access.robLimit + ' items (your level ' + levelNow() + ' × ' + L.CHEST_ROB_PER_LEVEL + ')' +
      (fun7RobSession.taken ? ' — taken so far: ' + fun7RobSession.taken + ' / ' + access.robLimit + '.' : '.') +
      ' Your first take locks this chest for ' + (L.CHEST_ROB_COOLDOWN_MS / 3600000) + ' hours.';
  } else {
    note.textContent = '🔒 Recently robbed — this chest is locked for ' + fun7ChestCdText(access.cooldownLeft) + '. You can look inside and store, but not take.';
  }
  body.appendChild(note);
  const h1 = document.createElement('h3'); h1.textContent = '🧰 In the chest'; body.appendChild(h1);
  const chestIds = Object.keys(chest).map(Number).sort((a, b) => a - b);
  if (!chestIds.length) { const e = document.createElement('p'); e.textContent = 'Empty.'; body.appendChild(e); }
  for (const id of chestIds) {
    const takeLabel = access.owner ? 'Take' : (access.canRob ? 'Take' : 'Locked');
    body.appendChild(fun7Card(invIcon(id), L.itemName(id) + ' ×' + chest[id], 'Stored here', takeLabel, () => {
      /* re-read the meta at click time: the rules run on the freshest
         shared state, never on the render-time snapshot. */
      const fresh = fun7MetaGet(x, y, z);
      const acc2 = L.chestAccess(fresh, mpMyId, levelNow(), Date.now());
      const ch = L.cleanChestInv(fresh && fresh.t === 'chest' ? fresh.inv : {});
      if (acc2.owner) {
        const moved = L.chestTransfer(S.inv, ch, id, ch[id] || 0, 'out');
        if (moved) { fun7ChestWrite(x, y, z, ch); sfx.pickup(); refreshAll(); save(); renderFun7Chest(); }
        return;
      }
      if (!acc2.canRob) { toast('🔒 This chest is locked for ' + fun7ChestCdText(acc2.cooldownLeft)); renderFun7Chest(); return; }
      const n = L.chestRobTake(acc2, fun7RobSession.taken, ch[id] || 0);
      if (n <= 0) { toast('🧰 That is your whole share — ' + acc2.robLimit + ' items at your level'); renderFun7Chest(); return; }
      const firstTake = fun7RobSession.taken === 0;
      const moved = L.chestTransfer(S.inv, ch, id, n, 'out');
      if (moved) {
        fun7RobSession.taken += moved;
        fun7ChestWrite(x, y, z, ch, firstTake ? { robAt: Date.now(), robBy: mpMyId } : undefined);
        sfx.pickup(); refreshAll(); save(); renderFun7Chest();
      }
    }, !access.owner && !access.canRob));
  }
  const h2 = document.createElement('h3'); h2.textContent = '🎒 Your bag'; h2.style.marginTop = '14px'; body.appendChild(h2);
  const bagIds = Object.keys(S.inv).map(Number).filter(id => S.inv[id] > 0).sort((a, b) => a - b);
  if (!bagIds.length) { const e = document.createElement('p'); e.textContent = 'Your bag is empty.'; body.appendChild(e); }
  for (const id of bagIds) {
    body.appendChild(fun7Card(invIcon(id), L.itemName(id) + ' ×' + S.inv[id], 'In your bag', 'Store', () => {
      const fresh = fun7MetaGet(x, y, z);
      const ch = L.cleanChestInv(fresh && fresh.t === 'chest' ? fresh.inv : {});
      const moved = L.chestTransfer(S.inv, ch, id, S.inv[id] || 0, 'in');
      if (moved) { fun7ChestWrite(x, y, z, ch); sfx.place(matOf(id)); refreshAll(); save(); renderFun7Chest(); }
    }));
  }
  /* fun7r: the own-chest HUD marker toggle lives here, where the
     chests are — it points at YOUR nearest chest only, never at
     another player's. Default ON (S.chestMark !== false). */
  const markOn = S.chestMark !== false;
  body.appendChild(fun7Card('<div class="ic">📍</div>', 'My-chest marker: ' + (markOn ? 'ON' : 'OFF'),
    'A HUD arrow + distance to your nearest own chest (other players\' chests are never shown)',
    markOn ? 'Turn OFF' : 'Turn ON',
    () => { S.chestMark = !markOn; save(); renderFun7Chest(); }));
  scrollRestore(body, keepTop);
}
function fun7OpenChest(x, y, z) {
  fun7ChestCell = [x, y, z];
  /* fun7r: a legacy chest with no owner is claimed by the first
     player who opens it (contents and robbery stamp preserved). */
  const meta = fun7MetaGet(x, y, z);
  if (L.chestAccess(meta, mpMyId, levelNow(), Date.now()).unclaimed)
    fun7ChestWrite(x, y, z, meta && meta.t === 'chest' ? meta.inv : {}, { own: mpMyId });
  fun7RobSession = { key: x + ',' + y + ',' + z, taken: 0 };
  renderFun7Chest(); fun7OpenSheet('🧰 Storage Chest');
}
function fun7OpenSign(x, y, z) {
  const meta = fun7MetaGet(x, y, z);
  const body = $('fun7-body'); body.innerHTML = '';
  const cur = document.createElement('div'); cur.className = 'card';
  cur.innerHTML = invIcon(151) + '<div class="tx"><b>Sign text</b><p></p></div>';
  cur.querySelector('p').textContent = meta && meta.t === 'sign' && meta.text ? '“' + meta.text + '”' : 'Blank for now.';
  body.appendChild(cur);
  const input = document.createElement('input');
  input.type = 'text'; input.maxLength = 24; input.value = meta && meta.t === 'sign' ? meta.text : '';
  input.placeholder = 'Up to 24 characters';
  input.style.cssText = 'width:100%;padding:12px;border-radius:12px;font-size:16px;user-select:text;-webkit-user-select:text;margin-bottom:10px';
  body.appendChild(input);
  const saveBtn = document.createElement('button'); saveBtn.className = 'buy'; saveBtn.textContent = 'Save sign';
  saveBtn.onclick = () => {
    const text = L.cleanSignText(input.value);
    fun7MetaSet(x, y, z, text ? { t: 'sign', text } : null);
    toast(text ? '🪧 Sign updated' : '🪧 Sign cleared'); closeSheets();
  };
  body.appendChild(saveBtn);
  fun7OpenSheet('🪧 Sign');
}
function fun7SideText(side) {
  if (!side) return '';
  if (side.coins) return side.coins + ' 🪙';
  return Object.keys(side.items || {}).map(id => L.itemName(+id) + ' ×' + side.items[id]).join(' + ');
}
function fun7CanAfford(o) {
  if (o.give.coins && (S.coins || 0) < o.give.coins) return false;
  if (o.give.items) for (const id in o.give.items) if ((S.inv[id] || 0) < o.give.items[id]) return false;
  return true;
}
function renderFun7Trader(role) {
  const def = L.traderDef(role); if (!def) return;
  const t = L.ensureTrader(S, role), lvl = L.traderLevel(t.trades || 0);
  const body = $('fun7-body'); const keepTop = scrollKeep(body); body.innerHTML = '';
  const head = document.createElement('div'); head.className = 'card';
  head.innerHTML = '<div class="ic">🤝</div><div class="tx"><b></b><p></p></div>';
  head.querySelector('b').textContent = def.name + ' · ' + def.title + ' · NPC';
  head.querySelector('p').textContent = 'Trader level ' + lvl + ' · ' + (t.trades || 0) + ' trades with you · stock refills each game day. In-game coins only — nothing here has real-world value.';
  body.appendChild(head);
  for (const o of L.traderOffers(S, role)) {
    const firstGet = o.get.items ? +Object.keys(o.get.items)[0] : null;
    body.appendChild(fun7Card(firstGet ? invIcon(firstGet) : '<div class="ic">🪙</div>',
      fun7SideText(o.give) + '  →  ' + fun7SideText(o.get),
      'Level ' + o.lvl + ' offer · ' + o.left + ' left today',
      o.left <= 0 ? 'Sold out' : 'Trade',
      () => {
        if (L.doTrade(S, role, o.idx)) { sfx.buy(); toast('🤝 Trade done!'); refreshAll(); saveNow(); renderFun7Trader(role); }
        else toast('Not enough to trade, or sold out');
      },
      o.left <= 0 || !fun7CanAfford(o)));
  }
  const locked = def.offers.filter(o => o.lvl > lvl).length;
  if (locked) {
    const p = document.createElement('p');
    p.style.cssText = 'opacity:.8;font-size:13px;margin-top:8px';
    p.textContent = '🔒 ' + locked + ' better offer' + (locked > 1 ? 's' : '') + ' unlock at trader level ' + (lvl + 1) + ' (' + (lvl === 1 ? 4 : 10) + ' trades).';
    body.appendChild(p);
  }
  scrollRestore(body, keepTop);
  fun7OpenSheet('🤝 ' + def.title + ' — ' + def.name);
}

/* ---- fun7: USE button, item drop, fly hint ---------------------------- */
function nearestTrader() {
  let best = null, bd = 3.4;
  for (const n of npcs) {
    if (!n.trader || !n.g.visible) continue;
    const d = Math.hypot(n.g.position.x - player.pos.x, n.g.position.y - player.pos.y, n.g.position.z - player.pos.z);
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}
function fun7TargetAction() {
  const hit = targetBlock();
  if (!hit) return null;
  const id = hit.id, di = L.doorInfo(id), gi = L.gateInfo(id);
  if (di) return { kind: 'door', hit, label: di.open ? '🚪 CLOSE' : '🚪 OPEN' };
  if (gi) return { kind: 'gate', hit, label: gi.open ? '🚧 CLOSE' : '🚧 OPEN' };
  if (id === 148) return { kind: 'chest', hit, label: '🧰 OPEN' };
  if (id === 149 || id === 150) return { kind: 'bed', hit, label: '🛏️ SET SPAWN' };
  if (id === 151) return { kind: 'sign', hit, label: '🪧 SIGN' };
  if (id === 152) return { kind: 'crafttable', hit, label: '🔨 CRAFT' };
  if (id === 153) return { kind: 'furnace', hit, label: '🔥 SMELT' };
  return null;
}
/* fun7j: bucket fill targeting — water is liquid, so the solid-block
   raycast never lands on it. A short cell sampling along the look ray
   (plus the player's own cells, for standing in a lake) answers "is
   there water within reach" without touching the mining raycast. */
function waterInReach() {
  const e = eyePos(), d = lookDir();
  for (let t = 0.4; t <= L.REACH; t += 0.25) {
    if (getB(Math.floor(e.x + d.x * t), Math.floor(e.y + d.y * t), Math.floor(e.z + d.z * t)) === 17) return true;
  }
  const p = player.pos;
  return getB(Math.floor(p.x), Math.floor(p.y + 0.3), Math.floor(p.z)) === 17 ||
         getB(Math.floor(p.x), Math.floor(p.y + 1.1), Math.floor(p.z)) === 17;
}
function updateFun7Use() {
  const btn = $('btn-use'); if (!btn) return;
  if (room || document.querySelector('.sheet.open') || $('loading').style.display !== 'none') {
    btn.style.display = 'none'; fun7UseAction = null; return;
  }
  const tr = nearestTrader();
  /* fun7j: an empty Bucket in hand near water outranks block actions —
     filling it is the bucket's one job. */
  const act = tr ? { kind: 'trader', role: tr.trader, label: '🤝 TRADE' }
    : (HOTBAR[selSlot] === 157 && (S.inv[157] || 0) > 0 && waterInReach()) ? { kind: 'fillbucket', label: '🪣 FILL' }
    : fun7TargetAction();
  fun7UseAction = act;
  if (!act) { btn.style.display = 'none'; return; }
  btn.style.display = 'flex';
  const small = btn.querySelector('small');
  if (small && small.textContent !== act.label) small.textContent = act.label;
}
setInterval(updateFun7Use, 250);
function fun7Use() {
  const a = fun7UseAction; if (!a) return;
  if (a.kind === 'trader') { renderFun7Trader(a.role); return; }
  if (a.kind === 'fillbucket') {
    if ((S.inv[157] || 0) < 1 || !waterInReach()) return;
    S.inv[157] -= 1; addInv(158, 1, true);
    sfx.splash ? sfx.splash() : sfx.pop(); triggerSwing(true);
    toast('🪣 Filled the bucket — PLACE pours the water out');
    refreshAll(); save();
    return;
  }
  const hit = targetBlock();
  if (!hit) return;
  const { x, y, z } = hit, id = hit.id;
  const di = L.doorInfo(id);
  if (di) {
    const by = di.part === 'top' ? y - 1 : y;
    const bId = getB(x, by, z), tId = getB(x, by + 1, z);
    if (L.doorInfo(bId) && L.doorInfo(tId)) {
      setB(x, by, z, L.doorToggleId(bId));
      setB(x, by + 1, z, L.doorToggleId(tId));
      sfx.pop(); triggerSwing(true);
    }
    return;
  }
  const gi = L.gateInfo(id);
  if (gi) { setB(x, y, z, L.gateToggleId(id)); sfx.pop(); triggerSwing(true); return; }
  if (id === 148) { fun7OpenChest(x, y, z); return; }
  if (id === 149 || id === 150) {
    S.fun7Bed = { x: x + 0.5, y: y + 1, z: z + 0.5, world: S.worldKind };
    save(); showBed();
    banner('🛏️ Respawn point set');
    toast('You will wake up at this bed');
    sfx.pop();
    return;
  }
  if (id === 151) { fun7OpenSign(x, y, z); return; }
  if (id === 152) { renderCraft(); openSheet('sheet-craft'); return; }
  if (id === 153) { renderFun7Furnace(); return; }
}
/* fun7j: the Furnace sheet (USE on block 153) — the game's sheet
   pattern, like the chest and trader sheets. Top: the shared fuel
   tank and the fuels in your bag. Below: every smelt as input ->
   output. Smelting itself is L.doSmelt (pure, unit-tested); this
   renderer only reads state and wires the buttons. */
function renderFun7Furnace() {
  const body = $('fun7-body'); const keepTop = scrollKeep(body); body.innerHTML = '';
  const f = L.ensureFurnace(S);
  const note = document.createElement('p');
  note.style.cssText = 'opacity:.85;font-size:13px;margin-bottom:10px';
  note.textContent = 'Smelt ore, sand and food. Fuel in the furnace: ' + f.fuel + ' smelt' + (f.fuel === 1 ? '' : 's') + ' ready.';
  body.appendChild(note);
  const h1 = document.createElement('h3'); h1.textContent = '⛽ Add fuel'; body.appendChild(h1);
  let anyFuel = false;
  for (const fid of Object.keys(L.FUELS).map(Number)) {
    const have = S.inv[fid] || 0;
    if (!have) continue;
    anyFuel = true;
    body.appendChild(fun7Card(invIcon(fid), L.itemName(fid) + ' ×' + have,
      'One burns for ' + L.FUELS[fid] + ' smelt' + (L.FUELS[fid] === 1 ? '' : 's'),
      'Add', () => {
        if (L.addFuel(S, fid)) { sfx.pop(); refreshAll(); save(); renderFun7Furnace(); }
      }));
  }
  if (!anyFuel) {
    const e = document.createElement('p'); e.textContent = 'No fuel in your bag — Charcoal, Coal Ore and Logs all burn.';
    body.appendChild(e);
  }
  const h2 = document.createElement('h3'); h2.textContent = '🔥 Smelt'; h2.style.marginTop = '14px'; body.appendChild(h2);
  for (const sm of L.SMELTS) {
    const haveIn = S.inv[sm.in] || 0;
    const icon = SMELT_ART[sm.out] != null ? beginnerArt(SMELT_ART[sm.out]) : invIcon(sm.out);
    body.appendChild(fun7Card(icon,
      L.itemName(sm.in) + ' → ' + L.itemName(sm.out) + ' ×' + sm.n,
      'You have ' + haveIn + ' · fuel ready: ' + f.fuel,
      'Smelt',
      () => {
        if (L.doSmelt(S, sm)) {
          S.stats.smelted = (S.stats.smelted || 0) + 1;
          sfx.buy(); addXp(2);
          toast('🔥 +' + sm.n + ' ' + L.itemName(sm.out));
          refreshAll(); save(); checkQuests(); renderFun7Furnace();
        }
      },
      !L.canSmelt(S, sm)));
  }
  scrollRestore(body, keepTop);
  fun7OpenSheet('🔥 Furnace');
}
function fun7SpawnDrop(id) {
  const f = lookDir();
  const x = player.pos.x + f.x * 1.2, y = player.pos.y + 0.6, z = player.pos.z + f.z * 1.2;
  /* fun7c-C: rest on MY client (I am the dropper); the MQTT copy tells
     peers it is a player drop — on their client it carries no rest, so
     they can pick it up immediately. */
  spawnPickup(x, y, z, id, 1, { rest: true });
  if (S.worldKind === 'meadow' && !S.mpOff)
    mpPublish('drop', { from: mpMyId, id, n: 1, rest: 1, x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2) });
}
let lastDropAt = 0;
function dropSelected() {
  const now = performance.now();
  if (now - lastDropAt < 250 || room) return;
  const id = HOTBAR[selSlot];
  if (!L.dropOne(S, id)) { toast('Nothing selected to drop'); return; }
  lastDropAt = now;
  fun7SpawnDrop(id);
  sfx.pop(); refreshAll(); save();
}
function dropFromInventory(id) {
  if (room || !L.dropOne(S, id)) return false;
  fun7SpawnDrop(id);
  sfx.pop(); refreshAll(); save();
  return true;
}
function showFlyHint() {
  const pill = $('flypill'); if (!pill) return;
  pill.classList.add('show');
  clearTimeout(flyHintTimer);
  flyHintTimer = setTimeout(() => pill.classList.remove('show'), 3000);
}
function mpPill() {
  const pill = $('mp-pill');
  const n = Object.keys(mpPeers).length;
  if (S.worldKind !== 'meadow') { pill.querySelector('span').textContent = room?'Plot '+room.slot:S.worldKind==='sky'?'Solo (Sky)':regions[(Number(S.worldKind.slice(5))-1)%4]; pill.classList.remove('on'); return; }
  if (S.mpOff) { pill.querySelector('span').textContent = 'Solo · profile'; pill.classList.remove('on'); return; }
  pill.querySelector('span').textContent = mpConnected ? 'Online: ' + (n + 1) + (n ? ' players' : ' (you)') : 'Connecting…';
  pill.classList.toggle('on', mpConnected);
}
const STAFF_TAG_COLORS = { gm: '#ffd23e', gs: '#7be3ff' }; // fun7o: glowing gold / sage sky
function nameTag(name,gold=false,role=null) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 56;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,.55)';
  g.beginPath(); g.roundRect(28, 6, 200, 42, 12); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 26px system-ui'; g.textAlign = 'center';
  if (role && STAFF_TAG_COLORS[role]) {
    // fun7o: staff plate — [GM]/[GS] badge, glowing role colour and a
    // dark outline so it stays readable in daylight and in caves alike.
    const col = STAFF_TAG_COLORS[role];
    const text = L.roleName(String(name), role).slice(0, 30);
    g.shadowColor = col; g.shadowBlur = 13;
    g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.9)';
    g.strokeText(text, 128, 37, 200);
    g.fillStyle = col; g.fillText(text, 128, 37, 200);
    g.shadowBlur = 0;
  } else {
    g.fillStyle=gold?'#ffd36b':'white';g.fillText(String(name).slice(0, 26),128,37,194);
  }
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true }));
  sp.scale.set(1.35, 0.3, 1); sp.position.y = 2.2;
  return sp;
}
/* fun7o: the staff aura — a glowing ground ring + a soft pulsing
   shell around a staff avatar. Built ONCE per attach from shared
   geometries (only the two materials are per-aura); the per-frame
   update below mutates opacity/scale numbers only and never
   allocates, and the aura rides inside the avatar group, so it
   follows the character with zero per-frame positioning work. No
   dynamic light is added — the glow is emissive-looking material,
   which keeps the phone frame budget intact. */
const staffAuras = new Set();
const AURA_STYLE = {
  gm: { color: 0xffc93e, ring: 0.62, shell: 0.13 },
  gs: { color: 0x7be3ff, ring: 0.55, shell: 0.11 },
};
let auraGeoCache = null;
function auraGeos() {
  if (!auraGeoCache) auraGeoCache = {
    ring: new THREE.RingGeometry(0.55, 0.88, 40),
    shell: new THREE.CylinderGeometry(0.47, 0.60, 1.78, 20, 1, true),
  };
  return auraGeoCache;
}
function makeAura(role) {
  const st = AURA_STYLE[role]; if (!st) return null;
  const geos = auraGeos();
  const g = new THREE.Group(); g.name = 'staff-aura';
  const ring = new THREE.Mesh(geos.ring, new THREE.MeshBasicMaterial({ color: st.color, transparent: true, opacity: st.ring, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.07;
  const shell = new THREE.Mesh(geos.shell, new THREE.MeshBasicMaterial({ color: st.color, transparent: true, opacity: st.shell, side: THREE.DoubleSide, depthWrite: false }));
  shell.position.y = 0.92;
  g.add(ring); g.add(shell);
  g.userData.aura = { ring, shell, baseRing: st.ring, baseShell: st.shell, phase: Math.random() * Math.PI * 2 };
  staffAuras.add(g);
  return g;
}
function dropAura(g) { if (g) staffAuras.delete(g); }
function updateAuras(t) {
  for (const g of staffAuras) {
    const a = g.userData.aura; if (!a) continue;
    const s = 0.5 + 0.5 * Math.sin(t * 2.2 + a.phase);
    a.ring.material.opacity = a.baseRing * (0.78 + 0.30 * s);
    a.ring.scale.setScalar(1 + 0.07 * s);
    a.shell.material.opacity = a.baseShell * (0.75 + 0.45 * s);
  }
}
function disposeTag(sp) {
  if (!sp) return;
  if (sp.material) { if (sp.material.map) sp.material.map.dispose(); sp.material.dispose(); }
}
/* fun7o: (re)apply a peer's staff visuals — badged glowing name
   plate + aura — from the SERVER roster only. Called when the peer
   is created/rebuilt and whenever a fresh roster lands; a no-op
   while the peer's role is unchanged. */
function applyPeerStaff(p) {
  if (!p || !p.g) return;
  const role = staffPeers[p.mid] || null;
  if (p.role === role) {
    if (role && !p.aura) { p.aura = makeAura(role); if (p.aura) p.g.add(p.aura); }
    return;
  }
  p.role = role;
  if (p.tag) { p.g.remove(p.tag); disposeTag(p.tag); }
  p.tag = nameTag(p.name + ' · Lv ' + (p.level || 1), role ? false : p.vip, role);
  p.g.add(p.tag);
  if (p.aura) { p.g.remove(p.aura); dropAura(p.aura); p.aura = null; }
  if (role) { p.aura = makeAura(role); if (p.aura) p.g.add(p.aura); }
}
/* fun7o: the hero's own staff visuals for third-person view (the
   hero group is hidden in first person, so they only ever show in
   TP). Keyed re-apply: cheap no-op unless the role changed.
   fun7q: NO name plate on the hero himself — Mark (2026-12-30
   23:03): "Ne írja folyamatosan a nevem, vagyis én ne lássam,
   csak mások lássák." Peers still render his badged plate on
   THEIR screens (applyPeerStaff); only the aura stays on the
   hero, which he explicitly asked to see on himself. */
function applyHeroStaff() {
  if (typeof hero === 'undefined' || !hero) return;
  const role = staffRole;
  const key = role || '';
  if (hero.userData.staffKey === key) return;
  hero.userData.staffKey = key;
  const prev = hero.getObjectByName('staff-visuals');
  if (prev) { const a = prev.getObjectByName('staff-aura'); if (a) dropAura(a); hero.remove(prev); }
  if (!role) return;
  const wrap = new THREE.Group(); wrap.name = 'staff-visuals';
  const aura = makeAura(role); if (aura) wrap.add(aura);
  hero.add(wrap);
}
function mpPeerMesh(id, name, skin, tool, appearance='default',level=1,vip=false,held=0,wpn='') {
  level=tagLevel(level);vip=vip===true;
  name=L.cleanName(name)||'Explorer';appearance=L.cleanAppearance(appearance);
  let p = mpPeers[id];
  if (!p) {
    const g = makeCharacter(Object.hasOwn(SKINS,skin) ? skin : 'default', tool, appearance);
    const tag = nameTag(name+' · Lv '+level,vip);
    g.add(tag); scene.add(g);
    p = mpPeers[id] = { g, tag, tx: 56, ty: 16, tz: 56, tyaw: 0, last: performance.now(),
                        name: name || 'Miner', skin, tool, appearance, walk: 0, editTimes: [],
                        mid: id, role: null, aura: null,
                        held: held || 0, wpn: wpn || '', heldKey: null, heldGroup: null, wpnGrip: null, pickGrip: null };
    toast('👋 ' + p.name + ' joined the world!');
    sfx.pop();
  } else if ((skin && p.skin !== skin) || (tool && p.tool !== tool) || p.appearance!==appearance || p.name!==name || p.level!==level || p.vip!==vip) {
    const pos = p.g.position.clone();
    scene.remove(p.g);
    p.g = makeCharacter(Object.hasOwn(SKINS,skin) ? skin : 'default', tool || p.tool, appearance);
    p.name=name;p.tag=nameTag(name+' · Lv '+level,vip);p.g.add(p.tag);p.g.position.copy(pos);scene.add(p.g);
    p.skin = skin; p.tool = tool || p.tool;p.appearance=appearance;
    p.heldKey = null; p.heldGroup = null; p.wpnGrip = null; p.pickGrip = null; // fresh mesh: held layer rebuilds
    if (p.aura) { dropAura(p.aura); p.aura = null; } // fun7o: aura lived on the old mesh
    p.role = null; // fun7o: force applyPeerStaff to re-badge the fresh tag below
  }
  // fun7k: held item / weapon are NOT a rebuild trigger — syncPeerHeld
  // swaps only the hand attachments when they change.
  p.held = held || 0; p.wpn = wpn || '';
  p.level=level;p.vip=vip;
  applyPeerStaff(p); // fun7o: badge/aura from the server roster (no-op when unchanged)
  return p;
}
/* fun7k: a peer's hand shows what the peer actually holds — the gear
   weapon (sword/bow/axe/shovel model in the fist, loadout-style) or,
   in PLACE mode, the selected item's own form with its category
   in-fist rotation; otherwise the pickaxe tier from presence.tool.
   Attachments swap only when the (wpn|held|tool) key changes. */
function syncPeerHeld(p) {
  const key = (p.wpn || '') + '|' + (p.held || 0) + '|' + (p.tool || 'hand');
  if (key === p.heldKey) return;
  p.heldKey = key;
  const u = p.g.userData;
  if (p.heldGroup) { if (p.heldGroup.parent) p.heldGroup.parent.remove(p.heldGroup); p.heldGroup = null; }
  if (p.wpnGrip) {
    if (p.wpnGrip.parent) p.wpnGrip.parent.remove(p.wpnGrip);
    p.wpnGrip = null;
    u.grip = p.pickGrip || null;
    if (u.grip && !u.grip.parent) u.armR.add(u.grip);
    p.pickGrip = null;
  }
  if (u.grip) u.grip.visible = true;
  if (p.wpn) {
    p.pickGrip = u.grip || null;
    if (u.grip && u.grip.parent) u.grip.parent.remove(u.grip);
    const grip = new THREE.Group();
    grip.position.set(0, L.GRIP_Y, 0.02);
    let model = null, sc = 1;
    if (p.wpn === 'Longbow') model = makeBowTP();
    else if (p.wpn.endsWith('axe') || p.wpn.endsWith('shovel')) model = makeGearToolTP(p.wpn);
    else { model = makeSword(p.wpn); sc = 0.74; } // fun7m: 0.95, same as the hero; fun7n: TP re-sized to 0.74, hero and peers in step
    if (model) { model.scale.setScalar(sc); grip.add(model); }
    u.armR.add(grip); u.grip = grip; p.wpnGrip = grip;
    poseTool(u, 0, 0);
  } else if (p.held && L.itemForm(p.held)) {
    if (u.grip) u.grip.visible = false; // the fist holds the item, not the pickaxe
    const held = heldFormMesh(p.held, 0.38);
    const pose = L.heldPose(p.held);
    held.position.set(0, L.GRIP_Y + 0.05, 0.16);
    held.rotation.set(...(pose ? pose.tpRot : [0.3, 0.5, 0]));
    u.armR.add(held); p.heldGroup = held;
  }
}
function mpApplyEdit(x, y, z, id, ts) {
  if (![x,y,z,id].every(Number.isInteger) || !L.inBounds(x, y, z)) return;
  if (id !== 0 && !L.BLOCKS[id]) return;
  const k = x + ',' + y + ',' + z;
  const stamp = Number.isFinite(ts) && ts > 0 ? ts : 0;
  if (!L.editBeats(mpSharedEdits[k], [id, stamp])) return; // a newer write already won this cell
  mpSharedEdits[k] = [id, stamp];
  mpSaveEdits();
  if (S.worldKind === 'meadow' && world && getB(x, y, z) !== id) {
    mpApplying = true;
    world.data[L.idx(x, y, z)] = id;
    try { if (id !== 148 && id !== 151) fun7MetaForget(x, y, z); } catch (e) { /* meta store not up yet */ }
    rebuildChunkAt(x, z);
    mpApplying = false;
    burst(x + 0.5, y + 0.5, z + 0.5, BLOCK_COLOR[id] || 0xffffff, 6, 1.8);
  }
}
function mpPublish(sub, obj) {
  if (!mpClient || !mpConnected) return;
  try { mpClient.publish(MP_TOPIC + '/' + sub, JSON.stringify(obj), { qos: 0 }); } catch (e) {}
}
function mpSendEdit(x, y, z, id) {
  if (S.worldKind !== 'meadow' || S.mpOff) return;
  const ts = Date.now();
  mpSharedEdits[x + ',' + y + ',' + z] = [id, ts];
  mpSaveEdits();
  mpPublish('edit', { from: mpMyId, x, y, z, id, ts });
}
function mpConnect() {
  if (mpClient || mpConnected) return; // never stack connections
  if (S.mpOff || typeof mqtt === 'undefined') { mpPill(); return; }
  const url = MP_BROKERS[mpBrokerIdx % MP_BROKERS.length];
  try {
    mpClient = mqtt.connect(url, {
      clientId: 'bc-' + mpMyId + '-' + Math.random().toString(36).slice(2, 8),
      /* fun5: reconnectPeriod 0 -> 2500. The old setup never
         auto-reconnected, and the error handler rotated to the NEXT
         broker on every drop — two phones ended up on different
         brokers (no shared traffic: no avatars, counter stuck at 1,
         and "reconnect" looked slow). Now mqtt.js reconnects to the
         SAME broker, so every client converges on broker[0]; the
         broker only rotates after 5 consecutive errors. */
      keepalive: 25, connectTimeout: 8000, reconnectPeriod: 2500, clean: true,
    });
  } catch (e) { mpPill(); return; }
  mpClient.on('connect', () => {
    mpConnected = true; mpPill();
    mpClient.subscribe(MP_TOPIC + '/#');
    mpPublish('sync-req', { from: mpMyId });
    referralRepublish();
    mpSendPresence(true);
    mpWorldSync(); // fun6: pull the durable server delta too
  });
  mpClient.on('message', (topic, payload) => {
    if (payload.length > 65536) return;
    let m; try { m = JSON.parse(payload.toString()); } catch (e) { return; }
    if (!m || typeof m.from !== 'string' || !/^[A-Za-z0-9]{1,48}$/.test(m.from) || ['constructor','prototype'].includes(m.from) || m.from === mpMyId) return;
    const sub = topic.split('/').pop();
    if (sub === 'presence') {
      if (![m.x,m.y,m.z,m.yaw].every(Number.isFinite) || m.x < -5 || m.x > L.W + 5 || m.z < -5 || m.z > L.D + 5 || m.y < -10 || m.y > L.H+80) return;
      if (!mpPeers[m.from] && Object.keys(mpPeers).length >= 24) return;
      m.name = L.cleanName(m.name)||'Explorer';
      m.skin = typeof m.skin === 'string' && Object.hasOwn(SKINS,m.skin) ? m.skin : 'default';
      m.tool = L.TOOLS.some(t => t.id === m.tool) ? m.tool : 'hand';
      // fun7k: held item + equipped weapon ride along (validated:
      // a holdable id / a real GEAR name; anything else becomes none,
      // and old clients simply never send the fields).
      const heldId = Number.isInteger(m.held) && m.held > 0 && hotbarEligible(m.held) ? m.held : 0;
      const wpn = typeof m.wpn === 'string' && L.GEAR.some(g => g.id === m.wpn) ? m.wpn : '';
      const p = mpPeerMesh(String(m.from), m.name, m.skin, m.tool, m.appearance,m.level,m.vip, heldId, wpn);
      p.tx = m.x; p.ty = m.y; p.tz = m.z; p.tyaw = m.yaw || 0;
      p.last = performance.now();
      if (p.g.position.lengthSq() === 0) p.g.position.set(m.x, m.y, m.z);
      mpPill();
    } else if (sub === 'edit') {
      const p = mpPeers[String(m.from)];
      const now = performance.now();
      if (!p) return; // accept only known peers; relay itself is still unauthenticated
      if (p) {
        p.editTimes = p.editTimes.filter(t => now - t < 10000);
        if (p.editTimes.length > 40) return;   // anti-grief rate limit
        p.editTimes.push(now);
      }
      mpApplyEdit(m.x, m.y, m.z, m.id, m.ts);
    } else if (sub === 'meta') {
      const p = mpPeers[String(m.from)];
      if (!p || !Array.isArray(m.entries)) return;
      let changed = false;
      for (const e of m.entries.slice(0, 16)) {
        if (!e || ![e.x, e.y, e.z].every(Number.isInteger)) continue;
        if (fun7ApplyMeta(e.x, e.y, e.z, e.m === undefined ? null : e.m, e.ts)) changed = true;
      }
      if (changed) fun7MetaSaveLocal();
    } else if (sub === 'drop') {
      const p = mpPeers[String(m.from)];
      if (!p) return;
      if (!(L.BLOCKS[m.id] || L.ITEMS[m.id])) return;
      if (![m.x, m.y, m.z].every(Number.isFinite) || m.x < 0 || m.x > L.W || m.z < 0 || m.z > L.D || m.y < 0 || m.y > L.H + 2) return;
      if (pickups.length > 240) return;
      /* fun7c-C: rest only if this drop is somehow my own echo — a
         peer's drop is collectible by me at once. */
      spawnPickup(m.x, m.y, m.z, m.id, Math.max(1, Math.min(64, Math.floor(m.n) || 1)), { rest: !!m.rest && String(m.from) === String(mpMyId) });
    } else if (sub === 'social') {
      handleSocialMsg(m);
    } else if (sub === 'sync-req') {
      const now = performance.now();
      if (now - mpSyncSent < 8000) return;
      mpSyncSent = now;
      const keys = Object.keys(mpSharedEdits).slice(-700);
      const edits = {};
      keys.forEach(k => edits[k] = mpSharedEdits[k]);
      if (keys.length) mpPublish('sync-data', { from: mpMyId, to: m.from, edits });
    } else if (sub === 'sync-data') {
      if (m.to !== mpMyId || !m.edits) return;
      let applied = 0;
      if (!mpPeers[m.from] || typeof m.edits !== 'object' || Array.isArray(m.edits)) return;
      for (const k of Object.keys(m.edits).slice(0,700)) {
        const p = k.split(',').map(Number);
        if (p.length !== 3) continue;
        const v = m.edits[k];
        const id = Array.isArray(v) ? v[0] : v, ets = Array.isArray(v) ? v[1] : 0;
        const before = mpSharedEdits[k];
        mpApplyEdit(p[0], p[1], p[2], id, ets); // fun6: ts-merge; fun5 peers send bare ids (ts 0)
        if (mpSharedEdits[k] !== before) applied++;
      }
      if (applied) toast('🌍 World synced: ' + applied + ' shared blocks');
    } else if (sub === 'referral') {
      handleReferralMsg(m);
    } else if (sub === 'referral-ack') {
      handleReferralAck(m);
    } else if (sub === 'bye') {
      const p = mpPeers[String(m.from)];
      if (p) { if (p.aura) dropAura(p.aura); scene.remove(p.g); delete mpPeers[String(m.from)]; mpPill(); }
    }
  });
  const thisClient = mpClient;
  let errStreak = 0;
  mpClient.on('connect', () => { errStreak = 0; });
  /* fun5: a transient close is NOT a failure any more — mqtt.js
     auto-reconnects to the same broker (reconnectPeriod above); we
     only drop the Connected flag so the pill is honest. */
  mpClient.on('close', () => {
    if (mpClient !== thisClient) return;
    if (mpConnected) { mpConnected = false; mpPill(); }
  });
  mpClient.on('error', () => {
    if (mpClient !== thisClient) return;
    errStreak++;
    if (errStreak >= 5) {   // broker genuinely unreachable: rotate once
      errStreak = 0;
      try { thisClient.end(true); } catch (e) {}
      mpClient = null; mpConnected = false; mpPill(); mpBrokerIdx++;
      if (!S.mpOff) setTimeout(mpConnect, 1500);
    }
  });
}
/* fun7k: what my hand shows to the world — the selected item in
   PLACE mode, plus the equipped gear weapon name. Old clients ignore
   the extra fields; new clients default them to none. */
function mpHeldId() { return (actionMode === 'place' && selId && hotbarEligible(selId)) ? selId : 0; }
function mpSendPresence(force) {
  if (!mpConnected || S.worldKind !== 'meadow') return;
  mpPublish('presence', {
    from: mpMyId, level:levelNow(),vip:vipNow(),name: L.cleanName(S.playerName)||defaultMpName, skin: S.skin, tool: S.tool, appearance:L.cleanAppearance(S.appearance),
    held: mpHeldId(), wpn: camp().weapon || '',
    x: +player.pos.x.toFixed(2), y: +player.pos.y.toFixed(2),
    z: +player.pos.z.toFixed(2), yaw: +player.yaw.toFixed(2),
  });
}
function mpTick(dt) {
  updateAuras(performance.now() / 1000); // fun7o: staff aura pulse (mutates numbers only)
  mpPresenceT -= dt;
  if (mpPresenceT <= 0) { mpPresenceT = 0.55; mpSendPresence(); }
  const nowMs = performance.now();
  if (nowMs - nearCheckAt > 500) { nearCheckAt = nowMs; updateNearActions(); if (duel) renderDuelHud(); }
  const now = performance.now();
  for (const id in mpPeers) {
    const p = mpPeers[id];
    if (now - p.last > 7000) { if (p.aura) dropAura(p.aura); scene.remove(p.g); delete mpPeers[id]; mpPill(); continue; }
    const dx = p.tx - p.g.position.x, dz = p.tz - p.g.position.z;
    const dist = Math.hypot(dx, dz);
    const k = Math.min(1, dt * 7);
    p.g.position.x += dx * k;
    p.g.position.z += dz * k;
    p.g.position.y += (p.ty - p.g.position.y) * k;
    p.g.rotation.y = p.tyaw + Math.PI;
    p.walk += dt * (dist > 0.08 ? 9 : 0);
    const sw = dist > 0.08 ? Math.sin(p.walk) * 0.6 : 0;
    const u = p.g.userData;
    if (u.legL) { u.legL.rotation.x = sw; u.legR.rotation.x = -sw; u.armL.rotation.x = -sw; poseTool(u, sw, 0); }
    syncPeerHeld(p); // fun7k: the peer's hand holds what presence says
    p.g.visible = S.worldKind === 'meadow';
  }
}
/* fun5: foreground recovery. Mark's report: after leaving the game
   to answer a chat message and coming back, reconnecting was slow —
   nothing re-announced on return; a socket iOS had killed in the
   background was only noticed at the next keepalive cycle, and the
   roster then had to refill from scratch. Now, on return: if the
   socket is live, re-subscribe + re-announce presence + ask for a
   world sync AT ONCE (peers keep publishing every 0.55 s, so the
   roster is whole again within a second); if it is dead, force
   mqtt.js to reconnect immediately instead of waiting out a timer. */
let mpFgAt = 0;
function mpForeground() {
  if (S.mpOff || S.worldKind !== 'meadow') return;
  const now = performance.now();
  if (now - mpFgAt < 3000) return;
  mpFgAt = now;
  if (!mpClient) { mpConnect(); return; }
  if (mpConnected) {
    try { mpClient.subscribe(MP_TOPIC + '/#'); } catch (e) {}
    mpPublish('sync-req', { from: mpMyId });
    mpSendPresence(true);
    mpSyncAt = 0; mpWorldSync(); // fun6: foreground = fresh shared-world sync
  } else {
    try { mpClient.reconnect(); } catch (e) {}
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) mpForeground(); });
addEventListener('focus', mpForeground);
addEventListener('online', mpForeground);
function toggleMultiplayer() {
  S.mpOff = !S.mpOff; save();
  if (S.mpOff) {
    mpPublish('bye', { from: mpMyId });
    if (mpClient) { try { mpClient.end(true); } catch (err) {} mpClient = null; }
    mpConnected = false;
    for (const id in mpPeers) { if (mpPeers[id].aura) dropAura(mpPeers[id].aura); scene.remove(mpPeers[id].g); delete mpPeers[id]; }
    toast('👥 Multiplayer OFF — solo world');
  } else {
    mpBrokerIdx = 0; mpConnect();
    toast('👥 Multiplayer ON — joining shared world…');
  }
  mpPill();
}
$('mp-pill').addEventListener('pointerdown', e=>{e.preventDefault();renderProfile();openSheet('sheet-profile');});
addEventListener('beforeunload', () => mpPublish('bye', { from: mpMyId }));

// ---- fun6: trading & stake duels -------------------------------------
/* Social play is arbitrated by api/social.js: the server (signed
   Telegram identity) records the session, both offers and the accept
   flags; a trade commits only when BOTH players accept the current
   offers, and any offer change resets both accepts. Players find each
   other over the MQTT presence layer and exchange only the random
   session code there — Telegram ids never touch the public broker.
   Applying a committed trade / settled duel to the local save happens
   here, exactly once per session id (S.socialDone). Stakes and offers
   are built ONLY from stakeable amounts (logic.js paid taint):
   Stars-bought coins/blocks are structurally excluded. */
let social = null;      // {id, kind, peerId, peerName, view, draft, joinMode, theirPot, pollT, offerT}
let pendingReq = null;  // {sess, skind, from, name, pot}
let duel = null;        // {id, peerId, peerName, oppHp, hbT, pollT}
let duelHitCd = 0, duelHurtCd = 0;
function socialDoneMap() { if (!S.socialDone || typeof S.socialDone !== 'object') S.socialDone = {}; return S.socialDone; }
async function socialApi(action, body) {
  if (!inTelegram || !tg.initData) return null;
  try {
    const r = await fetch('./api/social', { method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
      body: JSON.stringify({ action, initData: tg.initData, ...body }), signal: AbortSignal.timeout(10000) });
    const data = await r.json().catch(() => null);
    if (!r.ok) return { error: true, status: r.status, ...(data || {}) };
    return data;
  } catch (e) { return null; }
}
function peerDist(p) { return p ? Math.hypot(p.g.position.x - player.pos.x, p.g.position.z - player.pos.z) : 1e9; }
function mySocialName() { return L.cleanName(S.playerName) || defaultMpName; }
function offerListText(o) {
  if (!o) return 'nothing';
  const parts = [];
  if (o.coins) parts.push(o.coins + ' 🪙');
  for (const id in (o.items || {})) parts.push(L.itemName(+id) + ' ×' + o.items[id]);
  return parts.length ? parts.join(' · ') : 'nothing';
}
const addOffers = L.addOffers;

function handleSocialMsg(m) {
  if (!m || m.to !== mpMyId) return;
  if (m.kind === 'req') {
    if (social || duel || pendingReq) return; // busy: one thing at a time
    if (m.skind !== 'trade' && m.skind !== 'duel') return;
    if (typeof m.sess !== 'string' || !/^[a-f0-9]{18}$/.test(m.sess)) return;
    pendingReq = { sess: m.sess, skind: m.skind, from: m.from, name: L.cleanName(m.name) || 'Explorer', pot: m.skind === 'duel' ? L.cleanOffer(m.pot) : null };
    $('req-text').textContent = m.skind === 'duel'
      ? '⚔️ ' + staffDisplayName(pendingReq.name, pendingReq.from) + ' challenges you to a stake duel! Their stake: ' + offerListText(pendingReq.pot) + '. Winner takes both stakes.'
      : '🤝 ' + staffDisplayName(pendingReq.name, pendingReq.from) + ' wants to trade with you.';
    $('req-card').style.display = 'block';
    sfx.pop();
  } else if (m.kind === 'nudge') {
    if (social && social.id === m.sess) pollSocial();
  } else if (m.kind === 'duel-hit') {
    if (duel && duel.id === m.sess && m.from === duel.peerId) duelHurt(m.dmg);
  } else if (m.kind === 'duel-hp') {
    if (duel && duel.id === m.sess && m.from === duel.peerId) { duel.oppHp = Math.max(0, Math.min(20, Number(m.hp) || 0)); renderDuelHud(); }
  }
}
$('req-accept').addEventListener('click', () => { $('req-card').style.display = 'none'; acceptRequest(); });
$('req-decline').addEventListener('click', () => { $('req-card').style.display = 'none'; pendingReq = null; });

async function acceptRequest() {
  const req = pendingReq; pendingReq = null;
  if (!req) return;
  if (!inTelegram) { toast('🤝 Trades and duels need the game opened inside Telegram'); return; }
  const peer = mpPeers[req.from];
  if (req.skind === 'duel') {
    // joiner composes their own stake first, seeing the challenger's pot
    social = { id: req.sess, kind: 'duel', peerId: req.from, peerName: req.name, view: null, draft: { coins: 0, items: {} }, joinMode: true, theirPot: req.pot };
    openSheet('sheet-social'); renderSocial();
    return;
  }
  const v = await socialApi('join', { id: req.sess, offer: { coins: 0, items: {} } });
  if (!v || v.error) { toast('🤝 That trade is no longer open'); return; }
  social = { id: req.sess, kind: 'trade', peerId: req.from, peerName: req.name, view: v, draft: { coins: 0, items: {} } };
  S.lastTradeId = req.sess; save();
  startSocialPoll();
  openSheet('sheet-social'); renderSocial();
}

function startSocial(kind, peerId, peerName) {
  if (social || duel) { toast('Finish your current ' + (social ? social.kind : 'duel') + ' first'); return; }
  if (!inTelegram) { toast('🤝 Trades and duels need the game opened inside Telegram'); return; }
  if (!mpPeers[peerId] || peerDist(mpPeers[peerId]) > 6) { toast('Walk closer — within 6 blocks'); return; }
  social = { id: null, kind, peerId, peerName: peerName || 'Explorer', view: null, draft: { coins: 0, items: {} } };
  openSheet('sheet-social'); renderSocial();
}
async function sendSocialRequest() {
  if (!social || social.id) return;
  const v = await socialApi('create', { kind: social.kind, offer: social.draft });
  if (!v || v.error) { toast('Could not start — check your connection'); return; }
  social.id = v.id; social.view = v;
  if (social.kind === 'trade') { S.lastTradeId = v.id; save(); }
  mpPublish('social', { from: mpMyId, to: social.peerId, kind: 'req', sess: v.id, skind: social.kind, name: mySocialName(), pot: social.kind === 'duel' ? social.draft : undefined });
  startSocialPoll();
  renderSocial();
  toast(social.kind === 'duel' ? '⚔️ Challenge sent — waiting for them to join…' : '🤝 Trade request sent…');
}
async function joinSocialWithStake() {
  if (!social || !social.joinMode) return;
  if (L.offerEmpty(social.draft)) { toast('⚔️ Add a stake first — a duel needs one'); return; }
  const v = await socialApi('join', { id: social.id, offer: social.draft });
  if (!v || v.error) { toast('⚔️ That duel is no longer open'); closeSocial(); return; }
  social.joinMode = false; social.view = v;
  mpPublish('social', { from: mpMyId, to: social.peerId, kind: 'nudge', sess: social.id });
  startSocialPoll();
  renderSocial();
}
function startSocialPoll() {
  if (!social || social.pollT) return;
  social.pollT = setInterval(pollSocial, 1500);
}
function closeSocial() {
  if (social && social.pollT) clearInterval(social.pollT);
  if (social && social.offerT) clearTimeout(social.offerT);
  social = null;
  if ($('sheet-social').classList.contains('open')) closeSheets();
}
async function pollSocial() {
  if (!social || !social.id) return;
  const v = await socialApi('status', { id: social.id });
  if (!v) return;
  if (v.error) { if (v.status === 404) { toast('Session expired'); closeSocial(); } return; }
  social.view = v;
  handleSocialView(v);
}
function handleSocialView(v) {
  if (!social) return;
  if (v.kind === 'trade' && v.status === 'committed') { applyTrade(v); closeSocial(); return; }
  if (v.kind === 'duel' && v.status === 'active') { const s = social; closeSocial(); startDuelActive(v, s); return; }
  if (v.kind === 'duel' && v.status === 'settled') { closeSocial(); settleDuel(v); return; }
  if (v.status === 'cancelled') { toast('Session cancelled by the other player'); closeSocial(); return; }
  if ($('sheet-social').classList.contains('open')) renderSocial();
}
function pushOffer() {
  if (!social || !social.id || social.joinMode) return;
  if (social.offerT) clearTimeout(social.offerT);
  social.offerT = setTimeout(async () => {
    if (!social || !social.id) return;
    const v = await socialApi('offer', { id: social.id, offer: social.draft });
    if (v && !v.error) { social.view = v; mpPublish('social', { from: mpMyId, to: social.peerId, kind: 'nudge', sess: social.id }); handleSocialView(v); }
  }, 300);
}
async function acceptSocial() {
  if (!social || !social.id) return;
  const v = await socialApi('accept', { id: social.id });
  if (!v || v.error) { toast('Could not accept — try again'); return; }
  social.view = v;
  mpPublish('social', { from: mpMyId, to: social.peerId, kind: 'nudge', sess: social.id });
  handleSocialView(v);
  if (social) renderSocial();
}
async function cancelSocial() {
  if (social && social.id) await socialApi('cancel', { id: social.id });
  if (social) mpPublish('social', { from: mpMyId, to: social.peerId, kind: 'nudge', sess: social.id });
  closeSocial();
}
function applyTrade(v) {
  const done = socialDoneMap();
  if (done[v.id]) return;
  done[v.id] = Date.now();
  if (S.lastTradeId === v.id) S.lastTradeId = null;
  const mine = v.me === 'a' ? v.final.a : v.final.b;
  const theirs = v.me === 'a' ? v.final.b : v.final.a;
  let ok = (S.coins || 0) >= mine.coins;
  for (const id in mine.items) if ((S.inv[id] || 0) < mine.items[id]) ok = false;
  if (!ok) { toast('🤝 Trade fell through — you no longer have everything you offered. Nothing was exchanged.', 4600); save(); return; }
  S.coins -= mine.coins; S.coins += theirs.coins;
  for (const id in mine.items) S.inv[id] -= mine.items[id];
  for (const id in theirs.items) addInv(+id, theirs.items[id], true);
  save(); refreshAll();
  banner('🤝 Trade complete!');
  sfx.buy();
}
async function tradeReconcile() {
  const id = S.lastTradeId;
  if (!id || socialDoneMap()[id]) { if (id) { S.lastTradeId = null; save(); } return; }
  const v = await socialApi('status', { id });
  if (!v || v.error) return;
  if (v.status === 'committed') { applyTrade(v); return; }
  if (v.status === 'cancelled' || v.status === 'settled') { S.lastTradeId = null; save(); }
}

const DUEL_TERMS = '⚔️ Stake duel — the plain terms. You both put up the items and coins shown, and both must press Accept. First to fall loses: the winner takes the WHOLE pot. If you close the game or lose connection mid-duel, you forfeit your stake to your opponent. If you run far apart (40+ blocks), either side can call a draw — stakes returned. Only earned things can be staked: nothing bought with ⭐ Stars can ever be put up.';
function offerEditor(parent, draft, onChange) {
  const sec = document.createElement('div'); sec.className = 'social-sec';
  const mk = (label, fn) => { const b = document.createElement('button'); b.className = 'tbtn'; b.textContent = label; b.onclick = () => { fn(); onChange(); }; return b; };
  const crow = document.createElement('div'); crow.className = 'social-row';
  const cn = document.createElement('span'); cn.className = 'nm'; cn.innerHTML = '🪙 Coins <small>(' + L.stakeableCoins(S) + ' you can offer)</small>'; crow.appendChild(cn);
  const cval = document.createElement('span'); cval.className = 'cnt'; cval.textContent = draft.coins;
  crow.appendChild(mk('−10', () => draft.coins = Math.max(0, draft.coins - 10)));
  crow.appendChild(mk('−1', () => draft.coins = Math.max(0, draft.coins - 1)));
  crow.appendChild(cval);
  crow.appendChild(mk('+1', () => draft.coins = Math.min(L.stakeableCoins(S), draft.coins + 1)));
  crow.appendChild(mk('+10', () => draft.coins = Math.min(L.stakeableCoins(S), draft.coins + 10)));
  sec.appendChild(crow);
  const ids = new Set(Object.keys(draft.items).map(Number));
  for (const id in S.inv) if (L.stakeableCount(S, +id) > 0) ids.add(+id);
  for (const id of [...ids].sort((a, b) => a - b)) {
    const have = L.stakeableCount(S, id);
    const row = document.createElement('div'); row.className = 'social-row';
    const nm = document.createElement('span'); nm.className = 'nm';
    /* fun7e: unified item icon in the trade/duel window too (was the
       item's stock emoji, or a generic 🧱 for every block). */
    const iu = typeof itemIconURL === 'function' ? itemIconURL(id) : null;
    nm.innerHTML = (iu ? '<img class="offer-ic" src="' + iu + '"> ' : ((L.ITEMS[id] || {}).icon || '🧱') + ' ') +
      L.itemName(id) + ' (' + have + ' available)'; row.appendChild(nm);
    row.appendChild(mk('−', () => { const n = (draft.items[id] || 0) - 1; if (n <= 0) delete draft.items[id]; else draft.items[id] = n; }));
    const val = document.createElement('span'); val.className = 'cnt'; val.textContent = draft.items[id] || 0; row.appendChild(val);
    row.appendChild(mk('+', () => { draft.items[id] = Math.min(have, (draft.items[id] || 0) + 1); }));
    sec.appendChild(row);
  }
  const note = document.createElement('p'); note.className = 'social-note';
  note.textContent = 'Only what you earned in the game can be offered — ⭐ Stars-bought goods never appear here.';
  sec.appendChild(note);
  parent.appendChild(sec);
}
function offerView(parent, title, o) {
  const sec = document.createElement('div'); sec.className = 'social-sec';
  const h = document.createElement('h4'); h.textContent = title; sec.appendChild(h);
  const p = document.createElement('p'); p.className = 'social-note'; p.textContent = offerListText(o); sec.appendChild(p);
  parent.appendChild(sec);
}
function renderSocial() { // scroll-keep-v1 wrapper: the offer editor re-renders on every +/-
  const body = $('social-body'); const keepTop = scrollKeep(body);
  renderSocialInner();
  scrollRestore(body, keepTop);
}
function renderSocialInner() {
  const body = $('social-body');
  if (!body || !social) return;
  body.innerHTML = '';
  const kind = social.kind, v = social.view;
  $('social-title').textContent = kind === 'duel' ? '⚔️ Stake duel' : '🤝 Trade';
  const head = document.createElement('section'); head.className = 'social-sec';
  const h3 = document.createElement('h3'); h3.textContent = (kind === 'duel' ? '⚔️ Duel with ' : '🤝 Trade with ') + staffDisplayName(social.peerName, social.peerId);
  const peerRole = staffRoleFor(social.peerId); if (peerRole) h3.classList.add('staff-name', 'staff-' + peerRole);
  head.appendChild(h3);
  const status = document.createElement('p'); status.className = 'social-note'; head.appendChild(status);
  body.appendChild(head);
  const big = (label, fn, disabled) => { const b = document.createElement('button'); b.className = 'tbtn'; b.textContent = label; b.disabled = !!disabled; b.onclick = fn; b.style.cssText = 'width:100%;min-height:52px;font-size:16px;margin:6px 0'; return b; };
  if (!social.id && !social.joinMode) {
    status.textContent = kind === 'duel' ? 'Choose your stake, then send the challenge.' : 'Choose what you offer — you can keep adjusting it together in the trade window.';
    const eh = document.createElement('h4'); eh.textContent = kind === 'duel' ? 'Your stake' : 'Your offer'; body.appendChild(eh);
    offerEditor(body, social.draft, () => renderSocial());
    if (kind === 'duel') { const t = document.createElement('p'); t.className = 'social-terms'; t.textContent = DUEL_TERMS; body.appendChild(t); }
    body.appendChild(big(kind === 'duel' ? '⚔️ Send duel challenge' : '🤝 Send trade request', sendSocialRequest, kind === 'duel' && L.offerEmpty(social.draft)));
    return;
  }
  if (social.joinMode) {
    status.textContent = staffDisplayName(social.peerName, social.peerId) + ' has challenged you. Their stake is below — choose yours to join.';
    offerView(body, 'Their stake', social.theirPot);
    const eh = document.createElement('h4'); eh.textContent = 'Your stake'; body.appendChild(eh);
    offerEditor(body, social.draft, () => renderSocial());
    const t = document.createElement('p'); t.className = 'social-terms'; t.textContent = DUEL_TERMS; body.appendChild(t);
    body.appendChild(big('⚔️ Join with this stake', joinSocialWithStake, L.offerEmpty(social.draft)));
    return;
  }
  // live session
  const myOffer = v ? (v.me === 'a' ? v.offerA : v.offerB) : social.draft;
  const theirOffer = v ? (v.me === 'a' ? v.offerB : v.offerA) : null;
  if (v && !v.bothIn) status.textContent = 'Waiting for ' + staffDisplayName(social.peerName, social.peerId) + ' to join…';
  else if (v && v.status === 'open') status.textContent = kind === 'duel'
    ? 'Both stakes are on the table. Read the terms, then both press Accept to start the fight.'
    : 'Adjust your offer freely — any change resets BOTH accepts. The trade happens only when both of you accept the current offers.';
  const eh = document.createElement('h4'); eh.textContent = 'Your ' + (kind === 'duel' ? 'stake' : 'offer'); body.appendChild(eh);
  offerEditor(body, social.draft, () => { renderSocial(); pushOffer(); });
  offerView(body, 'Their ' + (kind === 'duel' ? 'stake' : 'offer'), theirOffer);
  if (kind === 'duel') { const t = document.createElement('p'); t.className = 'social-terms'; t.textContent = DUEL_TERMS; body.appendChild(t); }
  if (v && v.bothIn && v.status === 'open') {
    const acc = document.createElement('p'); acc.className = 'social-note';
    const myAcc = v.me === 'a' ? v.accA : v.accB, theirAcc = v.me === 'a' ? v.accB : v.accA;
    acc.textContent = 'You: ' + (myAcc ? '✅ accepted' : 'not yet') + ' · Them: ' + (theirAcc ? '✅ accepted' : 'not yet');
    body.appendChild(acc);
    body.appendChild(big(kind === 'duel' ? '⚔️ Accept — start the duel' : '✅ Accept trade', acceptSocial, myAcc));
  }
  const cancel = document.createElement('button'); cancel.className = 'tbtn'; cancel.textContent = 'Cancel'; cancel.style.cssText = 'width:100%;min-height:44px';
  cancel.onclick = cancelSocial;
  body.appendChild(cancel);
  void myOffer;
}

// ---- fun6: duel runtime ------------------------------------------------
function startDuelActive(v, s) {
  const myPot = v.me === 'a' ? v.offerA : v.offerB;
  let esc = S.duelEscrow && S.duelEscrow.id === v.id ? S.duelEscrow : null;
  if (!esc) {
    let ok = (S.coins || 0) >= myPot.coins;
    for (const id in myPot.items) if ((S.inv[id] || 0) < myPot.items[id]) ok = false;
    if (!ok) { // stake vanished between accept and start: draw it off, nobody loses anything
      toast('⚔️ Duel off — your stake was no longer available. Nothing was lost.', 4200);
      socialApi('draw', { id: v.id }).then(vv => { if (vv && !vv.error) settleDuel(vv); });
      return;
    }
    S.coins -= myPot.coins;
    for (const id in myPot.items) S.inv[id] -= myPot.items[id];
    esc = S.duelEscrow = { id: v.id, pot: myPot, peerId: s ? s.peerId : null, peerName: s ? s.peerName : 'Opponent' };
    save(); refreshAll();
  }
  duel = { id: v.id, peerId: esc.peerId, peerName: esc.peerName, oppHp: 20 };
  showDuelHud();
  banner('⚔️ Duel started — first to fall loses the pot!');
  if (duel.peerId) mpPublish('social', { from: mpMyId, to: duel.peerId, kind: 'duel-hp', sess: duel.id, hp: Math.round(S.hp ?? 20) });
  duel.hbT = setInterval(duelHeartbeat, 4000);
  duel.pollT = setInterval(duelPoll, 2500);
}
function stopDuelRuntime() {
  if (!duel) return;
  if (duel.hbT) clearInterval(duel.hbT);
  if (duel.pollT) clearInterval(duel.pollT);
  duel = null;
  hideDuelHud();
}
function settleDuel(v) {
  if (!v || v.kind !== 'duel' || v.status !== 'settled') return;
  const done = socialDoneMap();
  const esc = S.duelEscrow && S.duelEscrow.id === v.id ? S.duelEscrow : null;
  stopDuelRuntime();
  if (done[v.id]) { if (esc) { S.duelEscrow = null; save(); } return; }
  done[v.id] = Date.now();
  const iWon = !!v.winner && v.winner !== 'draw' && ((v.winner === 'a') === (v.me === 'a'));
  if (esc) {
    if (iWon) {
      const pot = addOffers(v.offerA, v.offerB);
      S.coins += pot.coins;
      for (const id in pot.items) addInv(+id, pot.items[id], true);
      banner('🏆 You won the duel — the whole pot is yours!');
      sfx.rare();
    } else if (v.winner === 'draw') {
      S.coins += esc.pot.coins;
      for (const id in esc.pot.items) addInv(+id, esc.pot.items[id], true);
      toast('⚔️ Duel drawn — your stake is back.', 3600);
    } else {
      toast('⚔️ You lost the duel — the pot goes to ' + (esc.peerName || 'your opponent') + '.', 4200);
      sfx.hurt();
    }
    S.duelEscrow = null;
  }
  save(); refreshAll();
}
function refundEscrow(msg) {
  const esc = S.duelEscrow; if (!esc) return;
  S.coins += esc.pot.coins;
  for (const id in esc.pot.items) addInv(+id, esc.pot.items[id], true);
  socialDoneMap()[esc.id] = Date.now();
  S.duelEscrow = null;
  save(); refreshAll();
  toast(msg, 4200);
}
async function duelReconcile() {
  const esc = S.duelEscrow;
  if (!esc || duel) return;
  const v = await socialApi('status', { id: esc.id });
  if (!v) return;
  if (v.error) { if (v.status === 404) refundEscrow('⚔️ An unfinished duel expired — your stake was returned.'); return; }
  if (v.status === 'settled') settleDuel(v);
  else if (v.status === 'active') startDuelActive(v, null);
  else if (v.status === 'open' || v.status === 'cancelled') refundEscrow('⚔️ An unfinished duel was cancelled — your stake was returned.');
}
async function duelHeartbeat() {
  if (!duel) return;
  const v = await socialApi('heartbeat', { id: duel.id });
  if (v && !v.error && v.status === 'settled') settleDuel(v);
}
async function duelPoll() {
  if (!duel) return;
  const v = await socialApi('status', { id: duel.id });
  if (!v) return;
  if (v.error) {
    if (v.status === 404) { const esc = S.duelEscrow; stopDuelRuntime(); if (esc) refundEscrow('⚔️ Duel record expired — your stake was returned.'); }
    return;
  }
  if (v.status === 'settled') { settleDuel(v); return; }
  renderDuelHud();
}
function duelHurt(dmg) {
  if (!duel || duelHurtCd > 0) return;
  const peer = mpPeers[duel.peerId];
  if (!peer || peerDist(peer) > L.REACH + 2.5) return; // hits only land from the real opponent, in reach
  const n0 = Number(dmg);
  if (!Number.isFinite(n0) || n0 <= 0) return;
  duelHurtCd = 0.35;
  const n = Math.max(1, Math.ceil(Math.min(n0, 12) * (1 - (camp().armor || 0) * 0.16)));
  S.hp = Math.max(0, (S.hp ?? 20) - n);
  sfx.hurt();
  if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('error');
  mpPublish('social', { from: mpMyId, to: duel.peerId, kind: 'duel-hp', sess: duel.id, hp: Math.round(S.hp) });
  if (S.hp <= 0) {
    S.hp = 20; S.hunger = Math.max(10, S.hunger);
    player.pos.set(world.spawn.x, world.spawn.y, world.spawn.z); player.vel.set(0, 0, 0);
    const home = bedSpot(); if (home) player.pos.copy(home);
    banner('⚔️ You fell in the duel!');
    save(); refreshHUD();
    socialApi('fell', { id: duel.id }).then(v => { if (v && !v.error) settleDuel(v); });
  } else { toast('⚔️ Duel hit! −' + n + ' hp'); refreshHUD(); }
}
function showDuelHud() { $('duel-hud').style.display = 'flex'; renderDuelHud(); }
function hideDuelHud() { $('duel-hud').style.display = 'none'; }
function renderDuelHud() {
  if (!duel) return;
  $('duel-title').textContent = '⚔️ Duel vs ' + staffDisplayName(duel.peerName, duel.peerId);
  $('duel-opp-hp').textContent = 'them: ' + duel.oppHp + ' hp';
  const peer = mpPeers[duel.peerId];
  $('duel-draw').style.display = peer && peerDist(peer) > 40 ? '' : 'none';
}
$('duel-giveup').addEventListener('click', async () => { if (!duel) return; const v = await socialApi('fell', { id: duel.id }); if (v && !v.error) settleDuel(v); });
$('duel-draw').addEventListener('click', async () => { if (!duel) return; const v = await socialApi('draw', { id: duel.id }); if (v && !v.error) settleDuel(v); });

// ---- fun6: proximity actions -------------------------------------------
let nearPeerId = null, nearCheckAt = 0;
function updateNearActions() {
  const el = $('near-actions');
  if (S.worldKind !== 'meadow' || S.mpOff || social || duel) { el.style.display = 'none'; nearPeerId = null; return; }
  let best = null, bestD = 1e9;
  for (const id in mpPeers) { const d = peerDist(mpPeers[id]); if (d < bestD) { bestD = d; best = id; } }
  if (!best || bestD > 6) { el.style.display = 'none'; nearPeerId = null; return; }
  nearPeerId = best;
  $('near-label').textContent = '👋 ' + (mpPeers[best].name || 'Explorer');
  el.style.display = 'flex';
}
$('near-trade').addEventListener('click', () => { if (nearPeerId && mpPeers[nearPeerId]) startSocial('trade', nearPeerId, mpPeers[nearPeerId].name); });
$('near-duel').addEventListener('click', () => { if (nearPeerId && mpPeers[nearPeerId]) startSocial('duel', nearPeerId, mpPeers[nearPeerId].name); });


// ---- multiplayer profile / free wardrobe chests ---------------------------
function mergeWardrobe(record) {
  if(!record||typeof record!=='object')return;
  const w=L.ensureWardrobe(S),past=L.ensureWardrobe({wardrobe:record.wardrobe});
  w.freeClaimed=w.freeClaimed||past.freeClaimed;
  w.minedBaseline=Math.max(w.minedBaseline,past.minedBaseline);
  w.freeOwned=[...new Set([...w.freeOwned,...past.freeOwned])];
  if(Number(record.updatedAt||0)>Number(S.profileUpdatedAt||0)){
    S.playerName=L.cleanName(record.playerName);S.appearance=L.cleanAppearance(record.appearance);
    S.profileUpdatedAt=Number(record.updatedAt)||0;
    if(L.ownsOutfit(S,record.skin))S.skin=record.skin;
  }
}
function persistWardrobe() {
  S.profileUpdatedAt=Date.now();saveNow();
  if(inTelegram&&tg.CloudStorage&&wardrobeReady) {
    cloudWardrobe={wardrobe:L.ensureWardrobe(S),playerName:S.playerName,appearance:S.appearance,skin:S.skin,updatedAt:S.profileUpdatedAt};
    try{tg.CloudStorage.setItem('blockcraft_wardrobe_v1',JSON.stringify(cloudWardrobe),()=>{});}catch(e){}
  }
}
function initWardrobeCloud(){
  if(wardrobeReady)return;
  try{tg.CloudStorage.getItem('blockcraft_wardrobe_v1',(err,raw)=>{
    if(!err&&raw){try{cloudWardrobe=JSON.parse(raw);mergeWardrobe(cloudWardrobe);refreshAvatar();saveNow();}catch(e){}}
    wardrobeReady=true;
    if($('sheet-profile').classList.contains('open'))renderProfile();
  });}catch(e){wardrobeReady=true;}
}
function outfitPreview(o) {
  const clr=n=>'#'+Number(n).toString(16).padStart(6,'0');
  const tier=L.RARITIES.find(r=>r.id===o.rarity)||L.RARITIES[0];
  return `<div class="wardrobe-figure" style="--cloth:${clr(o.shirt)};--pants:${clr(o.pants)};--skin:${clr(L.APPEARANCES[S.appearance]||o.skin)};--hat:${clr(o.hat||o.shirt)};--trim:${clr(o.trim||o.shirt)};--rarity:${tier.color}" aria-hidden="true"><i></i><b></b><em></em><span></span></div>`;
}
function refreshAvatar() {
  const old=hero;const pos=old.position.clone(), rot=old.rotation.y;
  scene.remove(old);hero=heroModel();
  hero.position.copy(pos);hero.rotation.y=rot;heroTool=S.tool;hero.visible=thirdPerson;scene.add(hero);heldKey='';
  applyHeroStaff(); // fun7o: fresh hero group — re-attach staff visuals
  mpSendPresence(true);
}
function equipWardrobe(id) {
  if(!L.ownsOutfit(S,id))return;
  S.skin=id;refreshAvatar();persistWardrobe();renderProfile();sfx.pop();
}
function renderProfile() {
  L.ensureWardrobe(S);
  const body=$('profile-body');const keepTop=scrollKeep(body);body.innerHTML='';
  const profile=document.createElement('section');profile.className='profile-card';
  const equipped=L.outfitById(S.skin)||{...SKINS[S.skin]||SKINS.default,rarity:'common',name:'Current outfit'};
  profile.innerHTML=`<div class="profile-top">${outfitPreview(equipped)}<div><h3>Player profile</h3><p>${equipped.name||'Explorer'} · ${L.outfitBonus(S).description}</p></div></div><label for="profile-name">Public nickname</label>`;
  const name=document.createElement('input');name.id='profile-name';name.type='text';name.maxLength=24;name.value=S.playerName||'';name.placeholder='Explorer';name.autocomplete='off';profile.appendChild(name);
  const hint=document.createElement('p');hint.textContent='Visible to other players. Use a nickname, not your personal name.';profile.appendChild(hint);
  if(playerTag){const tag=document.createElement('p');tag.textContent='Player tag'+' · #'+playerTag.toUpperCase();profile.appendChild(tag)}
  if(staffRole){const sr=document.createElement('p');sr.className='staff-name staff-'+staffRole;sr.textContent=L.roleBadge(staffRole)+' '+(staffRole==='gm'?'Game Master':'Game Sage')+' · your name glows and your avatar carries an aura';profile.appendChild(sr)}
  if(playersTotal!==null){const total=document.createElement('p');total.textContent='Players total · '+playersTotal;profile.appendChild(total)}
  const label=document.createElement('label');label.textContent='Skin tone';profile.appendChild(label);
  const tones=document.createElement('div');tones.className='profile-tones';
  for(const [id,color] of Object.entries(L.APPEARANCES)){
    const b=document.createElement('button');b.type='button';b.textContent=id==='default'?'Auto':'';b.className='tone '+(S.appearance===id?'active':'');b.title=id;b.setAttribute('aria-label',id);b.setAttribute('aria-pressed',String(S.appearance===id));
    if(color)b.style.backgroundColor='#'+color.toString(16).padStart(6,'0');
    b.onclick=()=>{S.playerName=L.cleanName(name.value);S.appearance=id;refreshAvatar();persistWardrobe();renderProfile();};tones.appendChild(b);
  }profile.appendChild(tones);
  const saveBtn=document.createElement('button');saveBtn.className='profile-action';saveBtn.textContent='Save profile';saveBtn.onclick=()=>{S.playerName=L.cleanName(name.value);presenceDue=0;refreshAvatar();persistWardrobe();toast('Profile saved');renderProfile();};profile.appendChild(saveBtn);
  const online=document.createElement('button');online.className='profile-action secondary';online.textContent=S.mpOff?'Join multiplayer':'Leave multiplayer';
  online.disabled=S.worldKind!=='meadow';online.onclick=()=>{S.playerName=L.cleanName(name.value);toggleMultiplayer();persistWardrobe();closeSheets();};profile.appendChild(online);
  if (!S.mpOff && S.worldKind === 'meadow') {
    const near = document.createElement('div'); near.className = 'social-sec';
    const nh = document.createElement('h4'); nh.textContent = 'Players nearby'; near.appendChild(nh);
    const peers = Object.entries(mpPeers).map(([id, p]) => ({ id, p, d: peerDist(p) })).sort((a, b) => a.d - b.d);
    if (!peers.length) { const none = document.createElement('p'); none.className = 'social-note'; none.textContent = 'Nobody else is in the world right now.'; near.appendChild(none); }
    for (const { id, p, d } of peers) {
      const row = document.createElement('div'); row.className = 'near-row';
      const nm = document.createElement('span'); nm.textContent = (p.name || 'Explorer') + ' · ' + Math.max(1, Math.round(d)) + ' blocks away'; row.appendChild(nm);
      const tb = document.createElement('button'); tb.className = 'tbtn'; tb.textContent = '🤝 Trade'; tb.disabled = d > 6 || !!social || !!duel; tb.onclick = () => startSocial('trade', id, p.name);
      const db = document.createElement('button'); db.className = 'tbtn'; db.textContent = '⚔️ Duel'; db.disabled = d > 6 || !!social || !!duel; db.onclick = () => startSocial('duel', id, p.name);
      row.appendChild(tb); row.appendChild(db); near.appendChild(row);
    }
    const note = document.createElement('p'); note.className = 'social-note';
    note.textContent = 'Walk within 6 blocks of a player to trade or duel. This world is shared: everything built here stays for everyone until someone breaks it.';
    near.appendChild(note);
    profile.appendChild(near);
  }
  body.appendChild(profile);
  const chest=document.createElement('section');chest.className='wardrobe-chest';
  const progress=L.chestProgress(S),opened=S.wardrobe.freeClaimed;
  chest.innerHTML=`<div class="chest-top">${itemArt('coin_chest','🎁')}<div><h3>${opened?'Explorer chest':'Welcome chest'}</h3><p>${opened?'Mine 100 blocks for another free chest.':'Your first outfit is free.'}</p></div></div>
    <div class="rarity-odds">${L.RARITIES.map(r=>`<span style="--rarity:${r.color}"><b>${r.name}</b>${r.chance}%</span>`).join('')}</div>
    <div class="qbar"><div style="width:${progress/L.FREE_CHEST_GOAL*100}%"></div></div><p>One outfit per chest. Duplicate: 50 game coins. Free only.</p>`;
  const roll=document.createElement('button');roll.className='profile-action';roll.disabled=!wardrobeReady||progress<L.FREE_CHEST_GOAL;
  roll.textContent=!wardrobeReady?'Loading wardrobe…':roll.disabled?`${progress} / ${L.FREE_CHEST_GOAL} blocks mined`:'Open free chest';
  roll.onclick=()=>{if(!wardrobeReady)return;roll.disabled=true;const result=L.rollOutfit(S);if(!result)return;S.playerName=L.cleanName(name.value);persistWardrobe();sfx.chest();renderProfile();
    const reward=document.createElement('div');reward.className='wardrobe-reward';reward.style.setProperty('--rarity',result.rarity.color);
    reward.innerHTML=`${outfitPreview(result.outfit)}<div><b>${result.rarity.name} · ${result.outfit.name}</b><p>${result.duplicate?'Duplicate · +50 game coins':result.rarity.description}</p></div>`;
    if(!result.duplicate){const equip=document.createElement('button');equip.className='buy';equip.textContent='Equip';equip.onclick=()=>equipWardrobe(result.outfit.id);reward.appendChild(equip);}body.insertBefore(reward,body.firstChild);
    if(tg?.HapticFeedback)try{tg.HapticFeedback.notificationOccurred('success');}catch(e){}
  };chest.appendChild(roll);body.appendChild(chest);
  const h=document.createElement('h3');h.className='section-label';h.textContent='Your wardrobe';body.appendChild(h);
  const grid=document.createElement('div');grid.className='wardrobe-grid';
  const base={...SKINS.default,id:'default',name:'Explorer',rarity:'common'};
  const legacy=['knight','ninja','royal','holly'].filter(id=>L.ownsOutfit(S,id)).map(id=>({...SKINS[id],id,name:id[0].toUpperCase()+id.slice(1),rarity:'common'}));
  if(S.owned.skin_holly){
   const festive=legacy.find(o=>o.id==='holly');
   if(festive)festive.name='Holly Courier';
  }
  for(const o of [base,...legacy,...L.OUTFITS]){
    const tier=L.RARITIES.find(r=>r.id===o.rarity),owned=L.ownsOutfit(S,o.id);
    const card=document.createElement('div');card.className='wardrobe-item';card.style.setProperty('--rarity',tier.color);
    card.innerHTML=`<span class="rarity-tag">${tier.name}</span>${outfitPreview(o)}<b>${o.name}</b><small>${tier.description}</small>`;
    const b=document.createElement('button');b.className='buy';b.textContent=S.skin===o.id?'Equipped':owned?'Equip':'Locked';b.disabled=!owned||S.skin===o.id;b.onclick=()=>equipWardrobe(o.id);card.appendChild(b);grid.appendChild(card);
  }body.appendChild(grid);
  // excite-v1: level milestones — what play alone unlocks, and what is next
  L.ensureMilestones(S);
  const msCard=document.createElement('section');msCard.className='profile-card';
  const lv=L.levelForXp(S.xp||0), nxMs=L.nextMilestone(S);
  msCard.innerHTML=`<h3>🏅 Level ${lv.level} rewards</h3>`+
    L.MILESTONES.map(m=>`<p>${S.milestones && S.milestones[m.level] ? '✅' : '🔒'} ${m.icon} ${m.name} · Level ${m.level}</p>`).join('')+
    (nxMs?`<p>Next: ${nxMs.icon} ${nxMs.name} at Level ${nxMs.level} · ${lv.into}/${lv.need} XP towards Level ${lv.level+1}</p>`:'<p>All level rewards unlocked!</p>');
  body.appendChild(msCard);
  // fun2: weekly leaderboard card (blocks mined this week)
  submitWeekly();
  const lbCard=document.createElement('section');lbCard.className='profile-card';
  const myWeek=L.weekProgress(S);
  let lbHtml=`<h3>🏆 Weekly leaderboard</h3><p>Most blocks mined this week · a fresh board every Monday (UTC) · friendly only, no prizes</p><p>You: <b>${myWeek}</b> blocks mined${weeklyBoard&&weeklyBoard.me&&weeklyBoard.me.rank?' · #'+weeklyBoard.me.rank+' of '+weeklyBoard.total:''}</p>`;
  if(weeklyBoard&&weeklyBoard.top&&weeklyBoard.top.length){
    lbHtml+=weeklyBoard.top.map((e,i)=>`<p>${i+1}. ${e.you?'<b>':''}${e.role?'<span class="staff-name staff-'+e.role+'">'+L.roleBadge(e.role)+' ':''}${e.name}${e.role?'</span>':''} · ${e.score}${e.you?'</b>':''}</p>`).join('');
  } else {
    lbHtml+=`<p>${inTelegram?'The board fills in as players submit their week.':'Open BlockCraft inside Telegram to join the board.'}</p>`;
  }
  lbCard.innerHTML=lbHtml;
  body.appendChild(lbCard);
  const store=document.createElement('button');store.className='profile-action secondary';store.textContent='Shop · guaranteed outfit chests';store.onclick=()=>{shopTab='outfits';renderShop();openSheet('sheet-shop');};body.appendChild(store);
  const events=document.createElement('button');events.className='profile-action secondary';events.textContent='🎁 Event gifts'+(gmReady?' · GM':'');events.onclick=()=>{shopTab='events';renderShop();openSheet('sheet-shop');syncEvents();};body.appendChild(events);
  scrollRestore(body,keepTop);
}
function renderOutfitStore(body) {
  const title=document.createElement('h3');title.className='section-label';title.textContent='Guaranteed outfit chests';body.appendChild(title);
  const desc=document.createElement('p');desc.className='wardrobe-note';desc.textContent='Choose a guaranteed outfit or the optional Lucky chest. All outfits can also be found in free chests.';body.appendChild(desc);
  const lucky=document.createElement('section');lucky.className='wardrobe-chest';
  lucky.innerHTML=`<div class="chest-top">${itemArt('coin_chest','🎁')}<div><h3>Lucky outfit chest</h3><p>One random outfit · 20 Stars</p></div></div><div class="rarity-odds">${L.RARITIES.map(r=>`<span style="--rarity:${r.color}"><b>${r.name}</b>${r.chance}%</span>`).join('')}</div><p>Duplicate: 50 game coins. No cash value or trading. One approved purchase per 7 days. Available only for eligible verified adults where permitted.</p>`;
  const luckyBuy=document.createElement('button');luckyBuy.className='profile-action';luckyBuy.disabled=!gmReady||eventBusy;luckyBuy.textContent=gmReady?'👑 Open GM Lucky chest · FREE':'Stars checkout unavailable';luckyBuy.onclick=()=>claimGM('event_lucky');lucky.appendChild(luckyBuy);renderFreeShopChest(lucky);body.appendChild(lucky);
  for(const item of L.WARDROBE_OFFERS){
    const o=L.outfitById(item.grant.skin),tier=L.RARITIES.find(r=>r.id===o.rarity),owned=L.ownsOutfit(S,o.id);
    const card=document.createElement('div');card.className='outfit-store-card';card.style.setProperty('--rarity',tier.color);
    card.innerHTML=`${outfitPreview(o)}<div class="tx"><span class="rarity-tag">${tier.name}</span><b>${o.name}</b><small>${tier.description}</small><small>Guaranteed · one outfit</small></div>`;
    const b=document.createElement('button');b.className='buy';b.textContent=owned?(S.skin===o.id?'Equipped':'Equip'):'⭐ '+item.stars;
    b.disabled=owned?S.skin===o.id:(gmReady?eventBusy:checkoutPending);
    if(gmReady&&!owned)b.textContent='👑 FREE';
    b.onclick=()=>{if(owned){S.skin=o.id;refreshAvatar();persistWardrobe();renderShop();}else if(gmReady){claimGM(item.id);}else{buyItem(item,b);}};card.appendChild(b);body.appendChild(card);
  }
  const note=document.createElement('p');note.className='wardrobe-note';note.textContent='Guaranteed outfit, delivered to your account after payment. Free discovery chests are also available.';body.appendChild(note);
}

// ---- Server-authenticated GM and gift events ------------------------------
let eventReady=false, gmReady=false, eventBusy=false, eventSyncPromise=null, lastGift=null;
let giftPrefill='';
try {
  const start=tg?.initDataUnsafe?.start_param||new URLSearchParams(location.search).get('tgWebAppStartParam')||'';
  if(/^gift_[A-Z0-9]{12}$/i.test(start))giftPrefill=start.slice(5).toUpperCase();
}catch(e){}
// ---- Player counter: one signed check-in per game start -------------------
let playersTotal=null;
async function trackPlayer(){
  if(!inTelegram)return;
  try{
    const response=await fetch('./api/players',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
      body:JSON.stringify({initData:tg.initData}),signal:AbortSignal.timeout(10000)});
    if(!response.ok)return;
    const data=await response.json();
    if(Number.isSafeInteger(data.players)){playersTotal=data.players;
      if($('sheet-profile').classList.contains('open'))renderProfile();}
  }catch(e){/* counter is best-effort; the game never waits on it */}
}
/* fun2: weekly leaderboard — submit my blocks-mined-this-week (the
   baseline pattern in L.weekProgress) with the signed initData; the
   server board answers with the top 10 + my rank. Best-effort like
   the player counter: the game never waits on it. Submits at boot,
   when the profile opens, and at most every 5 minutes while the
   score keeps growing. */
let weeklyBoard = null, weeklySubmittedAt = 0, weeklyLastScore = -1;
async function submitWeekly(force) {
  if (!inTelegram) return;
  const score = L.weekProgress(S);
  const nowMs = Date.now();
  if (!force && score === weeklyLastScore && nowMs - weeklySubmittedAt < 300000) return;
  weeklySubmittedAt = nowMs; weeklyLastScore = score;
  try {
    const response = await fetch('./api/leaderboard', { method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
      body: JSON.stringify({ action: 'submit', initData: tg.initData, name: L.cleanName(S.playerName) || (tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.first_name) || '', score }),
      signal: AbortSignal.timeout(10000) });
    if (!response.ok) return;
    const data = await response.json();
    if (data && data.ok) { weeklyBoard = data; if ($('sheet-profile').classList.contains('open')) renderProfile(); }
  } catch (e) { /* leaderboard is best-effort; the game never waits on it */ }
}
async function eventRequest(action,extra={}) {
  if(!inTelegram)throw Error('Open BlockCraft in Telegram');
  const response=await fetch('./api/events',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
    body:JSON.stringify({action,initData:tg.initData,...extra}),signal:AbortSignal.timeout(10000)});
  let result;try{result=await response.json();}catch(e){throw Error('Event service unavailable');}
  if(!response.ok)throw Error(result.error||'Event service unavailable');
  return result;
}
function applyEventReceipts(receipts) {
  let n=0,skin=S.skin,tool=S.tool;
  for(const r of Array.isArray(receipts)?receipts:[])if(L.applyEventReceipt(S,r))n++;
  if(n){if(skin!==S.skin)refreshAvatar();if(tool!==S.tool)heldKey='';refreshAll();saveNow();}
  return n;
}
function redrawEventUI(){
  if($('sheet-shop').classList.contains('open'))renderShop();
  if($('sheet-profile').classList.contains('open'))renderProfile();
}
async function syncEvents(show=false){
  if(!inTelegram)return;
  if(eventSyncPromise)return eventSyncPromise;
  eventSyncPromise=(async()=>{
    try{const data=await eventRequest('sync');eventReady=true;gmReady=data.gm===true;const gifts=data.receipts.filter(r=>r.direct&&!Object.hasOwn(S.eventReceipts||{},r.id));
    const n=applyEventReceipts(data.receipts);
    if(gifts.length){
     const item=L.EVENT_ITEMS.find(i=>i.id===gifts[0].sku);
     sfx.chest();banner('🎁 '+'GM gift'+' · '+(item?.name||'Gift')+(gifts.length>1?' +'+(gifts.length-1):''));
    }
    if(show)toast(n?'Gifts restored':'Gift history synced');}
    catch(e){eventReady=false;gmReady=false;if(show)toast(e.message);}
    finally{eventSyncPromise=null;redrawEventUI();}
  })();
  return eventSyncPromise;
}
function requestId(){
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
}
async function claimGM(sku){
  if(!gmReady||eventBusy)return;eventBusy=true;redrawEventUI();
  try{const data=await eventRequest('self',{sku,requestId:requestId()});applyEventReceipts([data.receipt]);const reward=L.outfitById(data.receipt.reward);sfx.chest();banner(reward?'GM gift · '+reward.name:'GM item added');}
  catch(e){toast(e.message);await syncEvents();}
  finally{eventBusy=false;redrawEventUI();}
}
function giftUrl(code){return 'https://t.me/BlockCraftGame_bot?startapp=gift_'+code;}
function showGiftResult(container){
  if(!lastGift)return;
  const panel=document.createElement('div');panel.className='gift-result';
  const label=document.createElement('b');label.textContent='Gift code: '+lastGift.code;panel.appendChild(label);
  const info=document.createElement('p');info.textContent=lastGift.limit+' claim(s) · expires '+new Date(lastGift.expiresAt).toLocaleDateString();panel.appendChild(info);
  const input=document.createElement('input');input.readOnly=true;input.value=giftUrl(lastGift.code);input.setAttribute('aria-label','Gift link');panel.appendChild(input);
  const share=document.createElement('button');share.className='profile-action';share.textContent='Share free gift on Telegram';
  share.onclick=()=>{try{tg.openTelegramLink('https://t.me/share/url?url='+encodeURIComponent(giftUrl(lastGift.code))+'&text='+encodeURIComponent('Free BlockCraft event gift! Open the game and claim your reward.'));}catch(e){toast('Copy the gift link above');}};
  panel.appendChild(share);container.appendChild(panel);
}
let presenceDue=0,presenceBusy=false,playerTag='',liveSending=false;
async function pulsePlayer(){
 if(!inTelegram||!startedPlaying||document.hidden||presenceBusy||Date.now()<presenceDue)return;
 presenceBusy=true;presenceDue=Date.now()+25000;
 try{
  const result=await eventRequest('pulse',{name:L.cleanName(S.playerName)||defaultMpName,level:levelNow(),mid:mpMyId});
  playerTag=result.tag;
  // fun7o: staff appearance — the server resolved roles from the
  // VERIFIED telegram id behind this signed pulse; adopt them
  // verbatim (validated shapes only) and re-badge the world.
  const newRole=result.role==='gm'||result.role==='gs'?result.role:null;
  const newStaff=L.staffRoleMap(result.staff);
  const staffChanged=newRole!==staffRole||JSON.stringify(newStaff)!==JSON.stringify(staffPeers);
  staffRole=newRole;staffPeers=newStaff;
  if(staffChanged)for(const id in mpPeers)applyPeerStaff(mpPeers[id]);
  applyHeroStaff();
  if(result.latest&&!Object.hasOwn(S.eventReceipts||{},result.latest))await syncEvents();
 }catch{presenceDue=Date.now()+30000}
 finally{presenceBusy=false}
}
function directPanel(body){
 const card=document.createElement('section');
 card.className='profile-card gm-card';body.appendChild(card);
 function row(kind,text,parent=card){
  const node=document.createElement(kind);node.textContent=text;parent.appendChild(node);return node;
 }
 function button(text,click,primary=false,parent=card){
  const node=row('button',text,parent);node.className='profile-action'+(primary?'':' secondary');
  node.onclick=click;return node;
 }
 const heading=row('h3','👑 Gift online players');
 const panel=row('div','');
 const reset=()=>{panel.innerHTML='';};
 const describe=p=>p.name+' #'+p.handle.slice(0,6).toUpperCase()+' · Lv '+p.level;
 function notice(text){const n=row('p',text,panel);n.setAttribute('role','status');return n}
 let query='',offset=0;
 async function list(){
  reset();notice('Finding players…');
  let data;
  try{data=await eventRequest('online',{query,offset})}
  catch(e){reset();notice(e.message);button('Retry',list,true,panel);return}
  reset();
  notice('1. Select a player'+' · '+data.total);
  const search=row('input','',panel);search.value=query;search.maxLength=16;
  search.placeholder='Nickname or short tag';
  const reload=()=>{query=search.value.trim().replace(/^#/,'');offset=0;list()};
  search.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();reload()}};
  button('🔎 Search / refresh',reload,false,panel);
  if(!data.players.length)notice('No other players found. Only Telegram players active within 60 seconds appear.');
  for(const p of data.players){
   const b=button('🟢 '+describe(p)+'  ›',()=>choose(p),false,panel);b.style.textAlign='left';
  }
  if(offset>0)button('← '+'Previous',()=>{offset=Math.max(0,offset-40);list()},false,panel);
  if(offset+40<data.total)button('Next'+' →',()=>{offset+=40;list()},false,panel);
 }
 function choose(p){
  reset();notice('🟢 '+describe(p));
  button('← Change player',list,false,panel);
  notice('2. Select a gift');
  const select=row('select','',panel);select.setAttribute('aria-label','Gift');
  const first=row('option','Choose an item…',select);first.value='';
  const items=[...L.EVENT_ITEMS].sort((a,b)=>Number(b.id.startsWith('event_'))-Number(a.id.startsWith('event_')));
  for(const item of items){
   const label=item.id==='event_lucky'?'🎁 Lucky Box · random outfit':item.id==='event_starter'?'🎒 Explorer gift pack':(item.icon||'🎁')+' '+item.name;
   const o=row('option',label,select);o.value=item.id;
  }
  const summary=notice(''),status=notice('');
  let pending=null;
  const send=button('Send gift · free',async()=>{
   if(!pending||liveSending||!gmReady||send.disabled)return;
   liveSending=true;send.disabled=select.disabled=true;
   const back=panel.querySelector('button');back.disabled=true;
   status.textContent='Sending…';
   try{
    await eventRequest('give',pending);
    const item=items.find(i=>i.id===pending.sku);
    reset();notice('✅ '+describe(p)+' · '+item.name);
    notice('Credited. The player receives it automatically.');
    button('Another gift',list,true,panel);
   }catch(e){
    status.textContent=e.message;send.disabled=false;back.disabled=false;
    send.textContent='Retry same gift';
   }finally{liveSending=false}
  },true,panel);
  send.disabled=true;
  select.onchange=()=>{
   const item=items.find(i=>i.id===select.value);
   pending=item?{handle:p.handle,name:p.name,sku:item.id,requestId:requestId()}:null;
   send.disabled=!item;
   summary.textContent=item?item.name+' → '+describe(p):'';
  };
 }
 button('🟢 Online players',list,true,panel);
}
function renderEventStore(body){
  if(gmReady)directPanel(body);
  const card=document.createElement('section');card.className='profile-card gift-card';card.innerHTML='<h3>Event gifts</h3><p>Claim a free gift from a BlockCraft event. No Stars required.</p>';
  const input=document.createElement('input');input.placeholder='12-character gift code';input.maxLength=12;input.autocomplete='off';input.value=giftPrefill;input.setAttribute('aria-label','Gift code');card.appendChild(input);
  const claim=document.createElement('button');claim.className='profile-action';claim.textContent=eventReady?'Redeem free gift':'Gift service not connected';claim.disabled=!eventReady||eventBusy;
  claim.onclick=async()=>{if(eventBusy)return;giftPrefill=input.value.trim().toUpperCase();eventBusy=true;claim.disabled=true;
    try{const data=await eventRequest('claim',{code:giftPrefill});const n=applyEventReceipts([data.receipt]);const reward=L.outfitById(data.receipt.reward);sfx.chest();banner(n?(reward?'Gift unlocked: '+reward.name:'Gift unlocked!'):'Gift already collected');giftPrefill='';}
    catch(e){toast(e.message);}
    finally{eventBusy=false;redrawEventUI();}
  };card.appendChild(claim);
  const refresh=document.createElement('button');refresh.className='profile-action secondary';refresh.textContent='Restore gifts / check access';refresh.disabled=eventBusy;refresh.onclick=()=>syncEvents(true);card.appendChild(refresh);
  body.appendChild(card);
  if(!gmReady)return;
  const gm=document.createElement('section');gm.className='profile-card gm-card';gm.innerHTML='<h3>👑 Game Master</h3><p>All grants are free. The server verifies your GM account and records every grant.</p>';
  const sku=document.createElement('select');sku.setAttribute('aria-label','Event reward');
  for(const item of L.EVENT_ITEMS){const o=document.createElement('option');o.value=item.id;o.textContent=item.name;sku.appendChild(o);}
  gm.appendChild(sku);
  const self=document.createElement('button');self.className='profile-action';self.textContent='Grant to me · FREE';self.disabled=eventBusy;self.onclick=()=>claimGM(sku.value);gm.appendChild(self);
  const label=document.createElement('label');label.textContent='Maximum players (1–1000)';gm.appendChild(label);
  const limit=document.createElement('input');limit.type='number';limit.min=1;limit.max=1000;limit.value=20;gm.appendChild(limit);
  const durLabel=document.createElement('label');durLabel.textContent='Valid for (days, 1–30)';gm.appendChild(durLabel);
  const days=document.createElement('input');days.type='number';days.min=1;days.max=30;days.value=7;gm.appendChild(days);
  const targetLabel=document.createElement('label');targetLabel.textContent='Optional recipient Telegram ID (single gift)';gm.appendChild(targetLabel);
  const target=document.createElement('input');target.type='text';target.inputMode='numeric';target.placeholder='Leave blank for a public event';gm.appendChild(target);
  const create=document.createElement('button');create.className='profile-action';create.textContent='Create free event gift';create.disabled=eventBusy;
  create.onclick=async()=>{if(eventBusy)return;eventBusy=true;create.disabled=true;
    try{lastGift=await eventRequest('create',{sku:sku.value,limit:target.value.trim()?1:Number(limit.value),days:Number(days.value),recipient:target.value.trim()});toast('Gift code created');}
    catch(e){toast(e.message);}finally{eventBusy=false;redrawEventUI();}
  };gm.appendChild(create);showGiftResult(gm);body.appendChild(gm);
}
function renderFreeShopChest(lucky){
  const progress=L.chestProgress(S),b=document.createElement('button');b.className='profile-action secondary';
  b.disabled=!wardrobeReady||progress<L.FREE_CHEST_GOAL;
  b.textContent=!wardrobeReady?'Loading wardrobe…':b.disabled?'Free chest · '+progress+' / '+L.FREE_CHEST_GOAL+' blocks':'Open free Lucky chest';
  b.onclick=()=>{if(!wardrobeReady)return;const r=L.rollOutfit(S);if(!r)return;if(!r.duplicate){S.skin=r.outfit.id;refreshAvatar();}persistWardrobe();refreshAll();sfx.chest();banner(r.rarity.name+' · '+r.outfit.name+(r.duplicate?' · +50 coins':''));renderShop();};
  lucky.appendChild(b);
}

// ---- main loop -------------------------------------------------------------------
let last = performance.now(), walkCycle = 0, hintShown = false;
/* stuck-fix-v2: the one guaranteed exit. Embedded body: smallest
   push-out, then the spiral rescue. Not embedded (wedged in a pocket
   where every swept move is blocked — Mark's Grinch case): surface
   rescue, spiral columns radius <=6, preferring the open surface.
   Returns true when the body actually moved to open ground. */
/* spawn-fix-v1: free, no-penalty rescue to the (sealed) spawn pad —
   the guaranteed exit when the local surface rescue cannot find open
   ground within its spiral (deep pit, pocket cave). */
function respawnToSpawn() {
  if (!world || !world.spawn) return false;
  const sy = L.surfaceY(world.data, Math.floor(world.spawn.x), Math.floor(world.spawn.z));
  player.pos.set(world.spawn.x, (sy >= 0 ? sy + 1 : world.spawn.y) + 0.02, world.spawn.z);
  player.vel.set(0, 0, 0); player.knock = null;
  stuckTracker.reset();
  toast('🆘 Back to spawn — no penalty');
  return true;
}
function doUnstuck(manual) {
  let d = -1;
  if (collides(player.pos)) {
    d = L.depenetrate(getPlayerPhys, player.pos);
    if (d < 0) d = L.rescuePosition(getPlayerPhys, player.pos);
  }
  if (d < 0.4) {
    const d2 = L.rescuePosition(getPlayerPhys, player.pos, undefined, undefined, { surface: true });
    if (d2 > d) d = d2;
  }
  if (d >= 0.4) {
    player.vel.set(0, 0, 0); player.knock = null;
    stuckTracker.reset();
    toast('🛟 Unstuck — back in the open!');
    if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');
    return true;
  }
  /* spawn-fix-v1: local rescue found nothing — fall back to the
     guaranteed spawn-pad exit instead of leaving the player wedged. */
  if (!manual || collides(player.pos)) return respawnToSpawn();
  if (manual) toast('🛟 Not stuck — open ground right here');
  return false;
}
/* void-fix-v1: guaranteed void exit, no penalty, no item loss.
   Feet below y=0 means outside every world (bedrock top is y=1,
   the realm floor y=11) — back to the last safe ground when it is
   still free, else the sealed spawn pad. Replaces the old y<-6
   sky-only teleport that let the player fall ~7 blocks BELOW the
   world through empty darkness first. */
function voidCheck() {
  const vt = L.voidTarget(getPlayerPhys, player.pos, lastSafePos);
  if (!vt) return false;
  if (vt === 'spawn') return respawnToSpawn();
  player.pos.set(vt.x, vt.y + 0.02, vt.z);
  player.vel.set(0, 0, 0); player.knock = null;
  stuckTracker.reset();
  toast('🕳️ Caught you — back on solid ground!');
  return true;
}
function setUnstuckBtn(show) {
  if (show === unstuckBtnShown) return;
  unstuckBtnShown = show;
  const b = $('btn-unstuck'); if (b) b.classList.toggle('show', show);
}
function step(now) {
  requestAnimationFrame(step);
  if(fishTimer&&!document.hidden)fishTimer();
  if(inTelegram&&startedPlaying&&!document.hidden&&Date.now()>=presenceDue&&!presenceBusy)pulsePlayer();
  if(room&&!document.hidden&&!busyRoom&&Date.now()>nextSync&&$('sheet-craft').classList.contains('open')&&$('team-feed'))realm('sync');
  if (document.hidden || $('loading').style.display !== 'none' || document.querySelector('.sheet.open')) {
    last = now; perfFrames = 0; perfElapsed = 0;
    return;
  }
  const frameMs = now - last;
  if (frameMs > 0 && frameMs < 250) {
    perfFrames++; perfElapsed += frameMs;
    if (perfElapsed >= 3000) {
      const fps = perfFrames * 1000 / perfElapsed;
      slowWindows = fps < 27 ? slowWindows + 1 : 0;
      fastWindows = fps > 48 ? fastWindows + 1 : 0;
      const next = slowWindows >= 2 ? Math.max(minPixelRatio, pixelRatio - .15)
        : fastWindows >= 3 ? Math.min(maxPixelRatio, pixelRatio + .1) : pixelRatio;
      if (Math.abs(next - pixelRatio) > .01) {
        pixelRatio = next; renderer.setPixelRatio(pixelRatio); slowWindows = fastWindows = 0;
      }
      perfFrames = 0; perfElapsed = 0;
    }
  }
  /* jump-fix-v3: physics gets up to 120 ms of real time in substeps, so
     a phone at 5-10 fps in the 112x112 world no longer runs in slow
     motion and eats jump presses between frames. Visual dt stays capped. */
  const physDt = Math.min(0.12, (now - last) / 1000);
  let dt = Math.min(0.05, physDt); last = now;
  const sunH = updateSky(dt);
    if(S.worldKind.startsWith('wild-')&&player.pos.x>110&&player.pos.y>9){
    const nextRegion=Number(S.worldKind.slice(5))+1;
    loadWorld('wild-'+nextRegion);banner(regions[(nextRegion-1)%4]+' · '+nextRegion);
  }
  if(room&&room.hp>0&&raidModel){
   raidModel.rotation.y=now*.001;raidModel.position.y=14+Math.sin(now*.003)*.5;
   if((breakHeld||keys.KeyX)&&!busyRoom&&now>nextStrike&&player.pos.distanceTo(raidModel.position)<reach()+1&&aimedAt(raidModel.position)){
    nextStrike=now+5000;combatUntil=now+8000;burst(56,14,57,0xff8422,24,3);realm('strike');
   }
  }
  if(room&&!busyRoom&&Date.now()>nextSync)realm('sync');
  matWater.color.setHSL(.52+.016*Math.sin(now*.001),.64,.8);
  const fighting=camp().adaptive!==false&&(!!king||now<combatUntil);
  if(fighting!==adaptiveCombat){adaptiveCombat=fighting;musicPlayer?.combat?.(fighting,AC);}

  // movement input
  let mx = joyVec.x, mz = joyVec.y;
  if (keys.KeyW || keys.ArrowUp) mz -= 1;
  if (keys.KeyS || keys.ArrowDown) mz += 1;
  if (keys.KeyA || keys.ArrowLeft) mx -= 1;
  if (keys.KeyD || keys.ArrowRight) mx += 1;
  const movingPre = Math.hypot(mx, mz) > 0.12;
  const sneaking=careful&&!player.fly;
  const sprint = !sneaking&&(keys.ShiftLeft || sprinting) && mz < -0.3 ? L.SPRINT_SPEED / L.WALK_SPEED : 1;
  mx*=sneaking?1:motionProfile().side;
  // gameplay-v1 speeds: walk 5.4 / sprint 8.91 / sneak 2.1 b/s
  const speed = (sneaking?L.SNEAK_SPEED:player.fly ? 11 : L.WALK_SPEED) * sprint * (player.fly ? 1 : L.outfitBonus(S).speed);
  const targetFov = L.fovForAspect(camera.aspect, sprint > 1 && movingPre);
  if (Math.abs(camera.fov - targetFov) > 0.2) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 7);
    camera.updateProjectionMatrix();
  }
  if (yawT !== null) {  // smoothed look
    const follow=motionProfile()===motionProfiles.classic?Math.min(1,dt*22):1-Math.exp(-62*dt);
    player.yaw += (yawT - player.yaw) * follow;
    player.pitch += (pitchT - player.pitch) * Math.min(1, dt * 22);
  }
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  let vx = (-sin * -mz + cos * mx) * speed;
  let vz = (-cos * -mz - sin * mx) * speed;
  const moving = Math.hypot(mx, mz) > 0.12;
  if (moving) walkCycle += dt * 9 * Math.min(1.4, speed / L.WALK_SPEED); // stride follows speed

  const physSteps = Math.max(1, Math.ceil(physDt / 0.02));
  for (let physI = 0; physI < physSteps; physI++) {
  const dt = physDt / physSteps;
  const swim = inWater() && !player.fly;
  const jumpWanted = jumpHeld || keys.Space || performance.now() < jumpBufferUntil;
  if (player.fly) {
    /* fun7i: altitude answers ONLY to the fly inputs — the UP/DOWN
       buttons (flyUpHeld/flyDownHeld) and their keyboard equivalents
       (Space = up, C / Shift = down). jumpHeld is deliberately NOT a
       fly input any more: it is a momentary tap state with a buffer,
       and feeding it into the fly velocity turned every stray jump
       press into ~2 blocks of climb while building (Mark's video,
       2026-12-30: the altitude counter walked 6 -> 11 untouched). */
    const targetVy = L.flyTargetVy(flyUpHeld || keys.Space,
                                   flyDownHeld || keys.KeyC || keys.ShiftLeft);
    player.vel.y += (targetVy - player.vel.y) * Math.min(1, dt * 10);
  } else if (swim) {
    // water-fix-v1: hold JUMP = swim up, release = gentle sink / float at surface
    const wantUp = jumpHeld || keys.Space || performance.now() < jumpBufferUntil;
    let targetVy = wantUp ? 4.8 : (headInWater() ? -1.7 : -0.25);
    if (airLeft <= 0) targetVy = Math.max(targetVy, 3.6);   // out of air: float up, no death
    player.vel.y += (targetVy - player.vel.y) * Math.min(1, dt * 7);
  } else if (L.onLadder(getPlayerPhys, player.pos)) {
    /* fun7: ladders — hold JUMP (or push the joystick up) to climb,
       DOWN / joystick down to descend, otherwise hang in place. */
    const up = jumpHeld || keys.Space || joyVec.y < -0.55;
    const down = keys.ShiftLeft || keys.KeyS || keys.ArrowDown || joyVec.y > 0.55;
    const targetVy = up ? 3.4 : down ? -3.4 : 0;
    player.vel.y += (targetVy - player.vel.y) * Math.min(1, dt * 12);
  } else {
    player.vel.y = Math.max(-42, player.vel.y - L.GRAVITY * dt);   // terminal velocity (collision-fix-v1)
    if (jumpWanted) tryJump();
  }
  player.onGround = false;
  const wasGround = step._ground;
  /* move-fix-v1: Minecraft movement. No auto-step on land (a 1-block
     ledge or leaf block needs a jump — the old auto-step popped Mark
     up canopies), ground-snap down small drops so feet stay glued
     instead of falling between blocks, knockback velocity integrated
     through the same swept collision so a spider hit can never shove
     the player through a wall. Water climb-out keeps its 1-block step
     while holding JUMP. */
  let mdx = (vx + (player.knock ? player.knock.x : 0)) * dt;
  let mdz = (vz + (player.knock ? player.knock.z : 0)) * dt;
  if (sneaking && wasGround && !swim && player.vel.y <= 0) {
    if (mdx && !safeStep('x', mdx)) mdx = 0;
    if (mdz && !safeStep('z', mdz)) mdz = 0;
  }
  const vyBefore = player.vel.y;
  const mv = L.moveBody(getPlayerPhys, player.pos, mdx, player.vel.y * dt, mdz, {
    grounded: wasGround || swim,
    // mech-fix-v1 step height 0.6 on land (slab auto-step; a full
    // 1-block ledge still needs a jump), water climb-out keeps 1.02
    stepHeight: swim && (jumpHeld || keys.Space) ? 1.02 : (!player.fly && !swim ? L.STEP_H : 0),
    snapDown: !player.fly && !swim && wasGround && player.vel.y <= 0 ? 0.55 : 0,
  });
  player.onGround = mv.onGround;
  if (mv.hitY) player.vel.y = 0;
  if (player.knock) {
    const decay = Math.exp(-6 * dt);
    player.knock.x *= decay; player.knock.z *= decay;
    if (Math.hypot(player.knock.x, player.knock.z) < 0.05) player.knock = null;
  }
  step._ground = player.onGround;
  if (player.onGround) {
    if (!step._wasGround && vyBefore < -4) step._landDip = Math.min(0.16, -vyBefore * 0.012);
    lastGroundAt = performance.now();
  }
  step._wasGround = player.onGround;
  /* void-fix-v1: substep-level void guard + safe-ground tracking.
     Feet below y=0 = outside every world; rescue in the SAME substep
     so the overshoot is under a block, not a long fall through
     darkness. lastSafePos refreshes on every grounded frame. */
  if (player.pos.y < 0) { voidCheck(); break; }
  /* Grounded-ISH, not just onGround: tryJump's standingProbe lets a
     bunny-hopping player re-jump up to 0.4 above the floor, so a
     hopping player may never set onGround (proven in sim). The probe
     is the game's own ground test — record the safe spot whenever it
     (or true contact) says ground is underfoot and we are not rising
     from a jump. Without this, lastSafePos goes stale exactly for
     the hopping player the void/pit guards exist to protect. */
  if (!player.fly && (player.onGround || (player.vel.y <= 3 && standingProbe())))
    lastSafePos = { x: player.pos.x, y: player.pos.y, z: player.pos.z };
  // fall damage (friendly: capped, respawn at 0 hp)
  if (player.onGround && vyBefore < -17 && !player.fly && !swim)
    damage(Math.min(8, Math.floor((-vyBefore - 16) / 2.2)), 'fall');
  // footsteps per surface + hunger drain while moving
  if (moving && player.onGround) {
    step._stepAcc = (step._stepAcc || 0) + Math.hypot(vx, vz) * dt;
    if (step._stepAcc > 2.3) {
      step._stepAcc = 0;
      const under = getB(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.6), Math.floor(player.pos.z));
      sfx.step(matOf(under));
    }
    hungerT += dt * (sprint > 1 ? 2.2 : 1);
  }
  } // end physics substeps
  /* stuck-fix-v1: hard invariant — the body is NEVER left inside solid.
     Every frame: smallest push-out first (depenetrate, gentle); if the
     body is fully embedded (depenetrate finds nothing — Mark's
     underground stuck case) for >0.5 s, rescuePosition lifts it to the
     nearest air pocket/surface. Fly uses the same swept moveBody, so
     UP/DOWN can never push into blocks either. */
  if (collides(player.pos)) {
    /* fun7i: while flying the push-out is FLAT (horizontal only) —
       altitude is UP/DOWN-only, so a drift into his own build can
       never pop him up onto it. On land the classic smallest push
       (including up) is unchanged. */
    if (L.depenetrate(getPlayerPhys, player.pos, undefined, undefined,
                      player.fly ? { flat: true } : undefined) < 0) {
      step._embeddedT = (step._embeddedT || 0) + dt;
      if (step._embeddedT > 0.5 && L.rescuePosition(getPlayerPhys, player.pos) >= 0) {
        player.vel.set(0, 0, 0); player.knock = null;
        step._embeddedT = 0;
        toast('🛟 Rescued from inside a block!');
      }
    } else step._embeddedT = 0;
    if (player.vel.y < 0 && !collides(player.pos)) player.vel.y = 0;
  } else step._embeddedT = 0;
  /* stuck-fix-v2: no-progress rescue. Intent held (move / fly up-down /
     jump) but the body travelled <0.15 blocks in 0.8 s = wedged in a
     pocket or capped shaft where the AABB overlaps nothing, so the
     embed rescue above never fires. Surface rescue lifts him out;
     the Unstuck button appears at 0.4 s (suspect) and a long-press
     UP in fly mode (>0.6 s, no rise) triggers the same exit. */
  {
    /* fun5 (Mark 2026-12-28: "építés közben… egyszer csak elkezd
       repülni felfelé"): a player who is BUILDING holds the stick
       against the wall he is placing on — intent with zero travel,
       which is exactly the no-progress signature, and the pit check
       also matches a half-built corner (his own fresh walls are a
       rim >= 2 on every side). Both auto-rescues then popped him UP
       onto his structure, repeatedly, which reads as flying. A
       player actively placing or mining is working, not stuck: the
       auto-rescues stand down while he works. The manual Unstuck
       button and the inside-solid embed rescue are NOT gated. */
    const working = placeHeld || breakHeld || keys.KeyX || keys.KeyZ;
    const intentNow = !room && (moving || flyUpHeld || flyDownHeld || jumpHeld || !!keys.Space);
    const st = stuckTracker.update(physDt, intentNow, player.pos);
    setUnstuckBtn(st.suspect || collides(player.pos));
    /* fun7i: the no-progress AUTO-rescue no longer fires while
       FLYING. A flying builder holds the stick against his own wall
       with zero travel for seconds at a time — exactly the stuck
       signature — and the surface rescue then lifted him ON TOP of
       his structure, repeatedly, which reads as flying up by itself
       (the pit rescue below already excluded fly for the same
       reason). A flying player is never trapped: he has UP/DOWN,
       the long-press-UP latch rescue further down covers the capped
       shaft, and the manual Unstuck button always works. */
    if (!working && !player.fly && st.stuck && now > unstuckCooldownUntil) {
      unstuckCooldownUntil = now + 4000;
      doUnstuck(false);
    }
    /* void-fix-v1: pit rescue. The path-based tracker above can never
       fire while HOPPING (the hop itself accumulates path) — exactly
       what a player does at the bottom of a dug / blown / mined shaft.
       Net displacement over the window + the rim check (inPit) catch
       it: intent held, the body ended where it started, and every rim
       around the last grounded spot is >=2 above the feet while the
       jump apex is ~1.38. Excluded: fly, swimming (shore climb-out is
       slow by design), mining (overhead leaf work holds MINE — not a
       trap) and the realm room. */
    if (!st.stuck && st.windowDone && st.netH < 0.15 && now > unstuckCooldownUntil &&
        !room && !player.fly && !working && !inWater() &&
        lastSafePos && L.inPit(getPlayerPhys, lastSafePos)) {
      unstuckCooldownUntil = now + 4000;
      doUnstuck(false);
    }
    const upHeld = player.fly && (flyUpHeld || keys.Space);
    if (upHeld) {
      if (!flyUpLatch) flyUpLatch = { since: now, y: player.pos.y };
      else if (now - flyUpLatch.since > 600 && player.pos.y - flyUpLatch.y < 0.1 &&
               now > unstuckCooldownUntil) {
        unstuckCooldownUntil = now + 4000;
        flyUpLatch = { since: now, y: player.pos.y };
        doUnstuck(false);
      }
    } else flyUpLatch = null;
  }
  for (const n of npcs) {
    const dx = player.pos.x - n.g.position.x, dz = player.pos.z - n.g.position.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.001 && d < 0.62 && Math.abs(player.pos.y - n.g.position.y) < 1.8) { // move-fix-v1: 0.6 bodies
      // swept shove toward the ring, never a teleport through blocks
      const tx = n.g.position.x + dx / d * 0.62, tz = n.g.position.z + dz / d * 0.62;
      L.sweepAxis(getPlayerPhys, player.pos, 'x', tx - player.pos.x);
      L.sweepAxis(getPlayerPhys, player.pos, 'z', tz - player.pos.z);
    }
  }
  voidCheck(); // void-fix-v1: frame-level backstop (substep guard is primary)

  // camera
  const eye = eyePos();
  if (thirdPerson) {
    /* collision-fix-v2: voxel DDA boom (logic.js cameraBoom) — centre ray
       plus margin-offset rays, so the camera never enters a block or the
       ground, even with a wall right behind the player (boom can reach 0).
       Snap in instantly, ease back out. Anchor just above the eyes so a
       2-block doorway lintel is not inside the boom origin. */
    const anchor = eye.clone(); anchor.y += 0.1;
    const bd = lookDir().multiplyScalar(-1);
    const targetDist = L.cameraBoom(getB, anchor, bd, L.TP_CAM_DIST, 0.16); // mech-fix-v1 boom 4.0
    if (step._camDist === undefined || targetDist < step._camDist) step._camDist = targetDist;
    else step._camDist += (targetDist - step._camDist) * Math.min(1, dt * 6);
    const camDist = step._camDist;
    camera.position.copy(anchor).addScaledVector(bd, camDist);
    hero.visible = camDist > 1.1;
    hero.position.copy(player.pos);
    hero.rotation.y = player.yaw + Math.PI;
    const u = hero.userData, sw = moving ? Math.sin(walkCycle) * 0.5 : 0; // collision-fix-v2: feet stay in box
    u.legL.rotation.x = sw; u.legR.rotation.x = -sw;
    const jump=!player.onGround&&!player.fly;
    if(jump){u.legL.rotation.x=.46;u.legR.rotation.x=-.38}
    u.armL.rotation.x = sneaking&&shieldReady()&&!breakHeld&&!keys.KeyX?-1.48:jump?-.96:-sw;poseTool(u,sw,swingAmt,swingT<1?swingT:null,L.swingClearance(step._targetDist)); // mech-fix-v1 straight arm, wall-clearance damping, no twist
    hero.rotation.x=sneaking?.08:moving&&sprint>1?.08:0; // lean head stays in box
    hero.scale.set(.96,sneaking?.84:.96,.96); // move-fix-v1: model inside 0.6x1.8 box
    hero.position.y+=moving&&!jump?Math.abs(sw)*.02:0; // bob <= 0.01, feet/head stay in box
    u.head.rotation.x=-player.pitch*.38;
  } else {
    const bob = moving && player.onGround ? Math.sin(walkCycle * 2) * 0.045 : 0;
    step._landDip = Math.max(0, (step._landDip || 0) - dt * 0.55);
    step._jumpDip = Math.max(0, (step._jumpDip || 0) - dt * 0.4);
    camera.position.set(eye.x, eye.y + bob - step._landDip + step._jumpDip, eye.z);
    /* fp-clip-fix-v1: eye-clearance guard. Normal play keeps >=0.33 to any
       face (box r=0.30, ceiling 0.18); if a teleport/wedge/NPC push ever
       puts the eye closer than 0.16 to a solid face, pull the camera back
       along the view axis until clear, so the near plane (0.03) can never
       slice a block open on screen. */
    if (L.eyeClearance(getB, camera.position) < 0.14) {
      const back = lookDir().multiplyScalar(-1);
      for (let i = 0; i < 8 && L.eyeClearance(getB, camera.position) < 0.14; i++)
        camera.position.addScaledVector(back, 0.05);
    }
  }
  camera.lookAt(camera.position.clone().add(lookDir()));
  /* water-fix-v1: unmistakable underwater state */
  matWater.opacity = 0.76 + Math.sin(now * 0.0022) * 0.06;   // animated surface
  const camUnder = getB(Math.floor(camera.position.x), Math.floor(camera.position.y), Math.floor(camera.position.z)) === 17;
  if (camUnder !== step._camUnder) {
    step._camUnder = camUnder;
    if (camUnder !== step._camUnder) { step._camUnder = camUnder; $('underwater').style.display = camUnder ? 'block' : 'none'; } // perf-fix-v1
    if (camUnder) { scene.fog.near = 1; scene.fog.far = 17; }
    else { scene.fog.near = 42; scene.fog.far = 125; }
  }
  if (camUnder) {
    scene.background.setHex(0x0a4d9e); scene.fog.color.setHex(0x0a4d9e);
    if (Math.random() < dt * 7)   // rising bubbles around the camera
      burst(camera.position.x + (Math.random() - .5) * 1.6, camera.position.y - 0.6,
            camera.position.z + (Math.random() - .5) * 1.6, 0xbfe6ff, 1, 0.25, 0.55);
  }
  if (headInWater() && !player.fly) {
    airLeft = Math.max(0, airLeft - dt);
    if (airLeft <= 0 && !airToastShown) { airToastShown = true; toast('🫧 Out of air — floating up!'); }
  } else { airLeft = Math.min(20, airLeft + dt * 9); if (airLeft > 5) airToastShown = false; }
  const airBubbles = (headInWater() || airLeft < 19.5) ? Math.max(0, Math.ceil(airLeft / 2)) : -1;
  if (airBubbles !== step._airBubbles) { // perf-fix-v1: DOM only on change
    step._airBubbles = airBubbles;
    const airEl = $('airbar');
    airEl.style.display = airBubbles >= 0 ? 'block' : 'none';
    if (airBubbles >= 0) airEl.textContent = '🫧'.repeat(airBubbles);
  }
  if (inWater() && !S.seenWater) {
    S.seenWater = 1; save();
    toast('💧 You are in water — hold JUMP to swim up!', 3600);
  }

  // perf-fix-v1: ONE target raycast per frame (was two), reused below
  const hit = targetBlock();
  if ((breakHeld || keys.KeyX) && hit && L.BLOCKS[hit.id].hard !== Infinity)
    swingPeriodCur = L.swingPeriod(miningSpeedMul(hit.id));
  advanceSwing(physDt); // audit-fix-v1: real-time swing pace (physDt, cap 0.12) — the visual dt cap (0.05) made mining/combat swings run in slow motion below 20 fps while movement stayed real-time
  step._targetDist = hit ? hit.dist : undefined; // mech-fix-v1 tool clearance
  if (hit && actionMode === 'mine') {
    highlight.visible = true;
    highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  } else highlight.visible = false;
  // place-fix-v1: ghost preview where PLACE would land (green ok / red no)
  // fun7g: the ghost IS the placement plan's shape — fun7Plan (the
  // same call placeBlock makes) + L.ghostGeometry give the exact
  // boxes, variants and cells that will land, green when the plan
  // is ok, red when it cannot be placed.
  if (actionMode !== 'place') hideGhost(); // mode-fix-v1: no ghost while mining
  else if (performance.now() < placeFlashUntil) { /* keep red flash */ }
  else if (hit && HOTBAR[selSlot] === 158) { // fun7j: the pour ghost is the water cell itself
    const cell = L.placementFor(hit, getB, player.pos, 17);
    if (cell && cell.x !== undefined) setGhost([{ x: cell.x, y: cell.y, z: cell.z, id: 17 }], !!cell.ok);
    else hideGhost();
  }
  else if (hit && !L.ITEMS[HOTBAR[selSlot]]) { // fun7f: no placement ghost for a held hand item
    const plan = fun7Plan(hit, HOTBAR[selSlot]);
    if (plan && plan.cells) setGhost(plan.cells, plan.ok);
    else if (plan && plan.x !== undefined) setGhost([{ x: plan.x, y: plan.y, z: plan.z, id: HOTBAR[selSlot] }], false);
    else hideGhost();
  } else hideGhost();
  const wantBreak = actionMode === 'mine' && (breakHeld || keys.KeyX);
  const attacking=camp().weapon&&mobInReach(); // perf-fix-v1: no array spread / Vector3 alloc per frame
  /* fun7r: another player's OWNED chest cannot be mined at all —
     its contents are protected; the way in is opening it (the
     level-scaled robbery rules), not smashing it. Unclaimed and
     own chests mine exactly as before (contents spill, fun7). */
  const protectedChest = !!(hit && hit.id === 148 &&
    L.chestAccess(fun7MetaGet(hit.x, hit.y, hit.z), mpMyId, levelNow(), Date.now()).protectedChest);
  /* fun7u: a spawn-pad-band cell refuses removal (setB), so it must
     not even crack — same unbreakable treatment as bedrock and the
     fun7r protected chest; breakBlock's own atomic gate is the
     backstop if any path still reaches it. */
  const padBlocked = !!(hit && padRefused(hit.x, hit.y, hit.z));
  if (wantBreak && hit&&!attacking) {
    const key = hit.x + ',' + hit.y + ',' + hit.z;
    if (breaking !== key) { breaking = key; breakProgress = 0; triggerSwing(true, L.swingPeriod(miningSpeedMul())); }
    const def = L.BLOCKS[hit.id];
    if (def.hard === Infinity || protectedChest || padBlocked) { toast(protectedChest ? '🔒 Another player\'s chest — open it, don\'t smash it' : padBlocked ? '🛡️ The spawn area is protected' : '🪨 ' + def.name + ' is unbreakable'); breakProgress = 0; crackMesh.visible = false; }
    else {
      /* swing-sync-v1: progress/sound/particles ONLY on the swing impact,
         chunk = rate x period, so total break time is unchanged but
         every visible chop lands exactly one audible hit. */
      if (swingImpact) {
        breakProgress += miningSpeedMul(hit.id) / def.hard * swingPeriodCur;
        sfx.hit(matOf(hit.id));
        // mech-fix-v1 debris at the struck face, every swing impact
        burst(hit.x + 0.5 + hit.nx * 0.51, hit.y + 0.5 + hit.ny * 0.51, hit.z + 0.5 + hit.nz * 0.51,
              BLOCK_COLOR[hit.id] || 0x999999, 4, 1.6);
        if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred('light');
      }
      // mech-fix-v1 crack overlay, 10 stages synced to progress;
      // fun7u: a plane ON the struck face (L.crackFace), exactly the
      // block's face — never a box floating past the block's edges.
      crackMesh.visible = breakProgress > 0;
      const cf = L.crackFace(hit.nx, hit.ny, hit.nz);
      crackMesh.position.set(hit.x + 0.5 + cf.ox, hit.y + 0.5 + cf.oy, hit.z + 0.5 + cf.oz);
      crackMesh.rotation.set(cf.rx, cf.ry, 0);
      crackMesh.material = crackMaterial(L.crackStage(breakProgress));
      const bpPct = Math.round(Math.min(100, breakProgress * 100));
      if (bpPct !== step._bpPct) { // perf-fix-v1: DOM only on change
        step._bpPct = bpPct;
        $('breakbar').style.display = 'block';
        $('breakfill').style.width = bpPct + '%';
      }
      if (breakProgress >= 1) { breakBlock(hit); breakProgress = 0; breaking = null; crackMesh.visible = false; }
    }
  } else {
    breakProgress = 0; breaking = null; crackMesh.visible = false; // progress resets on release/target loss
    if (step._bpPct !== -1) { step._bpPct = -1; $('breakbar').style.display = 'none'; }
  }
  /* fun7s: continuous mining — while MINE stays held, the next
     targeted block starts cracking on the very next frame after a
     break (the fun7p behaviour; the fun7r latch is gone). */
  /* fun7q: NO target label. The fun7l/fun7p aiming label (block
     name + drop condition) is gone — Mark (2026-12-30 23:03):
     "ne írja, hogy mi micsoda folyamatosan, csak a kraftnál írja
     le, hogy mi mire való." The drop RULE (L.dropFor) is unchanged
     and the craft/gear cards still carry the descriptions; the
     world itself no longer narrates what you are looking at. */
  swingImpact = false; // swing-sync-v1: consumed or dropped, never stale
  if (keys.KeyX) setActionMode('mine');
  if (keys.KeyZ && !step._pz) { setActionMode('place'); placeBlock(); }
  step._pz = !!keys.KeyZ;
  if (placeHeld) {
    placeTimer -= dt;
    if (placeTimer <= 0) {
      placeTimer = 0.24;
      if (room||(S.inv[HOTBAR[selSlot]] || 0) > 0) placeBlock();
    }
  }

  // fun6: stake-duel hits — the same held swing as mob combat, aimed
  // at the opponent's avatar; the damage travels over MQTT and the
  // RECEIVING client applies it to itself (duelHurt).
  if (duelHitCd > 0) duelHitCd -= dt;
  if (duelHurtCd > 0) duelHurtCd -= dt;
  if (duel && duel.peerId) {
    const dp = mpPeers[duel.peerId];
    if (dp && (breakHeld || keys.KeyX) && duelHitCd <= 0) {
      const ddist = Math.hypot(dp.g.position.x - player.pos.x, dp.g.position.z - player.pos.z);
      if (ddist < reach() && aimedAt(dp.g.position) && clearShot(dp.g.position)) {
        duelHitCd = 0.42;
        const dmg = strikePower(ddist);
        mpPublish('social', { from: mpMyId, to: duel.peerId, kind: 'duel-hit', sess: duel.id, dmg });
        sfx.kingHit(); triggerSwing(true, 0.42);
        burst(dp.g.position.x, dp.g.position.y + 1, dp.g.position.z, 0xff5252, 12, 3);
        if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred('medium');
      }
    }
  }
  // mobs
  const night = sunH < -0.05;
  const menace = L.nightMenace(dayT); // fun2: deep night strengthens hunters
  if (menace === 2 && step._menace !== 2 && startedPlaying) toast('🌑 Deep night — the hunters grow stronger…', 3200);
  step._menace = menace;
  for (const m of mobs) {
    if (m.kind === 'slime') {
      const species=m.g.userData.species||'Slime';
      m.g.visible = night;
      if (!night) continue;
      m.t -= dt; m.hitCd -= dt;
      const dx = player.pos.x - m.g.position.x, dz = player.pos.z - m.g.position.z;
      const dist = Math.hypot(dx, dz);
      if (m.respawnT > 0) {   // dead: hidden, respawn elsewhere later
        m.respawnT -= dt; m.g.visible = false;
        if (m.respawnT <= 0) {
          m.maxHp = L.hostileHp(species, menace); m.hp = m.maxHp; // fun2: respawn rolls the current menace
          m.aggro = false; // fun5: a respawned hunter starts calm
          /* fun5: never respawn within SPAWN_MIN_DIST of the player —
             sample until clear (the map is big; 12 tries is plenty). */
          let rx = 8 + Math.random() * (L.W - 16), rz = 8 + Math.random() * (L.D - 16);
          for (let tries = 0; tries < 12 &&
               Math.hypot(rx - player.pos.x, rz - player.pos.z) < L.SPAWN_MIN_DIST; tries++) {
            rx = 8 + Math.random() * (L.W - 16); rz = 8 + Math.random() * (L.D - 16);
          }
          const ry = L.columnTopY(getPhys, rx, rz, L.H); // mobmove-v1: body is the truth
          m.body.pos.set(rx, ry === null ? surfaceY(rx, rz) : ry, rz);
          m.body.vy = 0; m.body.speed = 0;
          m.g.position.copy(m.body.pos);
        }
        continue;
      }
      if (m.flashT > 0) { m.flashT -= dt; const sc = 1 + m.flashT * 1.1; m.g.scale.set(sc, 2 - sc, sc); }
      else m.g.scale.set(1, 1, 1);
      // combat-fix-v1: MINE bonks small slimes like the King
      if ((breakHeld || keys.KeyX) && dist < reach() && m.hitCd <= 0 && aimedAt(m.g.position)&&clearShot(m.g.position)) {
        m.hp=Math.max(0,m.hp-strikePower(dist)); m.hitCd = 0.42; m.flashT = 0.22;
        sfx.kingHit(); triggerSwing(true, 0.42); // swing-sync-v1: chop = hit cooldown
        burst(m.g.position.x, m.g.position.y + 0.5, m.g.position.z, 0x69f0ae, 14, 3.2);
        const kb = Math.max(0.4, dist);
        const kbF = L.hostileDef(species).kb; // fun2: the Brute shrugs off pushes (0.25), the Runner flies (1.2)
        // mobmove-v1: knockback is a swept push of the body — it can
        // never shove the mob into a wall or onto a treetop.
        L.moveBody(getPhys, m.body.pos, -(dx / kb) * 0.55 * kbF, 0, -(dz / kb) * 0.55 * kbF, { r: m.body.r, h: m.body.h });
        m.body.speed = 0;
        m.g.position.copy(m.body.pos);
        if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred('medium');
        if (m.hp <= 0) {
          burst(m.g.position.x, m.g.position.y + 0.5, m.g.position.z, 0x69f0ae, 34, 4.5);
          burst(m.g.position.x, m.g.position.y + 0.7, m.g.position.z, 0xffd740, 16, 3);
          S.coins += 8; addInv(104, 1, true);
          /* fun7j: the meaty hunters (Zombie, Brute) drop Raw Meat 60%
             of the time — the furnace turns it into Cooked Meat. The
             Slime stays gel-only (it has no meat to give). */
          if (species !== 'Slime' && Math.random() < 0.6) {
            spawnPickup(m.g.position.x, m.g.position.y + 0.4, m.g.position.z, 155, 1);
          }
          if(species!=='Slime')camp().hunters=(camp().hunters||0)+1;
          if(species==='Slime')S.stats.slimes = (S.stats.slimes || 0) + 1;
          toast(L.hostileDef(species).name+' defeated! +8 🪙 + Slime Gel', 1600);
          sfx.rare(); m.respawnT = 25; m.g.visible = false;
          refreshAll(); save();
        } else {
          toast(species+' ' + '❤️'.repeat(m.hp) + '🖤'.repeat(m.maxHp - m.hp), 900);
        }
        continue;
      }
      // mobmove-v1: the chase runs on the ground through real
      // physics — gravity, max 1-block step, steering around walls.
      // The old hop cycle wrote y = surfaceY (column top), which is
      // what teleported mobs onto canopies and rooftops.
      // fun2: speed from L.HOSTILES; the Dusk Runner zigzags as it closes in.
      /* fun5: aggro gate — a hunter only hunts inside AGGRO_R and
         gives up beyond LEASH_R (L.chaseDecision). Outside aggro it
         wanders like a friendly at strolling speed, so a night
         player who keeps distance can build in peace; step inside
         15 blocks and the hunt is on. */
      m.aggro = L.chaseDecision(dist, !!m.aggro);
      const chaseSpeed = L.hostileDef(species).speed;
      let chaseDir = Math.atan2(dx, dz);
      if (species === 'Runner') chaseDir += Math.sin(now * 0.011 + (m.walkPhase || 0) * 2.3) * 0.55;
      if (m.aggro) {
        driveMob(m, chaseDir, dist > 1.1 ? chaseSpeed : 0, chaseSpeed, dt,
          { hopH: species === 'Slime' ? 0.3 : 0.14, turnInPlace: true });
      } else {
        if (m.t <= 0) { m.t = 2 + Math.random() * 3; m.dir = Math.random() * Math.PI * 2; m.walk = Math.random() < 0.6; }
        const aheadX = m.body.pos.x + Math.sin(m.dir) * 1.2, aheadZ = m.body.pos.z + Math.cos(m.dir) * 1.2;
        if (aheadX < 2 || aheadX > L.W - 2 || aheadZ < 2 || aheadZ > L.D - 2) m.dir += Math.PI;
        driveMob(m, m.dir, m.walk ? 0.9 : 0, 0.9, dt,
          { hopH: species === 'Slime' ? 0.3 : 0.14, turnInPlace: true,
            onBlocked: () => { if (Math.random() < 0.02) m.dir += Math.PI * (0.6 + Math.random() * 0.6); } });
      }
      if (species === 'Slime' && m.flashT <= 0) { // squash synced to the travel phase
        const sq = Math.abs(Math.sin(m.walkPhase || 0));
        m.g.scale.set(1 + sq * 0.12, 1 - sq * 0.18, 1 + sq * 0.12);
      }
      const ndx = player.pos.x - m.body.pos.x, ndz = player.pos.z - m.body.pos.z;
      const ndist = Math.hypot(ndx, ndz);
      if (ndist < 1.15 && m.body.grounded && Math.abs(player.pos.y - m.body.pos.y) < 1.5) { // bounce the player, friendly
        /* fun5: a wandering (non-aggro) hunter that bumps into the
           player only bounces — teeth come out only on the hunt. */
        if(m.aggro && (species!=='Slime'||m.g.userData.thorn)){damage(L.hostileDamage(species, menace),species,m.g.position);combatUntil=performance.now()+8000;}
        if(species==='Slime'){player.vel.y=7;sfx.pop();toast('🟢 Slime bounce!')}
        const kb2 = Math.max(0.4, ndist); // swept bounce-off, never into a wall
        L.moveBody(getPhys, m.body.pos, -(ndx / kb2) * 1.2, 0, -(ndz / kb2) * 1.2, { r: m.body.r, h: m.body.h });
        m.body.speed = 0;
        m.g.position.copy(m.body.pos);
      }
    } else {
      // combat-fix-v1: friendly animals are protected, clearly
      if (breakHeld || keys.KeyX) {
        const fdx = player.pos.x - m.g.position.x, fdz = player.pos.z - m.g.position.z;
        if (Math.hypot(fdx, fdz) < L.REACH && aimedAt(m.g.position)) {
          triggerSwing(); // swing-fix-v1: pickaxe chops even though no damage
          if (performance.now() > (step._friendlyToastAt || 0)) {
          step._friendlyToastAt = performance.now() + 2600;
            toast((m.kind==='wolf'?'🐺':m.kind === 'pig' ? '🐷' : '🐑') + ' Friendly — you can\'t hurt it 💚', 1400);
            burst(m.g.position.x, m.g.position.y + 1, m.g.position.z, 0xff80ab, 8, 1.6);
          }
        }
      }
      m.t -= dt;
      if (m.t <= 0) { m.t = 2 + Math.random() * 3; m.dir = Math.random() * Math.PI * 2; m.walk = Math.random() < 0.75; }
      // mobmove-v1: wander on the ground through real physics (the
      // old code snapped y to the column top — animals crossed the
      // world over treetops and roofs). Bounds still turn it around,
      // the heading now turns at a capped rate instead of snapping.
      const aheadX = m.body.pos.x + Math.sin(m.dir) * 1.2, aheadZ = m.body.pos.z + Math.cos(m.dir) * 1.2;
      if (aheadX < 2 || aheadX > L.W - 2 || aheadZ < 2 || aheadZ > L.D - 2) m.dir += Math.PI;
      driveMob(m, m.dir, m.walk ? 1.15 : 0, 1.15, dt, { hopH: 0.05,
        onBlocked: () => { if (Math.random() < 0.02) m.dir += Math.PI * (0.6 + Math.random() * 0.6); } });
    }
  }
  // pet follows
  if (petMesh) {
    const tx = player.pos.x + Math.sin(player.yaw) * 1.7, tz = player.pos.z + Math.cos(player.yaw) * 1.7;
    const dx = tx - petMesh.position.x, dz = tz - petMesh.position.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.4) {
      petMesh.position.x += dx * Math.min(1, dt * 3.2);
      petMesh.position.z += dz * Math.min(1, dt * 3.2);
      petMesh.rotation.y = Math.atan2(dx, dz) - Math.PI / 2;
    }
    petMesh.position.y = surfaceY(petMesh.position.x, petMesh.position.z) +
      Math.abs(Math.sin(now * 0.01)) * (d > 0.4 ? 0.16 : 0.03);
  }
  // particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { p.m.visible = false; particlePool.push(p); particles[i] = particles[particles.length - 1]; particles.pop(); continue; }
    p.vy -= 11 * dt;
    p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
    p.m.rotation.x += dt * 6; p.m.rotation.y += dt * 5;
    const s = Math.max(0.2, p.life / 0.7); p.m.scale.set(s, s, s);
  }
  for(let i=pickups.length-1;i>=0;i--){ const p=pickups[i]; p.t+=dt;
    /* fun7c-C: a freshly DROPPED pickup rests where it landed — the
       dropper cannot magnet it straight back (L.pickupResting: 3 s or
       2.5 blocks away). Other players never get rest on their client,
       so they can pick it up at once. Mined pickups are unaffected. */
    if (p.rest) {
      const pdist = Math.hypot(player.pos.x - p.m.position.x, player.pos.z - p.m.position.z);
      if (L.pickupResting(p.t, pdist)) { p.m.rotation.y += dt*7; continue; }
      p.rest = false;
    }
    p.mt += dt;
    const tgt={x:player.pos.x,y:player.pos.y+1.1,z:player.pos.z};
    const st=p.mt<0.22?{x:p.m.position.x,y:p.m.position.y+dt*1.2,z:p.m.position.z,arrived:false}
      :L.magnetStep(p.m.position,tgt,dt);
    p.m.position.set(st.x,st.y,st.z); p.m.rotation.y+=dt*7; p.m.rotation.x+=dt*4;
    if(st.arrived||p.mt>2.5){ scene.remove(p.m); pickups.splice(i,1); addInv(p.id,p.n); sfx.pickup();
      /* fun7u: the pop MUST keep the strip's centring translate —
         'scale(1.06)' alone replaced translateX(-50%), so on EVERY
         pickup the bar jumped half its width to the right and back
         (Mark's 2026-12-31 video: the block bar jumping around
         non-stop while the magnet streamed pickups in). */
      const hb=$('hotbar'); if(hb){hb.style.transform='translateX(-50%) scale(1.06)'; setTimeout(()=>hb.style.transform='',130);} save(); } }
  for(let i=popMeshes.length-1;i>=0;i--){ const p=popMeshes[i]; p.t+=dt; const k=Math.max(0,1-p.t/0.22);
    p.m.scale.set(k,k,k); p.m.material.opacity=0.85*k;
    if(k<=0){ scene.remove(p.m); popMeshes.splice(i,1); } }
  updateCompass();
  updateChestMark(); // fun7r
  updateEvents(dt, sunH, now);atmosphere(dt,now);
  // vitals tick
  if (startedPlaying) submitWeekly(); // fun2: throttled inside (5 min / score change)
  hurtCd = Math.max(0, hurtCd - dt);
  hungerT += dt * 0.14;
  if (hungerT > 26) { hungerT = 0; if (S.hunger > 0) { S.hunger--; refreshHUD(); save(); } }
  regenT += dt;
  if (regenT > 4) {
    regenT = 0;
    if (S.hunger >= 16 && S.hp < 20) { S.hp = Math.min(20, S.hp + 1); refreshHUD(); }
    else if (S.hunger <= 0 && S.hp > 6) { S.hp--; toast('🍗 Starving — eat something!'); refreshHUD(); }
  }
  const feetBlock = getB(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.25), Math.floor(player.pos.z));
  if (feetBlock === 27) damage(3, 'lava');
  if (step._wasWater === undefined) step._wasWater = false;
  const nowWater = inWater();
  if (nowWater && !step._wasWater && player.vel.y < -3) sfx.splash();
  step._wasWater = nowWater;
  // mob ambient sounds
  if (Math.random() < dt * 0.05) {
    const near = mobs.filter(m => m.g.visible &&
      m.g.position.distanceTo(player.pos) < 15);
    if (near.length) {
      const m = near[Math.floor(Math.random() * near.length)];
      if (m.kind === 'sheep') sfx.baa(); else if (m.kind === 'pig') sfx.oink(); else sfx.slimeSnd();
    }
  }
  mpTick(dt);
  updateNPCs(Math.min(0.12, physDt), now);   // NPCs keep real-time pace at low fps
  updateWinter(now);updateHeldItem(dt, now);
  renderer.render(scene, camera);
  if (heldGroup.visible) { // fp-clip-fix-v1: viewmodel pass, depth cleared
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(heldScene, heldCamera);
    renderer.autoClear = true;
  }
}

// ---- boot ---------------------------------------------------------------------
loadWorld(/^wild-[1-9]\d{0,6}$/.test(S.worldKind)&&S.worlds[S.worldKind]?S.worldKind:S.worldKind === 'sky' && S.unlockedSky ? 'sky' : 'meadow');
// excite-v1: returning players fast-forward on facts earned before the
// chain existed (tool rank, chest/king stats) and collect level rewards
L.chainSettle(S); L.ensureDailyChallenge(S); L.ensureMilestones(S);
refreshAll();
player.pitch = -0.08;
if (world.cave) {
  const dx = world.cave.x - player.pos.x, dz = world.cave.z - player.pos.z;
  player.yaw = Math.atan2(-dx, -dz);
} else player.yaw = 2.4;
$('hint').textContent = inTelegram ? '' : 'DEMO in browser — full game inside Telegram';
if(L.winterDay()){
 $('winter-title').textContent='❄ WINTER LIGHTS ❄';
 $('winter-intro').textContent='🎁 Find five lost presents in the meadow!';
 $('winter-hint').textContent='🏆 Daily gift and a holiday outfit';
}
$('playbtn').disabled = false; $('playbtn').textContent = 'ENTER WORLD';
document.addEventListener('click',e=>{ if(e.target.closest('button')) sfx.ui(); },{passive:true});
$('playbtn').addEventListener('click', () => {
  setTimeout(()=>{ const today=new Date().toISOString().slice(0,10);
    if(S.lastDaily<today) banner('🎁 Daily Chest ready! Day '+(((S.dailyStreak||0)%7)+1)+' streak — claim in 🏆 Quests');
    const f60=L.first60Next(S); if(f60) setTimeout(()=>toast(f60.icon+' '+f60.name,3400),2600);
  },900);
  startedPlaying = true; pulsePlayer(); L.ensureExpeditions(S); L.chainSettle(S); dailyCheck(); refreshAll();
  unlockAudio(); sfx.buy();
  $('loading').style.display = 'none'; startMusic();
  if (worldMigrated) setTimeout(() =>
    toast('🌍 Bigger world: 160×160! New terrain — coins, items & quests kept', 4600), 700);
  if (!hintShown) {
    hintShown = true;
    if (!S.tutorialDone) showTutorial(0);
    else toast('⛏️ Hold MINE to dig · drag to look · 🛒 shop for skins & tools', 4200);
  }
  const today = new Date().toISOString().slice(0, 10);
  if (S.lastDaily !== today) setTimeout(() => toast('🎁 Daily chest waiting in 🏆 Quests!'), 4600);
});
const debugMode = !inTelegram && new URLSearchParams(location.search).get('debug') === '1';
const shotMode = debugMode ? new URLSearchParams(location.search).get('shot') : null;
if (debugMode && (new URLSearchParams(location.search).get('autoplay') || shotMode)) { $('loading').style.display = 'none'; startedPlaying = true; }
if (shotMode === 'shop') { renderShop(); openSheet('sheet-shop'); }
if (shotMode === 'inv') { S.inv[101] = 12; S.inv[28] = 8; S.inv[29] = 24; S.xp = 340; renderInventory(); openSheet('sheet-inv'); }
if (shotMode === 'craft') { S.inv[5] = 6; S.inv[10] = 4; S.inv[23] = 6; renderCraft(); openSheet('sheet-craft'); }
if (shotMode === 'village' && world.village) {
  player.pos.set(world.village.x + 2, world.village.y + 4.6, world.village.z + 14);
  player.yaw = 0; player.pitch = -0.3; dayT = 0.36;
}
if (shotMode === 'mp') {
  dayT = 0.36;
  const fake = mpPeerMesh('demo-peer', 'Anna', 'knight');
  fake.tx = player.pos.x - Math.sin(player.yaw) * 5.6;
  fake.tz = player.pos.z - Math.cos(player.yaw) * 5.6;
  fake.ty = surfaceY(fake.tx, fake.tz);
  fake.tyaw = player.yaw + Math.PI;
  fake.g.position.set(fake.tx, fake.ty, fake.tz);
  fake.last = performance.now() + 60000;
  const fake2 = mpPeerMesh('demo-peer2', 'Bence', 'ninja');
  fake2.tx = fake.tx + 1.8; fake2.tz = fake.tz - 0.6;
  fake2.ty = surfaceY(fake2.tx, fake2.tz);
  fake2.tyaw = player.yaw + Math.PI;
  fake2.g.position.set(fake2.tx, fake2.ty, fake2.tz);
  fake2.last = performance.now() + 60000;
  mpConnected = true; mpPill();
  player.pitch = -0.12;
}
if (shotMode === 'quests') { renderQuests(); openSheet('sheet-quests'); }
if (shotMode === 'night') { dayT = 0.78; }
if (shotMode === 'tutorial') { showTutorial(1); }
if (shotMode === 'color') { // flowers + rainbow + butterflies, golden hour
  dayT = 0.44; rainbowT = 30; rainbow.visible = true;
  // stand in a flower patch looking across the meadow
  outer2: for (let z = 8; z < L.D - 8; z++) for (let x = 8; x < L.W - 8; x++) {
    let flowers = 0;
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++)
      for (let y = 4; y < L.H; y++) if (getB(x + dx, y, z + dz) === 23) flowers++;
    if (flowers >= 7) {
      player.pos.set(x + 0.5, surfaceY(x, z + 6) + 0.6, z + 6.5);
      player.yaw = 0; player.pitch = -0.14; break outer2;
    }
  }
}
if (shotMode === 'cave' && world.cave) {
  player.pos.set(world.cave.chamber.x, world.cave.chamber.y + 0.2, world.cave.chamber.z + 4.6);
  player.yaw = 0; player.pitch = -0.04; dayT = 0.78;
}
if (shotMode === 'king') {
  dayT = 0.78;
  player.pos.set(world.spawn.x, world.spawn.y + 1, world.spawn.z + 6); player.yaw = 0; player.pitch = -0.06;
  spawnKing();
  if (king) {
    king.g.position.set(player.pos.x - Math.sin(player.yaw) * 5, 0, player.pos.z - Math.cos(player.yaw) * 5);
    king.g.position.y = surfaceY(king.g.position.x, king.g.position.z);
    if (king.body) king.body.pos.set(king.g.position.x, king.g.position.y, king.g.position.z); // mobmove-v1: keep body in sync
    king.dir = Math.atan2(player.pos.x - king.g.position.x, player.pos.z - king.g.position.z);
    king.g.rotation.y = king.dir;
    king.t = 9999; king.hop = 0; // freeze for the screenshot
    player.pitch = -0.16;
  }
}
if (shotMode === 'vista') { // wide view of the bigger world
  player.fly = true;
  player.pos.set(world.spawn.x - 26, world.spawn.y + 24, world.spawn.z + 36);
  player.yaw = 0.35; player.pitch = -0.42; dayT = 0.36;
}
if (shotMode === 'npcs') {
  dayT = 0.36;
  // stage a flat grass clearing for a clean lineup shot
  const sx = Math.floor(world.spawn.x), sz = Math.floor(world.spawn.z);
  const base = groundY(sx, sz);
  for (let dx = -9; dx <= 9; dx++) for (let dz = -13; dz <= 4; dz++) {
    const x = sx + dx, z = sz + dz;
    world.data[L.idx(x, base - 1, z)] = 1;
    for (let y = base; y < base + 8; y++) world.data[L.idx(x, y, z)] = 0;
  }
  rebuildMesh();
  player.pos.set(sx + 0.5, base + 0.4, sz + 6.5);
  player.yaw = 0; player.pitch = -0.04;
  npcs.forEach((n, i) => {
    const x = sx + 0.5 + (i - 3) * 1.35, z = sz - 5.5;
    n.g.position.set(x, base, z);
    n.home = { x, z }; n.state = 'idle'; n.t = 999; n.frozen = true;
    n.g.rotation.y = Math.PI;
    if (i === 1 || i === 4) { n.bubble.visible = true; n.bubbleT = 999; }
  });
}
if (shotMode === 'sky') { S.unlockedSky = true; loadWorld('sky'); player.yaw = 0.8; player.pitch = -0.35; }
if (shotMode === 'mining') {
  // face a stone/ore wall: teleport in front of a cliff, look at it
  outer: for (let z = 4; z < L.D - 4; z++) for (let x = 4; x < L.W - 4; x++) {
    const h = surfaceY(x, z);
    if (h > 13 && getB(x, h - 3, z) === 3) {
      player.pos.set(x + 0.5, h - 2, z + 3.5); player.yaw = 0; player.pitch = -0.05;
      break outer;
    }
  }
}
referralInit();
mpConnect(); mpPill(); initWardrobeCloud(); syncEvents(); trackPlayer(); submitWeekly(true);
if(giftPrefill){shopTab='events';renderShop();openSheet('sheet-shop');}
requestAnimationFrame(step);

// test hooks
if (debugMode) window.__bc = { get mobs() { return mobs; }, inWater, headInWater, air: () => airLeft, player, toggleFly, pressJump, tryJump, standingProbe,
  get jumpHeld() { return jumpHeld; }, get jumpPressCount() { return jumpPressCount; },
  get flyUpHeld() { return flyUpHeld; }, get S() { return S; }, targetBlock, breakBlock, placeBlock,
  setDay: t => { dayT = t; }, loadWorld, grantItem, buyItem, renderShop,
  get world() { return world; }, getB, setB, showTutorial, spawnKing, spawnStar,
  setWeather, get king() { return king; }, mpPeers, mpPeerMesh, eatFood, addXp, damage, renderInventory, renderCraft, renderProfile, equipWardrobe, get mpConnected() { return mpConnected; },
  get breakHeld() { return breakHeld; }, get placeHeld() { return placeHeld; },
  get swingT() { return swingT; }, get swingAmt() { return swingAmt; }, triggerSwing, heldGroup,
  get joyVec() { return joyVec; }, get lookCount() { return lookPointers.size; },
  get chunkCount() { return chunkMeshes.size; },
  get lastChunkRebuildMs() { return lastChunkRebuildMs; },
  get breakProgress() { return breakProgress; }, get breaking() { return breaking; },
  rotateLook, rebuildChunkAt, get npcs() { return npcs; }, spawnNPCs, npcStats, npcHouseBlueprint, collides,
  setTool: t => { L.ownPick(S, t); S.tool = t; heldKey = ''; refreshHUD(); }, // fun7p: equipping owns the pick
  inviteLink, shareInvite, parseReferral, referralCheck, handleReferralMsg, myRefId, renderQuests, refreshAll, get pixelRatio() { return pixelRatio; } };
})();

