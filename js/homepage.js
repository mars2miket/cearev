/* homepage.js - CEAREV homepage: routing help, sign-in sync, decision log demo. */
(function () {
  'use strict';

  var reducedMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function isHome() {
    return !!(window.getState && window.getState().viewMode === 'home') ||
      window.location.hash === '#/home';
  }

  function goHome(e) {
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button)) return;
    if (e) e.preventDefault();
    if (window.storage) window.storage.set('viewMode', 'home');
    try { window.history.replaceState(null, '', '#/home'); } catch (err) { /* hash stays */ }
    if (window.setState) window.setState({ viewMode: 'home', noteActive: false });
    syncNav();
  }

  function syncNav() {
    var home = isHome();
    document.querySelectorAll('[data-mode="home"]').forEach(function (el) {
      el.classList.toggle('active', home);
      if (home) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    });
    if (home) {
      document.querySelectorAll('.seg-btn[data-mode]:not([data-mode="home"])')
        .forEach(function (el) { el.classList.remove('active'); });
      var label = document.getElementById('mobile-nav-label');
      var homeLink = document.querySelector('.mobile-nav-item[data-mode="home"]');
      if (label && homeLink) label.textContent = homeLink.textContent;
    }
  }

  document.querySelectorAll('[data-mode="home"]').forEach(function (el) {
    el.addEventListener('click', goHome);
  });

  // Start studying as a guest: plain Decks route, no sign-up and
  // nothing leaves the device (guest storage is local-only).
  var startGuest = document.getElementById('home-start-guest');
  if (startGuest) {
    startGuest.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
      e.preventDefault();
      var decks = document.querySelector('.seg-btn[data-mode="lists"]');
      if (decks) decks.click();
      else if (window.setState) window.setState({ viewMode: 'lists' });
      try { window.history.replaceState(null, '', '#/decks'); } catch (err) { /* hash stays */ }
    });
  }

  // Sign in: reuse the existing cloud sign-in flow. Hidden once
  // signed in; the Guest indicator beside it is the account chip.
  var signInBtn = document.getElementById('home-signin-btn');
  function syncSignIn() {
    if (!signInBtn) return;
    var indicator = document.getElementById('account-indicator');
    var signedIn = !!(indicator && indicator.classList.contains('signed-in')) ||
      !!(window.cloudSync && typeof window.cloudSync.isAuthenticated === 'function' &&
         window.cloudSync.isAuthenticated());
    signInBtn.hidden = signedIn;
  }
  if (signInBtn) {
    signInBtn.addEventListener('click', function () {
      var open = document.getElementById('cloud-signin-open-btn');
      if (open) { open.click(); return; }
      var indicator = document.getElementById('account-indicator');
      if (indicator) indicator.click();
    });
    syncSignIn();
    window.addEventListener('cloud-hydrated', syncSignIn);
    window.addEventListener('cloud-signed-out', syncSignIn);
    var indicatorEl = document.getElementById('account-indicator');
    if (indicatorEl && window.MutationObserver) {
      new MutationObserver(syncSignIn).observe(indicatorEl,
        { attributes: true, attributeFilter: ['class'] });
    }
    var tries = 0;
    var timer = setInterval(function () {
      syncSignIn();
      if (++tries > 20) clearInterval(timer);
    }, 500);
  }
  var alterBtn = document.getElementById('home-try-alter');
  var chainStatus = document.getElementById('home-chain-status');
  if (alterBtn && chainStatus) {
    alterBtn.addEventListener('click', function () {
      var broken = chainStatus.classList.toggle('is-broken');
      chainStatus.textContent = broken
        ? 'Chain broken - record altered, hashes no longer match.'
        : 'Chain verified - record intact.';
      alterBtn.textContent = broken ? 'Restore the record' : 'Try altering a record';
    });
  }
})();
