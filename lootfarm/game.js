'use strict';
/* LootFarm UI — state in localStorage, logic in LootCore (loot.js). No backend, no real payments. */
const C = window.LootCore;
const SAVE_KEY = 'lootfarm_save_v1';
const rng = Math.random;

let state;
try {
  const raw = localStorage.getItem(SAVE_KEY);
  state = raw ? C.deserialize(raw) : freshState();
} catch (e) { state = freshState(); }

function freshState() {
  const s = C.seedMarket(C.createState(), rng);
  return s;
}
function save() { try { localStorage.setItem(SAVE_KEY, C.serialize(state)); } catch (e) {} }

/* ---------- derived hero stats ---------- */
function eqPower(type) { const it = state.equipped[type]; return it ? it.power : 0; }
function heroPower() { return 6 + state.hero.level * 2 + eqPower('weapon') + Math.floor(eqPower('armor') * 0.4) + Math.floor(eqPower('amulet') * 0.3); }
function heroLuck() {
  let l = Math.floor(eqPower('amulet') * 0.02);
  if (boosterActive('luckUntil')) l += 0.6;
  return l;
}
function boosterActive(key) { return (state.boosters[key] || 0) > Date.now(); }
function zone() { return C.ZONES.find((z) => z.id === state.zoneId) || C.ZONES[0]; }

/* ---------- enemy ---------- */
const ENEMIES = {
  meadow: [['Slime', '🟢'], ['Wild Boar', '🐗'], ['Goblin', '👺']],
  forest: [['Dire Wolf', '🐺'], ['Dark Treant', '🌲'], ['Shadow Spider', '🕷️']],
  peaks: [['Stone Golem', '🗿'], ['Fire Drake', '🐉'], ['Frost Giant', '🧊']],
};
let enemy = null, wave = 1;
function spawnEnemy() {
  const z = zone();
  const list = ENEMIES[z.id];
  const pick = list[Math.floor(rng() * list.length)];
  const hp = Math.round(z.enemyHp * (1 + (wave - 1) * 0.06) * (0.9 + rng() * 0.25));
  enemy = { name: pick[0], art: pick[1], hp, maxHp: hp };
}

/* ---------- combat ---------- */
const logLines = [];
function log(msg) {
  logLines.unshift(msg);
  if (logLines.length > 4) logLines.pop();
  document.getElementById('log').innerHTML = logLines.map((l) => '<div>' + l + '</div>').join('');
}
function dealDamage(amount) {
  if (!enemy) spawnEnemy();
  enemy.hp -= amount;
  const art = document.getElementById('enemyArt');
  art.classList.remove('hit'); void art.offsetWidth; art.classList.add('hit');
  if (enemy.hp <= 0) onKill();
  renderCombat();
}
function onKill() {
  const z = zone();
  state.stats.kills++;
  const gold = z.goldMin + Math.floor(rng() * (z.goldMax - z.goldMin + 1));
  state.hero.gold += gold; state.stats.goldEarned += gold;
  state.hero.xp += z.enemyXp;
  let leveled = false;
  while (state.hero.xp >= state.hero.xpNext) {
    state.hero.xp -= state.hero.xpNext;
    state.hero.level++;
    state.hero.xpNext = Math.round(state.hero.xpNext * 1.45);
    leveled = true;
  }
  if (leveled) log('⭐ Level up! You are now level ' + state.hero.level + '.');
  const item = C.rollDrop(rng, {
    zone: z, heroLevel: state.hero.level,
    luckBonus: heroLuck(),
    dropBonus: boosterActive('luckUntil') ? 0.10 : 0,
  });
  if (item) {
    state.stats.drops++;
    state.lastDropUid = item.uid;
    showDrop(item);
    if (state.inventory.length >= C.bagCapacity(state)) {
      state.hero.gold += item.value;
      log('🎒 Bag full — <b style="color:' + item.color + '">' + item.name + '</b> auto-sold to the System Shop for ' + item.value + ' gold.');
    } else {
      state.inventory.push(item);
      log('🎁 Drop: <b style="color:' + item.color + '">' + item.name + '</b> (' + item.rarityName + ')');
    }
  }
  wave++;
  spawnEnemy();
  save();
  renderAll();
}
function showDrop(item) {
  const b = document.getElementById('dropBanner');
  b.className = ''; void b.offsetWidth; b.classList.add('pop');
  b.style.borderColor = item.color;
  b.innerHTML = '✨ ' + item.rarityName.toUpperCase() + ' DROP ✨<br><span style="color:' + item.color + '">' + item.name + '</span>' +
    '<br><small>' + item.typeName + ' · ' + item.mainStat + ' ' + item.power + ' · Lv ' + item.level + '</small>';
}

/* ---------- rendering ---------- */
const $ = (id) => document.getElementById(id);
function renderHeader() {
  $('hLevel').textContent = 'Lv ' + state.hero.level;
  $('hGold').textContent = state.hero.gold;
  $('hKills').textContent = state.stats.kills;
  $('xpFill').style.width = Math.min(100, state.hero.xp / state.hero.xpNext * 100) + '%';
  $('xpText').textContent = 'XP ' + state.hero.xp + ' / ' + state.hero.xpNext;
  const bits = [];
  if (boosterActive('luckUntil')) bits.push('🍀 Luck+ ' + minsLeft('luckUntil'));
  if (boosterActive('farmUntil')) bits.push('⚡ Double Farm ' + minsLeft('farmUntil'));
  $('boostLine').textContent = bits.join(' · ');
  $('invCount').textContent = '(' + state.inventory.length + '/' + C.bagCapacity(state) + ')';
}
function minsLeft(key) {
  const s = Math.max(0, Math.round((state.boosters[key] - Date.now()) / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
function renderZones() {
  $('zones').innerHTML = C.ZONES.map((z) => {
    const locked = state.hero.level < z.minLevel;
    return '<button data-zone="' + z.id + '" class="' + (z.id === state.zoneId ? 'active' : '') + (locked ? ' locked' : '') + '">' +
      z.name + '<br><small>' + (locked ? '🔒 Lv ' + z.minLevel : 'Zone ' + (z.tier + 1)) + '</small></button>';
  }).join('');
  document.querySelectorAll('#zones button').forEach((b) => b.addEventListener('click', () => {
    const z = C.ZONES.find((x) => x.id === b.dataset.zone);
    if (state.hero.level < z.minLevel) { log('🔒 ' + z.name + ' needs hero level ' + z.minLevel + '.'); return; }
    state.zoneId = z.id; wave = 1; spawnEnemy(); save(); renderAll();
  }));
}
function renderCombat() {
  if (!enemy) spawnEnemy();
  $('enemyArt').textContent = enemy.art;
  $('enemyName').textContent = enemy.name;
  $('hpFill').style.width = Math.max(0, enemy.hp / enemy.maxHp * 100) + '%';
  $('hpText').textContent = Math.max(0, Math.ceil(enemy.hp)) + ' / ' + enemy.maxHp + ' HP';
  $('waveLine').textContent = zone().name + ' · Wave ' + wave + ' · Your power: ' + heroPower();
}
let selectedUid = null;
function itemCard(it, selected) {
  return '<button class="item-card' + (selected ? ' selected' : '') + '" data-uid="' + it.uid + '" style="border-left-color:' + it.color + '">' +
    '<span class="nm" style="color:' + it.color + '">' + it.name + (it.enhance ? ' +' + it.enhance : '') + '</span>' +
    '<span class="sub">' + it.typeName + ' · ' + it.mainStat + ' ' + it.power + ' · Lv ' + it.level + ' · ' + it.value + 'g</span></button>';
}
function renderInventory() {
  const eqNames = { weapon: '⚔️ Weapon', armor: '🛡️ Armor', amulet: '🔮 Amulet' };
  $('equipped').innerHTML = Object.keys(eqNames).map((t) => {
    const it = state.equipped[t];
    return '<div class="eq-slot" style="border-left-color:' + (it ? it.color : '#444') + '">' + eqNames[t] +
      (it ? '<b style="color:' + it.color + '">' + it.name + (it.enhance ? ' +' + it.enhance : '') + '</b>' + it.mainStat + ' ' + it.power : '<b>— empty —</b>') + '</div>';
  }).join('');
  $('invGrid').innerHTML = state.inventory.length
    ? state.inventory.map((it) => itemCard(it, it.uid === selectedUid)).join('')
    : '<p class="note">No items yet. Farm the zone above — kills can drop gear.</p>';
  document.querySelectorAll('#invGrid .item-card').forEach((el) => el.addEventListener('click', () => { selectedUid = el.dataset.uid; renderInventory(); renderDetail(); }));
  renderDetail();
}
function findItem(uid) { return state.inventory.find((i) => i.uid === uid); }
function renderDetail() {
  const box = $('detail');
  const it = findItem(selectedUid);
  if (!it) { box.innerHTML = ''; return; }
  const eq = state.equipped[it.type];
  const diff = eq ? it.power - eq.power : it.power;
  const diffTxt = eq
    ? ' vs equipped: <span class="' + (diff >= 0 ? 'diff-up' : 'diff-down') + '">' + (diff >= 0 ? '+' : '') + diff + ' ' + it.mainStat + '</span>'
    : ' (slot empty)';
  const cost = C.enhanceCost(it);
  box.innerHTML =
    '<b style="color:' + it.color + '">' + it.name + (it.enhance ? ' +' + it.enhance : '') + '</b> · ' + it.rarityName + ' ' + it.typeName + '<br>' +
    it.mainStat + ' <b>' + it.power + '</b>' + (it.luck ? ' · Luck ' + it.luck : '') + ' · Requires Lv ' + it.level + '<br>' +
    'System Shop buys it for <b>' + it.value + ' gold</b> (floor price).' + diffTxt +
    '<div class="row">' +
    '<button class="primary" id="dEquip">Equip</button>' +
    '<button id="dEnhance">Enhance (' + cost + 'g)</button>' +
    '<button class="warn" id="dSell">Sell to System Shop</button>' +
    '</div><div class="row">' +
    '<input type="number" id="dPrice" min="1" placeholder="Price (gold)" value="' + Math.round(it.value * 2) + '">' +
    '<button id="dList">List on Market</button>' +
    '</div>';
  $('dEquip').addEventListener('click', () => {
    if (state.hero.level < it.level) { log('You need hero level ' + it.level + ' to equip ' + it.name + '.'); return; }
    const old = state.equipped[it.type];
    state.equipped[it.type] = it;
    state.inventory = state.inventory.filter((i) => i.uid !== it.uid);
    if (old) state.inventory.push(old);
    selectedUid = null; save(); renderAll();
  });
  $('dEnhance').addEventListener('click', () => {
    const c = C.enhanceCost(it);
    if (state.hero.gold < c) { log('Not enough gold to enhance (' + c + 'g needed).'); return; }
    state.hero.gold -= c; state.stats.goldBurned += c;
    const idx = state.inventory.findIndex((i) => i.uid === it.uid);
    state.inventory[idx] = C.enhanceItem(it);
    log('🔨 Enhanced ' + it.name + ' for ' + c + ' gold (gold burned).');
    save(); renderAll();
  });
  $('dSell').addEventListener('click', () => {
    state.hero.gold += it.value;
    state.inventory = state.inventory.filter((i) => i.uid !== it.uid);
    selectedUid = null; save(); renderAll();
  });
  $('dList').addEventListener('click', () => {
    const price = Math.max(1, Math.floor(Number($('dPrice').value) || 0));
    state.inventory = state.inventory.filter((i) => i.uid !== it.uid);
    state.market.unshift({ listingId: 'you_' + it.uid, item: it, price, seller: 'You' });
    selectedUid = null; save(); renderAll(); switchTab('market');
  });
}
function renderMarket() {
  $('marketList').innerHTML = state.market.length ? state.market.map((m) => {
    const fee = C.computeMarketFee(m.price);
    const mine = m.seller === 'You';
    return '<div class="mkt-row" style="border-left-color:' + m.item.color + '"><div class="info">' +
      '<b style="color:' + m.item.color + '">' + m.item.name + (m.item.enhance ? ' +' + m.item.enhance : '') + '</b> ' +
      '<span class="seller' + (mine ? ' you' : '') + '">' + (mine ? 'YOUR LISTING' : 'SYSTEM') + '</span><br>' +
      '<small>' + m.item.typeName + ' · ' + m.item.mainStat + ' ' + m.item.power + ' · Lv ' + m.item.level + ' · Price ' + m.price + 'g' +
      (mine ? ' (buyer pays 10% fee, you get ' + fee.sellerGets + 'g)' : ' (10% fee = ' + fee.fee + 'g burned)') + '</small></div>' +
      (mine
        ? '<button class="cancel" data-cancel="' + m.listingId + '">Cancel</button>'
        : '<button data-buy="' + m.listingId + '" ' + (state.hero.gold < m.price || state.inventory.length >= C.bagCapacity(state) ? 'disabled' : '') + '>Buy ' + m.price + 'g</button>') +
      '</div>';
  }).join('') : '<p class="note">Market is empty.</p>';
  document.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => buyListing(b.dataset.buy)));
  document.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => {
    const idx = state.market.findIndex((m) => m.listingId === b.dataset.cancel);
    if (idx < 0) return;
    const m = state.market[idx];
    if (state.inventory.length >= C.bagCapacity(state)) { log('Bag is full — cannot take the item back.'); return; }
    state.market.splice(idx, 1); state.inventory.push(m.item); save(); renderAll();
  }));
}
function buyListing(id) {
  const idx = state.market.findIndex((m) => m.listingId === id);
  if (idx < 0) return;
  const m = state.market[idx];
  if (state.hero.gold < m.price || state.inventory.length >= C.bagCapacity(state)) return;
  const fee = C.computeMarketFee(m.price);
  state.hero.gold -= m.price;
  state.stats.goldBurned += fee.burned; // 10% market fee is burned; the rest goes to the seller (System listings: to the System)
  state.market.splice(idx, 1);
  state.inventory.push(m.item);
  log('🏪 Bought <b style="color:' + m.item.color + '">' + m.item.name + '</b> for ' + m.price + 'g (' + fee.fee + 'g fee burned).');
  save(); renderAll();
}
function renderShop() {
  $('shopList').innerHTML = C.BOOSTERS.map((b) => {
    const active = (b.id === 'luck' && boosterActive('luckUntil')) || (b.id === 'farm' && boosterActive('farmUntil'));
    return '<div class="shop-row"><div class="info"><b>' + b.name + '</b><br><small>' + b.desc + '</small><br>' +
      '🪙 ' + b.gold + ' gold &nbsp;·&nbsp; <span class="stars">later: ★' + b.stars + ' (not active yet)</span></div>' +
      '<button data-boost="' + b.id + '" ' + (state.hero.gold < b.gold || active ? 'disabled' : '') + '>' + (active ? 'Active' : 'Buy') + '</button></div>';
  }).join('');
  document.querySelectorAll('[data-boost]').forEach((btn) => btn.addEventListener('click', () => {
    const b = C.BOOSTERS.find((x) => x.id === btn.dataset.boost);
    if (state.hero.gold < b.gold) return;
    state.hero.gold -= b.gold;
    if (b.id === 'luck') state.boosters.luckUntil = Date.now() + b.minutes * 60000;
    if (b.id === 'farm') state.boosters.farmUntil = Date.now() + b.minutes * 60000;
    if (b.id === 'bag') state.bagBonus += 12;
    log('✨ Booster bought: ' + b.name + ' for ' + b.gold + ' gold.');
    save(); renderAll();
  }));
}
function renderAll() { renderHeader(); renderZones(); renderCombat(); renderInventory(); renderMarket(); renderShop(); }

/* ---------- tabs ---------- */
function switchTab(name) {
  document.querySelectorAll('#tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  ['inventory', 'market', 'shop'].forEach((n) => $('tab-' + n).classList.toggle('hidden', n !== name));
}
document.querySelectorAll('#tabs .tab').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));
$('attackBtn').addEventListener('click', () => dealDamage(heroPower()));
$('resetBtn').addEventListener('click', () => {
  if (confirm('Reset all progress?')) { state = freshState(); selectedUid = null; wave = 1; spawnEnemy(); save(); renderAll(); log('Save reset. Fresh hero, fresh farm.'); }
});

/* ---------- main loop: auto-combat ---------- */
spawnEnemy();
renderAll();
log('Welcome to LootFarm. Your hero farms automatically — tap to hit harder. Good drops sell, great drops equip.');
setInterval(() => {
  const speed = boosterActive('farmUntil') ? 2 : 1;
  dealDamage(heroPower() * 0.5 * speed);
  renderHeader(); renderShop();
}, 1000);
setInterval(save, 5000);
