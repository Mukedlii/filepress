const { test } = require('node:test');
const assert = require('node:assert/strict');
const quota = require('../lib/quota.js');

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

const DAY1 = new Date(2026, 0, 5, 10, 0, 0);
const DAY2 = new Date(2026, 0, 6, 9, 0, 0);

test('fresh storage: full free quota available', () => {
  const s = fakeStorage();
  assert.equal(quota.remaining(s, 3, DAY1), 3);
  assert.equal(quota.canConvert(s, 3, false, DAY1), true);
});

test('three conversions exhaust the free quota', () => {
  const s = fakeStorage();
  quota.recordConversion(s, DAY1);
  quota.recordConversion(s, DAY1);
  assert.equal(quota.canConvert(s, 3, false, DAY1), true);
  quota.recordConversion(s, DAY1);
  assert.equal(quota.remaining(s, 3, DAY1), 0);
  assert.equal(quota.canConvert(s, 3, false, DAY1), false);
});

test('quota resets on a new day', () => {
  const s = fakeStorage();
  quota.recordConversion(s, DAY1);
  quota.recordConversion(s, DAY1);
  quota.recordConversion(s, DAY1);
  assert.equal(quota.canConvert(s, 3, false, DAY1), false);
  assert.equal(quota.remaining(s, 3, DAY2), 3);
  assert.equal(quota.canConvert(s, 3, false, DAY2), true);
});

test('unlocked users bypass the quota', () => {
  const s = fakeStorage();
  for (let i = 0; i < 10; i++) quota.recordConversion(s, DAY1);
  assert.equal(quota.canConvert(s, 3, true, DAY1), true);
});

test('corrupt stored state is treated as fresh', () => {
  const s = fakeStorage();
  s.setItem(quota.KEY, 'not json');
  assert.equal(quota.remaining(s, 3, DAY1), 3);
});
