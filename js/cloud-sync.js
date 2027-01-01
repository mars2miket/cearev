/**
 * cloud-sync.js — classic script.
 * Session and profile layer: privacy consent gate, sign-in and
 * sign-out, profile name, and storage badges. CEAREV records live
 * in Supabase behind row-level security; nothing study-related
 * syncs here.
 */
(function () {
  'use strict';

  var client = window.supabaseClient;
  var currentUser = null;
  var consentOk = false; // Privacy Consent Gate: cloud writes blocked until true

  async function gateConsent(user) {
    if (!user) return true;
    if (typeof window.ensurePrivacyConsent !== 'function') return true;
    consentOk = await window.ensurePrivacyConsent(client, user);
    return consentOk;
  }

  window.addEventListener('privacy-consent-granted', function () {
    consentOk = true;
    if (currentUser) hydrateFromCloud(currentUser);
  });
  var isHydrating = false;
  var currentProfile = null;
  var currentProfileUserId = null;
  var NAME_PATTERN = /^[\p{L}][\p{L} .'-]{0,49}$/u;
  function profileNameValid() {
    return !!(currentUser && currentProfile && currentProfileUserId === currentUser.id &&
      NAME_PATTERN.test(String(currentProfile.first_name || '').trim()) &&
      NAME_PATTERN.test(String(currentProfile.last_name || '').trim()));
  }
  function canUseCloud() { return consentOk && profileNameValid(); }
  function clearProfileCache() { currentProfile = null; currentProfileUserId = null; }
  var bannerEl = null;

  function t(key) {
    var v = (window.__i18n__ && window.__i18n__.t) ? window.__i18n__.t(key) : null;
    return (v && v !== key) ? v : key;
  }

  function showSyncBanner(msg, isError) {
    if (!bannerEl) {
      bannerEl = document.createElement('div');
      bannerEl.id = 'cloud-sync-banner';
      bannerEl.setAttribute('role', 'status');
      bannerEl.setAttribute('aria-live', 'polite');

      var textSpan = document.createElement('span');
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.setAttribute('aria-label', 'Dismiss');
      closeBtn.textContent = '\u00D7';
      closeBtn.addEventListener('click', hideSyncBanner);

      bannerEl.appendChild(textSpan);
      bannerEl.appendChild(closeBtn);
      document.body.appendChild(bannerEl);
    }

    bannerEl.classList.toggle('is-error', !!isError);
    var span = bannerEl.querySelector('span');
    if (span) {
      span.textContent = String(msg || '');
    }
    bannerEl.style.display = 'flex';
  }

  function hideSyncBanner() {
    if (bannerEl) bannerEl.style.display = 'none';
  }


  function handleQueryError(err, context) {
    console.error('[CloudSync]', context, err);
    var msg = (err && (err.message || err.code)) || '';
    if (String(msg).indexOf('JWT') !== -1 || (err && err.status === 401)) {
      showSyncBanner(t('cloudSyncExpired'), true);
      currentUser = null;
      updateStorageBadges();
      return;
    }
    showSyncBanner(t('cloudSyncDelayed') + ' (' + context + ')', true);
  }

  // ─── Status Badge Helper ─────────────────────────────────────────────────
  function updateStorageBadges() {
    var isCloud = !!currentUser;
    document.querySelectorAll('[data-storage-badge]').forEach(function (el) {
      el.textContent = isCloud ? t('storageCloud') : t('storageLocal');
      el.classList.toggle('is-cloud', isCloud);
    });
    var signInBtn = document.getElementById('cloud-signin-open-btn');
    if (signInBtn) {
      signInBtn.style.display = isCloud ? 'none' : 'inline-flex';
    }
    var signOutBtn = document.getElementById('role-signout');
    if (signOutBtn && isCloud) {
      signOutBtn.style.display = 'block';
    }
    var accBtn = document.getElementById('account-toggle');
    if (accBtn) {
      accBtn.classList.toggle('signed-in', isCloud || !!window.storage.get('accountRole', null));
    }
    // Item 63: Settings profile row shows the signed-in first name.
    var nameEl = document.getElementById('account-first-name');
    if (nameEl) {
      var firstName = (isCloud && currentProfile && currentProfileUserId === currentUser.id)
        ? String(currentProfile.first_name || '').trim() : '';
      nameEl.textContent = firstName;
      nameEl.hidden = !firstName;
    }
  }

  // ─── Hydration from Supabase ─────────────────────────────────────────────
  // Public entry: dedupes concurrent calls for the same user and lets
  // callers await the in-flight hydration if one is already running.

  async function hydrateFromCloud(user) {
    if (!client || !user) return Promise.resolve();
    // Record the user before the consent check: if they agree while this
    // check is still in flight, the consent-granted listener needs
    // currentUser set to re-run hydration.
    if (currentUser && currentUser.id !== user.id) clearProfileCache();
    currentUser = user;
    if (!(await gateConsent(user))) {
      currentUser = user;
      updateStorageBadges();
      window.dispatchEvent(new Event('cloud-hydrated'));
      if (window.__endCloudLoading__) window.__endCloudLoading__();
      return Promise.resolve();
    }
    await loadProfile();
    if (!profileNameValid()) {
      // Name gate: signed-in cloud/review use waits for a valid first
      // and last name. Guest/local data stays untouched and usable.
      updateStorageBadges();
      window.dispatchEvent(new Event('cloud-hydrated'));
      if (window.__endCloudLoading__) window.__endCloudLoading__();
      return Promise.resolve();
    }
    updateStorageBadges();
    hideSyncBanner();
    window.dispatchEvent(new Event('cloud-hydrated'));
    if (window.__endCloudLoading__) window.__endCloudLoading__();
    return Promise.resolve();
  }


  async function signIn(email, password, captchaToken) {
    if (!client) throw new Error('Supabase client is not configured.');
    var opts = { email: email, password: password };
    if (captchaToken) opts.options = { captchaToken: captchaToken };
    var res = await client.auth.signInWithPassword(opts);
    if (res.error) throw res.error;
    // onAuthStateChange('SIGNED_IN') drives hydrateFromCloud.
    // Return the data so callers can act on the session at once.
    return res.data;
  }


  async function signOut() {
    if (!client) return;
    try {
      if (currentUser && currentUser.id) {
        localStorage.setItem('cearev:lastAccountId', currentUser.id);
      }
    } catch (e) { /* storage unavailable */ }
    await client.auth.signOut();
    currentUser = null;
    clearProfileCache();
    consentOk = false;
    updateStorageBadges();
    window.dispatchEvent(new Event('cloud-signed-out'));
    window.dispatchEvent(new Event('cloud-hydrated'));
  }

  async function initCloudSync() {
    updateStorageBadges();
    if (!client) { if (window.__endCloudLoading__) window.__endCloudLoading__(); return; }

    client.auth.onAuthStateChange(function (event, session) {
      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session && session.user) {
        if (!currentUser || currentUser.id !== session.user.id) {
          hydrateFromCloud(session.user);
        }
      } else if (event === 'SIGNED_OUT') {
        if (window.__endCloudLoading__) window.__endCloudLoading__();
        currentUser = null;
        clearProfileCache();
        consentOk = false;
        updateStorageBadges();
        window.dispatchEvent(new Event('cloud-signed-out'));
        window.dispatchEvent(new Event('cloud-hydrated'));
      }
    });

    try {
      var sessionRes = await client.auth.getSession();
      var session = sessionRes && sessionRes.data && sessionRes.data.session;
      if (session && session.user) {
        // hydrateFromCloud coalesces with the listener's call if it already
        // started, so this is safe to call unconditionally here.
        await hydrateFromCloud(session.user);
      } else if (window.__endCloudLoading__) {
        window.__endCloudLoading__();
      }
    } catch (err) {
      if (window.__endCloudLoading__) window.__endCloudLoading__();
      handleQueryError(err, 'session check');
    }
  }


  async function loadProfile() {
    if (!client || !currentUser) { clearProfileCache(); return null; }
    var uid = currentUser.id;
    if (currentProfileUserId && currentProfileUserId !== uid) clearProfileCache();
    var res = await client.from('profiles').select('first_name,last_name,avatar_url').eq('user_id', uid).maybeSingle();
    if (!currentUser || currentUser.id !== uid) return null; // account switched mid-load
    if (!res.error) { currentProfile = res.data || null; currentProfileUserId = uid; }
    updateStorageBadges();
    return currentProfile;
  }


  async function saveProfile(profile) {
    if (!client || !currentUser) return false;
    var namePattern = /^[\p{L}][\p{L} .'-]{0,49}$/u;
    if (!namePattern.test(String(profile && profile.firstName || '').trim()) ||
        !namePattern.test(String(profile && profile.lastName || '').trim())) return false;
    var row = {
      user_id: currentUser.id,
      first_name: String(profile && profile.firstName || '').trim(),
      last_name: String(profile && profile.lastName || '').trim(),
      updated_at: new Date().toISOString()
    };
    var res = await client.from('profiles').upsert(row, { onConflict: 'user_id' }).select('first_name,last_name,avatar_url').single();
    if (res.error) return false;
    currentProfile = res.data;
    currentProfileUserId = currentUser.id;
    // Keep the reviewer identity in step with the profile name the
    // user set themselves. No-op for non-reviewers (RLS own row).
    try {
      await client.rpc('sync_my_reviewer_name');
    } catch (err) { /* profile saved; reviewer sync is best effort */ }
    updateStorageBadges();
    window.dispatchEvent(new Event('cloud-hydrated'));
    if (currentUser) hydrateFromCloud(currentUser);
    return true;
  }


  async function deleteMyData() {
    if (!client || !currentUser) return { error: new Error('not signed in') };
    var res = await client.rpc('delete_my_data');
    if (!res.error) clearProfileCache();
    return res;
  }
  window.cloudSync = {
    isAuthenticated: function () { return !!currentUser; },
    getUser: function () { return currentUser; },
    signIn: signIn,
    signOut: signOut,
    // Nothing queues locally anymore; kept for delete-data callers.
    flushPending: function () { return Promise.resolve(); },
    updateStorageBadges: updateStorageBadges,
    getProfile: function () {
      return (currentUser && currentProfileUserId === currentUser.id) ? currentProfile : null;
    },
    hasValidProfileName: profileNameValid,
    loadProfile: loadProfile,
    saveProfile: saveProfile,
    deleteMyData: deleteMyData
  };

  window.initCloudSync = initCloudSync;
})();
