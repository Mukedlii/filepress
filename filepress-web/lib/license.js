// License verification for the paid unlock, per payment provider.
//
// Gumroad (legacy): POST https://api.gumroad.com/v2/licenses/verify
//   body: product_permalink, license_key, increment_uses_count=false
//
// Dodo Payments: the license lifecycle endpoints are PUBLIC (no API key) and
// are documented for direct calls from client apps
// (https://docs.dodopayments.com/features/license-keys):
//   POST {apiBase}/licenses/activate  {license_key, name}
//     → 201 {id: "lki_...", ...} | 404 unknown key | 403 key not active |
//       422 activation limit reached
//   POST {apiBase}/licenses/validate  {license_key, license_key_instance_id?}
//     → 200 {valid: true|false}
//   apiBase is https://test.dodopayments.com in test mode and
//   https://live.dodopayments.com in live mode (set in config.js).
// First entry of a Dodo key activates it on this device and stores the
// returned instance id; later entries validate key + instance. If activation
// reports the limit (422) — e.g. the same browser activated before a storage
// clear — a plain validate decides: a genuinely valid key still unlocks.
//
// fetch is injected so Node tests can mock it. UMD: window.FPWLicense /
// module.exports. The provider is chosen by opts.provider ('gumroad' is the
// default so older callers keep working).
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FPWLicense = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const STORE_KEY = 'fpw.license.v1';
  const VERIFY_URL = 'https://api.gumroad.com/v2/licenses/verify';
  const DODO_DEFAULT_API_BASE = 'https://test.dodopayments.com';

  async function verifyGumroad(licenseKey, opts) {
    const fetchImpl = opts.fetchImpl || (typeof fetch !== 'undefined' ? fetch : null);
    if (!fetchImpl) return { ok: false, reason: 'no_fetch' };
    const body = new URLSearchParams({
      product_permalink: opts.productPermalink,
      license_key: licenseKey,
      increment_uses_count: 'false',
    });
    let res;
    try {
      res = await fetchImpl(VERIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
    } catch (e) {
      return { ok: false, reason: 'network_error' };
    }
    let data = null;
    try { data = await res.json(); } catch (e) { /* non-JSON */ }
    if (!res.ok || !data || data.success !== true) {
      return { ok: false, reason: 'not_found' };
    }
    const p = data.purchase || {};
    if (p.refunded || p.chargebacked || p.disputed) {
      return { ok: false, reason: 'refunded' };
    }
    if (p.test_mode) return { ok: false, reason: 'test_purchase' };
    return { ok: true, reason: 'valid', uses: data.uses || 0, purchase: p };
  }

  async function dodoPost(fetchImpl, apiBase, path, payload) {
    const res = await fetchImpl(apiBase.replace(/\/+$/, '') + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    let data = null;
    try { data = await res.json(); } catch (e) { /* non-JSON */ }
    return { res, data };
  }

  async function verifyDodo(licenseKey, opts) {
    const fetchImpl = opts.fetchImpl || (typeof fetch !== 'undefined' ? fetch : null);
    if (!fetchImpl) return { ok: false, reason: 'no_fetch' };
    const apiBase = opts.dodoApiBase || DODO_DEFAULT_API_BASE;

    // This device already activated the key once: validate key + instance.
    if (opts.instanceId) {
      let out;
      try {
        out = await dodoPost(fetchImpl, apiBase, '/licenses/validate', {
          license_key: licenseKey,
          license_key_instance_id: opts.instanceId,
        });
      } catch (e) {
        return { ok: false, reason: 'network_error' };
      }
      if (out.res.ok && out.data && out.data.valid === true) {
        return { ok: true, reason: 'valid', instanceId: opts.instanceId };
      }
      if (out.res.ok) return { ok: false, reason: 'not_active' };
      return { ok: false, reason: 'not_found' };
    }

    // First entry: activate the key on this device.
    let act;
    try {
      act = await dodoPost(fetchImpl, apiBase, '/licenses/activate', {
        license_key: licenseKey,
        name: opts.instanceName || 'FilePress Web (browser)',
      });
    } catch (e) {
      return { ok: false, reason: 'network_error' };
    }
    if (act.res.ok && act.data && act.data.id) {
      return { ok: true, reason: 'valid', instanceId: act.data.id };
    }
    if (act.res.status === 404) return { ok: false, reason: 'not_found' };
    if (act.res.status === 403) return { ok: false, reason: 'not_active' };
    if (act.res.status === 422) {
      // Activation limit reached. The key may still be genuine (e.g. this
      // browser activated it before local storage was cleared) — let a
      // plain validate decide instead of rejecting a paying customer.
      let val;
      try {
        val = await dodoPost(fetchImpl, apiBase, '/licenses/validate', { license_key: licenseKey });
      } catch (e) {
        return { ok: false, reason: 'network_error' };
      }
      if (val.res.ok && val.data && val.data.valid === true) {
        return { ok: true, reason: 'valid', instanceId: null };
      }
      return { ok: false, reason: 'activation_limit' };
    }
    return { ok: false, reason: 'not_found' };
  }

  async function verifyLicenseKey(licenseKey, opts) {
    const key = String(licenseKey || '').trim();
    if (!key) return { ok: false, reason: 'empty_key' };
    opts = opts || {};
    if (opts.provider === 'dodo') return verifyDodo(key, opts);
    return verifyGumroad(key, opts);
  }

  function storeUnlock(storage, licenseKey, meta) {
    try {
      storage.setItem(STORE_KEY, JSON.stringify({
        key: String(licenseKey).trim(),
        unlockedAt: new Date().toISOString(),
        provider: (meta && meta.provider) || null,
        instanceId: (meta && meta.instanceId) || null,
      }));
    } catch (e) { /* ignore */ }
  }

  function getStoredRecord(storage) {
    try {
      const raw = storage.getItem(STORE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.key ? parsed : null;
    } catch (e) { return null; }
  }

  function getStoredKey(storage) {
    const rec = getStoredRecord(storage);
    return rec ? rec.key : null;
  }

  function getStoredInstanceId(storage) {
    const rec = getStoredRecord(storage);
    return rec && rec.instanceId ? rec.instanceId : null;
  }

  function isUnlocked(storage) {
    return !!getStoredKey(storage);
  }

  function clearUnlock(storage) {
    try { storage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
  }

  return {
    STORE_KEY, VERIFY_URL, DODO_DEFAULT_API_BASE,
    verifyLicenseKey, storeUnlock, getStoredKey, getStoredInstanceId,
    isUnlocked, clearUnlock,
  };
});
