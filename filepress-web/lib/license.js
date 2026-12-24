// Gumroad license verification. Uses Gumroad's official license API:
//   POST https://api.gumroad.com/v2/licenses/verify
//   body: product_permalink, license_key, increment_uses_count=false
// fetch is injected so Node tests can mock it. UMD: window.FPWLicense / module.exports.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FPWLicense = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const STORE_KEY = 'fpw.license.v1';
  const VERIFY_URL = 'https://api.gumroad.com/v2/licenses/verify';

  async function verifyLicenseKey(licenseKey, opts) {
    const key = String(licenseKey || '').trim();
    if (!key) return { ok: false, reason: 'empty_key' };
    const fetchImpl = opts.fetchImpl || (typeof fetch !== 'undefined' ? fetch : null);
    if (!fetchImpl) return { ok: false, reason: 'no_fetch' };
    const body = new URLSearchParams({
      product_permalink: opts.productPermalink,
      license_key: key,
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

  function storeUnlock(storage, licenseKey) {
    try {
      storage.setItem(STORE_KEY, JSON.stringify({
        key: String(licenseKey).trim(),
        unlockedAt: new Date().toISOString(),
      }));
    } catch (e) { /* ignore */ }
  }

  function getStoredKey(storage) {
    try {
      const raw = storage.getItem(STORE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.key ? parsed.key : null;
    } catch (e) { return null; }
  }

  function isUnlocked(storage) {
    return !!getStoredKey(storage);
  }

  function clearUnlock(storage) {
    try { storage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
  }

  return { STORE_KEY, VERIFY_URL, verifyLicenseKey, storeUnlock, getStoredKey, isUnlocked, clearUnlock };
});
