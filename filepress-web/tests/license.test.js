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

// ---- Dodo Payments provider -------------------------------------------------
// Response shapes per https://docs.dodopayments.com/features/license-keys and
// live probes of https://test.dodopayments.com (2026-12-29): activate returns
// 201 with an lki_ instance id, 404 for an unknown key, 403 for a disabled
// key, 422 at the activation limit; validate returns 200 {valid: boolean}.

function mockDodoFetch(handler) {
  const calls = [];
  const fn = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body });
    const out = handler(url, body);
    return {
      ok: out.status >= 200 && out.status < 300,
      status: out.status,
      json: async () => out.json,
    };
  };
  fn.calls = calls;
  return fn;
}

const DODO = { provider: 'dodo', dodoApiBase: 'https://test.dodopayments.com' };

test('dodo: fresh key activates and returns the instance id', async () => {
  const fetchImpl = mockDodoFetch((url) => {
    assert.ok(url.endsWith('/licenses/activate'));
    return { status: 201, json: { id: 'lki_123', license_key: 'KEY-9', name: 'x' } };
  });
  const res = await license.verifyLicenseKey('KEY-9', { ...DODO, fetchImpl });
  assert.equal(res.ok, true);
  assert.equal(res.reason, 'valid');
  assert.equal(res.instanceId, 'lki_123');
  assert.equal(fetchImpl.calls.length, 1);
  assert.equal(fetchImpl.calls[0].body.license_key, 'KEY-9');
});

test('dodo: unknown key is rejected as not_found (activate 404)', async () => {
  const fetchImpl = mockDodoFetch(() => ({ status: 404, json: { code: 'NOT_FOUND', message: 'nope' } }));
  const res = await license.verifyLicenseKey('NOPE', { ...DODO, fetchImpl });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'not_found');
});

test('dodo: disabled key is rejected as not_active (activate 403)', async () => {
  const fetchImpl = mockDodoFetch(() => ({ status: 403, json: { message: 'license is not active' } }));
  const res = await license.verifyLicenseKey('KEY-9', { ...DODO, fetchImpl });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'not_active');
});

test('dodo: activation limit falls back to validate and accepts a valid key', async () => {
  const fetchImpl = mockDodoFetch((url) => {
    if (url.endsWith('/licenses/activate')) return { status: 422, json: { message: 'limit' } };
    return { status: 200, json: { valid: true } };
  });
  const res = await license.verifyLicenseKey('KEY-9', { ...DODO, fetchImpl });
  assert.equal(res.ok, true);
  assert.equal(res.instanceId, null);
  assert.equal(fetchImpl.calls.length, 2);
  assert.ok(fetchImpl.calls[1].url.endsWith('/licenses/validate'));
});

test('dodo: activation limit with an invalid key stays rejected', async () => {
  const fetchImpl = mockDodoFetch((url) => {
    if (url.endsWith('/licenses/activate')) return { status: 422, json: { message: 'limit' } };
    return { status: 200, json: { valid: false } };
  });
  const res = await license.verifyLicenseKey('KEY-9', { ...DODO, fetchImpl });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'activation_limit');
});

test('dodo: stored instance validates key + instance', async () => {
  const fetchImpl = mockDodoFetch((url, body) => {
    assert.ok(url.endsWith('/licenses/validate'));
    assert.equal(body.license_key_instance_id, 'lki_123');
    return { status: 200, json: { valid: true } };
  });
  const res = await license.verifyLicenseKey('KEY-9', { ...DODO, instanceId: 'lki_123', fetchImpl });
  assert.equal(res.ok, true);
  assert.equal(res.instanceId, 'lki_123');
});

test('dodo: stored instance with valid:false is rejected', async () => {
  const fetchImpl = mockDodoFetch(() => ({ status: 200, json: { valid: false } }));
  const res = await license.verifyLicenseKey('KEY-9', { ...DODO, instanceId: 'lki_123', fetchImpl });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'not_active');
});

test('dodo: network failure is reported, not thrown', async () => {
  const fetchImpl = async () => { throw new Error('network down'); };
  const res = await license.verifyLicenseKey('KEY-9', { ...DODO, fetchImpl });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'network_error');
});

test('dodo: unlock record persists the instance id', () => {
  const s = fakeStorage();
  license.storeUnlock(s, 'KEY-9', { provider: 'dodo', instanceId: 'lki_123' });
  assert.equal(license.isUnlocked(s), true);
  assert.equal(license.getStoredKey(s), 'KEY-9');
  assert.equal(license.getStoredInstanceId(s), 'lki_123');
  license.clearUnlock(s);
  assert.equal(license.getStoredInstanceId(s), null);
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
