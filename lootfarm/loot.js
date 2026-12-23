/* LootFarm core logic — pure, testable. Works in browser (window.LootCore) and Node (module.exports). */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LootCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const RARITIES = [
    { id: 'common',    name: 'Common',    color: '#b8bec9', baseWeight: 620, statMult: 1.0,  valueMult: 1 },
    { id: 'magic',     name: 'Magic',     color: '#4f8ff7', baseWeight: 240, statMult: 1.5,  valueMult: 3 },
    { id: 'rare',      name: 'Rare',      color: '#ffd94f', baseWeight: 95,  statMult: 2.2,  valueMult: 8 },
    { id: 'unique',    name: 'Unique',    color: '#ff8a3d', baseWeight: 35,  statMult: 3.4,  valueMult: 25 },
    { id: 'legendary', name: 'Legendary', color: '#ff4f6d', baseWeight: 10,  statMult: 5.5,  valueMult: 80 },
  ];

  const ZONES = [
    { id: 'meadow', name: 'Green Meadow',   minLevel: 1,  tier: 0, enemyHp: 30,  enemyXp: 12, goldMin: 4,  goldMax: 10, dropChance: 0.34, rarityShift: 0 },
    { id: 'forest', name: 'Dark Forest',    minLevel: 5,  tier: 1, enemyHp: 120, enemyXp: 34, goldMin: 12, goldMax: 28, dropChance: 0.38, rarityShift: 0.55 },
    { id: 'peaks',  name: 'Dragon Peaks',   minLevel: 10, tier: 2, enemyHp: 420, enemyXp: 95, goldMin: 32, goldMax: 75, dropChance: 0.42, rarityShift: 1.2 },
  ];

  const TYPES = [
    { id: 'weapon', name: 'Weapon', mainStat: 'Power' },
    { id: 'armor',  name: 'Armor',  mainStat: 'Guard' },
    { id: 'amulet', name: 'Amulet', mainStat: 'Luck' },
  ];

  const PREFIX = {
    common: ['Worn', 'Plain', 'Old'],
    magic: ['Glowing', 'Sturdy', 'Keen'],
    rare: ['Runed', 'Shadow', 'Storm'],
    unique: ['Doomcaller', 'Kingsbane', 'Voidtouched'],
    legendary: ['Worldsplitter', 'Eternal', 'Godforged'],
  };
  const BASE_NAMES = { weapon: ['Sword', 'Axe', 'Blade', 'Mace'], armor: ['Plate', 'Mail', 'Shield', 'Helm'], amulet: ['Amulet', 'Pendant', 'Charm', 'Eye'] };

  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Rarity roll. luckBonus: additive multiplier on rare+ weights (0.5 = +50%).
     zoneShift: 0..~1.5, progressively moves weight from common towards rare+. */
  function rarityWeights(luckBonus, zoneShift) {
    const luck = Math.max(0, luckBonus || 0);
    const shift = Math.max(0, zoneShift || 0);
    return RARITIES.map((r, i) => {
      let w = r.baseWeight;
      if (i === 0) w *= Math.max(0.25, 1 - 0.28 * shift);            // common shrinks in higher zones
      if (i >= 2) w *= (1 + luck) * (1 + 0.85 * shift);               // rare+ grows with luck and zone
      if (i === 1) w *= (1 + 0.4 * luck) * (1 + 0.3 * shift);
      return w;
    });
  }

  function rollRarity(rng, luckBonus, zoneShift) {
    const weights = rarityWeights(luckBonus, zoneShift);
    const total = weights.reduce((a, b) => a + b, 0);
    let x = rng() * total;
    for (let i = 0; i < RARITIES.length; i++) {
      x -= weights[i];
      if (x <= 0) return RARITIES[i];
    }
    return RARITIES[0];
  }

  let uidCounter = 1;
  function generateItem(level, rarity, rng) {
    const type = TYPES[Math.floor(rng() * TYPES.length)];
    const prefix = PREFIX[rarity.id][Math.floor(rng() * PREFIX[rarity.id].length)];
    const base = BASE_NAMES[type.id][Math.floor(rng() * BASE_NAMES[type.id].length)];
    const lvl = Math.max(1, Math.round(level + (rng() * 4 - 1)));
    const main = Math.max(1, Math.round((4 + lvl * 2.2) * rarity.statMult * (0.85 + rng() * 0.4)));
    const item = {
      uid: 'it' + (uidCounter++) + '_' + Math.floor(rng() * 1e9).toString(36),
      name: prefix + ' ' + base,
      type: type.id,
      typeName: type.name,
      mainStat: type.mainStat,
      rarity: rarity.id,
      rarityName: rarity.name,
      color: rarity.color,
      level: lvl,
      power: main,
      luck: type.id === 'amulet' ? Math.round(main * 0.35) : Math.round(rng() * main * 0.15),
      enhance: 0,
    };
    item.value = itemSellValue(item);
    return item;
  }

  function itemSellValue(item) {
    const r = RARITIES.find((x) => x.id === item.rarity) || RARITIES[0];
    return Math.max(1, Math.round((6 + item.level * 3 + item.power * 1.4) * r.valueMult * (1 + (item.enhance || 0) * 0.35)));
  }

  /* Drop roll for one kill. Returns item or null. */
  function rollDrop(rng, opts) {
    const zone = opts.zone;
    if (rng() > zone.dropChance + (opts.dropBonus || 0)) return null;
    const rarity = rollRarity(rng, opts.luckBonus || 0, zone.rarityShift + Math.min(0.5, (opts.heroLevel || 1) * 0.012));
    return generateItem(Math.max(zone.minLevel, opts.heroLevel || 1), rarity, rng);
  }

  /* Marketplace: 10% fee is burned (removed from the economy), seller receives 90%. */
  function computeMarketFee(price) {
    const p = Math.max(0, Math.floor(price));
    const fee = Math.floor(p * 0.10);
    return { price: p, fee, sellerGets: p - fee, burned: fee };
  }

  function enhanceCost(item) {
    return Math.round(20 + item.level * 12 + (item.enhance || 0) * 45 + item.power * 2);
  }
  /* Enhance: deterministic stat growth; the cost is the gold sink. Returns new item copy. */
  function enhanceItem(item) {
    const copy = Object.assign({}, item);
    copy.enhance = (item.enhance || 0) + 1;
    copy.power = Math.round(item.power * 1.15) + 1;
    copy.value = itemSellValue(copy);
    return copy;
  }

  const BOOSTERS = [
    { id: 'luck',  name: 'Luck Charm',    desc: '+60% drop chance bonus & better rarity odds, 10 min', minutes: 10, gold: 150, stars: 100 },
    { id: 'farm',  name: 'Double Farm',   desc: 'Auto-farm speed x2, 10 min',                          minutes: 10, gold: 120, stars: 75 },
    { id: 'bag',   name: 'Bigger Bag',    desc: '+12 inventory slots, permanent',                       minutes: 0,  gold: 200, stars: 150 },
  ];

  function createState() {
    return {
      hero: { level: 1, xp: 0, xpNext: 40, gold: 60 },
      zoneId: 'meadow',
      inventory: [],
      equipped: { weapon: null, armor: null, amulet: null },
      bagBonus: 0,
      boosters: { luckUntil: 0, farmUntil: 0 },
      market: [],           // listings: {listingId, item, price, seller: 'You'|'System'}
      stats: { kills: 0, drops: 0, goldEarned: 0, goldBurned: 0 },
      lastDropUid: null,
    };
  }

  function bagCapacity(state) { return 12 + (state.bagBonus || 0); }

  function seedMarket(state, rng) {
    const s = Object.assign({}, state, { market: state.market.slice() });
    const levels = [2, 4, 6, 9, 12];
    for (let i = 0; i < 5; i++) {
      const rarity = rollRarity(rng, 0.15, i * 0.25);
      const item = generateItem(levels[i], rarity, rng);
      s.market.push({ listingId: 'sys' + i + '_' + item.uid, item, price: Math.round(item.value * 2.4), seller: 'System' });
    }
    return s;
  }

  function serialize(state) { return JSON.stringify(state); }
  function deserialize(json) {
    const s = JSON.parse(json);
    if (!s || !s.hero || typeof s.hero.gold !== 'number' || !Array.isArray(s.inventory)) throw new Error('bad save');
    const base = createState();
    return Object.assign(base, s, { hero: Object.assign(base.hero, s.hero), stats: Object.assign(base.stats, s.stats || {}) });
  }

  return { RARITIES, ZONES, TYPES, BOOSTERS, mulberry, rarityWeights, rollRarity, generateItem, itemSellValue, rollDrop, computeMarketFee, enhanceCost, enhanceItem, createState, bagCapacity, seedMarket, serialize, deserialize };
});
