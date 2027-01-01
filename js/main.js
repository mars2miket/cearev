(function () {
  'use strict';

  var SESSION_KEY = 'cearev:supabase-auth'; // matches storageKey in supabase-client.js
  var LOADING_CLASS = 'cloud-loading';
  var LOADING_FAILSAFE_MS = 5000;

  // ─── Cloud loading state ────────────────────────────────────────────────
  // If a saved session exists, hold the UI until cloud data is applied so
  // stale local data never flashes. cloud-sync.js calls __endCloudLoading__
  // on success, failure, or when no session is found.
  function hasSavedSession() {
    try { return !!window.localStorage.getItem(SESSION_KEY); } catch (e) { return false; }
  }

  var loadingFailsafe = null;
  window.__endCloudLoading__ = function () {
    if (loadingFailsafe) { clearTimeout(loadingFailsafe); loadingFailsafe = null; }
    document.documentElement.classList.remove(LOADING_CLASS);
  };

  function startCloudLoading() {
    if (!hasSavedSession()) { window.__endCloudLoading__(); return; }
    document.documentElement.classList.add(LOADING_CLASS);
    loadingFailsafe = setTimeout(window.__endCloudLoading__, LOADING_FAILSAFE_MS);
  }

  function boot() {
    var initOrder = [
      'initModal',
      'initNav',
      'initLists',
      'initNotes',
      'initGrid',
      'initSorting',
      'initDuplicates',
      'initQbank',
      'initWorkspaceToggle',
      'initCloudSync',
      'initSpeech',
      'initExam',
      'initAnalytics',
      'initOnboarding'
    ];

    // Cloud-owned state keys — when authenticated, cloud-sync.js owns persistence.
    var CLOUD_OWNED_KEYS = { rows: 1, lists: 1, notes: 1 };

    startCloudLoading();

    // Capture saved active IDs before any init can overwrite them
    if (window.storage) {
      window.__bootActiveList = window.storage.get('activeList', null);
      window.__bootActiveNote = window.storage.get('activeNote', null);
    }

    // 1. Hydrate state from storage
    if (window.storage && window.setState) {
      var saved = {
        theme: ['dark', 'light'].indexOf(window.storage.get('theme', 'light')) === -1 ? 'light' : window.storage.get('theme', 'light'),
        lang: window.storage.get('lang', 'en'),
        rows: window.storage.get('rows', [{a:'',b:''}]),
        lists: window.storage.get('lists', {}),
        activeList: window.storage.get('activeList', null),
        notes: window.storage.get('notes', {}),
        activeNote: window.storage.get('activeNote', null),
        speed: window.storage.get('speed', 0.75),
        selectedVoiceName: window.storage.get('voiceName', null),
        examMode: window.storage.get('examMode', 'choice'),
        examReverse: window.storage.get('examReverse', false),
        viewMode: (['home','checklist','evidence','verify','analytics','governance','audit','privacy'].indexOf(window.storage.get('viewMode', 'home')) !== -1 && window.location.hash !== '#/decks' && window.location.hash !== '#/notes') ? window.storage.get('viewMode', 'home') : 'home',
        sidebarOpen: window.storage.get('sidebarOpen', window.innerWidth > 700)
      };
      window.setState(saved);
    }

    // Global persistence subscriber — registered BEFORE init so early setState calls persist
    if (window.subscribe && window.storage) {
      var PERSISTED_KEYS = {
        theme: 'theme',
        lang: 'lang',
        rows: 'rows',
        lists: 'lists',
        activeList: 'activeList',
        notes: 'notes',
        activeNote: 'activeNote',
        speed: 'speed',
        selectedVoiceName: 'voiceName',
        examMode: 'examMode',
        examReverse: 'examReverse',
        viewMode: 'viewMode',
        sidebarOpen: 'sidebarOpen'
      };

      window.subscribe(function (state, prev) {
        var isCloudAuth = !!(window.cloudSync && typeof window.cloudSync.isAuthenticated === 'function' && window.cloudSync.isAuthenticated());
        var isCloudLoading = document.documentElement.classList.contains(LOADING_CLASS);

        Object.keys(PERSISTED_KEYS).forEach(function (stateKey) {
          if (state[stateKey] !== prev[stateKey]) {
            if (isCloudAuth && CLOUD_OWNED_KEYS[stateKey]) {
              return; // skip localStorage write; cloud-sync.js owns this key
            }
            if (isCloudLoading && (stateKey === 'activeList' || stateKey === 'activeNote')) {
              return; // do not overwrite saved active deck/note while cloud is loading
            }
            window.storage.set(PERSISTED_KEYS[stateKey], state[stateKey]);
          }
        });
      });
    }

    if (!hasSavedSession()) window.__endCloudLoading__();

    initOrder.forEach(function (fn) {
      if (typeof window[fn] === 'function') {
        try {
          window[fn]();
        } catch (e) {
          console.error('[Boot]', fn, 'failed:', e);
        }
      } else {
        console.warn('[Boot] Missing init function:', fn);
      }
    });
  }

  // Since main.js is loaded at the end of the body, DOM is ready.
  // But if it's moved to <head>, wait for DOMContentLoaded.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
// UI refresh wiring: top-bar help (?) and Insights tab.
(function () {
var helpBtn = document.getElementById('help-toggle');
var onboardingHint = document.getElementById('onboarding-hint');
var onboardingBackdrop = document.getElementById('onboarding-backdrop');
// Help lives inside the workspace in the markup, where an ancestor
// stacking context traps its z-index under Settings and the library:
// clicking Help showed nothing, then it surfaced on AI Governance
// (library hidden) and would not dismiss. Move card and backdrop to
// <body> so calc(--z-modal + 30) really stacks above Settings.
if (onboardingBackdrop && onboardingBackdrop.parentNode !== document.body) {
  document.body.appendChild(onboardingBackdrop);
}
if (onboardingHint && onboardingHint.parentNode !== document.body) {
  document.body.appendChild(onboardingHint);
}
// Help is manual only now that the homepage exists: suppress any
// automatic first-load showing from onboarding.js. Only the Help
// button adds .force-show, and CSS keeps the card hidden without it.
if (onboardingHint) {
  onboardingHint.classList.remove('force-show');
  onboardingHint.style.display = '';
  onboardingHint.hidden = true;
}
if (onboardingBackdrop) onboardingBackdrop.hidden = true;
function syncOnboardingBackdrop() {
  onboardingHint = document.getElementById('onboarding-hint');
  if (!onboardingHint || !onboardingBackdrop) return;
  var dismissed = false;
  try { dismissed = !!localStorage.getItem('vault-recall:hintDismissed'); } catch (e) {}
  var visible = !onboardingHint.classList.contains('exam-hidden') &&
    window.getComputedStyle(onboardingHint).display !== 'none' &&
    !dismissed && !onboardingHint.classList.contains('force-show');
  onboardingBackdrop.hidden = !visible;
}
if (onboardingHint && onboardingBackdrop) {
  syncOnboardingBackdrop();
  new MutationObserver(syncOnboardingBackdrop).observe(onboardingHint, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
  var onboardingDismiss = document.getElementById('onboarding-dismiss');
  function dismissHint() {
    // Help sets inline display:block + .force-show; the hidden
    // attribute alone cannot override inline display, which is why
    // Dismiss appeared to do nothing until a refresh.
    var hint = document.getElementById('onboarding-hint');
    if (hint) {
      hint.classList.remove('force-show');
      hint.style.display = '';
      hint.hidden = true;
    }
    try { localStorage.setItem('vault-recall:hintDismissed', 'true'); } catch (e) {}
    onboardingBackdrop.hidden = true;
    setTimeout(syncOnboardingBackdrop, 0);
  }
  if (onboardingDismiss) onboardingDismiss.addEventListener('click', dismissHint);
  // Item 75: any click outside the welcome/help hint closes it and
  // must not fire the button underneath. Capture phase on document
  // runs before the target's own handlers, so stopping propagation
  // here swallows that click. Clicks inside the hint (including
  // Dismiss) pass through untouched. The Help click that opens the
  // hint is unaffected: the hint is still hidden during capture.
  document.addEventListener('click', function (e) {
    var hint = document.getElementById('onboarding-hint');
    if (!hint || hint.hidden || hint.classList.contains('exam-hidden')) return;
    if (window.getComputedStyle(hint).display === 'none') return;
    if (hint.contains(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    dismissHint();
  }, true);
}
if (helpBtn) {
  helpBtn.addEventListener('click', function () {
    var hint = document.getElementById('onboarding-hint');
    if (!hint && typeof window.__onboardingShow__ === 'function') {
      window.__onboardingShow__();
      hint = document.getElementById('onboarding-hint');
    }
    if (!hint) { location.reload(); return; }
    var studyBtn = document.querySelector('.seg-btn[data-mode="study"]');
    if (studyBtn) studyBtn.click();
    hint.hidden = false;
    hint.classList.add('force-show');
    hint.classList.remove('exam-hidden');
    hint.style.display = 'block';
    if (onboardingBackdrop) onboardingBackdrop.hidden = true;
    syncOnboardingBackdrop();
    hint.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}
  document.querySelectorAll('.seg-btn[data-mode="analytics"]').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
      document.querySelectorAll('.seg-btn').forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
      if (window.setState) window.setState({ viewMode: 'analytics' });
    });
  });
})();

// Branches 1–3 wiring: password eye toggle + settings modal.
// The moved buttons keep their original IDs, so their existing handlers
// (nav.js / cloud-sync.js) keep working; this block only adds the new
// show/hide and open/close behavior around them.
(function () {
  'use strict';

  // ─── Password visibility toggle ───────────────────────────────────────
  var passwordInput = document.getElementById('cloud-password');
  var eyeBtn = document.getElementById('cloud-password-eye');
  var loginForm = document.getElementById('cloud-login-form');
  var loginCancel = document.getElementById('cloud-login-cancel');

  function setPasswordVisible(visible) {
    if (!passwordInput || !eyeBtn) return;
    passwordInput.type = visible ? 'text' : 'password';
    eyeBtn.setAttribute('aria-pressed', visible ? 'true' : 'false');
    eyeBtn.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
  }

  if (passwordInput && eyeBtn) {
    eyeBtn.addEventListener('click', function () {
      setPasswordVisible(passwordInput.type === 'password');
      passwordInput.focus();
    });
  }
  // Never leave the password readable after a submit attempt or a cancel.
  if (loginForm) {
    loginForm.addEventListener('submit', function () { setPasswordVisible(false); });
  }
  if (loginCancel) {
    loginCancel.addEventListener('click', function () { setPasswordVisible(false); });
  }

  // ─── Settings modal ───────────────────────────────────────────────────
  var settingsBtn = document.getElementById('settings-toggle');
  var settingsModal = document.getElementById('settings-modal');
  var settingsCancel = document.getElementById('settings-cancel');

  function openSettings() {
    if (!settingsModal) return;
    settingsModal.classList.add('visible');
    settingsModal.setAttribute('aria-hidden', 'false');
    if (settingsBtn) settingsBtn.setAttribute('aria-expanded', 'true');
    if (settingsCancel) settingsCancel.focus();
  }

  function closeSettings() {
    if (!settingsModal) return;
    settingsModal.classList.remove('visible');
    settingsModal.setAttribute('aria-hidden', 'true');
    if (settingsBtn) settingsBtn.setAttribute('aria-expanded', 'false');
  }

if (settingsBtn) {
  settingsBtn.setAttribute('aria-haspopup', 'dialog');
  settingsBtn.setAttribute('aria-expanded', 'false');
}
document.addEventListener('click', function (e) {
  var hit = e.composedPath().some(function (el) { return el && el.id === 'settings-toggle'; });
  if (hit) {
    settingsModal = document.getElementById('settings-modal');
    settingsBtn = document.getElementById('settings-toggle');
    settingsCancel = document.getElementById('settings-cancel');
    openSettings();
  }
});
  if (settingsCancel) settingsCancel.addEventListener('click', closeSettings);
  // Item 68: privacy policy opt-out mention links to Settings (no toggle in policy).
  var privacySettingsLink = document.getElementById('privacy-settings-link');
  if (privacySettingsLink) privacySettingsLink.addEventListener('click', function (e) {
    e.preventDefault();
    settingsModal = document.getElementById('settings-modal');
    settingsBtn = document.getElementById('settings-toggle');
    settingsCancel = document.getElementById('settings-cancel');
    openSettings();
  });
  if (settingsModal) {
    settingsModal.addEventListener('click', function (e) {
      if (e.target === settingsModal) closeSettings();
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && settingsModal && settingsModal.classList.contains('visible')) {
      closeSettings();
    }
  });

  // Mike's behavior rules: language, theme, and help CLOSE the modal
  // (their own handlers still run — nothing is prevented or stopped here);
  // profile does NOT close it, so its actions happen inside the modal.
  ['lang-toggle', 'theme-toggle', 'help-toggle'].forEach(function (id) {
    var btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', closeSettings);
  });
})();


// Library/menu strings rendered by library-org.js and lists.js (files not
// in this bundle) are set in English. Translate the known labels in place
// whenever they render or the language changes, using the locale keys.
(function () {
  'use strict';
  var KEYS = ['libOrganize', 'libOrganizeOff', 'libNewDeck', 'libNewNote',
    'libMoveSelected', 'libRename', 'libNewFolder', 'libNewFolderBtn',
    'libNewAction', 'libImportFile', 'libCreate', 'cancel'];
  function locales() { return window.__LOCALES__ || {}; }
  function current(key) {
    var lang = (window.getState && window.getState().lang) || 'en';
    var table = locales()[lang] || locales().en || {};
    return table[key] || (locales().en || {})[key] || null;
  }
  function keyFor(textValue) {
    var tables = locales();
    for (var i = 0; i < KEYS.length; i++) {
      for (var lang in tables) {
        if (tables[lang] && tables[lang][KEYS[i]] === textValue) return KEYS[i];
      }
    }
    return null;
  }
  var applying = false;
  function translateEl(el) {
    if (!el || el.children.length) return;
    var value = (el.textContent || '').trim();
    var key = keyFor(value);
    if (!key) return;
    var next = current(key);
    if (next && next !== value) el.textContent = next;
  }
  function apply() {
    if (applying) return;
    applying = true;
    try {
      ['library-select-mode', 'library-bulk-move', 'library-new-folder']
        .forEach(function (id) { translateEl(document.getElementById(id)); });
      document.querySelectorAll('.library-new-menu button, .folder-modal h3, .folder-modal-actions button')
        .forEach(translateEl);
      // Deck management menu: only the exact Rename label.
      document.querySelectorAll('.mgmt-group button, .mgmt-menu button, [role="menu"] button')
        .forEach(function (btn) {
          var value = (btn.textContent || '').trim();
          if (keyFor(value) === 'libRename') translateEl(btn);
        });
    } finally { applying = false; }
  }
  var timer = null;
  function schedule() {
    if (timer) return;
    timer = setTimeout(function () { timer = null; apply(); }, 30);
  }
  apply();
  window.addEventListener('language-changed', schedule);
  if (window.MutationObserver && document.body) {
    new MutationObserver(schedule).observe(document.body, {
      childList: true, subtree: true, characterData: true,
    });
  }
})();

// Breadcrumbs for main views and Settings: Home > current view.
// Clicking Home goes to the homepage; clicking the current crumb
// re-selects that view.
(function () {
  'use strict';
  var MODES = {
    home: ['homeNav', 'Home'],
    lists: ['decks', 'Decks'], notes: ['notes', 'Notes'],
    analytics: ['dashboard', 'Insights'], governance: ['aiGovernance', 'Governance'],
    audit: ['auditNav', 'Audit'],
    checklist: ['checklistNav', 'Checklist'], evidence: [null, 'Evidence'], verify: ['verifyIntegrityNav', 'Verify'], privacy: ['privacyPolicy', 'Privacy Policy']
  };
  // Main views live in the hash too, same pattern as AI
  // Governance: clicking Decks, Notes, or Insights appends #/decks,
  // #/notes, or #/insights, and a refresh or deep link restores that
  // view. AI Governance keeps #/ai-governance (ai-governance.js also
  // syncs it; both write the same hash, so they never fight).
  var HASH_BY_MODE = {
    home: '#/home',
    lists: '#/decks', notes: '#/notes',
    checklist: '#/checklist', evidence: '#/evidence', verify: '#/verify', analytics: '#/insights', governance: '#/ai-governance', audit: '#/audit', privacy: '#/privacy-policy'
  };
  var MODE_BY_HASH = {
    '#/home': 'home',
    '#/decks': 'lists', '#/notes': 'notes',
    '#/checklist': 'checklist', '#/evidence': 'evidence', '#/evidence/records': 'evidence', '#/verify': 'verify', '#/insights': 'analytics', '#/ai-governance': 'governance', '#/audit': 'audit', '#/privacy-policy': 'privacy'
  };
  function itemRoute() {
    var m = window.location.hash.match(/^#\/(decks|notes)\/(.+)$/);
    if (!m) return null;
    var name = m[2];
    try { name = decodeURIComponent(name); } catch (e) { /* keep raw */ }
    return { mode: m[1] === 'notes' ? 'notes' : 'lists', name: name };
  }
  function syncMainHash(mode) {
    var hash = HASH_BY_MODE[mode];
    // A deck/note tile route (#/decks/<name>) already names the
    // view; do not flatten it to the plain mode hash.
    var item = itemRoute();
    if (item && item.mode === mode) return;
    if (!hash) return;
    if (window.location.hash !== hash) {
      try { window.history.replaceState(null, '', hash); } catch (e) { /* hash stays */ }
    }
  }
  var pendingItem = null;
  function applyPendingItem() {
    if (!pendingItem || !window.getState || !window.setState) return;
    var state = window.getState();
    if (pendingItem.mode === 'lists') {
      if (!state.lists || !(pendingItem.name in state.lists)) return;
      if (state.activeList !== pendingItem.name) {
        var lists = Object.assign({}, state.lists);
        if (state.activeList && typeof window.serializeGrid === 'function' &&
            state.viewMode === 'lists') {
          // On a fresh-tab deep link the grid may not be ready yet;
          // a serialize failure must not block selecting the deck.
          try { lists[state.activeList] = window.serializeGrid(); } catch (e) { /* keep saved copy */ }
        }
        window.setState({
          lists: lists, activeList: pendingItem.name,
          rows: window.parseList ? window.parseList(lists[pendingItem.name]) : []
        });
        if (typeof window.__gridRerender__ === 'function') window.__gridRerender__();
        if (typeof window.syncStartTestButton === 'function') window.syncStartTestButton();
      }
    } else {
      if (!state.notes || !(pendingItem.name in state.notes)) return;
      if (state.activeNote !== pendingItem.name || !state.noteActive) {
        window.setState({ noteActive: true, activeNote: pendingItem.name });
      }
    }
    pendingItem = null;
  }
  function applyMainHash() {
    var item = itemRoute();
    var mode = item ? item.mode : MODE_BY_HASH[window.location.hash];
    if (mode === 'lists' || mode === 'notes') { goHome(); return; }
    if (!mode) return;
    if (item) pendingItem = item;
    // Persist first: if boot hydration has not run yet it reads the
    // saved viewMode, so the deep link must win there too.
    if (window.storage) window.storage.set('viewMode', mode);
    var current = window.getState && window.getState().viewMode;
    if (current !== mode && window.setState) window.setState({ viewMode: mode });
    // Tile route: select that deck/note. On a fresh tab the cloud
    // data may not be loaded yet, so applyPendingItem no-ops and
    // the cloud-hydrated listener below retries.
    applyPendingItem();
  }
  function t(key, fb) {
    var v = (window.__i18n__ && window.__i18n__.t) ? window.__i18n__.t(key) : null;
    return (v && v !== key) ? v : fb;
  }
  function goHome() {
    // Home is the governance-first homepage. Clear any deck/note
    // tile route first so a same-mode switch cannot keep it open.
    if (typeof cancelItemRetries === 'function') cancelItemRetries();
    pendingItem = null;
    if (window.storage) window.storage.set('viewMode', 'home');
    try { window.history.replaceState(null, '', '#/home'); } catch (e) { /* hash stays */ }
    if (window.setState) window.setState({ viewMode: 'home', noteActive: false });
  }
  function goMode(mode) {
    var btn = document.querySelector('.seg-btn[data-mode="' + mode + '"]') ||
      document.querySelector('.mobile-nav-item[data-mode="' + mode + '"]');
    if (btn) btn.click();
    else if (window.setState) window.setState({ viewMode: mode });
  }
  function render(nav, crumbs, label) {
    if (!nav) return;
    nav.setAttribute('aria-label',
      label || t('breadcrumbLabel', 'Breadcrumb'));
    nav.replaceChildren();
    crumbs.forEach(function (crumb, i) {
      if (i) {
        var sep = document.createElement('span');
        sep.className = 'breadcrumb-sep'; sep.textContent = '›';
        nav.appendChild(sep);
      }
      var btn = document.createElement('a');
      btn.className = 'breadcrumb-crumb';
      btn.href = HASH_BY_MODE[crumb.mode] || window.location.hash;
      btn.textContent = crumb.label;
      btn.setAttribute('data-breadcrumb-mode', crumb.mode);
      if (i === crumbs.length - 1) btn.setAttribute('aria-current', 'page');
      btn.addEventListener('click', function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
        e.preventDefault();
        crumb.onClick();
      });
      nav.appendChild(btn);
    });
  }
  function renderApp() {
    var mode = (window.getState && window.getState().viewMode) || 'home';
    if (!MODES[mode] || mode === 'lists' || mode === 'notes') mode = 'home';
    // Auditor-only accounts root at Audit, never Home.
    var root = window.__auditorOnly
      ? { label: t('auditNav', 'Audit'), mode: 'audit',
          onClick: function () { goMode('audit'); } }
      : { label: t('breadcrumbHome', 'Home'), mode: 'home',
          onClick: function () { goHome(); } };
    render(document.getElementById('app-breadcrumbs'),
      (mode === 'home' || (window.__auditorOnly && mode === 'audit')) ? [root] : [
      root,
      { label: t(MODES[mode][0], MODES[mode][1]), mode: mode,
        onClick: function () { goMode(mode); } }
    ]);
    render(document.getElementById('settings-breadcrumbs'), [
      { label: t('breadcrumbHome', 'Home'), mode: 'lists', onClick: function () {
          var m = document.getElementById('settings-modal');
          if (m) { m.classList.remove('visible'); m.setAttribute('aria-hidden', 'true'); }
          goHome();
        } },
      { label: t('settingsTitle', 'Settings'), mode: 'settings', onClick: function () {} }
    ], t('settingsTitle', 'Settings') + ' ' +
      t('breadcrumbLabel', 'Breadcrumb').toLowerCase());
  }
  renderApp();
  applyMainHash();
  window.addEventListener('hashchange', applyMainHash);
  // Fresh-tab tile route (#/decks/<name>): boot hydration and cloud
  // sync settle asynchronously and can restore the saved active
  // deck/note over the deep link after it first applies (the
  // links-shadow spec caught Beta Deck reverting to Alpha Deck).
  // Re-apply from the hash a few times while boot settles; a manual
  // tile pick or dropdown change cancels the retries so the user
  // always wins.
  var itemRetryTimers = [0, 300, 1000, 2500].map(function (ms) {
    return setTimeout(function () {
      var item = itemRoute();
      if (!item) return;
      pendingItem = item;
      applyPendingItem();
    }, ms);
  });
  function cancelItemRetries() {
    itemRetryTimers.forEach(clearTimeout);
    itemRetryTimers = [];
    pendingItem = null;
  }
  document.addEventListener('click', function (e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    if (e.target && e.target.closest && e.target.closest('.library-item-main')) {
      cancelItemRetries();
    }
  }, true);
  var viewSelectEl = document.getElementById('view-select');
  if (viewSelectEl) viewSelectEl.addEventListener('change', cancelItemRetries);
  // Header/mobile nav clicks: sync after the click settles. This
  // covers exiting Review to the mode already underneath it (no
  // viewMode change fires) and the Review sheet clearing its hash.
  document.querySelectorAll('.seg-btn[data-mode], .mobile-nav-item[data-mode]')
    .forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
        var mode = btn.getAttribute('data-mode');
        setTimeout(function () { syncMainHash(mode); }, 0);
      });
    });
  if (window.subscribe) window.subscribe(function (next, prev) {
    if (next.viewMode !== prev.viewMode) syncMainHash(next.viewMode);
    if (next.viewMode !== prev.viewMode || next.lang !== prev.lang) renderApp();
    applyPendingItem();
  });
  window.addEventListener('language-changed', renderApp);
  window.addEventListener('audit-access-changed', renderApp);
  window.addEventListener('cloud-signed-out', function () {
    // Sign-out from anywhere lands on Home in guest mode.
    goHome();
  });
  window.addEventListener('cloud-hydrated', function () {
    renderApp();
    // Hydration restores the saved active deck/note; if the hash
    // still names a tile, that deep link wins over the restore.
    var item = itemRoute();
    if (item) pendingItem = item;
    applyPendingItem();
  });
})();

// Export all data (item 50): Settings CSV (readable) and JSON (restore).
// Uses data already loaded in state, so guests export local data and
// signed-in users export their loaded cloud data. No server or AI call.
(function () {
  'use strict';
  function displayName(name, kind) {
    return (typeof window.getDisplayName === 'function') ? window.getDisplayName(name, kind) : name;
  }
  function collect() {
    var state = (window.getState && window.getState()) || {};
    var lists = Object.assign({}, state.lists || {});
    // Active deck edits live in the grid until saved back into lists.
    if (state.activeList && typeof window.serializeGrid === 'function') {
      try { lists[state.activeList] = window.serializeGrid(); } catch (e) { /* keep saved copy */ }
    }
    var decks = Object.keys(lists).map(function (name) {
      var rows = String(lists[name] || '').split('\n').filter(function (line) { return line.trim() !== ''; })
        .map(function (line) {
          var cols = line.split('\t');
          return { front: cols[0] || '', back: cols.slice(1).join('\t') || '' };
        });
      return { name: displayName(name, 'lists'), rows: rows };
    }).filter(function (d) { return d.rows.length > 0; });
    var notesObj = state.notes || {};
    var notes = Object.keys(notesObj).map(function (name) {
      return { name: displayName(name, 'notes'), content: String(notesObj[name] || '') };
    }).filter(function (n) { return n.content.trim() !== ''; });
    return { decks: decks, notes: notes };
  }
  // Neutralize spreadsheet formula injection: a leading =, +, -, @, tab,
  // or carriage return (after optional spaces) gets an apostrophe prefix.
  function csvCell(value) {
    var text = String(value == null ? '' : value);
    if (/^\s*[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }
  function toCsv(data) {
    var lines = [['type', 'deck_or_note', 'front', 'back_or_content'].map(csvCell).join(',')];
    data.decks.forEach(function (deck) {
      deck.rows.forEach(function (row) {
        lines.push(['deck', deck.name, row.front, row.back].map(csvCell).join(','));
      });
    });
    data.notes.forEach(function (note) {
      lines.push(['note', note.name, '', note.content].map(csvCell).join(','));
    });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }
  function download(filename, text, type) {
    var blob = new Blob([text], { type: type });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 0);
  }
  function stamp() { return new Date().toISOString().slice(0, 10); }
  var csvBtn = document.getElementById('export-all-csv');
  var jsonBtn = document.getElementById('export-all-json');
  if (csvBtn) csvBtn.addEventListener('click', function () {
    download('vault-recall-export-' + stamp() + '.csv', toCsv(collect()), 'text/csv;charset=utf-8');
  });
  if (jsonBtn) jsonBtn.addEventListener('click', function () {
    var data = collect();
    var payload = { app: 'Vault Recall', version: 1, exportedAt: new Date().toISOString(), decks: data.decks, notes: data.notes };
    download('vault-recall-export-' + stamp() + '.json', JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
  });
})();

// Item 62: delete all account data. Two explicit warnings; the
// server RPC deletes child-first in one transaction.
(function () {
  'use strict';
  var btn = document.getElementById('delete-my-data');
  if (!btn) return;
  function tr(key, fallback) {
    var lang = (window.getState && window.getState().lang) || 'en';
    var dict = (window.__LOCALES__ || {})[lang] || (window.__LOCALES__ || {}).en || {};
    return dict[key] || fallback;
  }
  function ask(message, typeName) {
    return new Promise(function (resolve) {
      if (typeof window.showConfirm !== 'function') {
        if (!window.confirm(message)) { resolve(false); return; }
        if (!typeName) { resolve(true); return; }
        var typed = window.prompt(message);
        resolve(!!typed &&
          typed.trim().toLowerCase() === typeName.trim().toLowerCase());
        return;
      }
      var settled = false;
      var cancel = document.getElementById('confirm-modal-cancel');
      var ok = document.getElementById('confirm-modal-ok');
      var input = document.getElementById('confirm-modal-input');
      function cleanup() {
        if (input) {
          input.removeEventListener('input', onInput);
          input.value = '';
          input.hidden = true;
          input.removeAttribute('placeholder');
          input.removeAttribute('aria-label');
        }
        if (ok) ok.disabled = false;
      }
      function onInput() {
        if (!ok || !input || !typeName) return;
        ok.disabled =
          input.value.trim().toLowerCase() !== typeName.trim().toLowerCase();
      }
      function done(v) {
        if (!settled) { settled = true; cleanup(); resolve(v); }
      }
      if (cancel) cancel.addEventListener('click', function onCancel() {
        cancel.removeEventListener('click', onCancel); done(false);
      });
      window.showConfirm(tr('settingsDeleteData', 'Delete all my data'), message,
        tr('deleteDataBtn', 'Delete everything'), function () { done(true); });
      // Second warning only: type your first name to enable Delete.
      // The confirm modal already carries a hidden text input.
      if (typeName && input && ok) {
        input.value = '';
        input.hidden = false;
        input.placeholder = typeName;
        input.setAttribute('aria-label', message);
        input.addEventListener('input', onInput);
        onInput();
        input.focus();
      }
    });
  }
  // Notice modal: one OK button on the shared confirm modal, never
  // the browser's generic popup. Falls back to alert only if the
  // modal helper failed to load.
  function notice(message) {
    return new Promise(function (resolve) {
      if (typeof window.showConfirm !== 'function') {
        window.alert(message); resolve(); return;
      }
      var cancel = document.getElementById('confirm-modal-cancel');
      var settled = false;
      function done() {
        if (settled) return; settled = true;
        if (cancel) cancel.hidden = false;
        resolve();
      }
      window.showConfirm(tr('settingsDeleteData', 'Delete all my data'),
        message, tr('ok', 'OK'), done);
      if (cancel) cancel.hidden = true;
    });
  }
  btn.addEventListener('click', async function () {
    if (!window.cloudSync || !window.cloudSync.isAuthenticated()) {
      await notice(tr('deleteDataSignIn', 'Sign in first to delete account data.')); return;
    }
    if (!await ask(tr('deleteDataWarn1', 'Delete all your data? This cannot be undone.'))) return;
    var nameEl = document.getElementById('account-first-name');
    var firstName = nameEl ? nameEl.textContent.trim() : '';
    // No profile name loaded: fall back to typing DELETE so the
    // second confirmation still takes a deliberate typed step.
    var typeName = firstName || 'DELETE';
    var warn2 = tr('deleteDataWarn2', 'Are you absolutely sure? This permanently deletes your account data.') +
      ' ' + tr('deleteDataTypeName', 'Type {name} to confirm.').split('{name}').join(typeName);
    if (!await ask(warn2, typeName)) return;
    btn.disabled = true;
    try {
      var res = await window.cloudSync.deleteMyData();
      if (res && res.error) throw res.error;
      Object.keys(localStorage).filter(function (k) { return k.indexOf('vault-recall:') === 0; })
        .forEach(function (k) { localStorage.removeItem(k); });
      await notice(tr('deleteDataDone', 'Your data has been deleted.'));
      window.location.reload();
    } catch (e) {
      console.error('Delete my data failed', e);
      await notice(tr('deleteDataFailed', 'Delete failed. Nothing was deleted; please try again.'));
      btn.disabled = false;
    }
  });
})();

// Item 83: sliding underline for the top nav. One indicator element
// inside #seg-toggle moves to the active link; a MutationObserver
// catches active state set programmatically on route change, not
// just clicks. On mobile the toggle is hidden (dropdown nav), so
// the indicator hides with it and repositions on resize back.
(function () {
  'use strict';
  var toggle = document.getElementById('seg-toggle');
  if (!toggle) return;
  var indicator = toggle.querySelector('.seg-underline');
  if (!indicator) return;
  function sync() {
    var active = toggle.querySelector('.seg-btn.active');
    if (!active || !active.offsetWidth) {
      indicator.style.opacity = '0';
      return;
    }
    indicator.style.left = active.offsetLeft + 'px';
    indicator.style.width = active.offsetWidth + 'px';
    indicator.style.opacity = '1';
  }
  sync();
  // Enable the slide only after the first placement, so the
  // underline does not sweep in from the left on page load.
  window.requestAnimationFrame(function () {
    indicator.classList.add('is-ready');
    sync();
  });
  new MutationObserver(sync).observe(toggle, {
    attributes: true, attributeFilter: ['class'], subtree: true
  });
  window.addEventListener('hashchange', sync);
  window.addEventListener('resize', sync);
  window.addEventListener('load', sync);
  window.addEventListener('language-changed', function () {
    window.requestAnimationFrame(sync);
  });
  if (window.ResizeObserver) new ResizeObserver(sync).observe(toggle);
})();
