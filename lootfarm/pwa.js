'use strict';
/* LootFarm PWA — service worker registration + "Add to Home Screen" bar.
   Kept separate from game.js so game logic and balance stay untouched. */
(function () {
  /* ---------- service worker ---------- */
  if ('serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is a bonus, never break the game */ });
    });
  }

  /* ---------- install bar ---------- */
  const bar = document.getElementById('installBar');
  if (!bar) return;
  const DISMISS_KEY = 'lootfarm_install_dismissed';
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isStandalone) return; // already installed — never show
  let dismissed = false;
  try { dismissed = localStorage.getItem(DISMISS_KEY) === '1'; } catch (e) {}
  if (dismissed) return;

  const btn = document.getElementById('installBtn');
  const closeBtn = document.getElementById('installClose');
  const text = document.getElementById('installText');
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  let deferredPrompt = null;

  function showBar() { bar.classList.remove('hidden'); }
  function hideBar(permanent) {
    bar.classList.add('hidden');
    if (permanent) { try { localStorage.setItem(DISMISS_KEY, '1'); } catch (e) {} }
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    text.textContent = 'Install LootFarm on your home screen — full-screen, works offline.';
    btn.textContent = 'Install';
    showBar();
  });

  window.addEventListener('appinstalled', () => hideBar(true));

  if (btn) {
    btn.addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      try {
        const choice = await deferredPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') hideBar(true);
      } catch (e) {}
      deferredPrompt = null;
    });
  }
  if (closeBtn) closeBtn.addEventListener('click', () => hideBar(true));

  if (isIOS) {
    // iOS Safari has no beforeinstallprompt — show the manual steps instead.
    text.innerHTML = 'Install on iPhone: tap <b>Share</b> (⬆️) in Safari, then <b>Add to Home Screen</b>.';
    btn.style.display = 'none';
    showBar();
  }
})();
