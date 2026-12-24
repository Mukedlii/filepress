const { test } = require('node:test');
const assert = require('node:assert/strict');
const license = require('../lib/license.js');

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

function mockFetch(response, opts = {}) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    if (opts.throw) throw new Error('network down');
    return {
      ok: opts.ok !== false,
      status: opts.status || 200,
      json: async () => response,
    };
  };
  fn.calls = calls;
  return fn;
}

const PERMALINK = 'eftqe';

test('valid key verifies and sends the right request', async () => {
  const fetchImpl = mockFetch({ success: true, uses: 1, purchase: { email: 'a@b.c' } });
  const res = await license.verifyLicenseKey('KEY-123', { productPermalink: PERMALINK, fetchImpl });
  assert.equal(res.ok, true);
  assert.equal(res.reason, 'valid');
  assert.equal(fetchImpl.calls.length, 1);
  const call = fetchImpl.calls[0];
  assert.equal(call.url, 'https://api.gumroad.com/v2/licenses/verify');
  const body = new URLSearchParams(call.init.body);
  assert.equal(body.get('product_permalink'), PERMALINK);
  assert.equal(body.get('license_key'), 'KEY-123');
  assert.equal(body.get('increment_uses_count'), 'false');
});

test('unknown key is rejected', async () => {
  const fetchImpl = mockFetch({ success: false, message: 'That license does not exist' }, { ok: false, status: 404 });
  const res = await license.verifyLicenseKey('NOPE', { productPermalink: PERMALINK, fetchImpl });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'not_found');
});

test('refunded purchase is rejected', async () => {
  const fetchImpl = mockFetch({ success: true, uses: 1, purchase: { refunded: true } });
  const res = await license.verifyLicenseKey('KEY-123', { productPermalink: PERMALINK, fetchImpl });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'refunded');
});

test('chargebacked purchase is rejected', async () => {
  const fetchImpl = mockFetch({ success: true, uses: 1, purchase: { chargebacked: true } });
  const res = await license.verifyLicenseKey('KEY-123', { productPermalink: PERMALINK, fetchImpl });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'refunded');
});

test('empty key never hits the network', async () => {
  const fetchImpl = mockFetch({ success: true });
  const res = await license.verifyLicenseKey('   ', { productPermalink: PERMALINK, fetchImpl });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'empty_key');
  assert.equal(fetchImpl.calls.length, 0);
});

test('network failure is reported, not thrown', async () => {
  const fetchImpl = mockFetch(null, { throw: true });
  const res = await license.verifyLicenseKey('KEY-123', { productPermalink: PERMALINK, fetchImpl });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'network_error');
});

test('unlock persists in storage and can be cleared', () => {
  const s = fakeStorage();
  assert.equal(license.isUnlocked(s), false);
  license.storeUnlock(s, 'KEY-123');
  assert.equal(license.isUnlocked(s), true);
  assert.equal(license.getStoredKey(s), 'KEY-123');
  license.clearUnlock(s);
  assert.equal(license.isUnlocked(s), false);
});
