/**
 * workspace.js — classic script.
 * Manages view switching, the mobile section row, and the
 * governance shield popup.
 */
(function () {
  'use strict';

  var toggle;
  var PRIVACY_RETURN_KEY = 'cearev:privacyReturnMode';
  var PRIVACY_RETURN_HASH_KEY = 'cearev:privacyReturnHash';
  var PRIVACY_RETURN_MODES = ['home', 'checklist', 'evidence', 'verify', 'governance', 'audit'];
  var PRIVACY_RETURN_HASHES = {
    home: '#/home',
    checklist: '#/control-register',
    evidence: '#/evidence',
    verify: '#/verify',
    governance: '#/governance',
    audit: '#/audit'
  };
  var privacyReturnModeValue = null;
  var privacyReturnHashValue = null;

  function rememberPrivacyReturnMode(mode, hash) {
    if (PRIVACY_RETURN_MODES.indexOf(mode) === -1) mode = 'home';
    privacyReturnModeValue = mode;
    privacyReturnHashValue = mode === 'evidence' && hash === '#/evidence/records'
      ? hash
      : (PRIVACY_RETURN_HASHES[mode] || '');
    try {
      sessionStorage.setItem(PRIVACY_RETURN_KEY, mode);
      sessionStorage.setItem(PRIVACY_RETURN_HASH_KEY, privacyReturnHashValue);
    } catch (e) { /* ignore */ }
    return mode;
  }

  function privacyReturnMode() {
    if (PRIVACY_RETURN_MODES.indexOf(privacyReturnModeValue) !== -1) return privacyReturnModeValue;
    var mode = null;
    try { mode = sessionStorage.getItem(PRIVACY_RETURN_KEY); } catch (e) { /* ignore */ }
    return PRIVACY_RETURN_MODES.indexOf(mode) === -1 ? 'home' : mode;
  }

  function privacyReturnHash(mode) {
    var hash = privacyReturnHashValue;
    if (!hash) {
      try { hash = sessionStorage.getItem(PRIVACY_RETURN_HASH_KEY); } catch (e) { /* ignore */ }
    }
    if (mode === 'evidence' && hash === '#/evidence/records') return hash;
    return PRIVACY_RETURN_HASHES[mode] || '';
  }

  // ─── Menu exclusivity: only one menu open at a time ─────────────────────
  function closeAllMenus(exceptEl) {
    var mn = document.getElementById('mobile-nav-menu');
    if (mn && mn !== exceptEl) {
      mn.classList.remove('open');
      mn.hidden = true;
      var nb = document.getElementById('mobile-nav-shield');
      if (nb) nb.setAttribute('aria-expanded', 'false');
    }
  }
  window.closeAllMenus = closeAllMenus;

  // ─── Mobile section row + governance shield ─────────────────────
  // Section links stay visible in one row below the sticky header.
  // AI Gov and Audit sit in the small shield popup, so the
  // row works on every screen, Audit included.
  function mobileNavMode() {
    var hashModes = { '#/home': 'home', '#/control-register': 'checklist', '#/checklist': 'checklist', '#/evidence': 'evidence', '#/evidence/records': 'evidence', '#/verify': 'verify', '#/governance': 'governance', '#/ai-governance': 'governance', '#/audit': 'audit', '#/privacy-policy': 'privacy' };
    return hashModes[window.location.hash] ||
      (window.getState ? (window.getState().viewMode || 'home') : 'home');
  }

  function syncMobileNav() {
    var nav = document.getElementById('mobile-nav');
    if (!nav) return;
    var mode = mobileNavMode();
    nav.querySelectorAll('.mobile-nav-item[data-mode]').forEach(function (item) {
      var selected = item.dataset.mode === mode;
      item.classList.toggle('active', selected);
      if (selected) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    var shield = document.getElementById('mobile-nav-shield');
    if (shield) {
      shield.classList.toggle('active',
        mode === 'governance' || mode === 'audit');
    }
    // Role visibility mirrors the desktop header: Audit follows the
    // desktop Audit button (auditor.js owns that grant check).
    var auditBtn = document.getElementById('audit-nav-btn');
    var mobileAudit = document.getElementById('mobile-nav-audit');
    if (mobileAudit) mobileAudit.hidden = !(auditBtn && !auditBtn.hidden);
    var signedIn = !!(window.cloudSync && window.cloudSync.isAuthenticated &&
      window.cloudSync.isAuthenticated());
    if (!signedIn) {
      var indicator = document.getElementById('account-indicator');
      signedIn = !!(indicator && indicator.classList.contains('signed-in'));
    }
    var evidenceBtn = document.getElementById('evidence-nav-btn');
    if (evidenceBtn) evidenceBtn.hidden = !signedIn;
    if (shield) shield.hidden = !(signedIn || (auditBtn && !auditBtn.hidden));
    var checklistBtn = document.getElementById('checklist-nav-btn');
    if (checklistBtn) checklistBtn.hidden = !signedIn;
    var mobileChecklist = document.getElementById('mobile-nav-checklist');
    if (mobileChecklist) mobileChecklist.hidden = !signedIn;
    var mobileEvidence = document.getElementById('mobile-nav-evidence');
    if (mobileEvidence) mobileEvidence.hidden = !signedIn;
  }

  function closeMobileNavMenu() {
    var menu = document.getElementById('mobile-nav-menu');
    var shield = document.getElementById('mobile-nav-shield');
    if (menu) { menu.classList.remove('open'); menu.hidden = true; }
    if (shield) shield.setAttribute('aria-expanded', 'false');
  }

  function initMobileNav() {
    var nav = document.getElementById('mobile-nav');
    var shield = document.getElementById('mobile-nav-shield');
    var menu = document.getElementById('mobile-nav-menu');
    if (!nav || !shield || !menu) return;
    shield.addEventListener('click', function (e) {
      e.stopPropagation();
      var willOpen = menu.hidden;
      closeAllMenus(menu);
      if (!willOpen) {
        menu.hidden = true;
        menu.classList.remove('open');
        shield.setAttribute('aria-expanded', 'false');
        return;
      }
      // Audit visibility settles asynchronously (auditor.js grant
      // check). Refresh before showing the popup so it does not pop
      // in late or stay missing on a fast open; the timeout keeps
      // the popup from hanging if the check stalls.
      var show = function () {
        syncMobileNav();
        menu.hidden = false;
        menu.classList.add('open');
        shield.setAttribute('aria-expanded', 'true');
      };
      var checks = [];
      if (typeof window.refreshAuditAccess === 'function') {
        checks.push(window.refreshAuditAccess());
      }
      if (checks.length) {
        var shown = false;
        var once = function () { if (!shown) { shown = true; show(); } };
        Promise.all(checks).then(once, once);
        setTimeout(once, 800);
      } else {
        show();
      }
    });
    nav.querySelectorAll('.mobile-nav-item').forEach(function (item) {
      item.addEventListener('click', function (e) {
        // Nav items are links now: modified clicks open a new tab
        // untouched; plain clicks keep the in-place mode switch.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
        if (item.dataset.mode) e.preventDefault();
        closeAllMenus(null);
        if (item.dataset.mode) {
          setMode(item.dataset.mode);
        }
      });
    });
    document.addEventListener('click', function (e) {
      if (!nav.contains(e.target)) closeMobileNavMenu();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeMobileNavMenu();
    });
    // Audit grant and sign-in state settle asynchronously; mirror
    // the desktop header whenever they change.
    ['cloud-hydrated', 'cloud-signed-out'].forEach(function (name) {
      window.addEventListener(name, syncMobileNav);
    });
    if (window.MutationObserver) {
      var auditBtn = document.getElementById('audit-nav-btn');
      if (auditBtn) new MutationObserver(syncMobileNav).observe(auditBtn,
        { attributes: true, attributeFilter: ['hidden'] });
      var indicator = document.getElementById('account-indicator');
      if (indicator) new MutationObserver(syncMobileNav).observe(indicator,
        { attributes: true, attributeFilter: ['class'] });
    }
    syncMobileNav();
  }


  // ─── Init ────────────────────────────────────────────────────────────────
  function initWorkspaceToggle() {
    toggle = document.getElementById('seg-toggle');
    initMobileNav();

    // Wire toggle buttons
    document.querySelectorAll('.seg-btn[data-mode]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        // Nav items are links now: modified clicks open a new tab
        // untouched; plain clicks keep the in-place mode switch
        // (main.js syncs the hash), so no anchor navigation.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
        e.preventDefault();
        setMode(btn.dataset.mode);
      });
    });

    // Wire privacy link
    var privacyLink = document.getElementById('privacy-link');
    if (privacyLink) {
      privacyLink.addEventListener('click', function (e) {
        e.preventDefault();
        // Capture where the user actually is from the visible mode
        // and hash, not only state. Remember after setMode so
        // setMode's state-based capture cannot overwrite this.
        var visibleMode = document.body.getAttribute('data-view-mode');
        var fromHash = window.location.hash;
        var fromMode = fromHash === '#/home' ? 'home'
          : (PRIVACY_RETURN_MODES.indexOf(visibleMode) !== -1 ? visibleMode
            : window.getState().viewMode);
        setMode('privacy');
        rememberPrivacyReturnMode(fromMode, fromHash);
      });
    }

    // Wire privacy back button
    var privacyBackBtn = document.getElementById('privacy-back-btn');
    if (privacyBackBtn) {
      privacyBackBtn.addEventListener('click', function () {
        var returnMode = privacyReturnMode();
        setMode(returnMode);
        if (returnMode === 'home') {
          if (window.storage) window.storage.set('viewMode', 'home');
          try { window.history.replaceState(null, '', '#/home'); } catch (e) { /* hash stays */ }
          if (window.setState) window.setState({ viewMode: 'home', noteActive: false });
        }
        applyMode();
        if (returnMode === 'home') {
          // Home visibility keys off data-view-mode; force it last
          // so a state/attribute divergence cannot keep Home hidden.
          document.documentElement.setAttribute('data-view-mode', 'home');
          document.body.setAttribute('data-view-mode', 'home');
        }
        var returnHash = privacyReturnHash(returnMode);
        if (returnHash) {
          try { window.history.replaceState(null, '', returnHash); } catch (e) { /* hash stays */ }
          if (returnHash === '#/evidence/records') {
            window.dispatchEvent(new HashChangeEvent('hashchange'));
          }
        }
      });
    }

    // React to state changes
    window.subscribe(function (state, prev) {
      if (state.viewMode !== prev.viewMode) {
        applyMode();
      }
    });

    // Initial render
    applyMode();
  }

  // ─── Mode switching ──────────────────────────────────────────────────────
  function setMode(mode) {
    // CEAREV: old study routes land on Home.
    if (['lists', 'notes', 'analytics'].indexOf(mode) !== -1) mode = 'home';
    var state = window.getState();
    if (state.viewMode === mode) { applyMode(); return; }

    if (mode === 'privacy') rememberPrivacyReturnMode(state.viewMode);

    window.setState({
      viewMode: mode,
      noteActive: false
    });

    applyMode();
  }

  function applyMode() {
    var state = window.getState();
    var mode = state.viewMode || 'home';
    if (['lists', 'notes', 'analytics'].indexOf(mode) !== -1) mode = 'home';

    document.documentElement.setAttribute('data-view-mode', mode);
    document.body.setAttribute('data-view-mode', mode);

    // The onboarding hint is hidden on Home by CSS; Privacy had no
    // such rule, so it covered the Back button on mobile.
    var hint = document.getElementById('onboarding-hint');
    var hintBackdrop = document.getElementById('onboarding-backdrop');
    var hideHint = mode === 'home' || mode === 'privacy';
    if (hint) hint.style.display = hideHint ? 'none' : '';
    if (hintBackdrop) hintBackdrop.style.display = hideHint ? 'none' : '';

    document.querySelectorAll('.seg-btn[data-mode]').forEach(function (b) {
      if (b.dataset.mode) {
        b.classList.toggle('active', b.dataset.mode === mode);
      }
    });

    syncMobileNav();
  }

  window.addEventListener('hashchange', syncMobileNav);
  window.addEventListener('language-changed', syncMobileNav);

  window.initWorkspaceToggle = initWorkspaceToggle;
  window.setViewMode = setMode;
})();
