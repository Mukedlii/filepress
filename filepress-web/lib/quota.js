// Daily free-quota logic. Pure + storage-injected so it runs in the browser
// (localStorage) and in Node tests (fake storage). UMD: window.FPWQuota / module.exports.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FPWQuota = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const KEY = 'fpw.quota.v1';

  function todayString(now) {
    const d = now ? new Date(now) : new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function getState(storage, now) {
    let raw = null;
    try { raw = storage.getItem(KEY); } catch (e) { /* storage unavailable */ }
    let state = null;
    if (raw) { try { state = JSON.parse(raw); } catch (e) { state = null; } }
    const today = todayString(now);
    if (!state || state.date !== today || typeof state.count !== 'number') {
      state = { date: today, count: 0 };
    }
    return state;
  }

  function remaining(storage, freePerDay, now) {
    const s = getState(storage, now);
    return Math.max(0, freePerDay - s.count);
  }

  function canConvert(storage, freePerDay, unlocked, now) {
    if (unlocked) return true;
    return remaining(storage, freePerDay, now) > 0;
  }

  function recordConversion(storage, now) {
    const s = getState(storage, now);
    s.count += 1;
    try { storage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* ignore */ }
    return s;
  }

  return { KEY, todayString, getState, remaining, canConvert, recordConversion };
});
