// excite-v1: main quest chain, daily challenge, level milestones
const assert = require('node:assert/strict');
const L = require('./logic.js');

// ---------- 1. main chain: full playthrough, event by event ----------
{
  const s = L.defaultState();
  let cur = L.chainCurrent(s);
  assert.equal(cur.stage.id, 'log'); assert.equal(cur.index, 0); assert.equal(cur.total, 11); // fun2: chain grew to 11
  assert.equal(cur.cur, 0); assert.equal(cur.goal, 1);
  // wrong event does nothing
  assert.deepEqual(L.chainOnEvent(s, 'mine', 3), []);
  assert.equal(L.chainCurrent(s).stage.id, 'log');
  // stage 1: first log
  let done = L.chainOnEvent(s, 'mine', 5);
  assert.equal(done.length, 1); assert.equal(done[0].id, 'log');
  assert.equal(s.coins, 10); assert.equal(s.xp, 5);
  // stage 2: planks (1/2), then wood pickaxe
  assert.deepEqual(L.chainOnEvent(s, 'craft', 'sticks'), []);
  assert.deepEqual(L.chainOnEvent(s, 'craft', 'planks'), []);
  cur = L.chainCurrent(s); assert.equal(cur.stage.id, 'wpick');
  assert.equal(cur.cur, 1); assert.equal(cur.goal, 2);
  done = L.chainOnEvent(s, 'tool', 'wood');
  assert.equal(done.length, 1); assert.equal(done[0].id, 'wpick');
  // stage 3: 10 stone
  for (let i = 0; i < 9; i++) assert.deepEqual(L.chainOnEvent(s, 'mine', 3), []);
  assert.equal(L.chainCurrent(s).cur, 9);
  done = L.chainOnEvent(s, 'mine', 3);
  assert.equal(done[0].id, 'stone');
  // stage 4: stone pickaxe
  done = L.chainOnEvent(s, 'tool', 'stone'); assert.equal(done[0].id, 'spick');
  // stage 5: 3 iron ore
  L.chainOnEvent(s, 'mine', 11); L.chainOnEvent(s, 'mine', 11);
  done = L.chainOnEvent(s, 'mine', 11); assert.equal(done[0].id, 'iron');
  // stage 6: iron pickaxe
  done = L.chainOnEvent(s, 'tool', 'iron'); assert.equal(done[0].id, 'ipick');
  // stage 7: 3 gold ore
  L.chainOnEvent(s, 'mine', 12); L.chainOnEvent(s, 'mine', 12);
  done = L.chainOnEvent(s, 'mine', 12); assert.equal(done[0].id, 'gold');
  // stage 8: diamond pickaxe
  done = L.chainOnEvent(s, 'tool', 'diamond'); assert.equal(done[0].id, 'dpick');
  // stage 9: 3 chests
  L.chainOnEvent(s, 'chest'); L.chainOnEvent(s, 'chest');
  assert.equal(L.chainCurrent(s).cur, 2);
  done = L.chainOnEvent(s, 'chest'); assert.equal(done[0].id, 'chests');
  // stage 10: King Slime — no longer the end (fun2 added stage 11)
  done = L.chainOnEvent(s, 'king'); assert.equal(done[0].id, 'king');
  assert.equal(s.chain.done, false);
  assert.equal(L.chainCurrent(s).stage.id, 'golem');
  // totals so far: stage coins 10+25+30+40+60+60+90+150+120+300 = 885, no final yet
  assert.equal(s.coins, 885);
  assert.equal(s.xp, 180);
  // stage 11: Crystal Golem + final reward
  done = L.chainOnEvent(s, 'golem'); assert.equal(done[0].id, 'golem');
  assert.equal(s.chain.done, true); assert.equal(L.chainCurrent(s), null);
  assert.equal(s.chain.finalPaid, true);
  // totals: 885 + 400 golem stage + 500 final = 1785 coins; xp 180 + 80 + 100 = 360
  assert.equal(s.coins, 885 + 400 + 500);
  assert.equal(s.xp, 180 + 80 + 100);
  // events after completion are inert
  assert.deepEqual(L.chainOnEvent(s, 'mine', 5), []);
  console.log('PASS excite chain full playthrough (11 stages, rewards 1785 coins / 360 xp)');
}

// ---------- 1b. chain persistence: JSON round-trip mid-chain ----------
{
  const s = L.defaultState();
  L.chainOnEvent(s, 'mine', 5);
  L.chainOnEvent(s, 'craft', 'planks'); L.chainOnEvent(s, 'tool', 'wood');
  for (let i = 0; i < 4; i++) L.chainOnEvent(s, 'mine', 3);
  const back = JSON.parse(JSON.stringify(s));
  assert.deepEqual(back.chain, s.chain);
  const cur = L.chainCurrent(back);
  assert.equal(cur.stage.id, 'stone'); assert.equal(cur.cur, 4); assert.equal(cur.goal, 10);
  console.log('PASS excite chain persistence round-trip');
}

// ---------- 1c. veteran fast-forward from persistent facts ----------
{
  const s = L.defaultState();
  s.stats.logs = 9; s.stats.gold = 4; s.stats.chests = 5; s.stats.kings = 1;
  s.tool = 'diamond'; s.first60.done = true;
  const settled = L.chainSettle(s);
  // log + wpick credit from facts; stone has no cumulative stat -> stops there
  assert.deepEqual(settled.map(x => x.id), ['log', 'wpick']);
  assert.equal(L.chainCurrent(s).stage.id, 'stone');
  for (let i = 0; i < 10; i++) L.chainOnEvent(s, 'mine', 3);
  // stone done -> spick (tool fact), iron needs real mining -> stops at iron
  assert.equal(L.chainCurrent(s).stage.id, 'iron');
  for (let i = 0; i < 3; i++) L.chainOnEvent(s, 'mine', 11);
  // ipick (tool fact), gold (stat fact), dpick (tool fact), chests (stat
  // fact), king (stat fact) all cascade -> stops at the fun2 golem
  // stage, which has no fact in this save yet
  assert.equal(s.chain.done, false);
  assert.equal(L.chainCurrent(s).stage.id, 'golem');
  L.chainOnEvent(s, 'golem');
  assert.equal(s.chain.done, true);
  assert.equal(L.chainCurrent(s), null);
  console.log('PASS excite chain veteran fast-forward (facts cascade)');
}

// ---------- 1d. every chain stage is completable in a real world ----------
{
  for (const seed of [20261220, 777, 42, 1, 2026]) {
    const w = L.generateWorld(seed, 'meadow');
    const cnt = {};
    for (const b of w.data) cnt[b] = (cnt[b] || 0) + 1;
    assert.ok((cnt[5] || 0) >= 3, `logs for wood pick seed=${seed}`);       // stage 1 + craft mats
    assert.ok((cnt[3] || 0) >= 10 + 8, `stone seed=${seed}`);               // stage 3 + stone pick mats
    assert.ok((cnt[11] || 0) >= 3 + 6, `iron seed=${seed}`);                 // stage 5 + iron pick mats
    assert.ok((cnt[12] || 0) >= 3 + 6, `gold seed=${seed}`);                 // stage 7 + gold pick mats
    assert.ok((cnt[13] || 0) >= 4, `diamond for diamond pick seed=${seed}`);// stage 8 craft mats
    assert.equal(w.chests.length, 12, `12 chests seed=${seed}`);           // stage 9: 3 of 12 (fun2: +3 shrine chests)
    assert.ok(w.cave, `crystal cave seed=${seed}`);
  }
  // King Slime stage rides the existing king quest/spawn path (stats.kings)
  assert.ok(L.QUESTS.some(q => q.id === 'king1' && q.stat === 'kings'));
  console.log('PASS excite chain world completability (5 seeds: ores, 9 chests, cave)');
}

// ---------- 2. daily challenge: rotation, progress, streak ----------
{
  // rotation: 8 consecutive local days cover all 8 challenges exactly once
  const ids = new Set();
  for (let d = 5; d < 13; d++) {
    const s = L.defaultState();
    const { def } = L.ensureDailyChallenge(s, new Date(2026, 0, d, 12));
    ids.add(def.id);
  }
  assert.equal(ids.size, 8);
  assert.equal(L.DAILY_CHALLENGES.length, 8);
  console.log('PASS excite daily rotation (8 distinct challenges in 8 days)');
}
{
  const s = L.defaultState();
  const d0 = new Date(2026, 2, 10, 12); // local noon, DST-safe
  const { def, state } = L.ensureDailyChallenge(s, d0);
  assert.equal(state.baseline, 0);
  assert.equal(L.dailyChallengeProgress(s, d0), 0);
  // not yet complete
  assert.equal(L.completeDailyChallenge(s, d0), null);
  // do the work (stat-based, like expeditions)
  s.stats[def.stat] += def.goal;
  assert.equal(L.dailyChallengeProgress(s, d0), def.goal);
  const r1 = L.completeDailyChallenge(s, d0);
  assert.equal(r1.streak, 1); assert.equal(r1.bonus, 0);
  assert.equal(r1.coins, def.reward); assert.equal(s.coins, def.reward);
  assert.equal(s.xp, 15);
  // no double claim
  assert.equal(L.completeDailyChallenge(s, d0), null);
  // streak still shown the next day (alive), gone after a missed day
  const d1 = new Date(2026, 2, 11, 12), d2 = new Date(2026, 2, 12, 12);
  assert.equal(L.dailyChallengeStreak(s, d1), 1);
  assert.equal(L.dailyChallengeStreak(s, d2), 0);
  // next day: new challenge state, baseline = current stat, streak continues
  const e1 = L.ensureDailyChallenge(s, d1);
  assert.notEqual(e1.state, state);
  assert.equal(e1.state.baseline, s.stats[e1.def.stat] || 0);
  assert.equal(L.dailyChallengeProgress(s, d1), 0);
  s.stats[e1.def.stat] += e1.def.goal;
  const r2 = L.completeDailyChallenge(s, d1);
  assert.equal(r2.streak, 2); assert.equal(r2.bonus, 10);
  // skip a day -> streak resets to 1
  const d3 = new Date(2026, 2, 13, 12);
  const e3 = L.ensureDailyChallenge(s, d3);
  s.stats[e3.def.stat] += e3.def.goal;
  const r3 = L.completeDailyChallenge(s, d3);
  assert.equal(r3.streak, 1);
  console.log('PASS excite daily progress/streak/reset/no-double-claim');
}
{
  // midnight rollover in local time: 23:59 vs 00:01 are different challenges days
  const s = L.defaultState();
  const a = L.ensureDailyChallenge(s, new Date(2026, 5, 15, 23, 59));
  const b = L.ensureDailyChallenge(s, new Date(2026, 5, 16, 0, 1));
  assert.notEqual(a.state.day, b.state.day);
  assert.equal(b.state.day, '2026-06-16');
  assert.equal(L.localDayKey(new Date(2026, 0, 5, 9)), '2026-01-05');
  // persistence: daily state + streak survive a save round-trip
  const s2 = L.defaultState();
  const d = new Date(2026, 7, 20, 10);
  const e = L.ensureDailyChallenge(s2, d);
  s2.stats[e.def.stat] += e.def.goal;
  L.completeDailyChallenge(s2, d);
  const back = JSON.parse(JSON.stringify(s2));
  assert.deepEqual(back.dailyCh, s2.dailyCh);
  assert.equal(back.dailyChStreak, 1);
  assert.equal(back.dailyChLastDone, '2026-08-20');
  assert.equal(L.dailyChallengeStreak(back, d), 1);
  console.log('PASS excite daily midnight rollover + persistence');
}

// ---------- 3. level milestones ----------
{
  const s = L.defaultState();
  assert.deepEqual(L.ensureMilestones(s), []);
  assert.equal(L.nextMilestone(s).level, 3);
  s.xp = 105; // exactly level 3 on the existing curve
  assert.equal(L.levelForXp(s.xp).level, 3);
  let g = L.ensureMilestones(s);
  assert.deepEqual(g.map(m => m.id), ['knight']);
  assert.equal(s.owned.skin_knight, true);
  assert.deepEqual(L.ensureMilestones(s), []); // idempotent
  assert.equal(L.nextMilestone(s).level, 5);
  s.xp = 310; // level 5
  assert.equal(L.levelForXp(s.xp).level, 5);
  g = L.ensureMilestones(s);
  assert.deepEqual(g.map(m => m.id), ['ninja']);
  assert.equal(s.owned.skin_ninja, true);
  s.xp = 805; // level 8
  assert.equal(L.levelForXp(s.xp).level, 8);
  g = L.ensureMilestones(s);
  assert.deepEqual(g.map(m => m.id), ['fox']);
  assert.equal(s.owned.pet_fox, true);
  assert.equal(s.pet, 'fox'); // auto-equipped when petless
  s.xp = 1260; // level 10
  assert.equal(L.levelForXp(s.xp).level, 10);
  g = L.ensureMilestones(s);
  assert.deepEqual(g.map(m => m.id), ['royal']);
  assert.equal(s.owned.skin_royal, true);
  assert.equal(L.nextMilestone(s), null);
  // shop hint mapping (Stars path stays, level is the free alternative)
  assert.equal(L.milestoneForGrant({ skin: 'knight' }).level, 3);
  assert.equal(L.milestoneForGrant({ pet: 'fox' }).level, 8);
  assert.equal(L.milestoneForGrant({ skin: 'royal' }).level, 10);
  assert.equal(L.milestoneForGrant({ tool: 'diamond' }), null);
  assert.equal(L.milestoneForGrant(null), null);
  // Stars prices untouched
  assert.equal(L.SHOP.find(i => i.id === 'skin_knight').stars, 100);
  assert.equal(L.SHOP.find(i => i.id === 'pet_fox').stars, 200);
  assert.equal(L.SHOP.find(i => i.id === 'skin_royal').stars, 250);
  // persistence
  const back = JSON.parse(JSON.stringify(s));
  assert.deepEqual(back.milestones, { 3: true, 5: true, 8: true, 10: true });
  assert.deepEqual(L.ensureMilestones(back), []);
  console.log('PASS excite milestones L3/L5/L8/L10 grants + persistence');
}
console.log('PASS excite-v1 all');
