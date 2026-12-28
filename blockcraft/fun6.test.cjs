// fun6 (2026-12-28): shared persistent world + trading + stake duels.
// Logic-level proofs: Stars taint (stake exclusion), offer cleaning,
// accept-reset arithmetic helpers, shared-delta merge + idempotence,
// duel pot totals.
const assert = require('node:assert/strict');
const L = require('./logic.js');

// ---------- 1. Stars-bought fungibles can never be staked/traded ----------
{
  const s = L.defaultState();
  s.coins = 100; s.inv = { 7: 10 };
  const coinChest = L.SHOP.find(o => o.id === 'coin_chest'); // ⭐25 -> 500 coins
  assert.equal(L.paidGrant(s, coinChest), true);
  s.coins += 500; // the delivery lands
  assert.equal(L.stakeableCoins(s), 100, 'only the earned 100 coins are stakeable');
  assert.equal(L.offerFits(s, { coins: 101, items: {} }), false, 'cannot offer tainted coins');
  assert.equal(L.offerFits(s, { coins: 100, items: {} }), true, 'earned coins offer fine');
  const glacier = L.SHOP.find(o => o.id === 'glacier_set'); // ⭐45 -> blocks {76,77,78}
  L.paidGrant(s, glacier);
  for (const id in glacier.grant.blocks) s.inv[id] = (s.inv[id] || 0) + glacier.grant.blocks[id];
  assert.equal(L.stakeableCount(s, 76), 0, 'Stars-bought ice bricks are untradeable');
  s.inv[76] += 5; // earn 5 more by playing
  assert.equal(L.stakeableCount(s, 76), 5, 'earned bricks on top of bought ones are tradeable');
  assert.equal(L.offerFits(s, { coins: 0, items: { 76: 6 } }), false);
  assert.equal(L.offerFits(s, { coins: 0, items: { 76: 5 } }), true);
  // free / non-paid grants never taint
  const s2 = L.defaultState();
  assert.equal(L.paidGrant(s2, { id: 'x', stars: 0, grant: { coins: 50 } }), false);
  assert.equal(L.stakeableCoins(s2), 0, 'no phantom taint (balance is still 0)');
  s2.coins = 50; assert.equal(L.stakeableCoins(s2), 50, 'untainted balance fully stakeable');
  // spending burns the taint first (market purchase inside logic)
  const s3 = L.defaultState();
  L.paidGrant(s3, coinChest); s3.coins = 500;
  assert.equal(L.stakeableCoins(s3), 0);
  const offer = L.MARKET[0];
  s3.coins = 10000; // rich in earned coins too
  assert.equal(L.buyMarket(s3, offer.id), true);
  assert.equal(s3.paid.coins, Math.max(0, 500 - offer.cost), 'market spend burned taint first');
  console.log('PASS fun6 Stars taint: bought coins/blocks excluded, earned free, spend burns taint');
}

// ---------- 2. offer cleaning ----------
{
  assert.deepEqual(L.cleanOffer({ coins: 5, items: { 7: 2 } }), { coins: 5, items: { 7: 2 } });
  assert.deepEqual(L.cleanOffer({}), { coins: 0, items: {} });
  assert.equal(L.cleanOffer({ coins: -1 }), null, 'negative coins rejected');
  assert.equal(L.cleanOffer({ coins: 1.5 }), null, 'fractional coins rejected');
  assert.equal(L.cleanOffer({ items: { 9999: 1 } }), null, 'unknown item id rejected');
  assert.equal(L.cleanOffer({ items: { 7: 0 } }), null, 'zero count rejected');
  assert.equal(L.cleanOffer({ items: { 7: 1000 } }), null, 'over-cap count rejected');
  const many = {}; for (let i = 0; i < 9; i++) many[31 + i] = 1;
  assert.equal(L.cleanOffer({ items: many }), null, 'more than 8 kinds rejected');
  assert.equal(L.offerEmpty(L.cleanOffer({})), true);
  assert.equal(L.offerEquals({ coins: 3, items: { 7: 1 } }, { coins: 3, items: { 7: 1 } }), true);
  assert.equal(L.offerEquals({ coins: 3, items: { 7: 1 } }, { coins: 3, items: { 7: 2 } }), false);
  console.log('PASS fun6 offer cleaning + equality');
}

// ---------- 3. duel pot = both stakes, exactly ----------
{
  const pot = L.addOffers({ coins: 40, items: { 20: 2 } }, { coins: 25, items: { 20: 1, 14: 8 } });
  assert.deepEqual(pot, { coins: 65, items: { 20: 3, 14: 8 } }, 'winner receives both stakes in full');
  console.log('PASS fun6 duel pot totals');
}

// ---------- 4. shared-world delta: ts merge + idempotent apply ----------
{
  assert.equal(L.editBeats(undefined, [3, 100]), true, 'first write wins the cell');
  assert.equal(L.editBeats([3, 100], [0, 200]), true, 'newer break beats older place');
  assert.equal(L.editBeats([0, 200], [3, 100]), false, 'older place cannot resurrect over newer break');
  assert.equal(L.editBeats([3, 100], [3, 100]), false, 'identical write is a no-op');
  const w = L.generateWorld(20261220, 'meadow');
  const before = Uint8Array.from(w.data);
  // pick a cell that is air above ground away from spawn and change it
  let cell = null;
  for (let x = 20; x < 60 && !cell; x++) for (let z = 20; z < 60; z++) {
    const top = L.surfaceY(w.data, x, z);
    if (top > 0 && Math.abs(x - w.spawn.x) > 6 && Math.abs(z - w.spawn.z) > 6) { cell = [x, top + 1, z]; break; }
  }
  assert.ok(cell, 'found a test cell');
  const key = cell.join(',');
  const delta = { [key]: [9, 5000] };
  const n1 = L.applySharedDelta(w.data, delta);
  assert.equal(n1, 1);
  assert.equal(w.data[L.idx(...cell)], 9);
  const snapshot = Uint8Array.from(w.data);
  const n2 = L.applySharedDelta(w.data, delta); // apply again: same result (idempotent)
  assert.deepEqual([...w.data], [...snapshot], 'second apply changes nothing');
  // a stale edit (older ts) merged at the map level must not win either
  assert.equal(L.editBeats(delta[key], [0, 4000]), false);
  assert.notDeepEqual([...before], [...snapshot], 'delta really changed the terrain');
  console.log('PASS fun6 shared delta merge + idempotence');
}
console.log('fun6.test.cjs OK');
