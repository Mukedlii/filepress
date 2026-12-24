const { test } = require('node:test');
const assert = require('node:assert/strict');
const plan = require('../lib/plan.js');

test('parsePageRanges handles singles, ranges and mixes', () => {
  assert.deepEqual(plan.parsePageRanges('1-3,5,8', 10), [1, 2, 3, 5, 8]);
  assert.deepEqual(plan.parsePageRanges('2', 10), [2]);
  assert.deepEqual(plan.parsePageRanges(' 3 - 4 , 1 ', 10), [1, 3, 4]);
});

test('parsePageRanges dedupes and sorts', () => {
  assert.deepEqual(plan.parsePageRanges('5,1-3,2', 10), [1, 2, 3, 5]);
});

test('parsePageRanges rejects garbage and out-of-range pages', () => {
  assert.throws(() => plan.parsePageRanges('', 10));
  assert.throws(() => plan.parsePageRanges('abc', 10));
  assert.throws(() => plan.parsePageRanges('3-1', 10));
  assert.throws(() => plan.parsePageRanges('0', 10));
  assert.throws(() => plan.parsePageRanges('11', 10));
  assert.throws(() => plan.parsePageRanges('1,,2', 10));
});

test('formatInfo maps formats and rejects unknown ones', () => {
  assert.equal(plan.formatInfo('JPG').mime, 'image/jpeg');
  assert.equal(plan.formatInfo('png').ext, 'png');
  assert.equal(plan.formatInfo('webp').mime, 'image/webp');
  assert.throws(() => plan.formatInfo('tiff'));
});

test('fitDimensions never upscales and preserves aspect', () => {
  assert.deepEqual(plan.fitDimensions(400, 300, null, null), { width: 400, height: 300, scale: 1 });
  const d = plan.fitDimensions(2000, 1000, 1000, null);
  assert.equal(d.width, 1000);
  assert.equal(d.height, 500);
  const d2 = plan.fitDimensions(2000, 1000, null, 250);
  assert.equal(d2.width, 500);
  assert.equal(d2.height, 250);
});

test('clampQuality bounds values and defaults sensibly', () => {
  assert.equal(plan.clampQuality(0.5), 0.5);
  assert.equal(plan.clampQuality(7), 1);
  assert.equal(plan.clampQuality(0), 0.05);
  assert.equal(plan.clampQuality('x'), 0.85);
});

test('baseName strips the extension', () => {
  assert.equal(plan.baseName('photo.heic'), 'photo');
  assert.equal(plan.baseName('archive.tar.pdf'), 'archive.tar');
  assert.equal(plan.baseName('noext'), 'noext');
});
