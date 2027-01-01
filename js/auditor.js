// Vault Recall — read-only auditor view.
// Separate from Review: auditors inspect decision evidence, they never
// approve, reject, override, invite, assign, or change records. The
// server RPCs enforce auditor/admin access and log view/export.
// Searches/filter clicks are not logged (2026-12-28).
(function () {
  'use strict';
  var HASH = '#/audit';
  var access = null;
  var records = [];
  var selectedId = null;
  var debounce = null;
  var loadSeq = 0;

  function t(key, fb, vars) {
    var v = window.__i18n__ && window.__i18n__.t ? window.__i18n__.t(key, vars) : null;
    if (!v || v === key) v = fb;
    if (vars) Object.keys(vars).forEach(function (k) {
      v = v.replace('{' + k + '}', String(vars[k]));
    });
    return v;
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function workspace() { return document.getElementById('audit-workspace'); }
  function navItems() {
    return document.querySelectorAll('#audit-nav-btn, .mobile-nav-item[data-mode="audit"]');
  }
  function setNavVisible(visible) {
    navItems().forEach(function (n) { n.hidden = !visible; });
  }
  function signedIn() {
    return !!(window.cloudSync && window.cloudSync.isAuthenticated &&
      window.cloudSync.isAuthenticated());
  }
  var STUDY_NAV = '.desktop-study-nav .seg-btn:not(#audit-nav-btn), ' +
    '.mobile-nav-row .mobile-nav-item[data-mode="home"], ' +
    '.mobile-nav-row .mobile-nav-item[data-mode="analytics"], .mobile-nav-divider';
  var STUDY_MODES = ['home', 'lists', 'notes', 'analytics'];
  function applyAuditorNav() {
    // Auditor-only accounts (audit_access, not admin) get Audit,
    // Governance, and the read-only Privacy Policy. Study links are
    // hidden and study views route back to Audit. Data stays blocked
    // by row-level security either way; this is the clean surface.
    var auditorOnly = !!(access && access.isAuditor && !access.isAdmin);
    window.__auditorOnly = auditorOnly;
    document.querySelectorAll(STUDY_NAV).forEach(function (n) {
      n.style.display = auditorOnly ? 'none' : '';
    });
    window.dispatchEvent(new CustomEvent('audit-access-changed'));
    var mode = window.getState && window.getState().viewMode;
    if (auditorOnly && STUDY_MODES.indexOf(mode) !== -1) {
      if (location.hash !== HASH) location.hash = HASH;
      else openAudit();
    }
  }
  async function refreshAccess() {
    var user = signedIn() && window.cloudSync.getUser
      ? window.cloudSync.getUser() : null;
    if (!user || !user.id || !window.supabaseClient) {
      access = null; setNavVisible(false); applyAuditorNav(); return null;
    }
    try {
      // Role priority is decided in Supabase (get_my_role).
      var res = await window.supabaseClient.rpc('get_my_role');
      var role = res && res.data ? res.data : 'user';
      access = {
        role: role,
        isAdmin: role === 'admin',
        isAuditor: role === 'auditor'
      };
    } catch (e) { access = null; }
    var visible = !!(access && (access.isAuditor || access.isAdmin));
    setNavVisible(visible);
    applyAuditorNav();
    return access;
  }
  var AUDIT_ACTIVITY = ['audit_search', 'audit_viewed', 'audit_exported',
    'auditor_granted', 'auditor_revoked'];
  function actionLabel(action) {
    var label = String(action || '').replace(/_/g, ' ');
    return label.charAt(0).toUpperCase() + label.slice(1);
  }
  function fmtDate(value) {
    if (!value) return t('auditUnavailable', 'Not stored');
    var d = new Date(value);
    return isNaN(d.getTime()) ? String(value) : d.toLocaleString();
  }
  function findAiEvidence(value, depth) {
    if (!value || typeof value !== 'object' || depth > 4) return null;
    var keys = ['ai_recommendation', 'ai_panel', 'aiPanel', 'panel',
      'recommendation', 'shadow_gap', 'scores'];
    for (var i = 0; i < keys.length; i++) {
      if (value[keys[i]] != null) return value[keys[i]];
    }
    var all = Object.keys(value);
    for (var j = 0; j < all.length; j++) {
      var found = findAiEvidence(value[all[j]], depth + 1);
      if (found != null) return found;
    }
    return null;
  }
  function detailRow(label, value) {
    var row = el('div', 'audit-detail-row');
    row.appendChild(el('span', 'audit-detail-label', label));
    row.appendChild(el('span', 'audit-detail-value',
      value == null || value === '' ? t('auditUnavailable', 'Not stored') : String(value)));
    return row;
  }

  function stable(value) {
    if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
    if (value && typeof value === 'object') {
      return '{' + Object.keys(value).sort().map(function (k) {
        return JSON.stringify(k) + ':' + stable(value[k]);
      }).join(',') + '}';
    }
    return JSON.stringify(value);
  }
  function sha256Text(text) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
      .then(function (hash) {
        return Array.from(new Uint8Array(hash)).map(function (b) {
          return b.toString(16).padStart(2, '0');
        }).join('');
      });
  }

  async function exportPackage() {
    var m=document.getElementById('audit-export-msg'); if(m) m.textContent='Exporting audit package...';
    var res = await window.supabaseClient.rpc('export_audit_package');
    if (res.error) { var m2=document.getElementById('audit-export-msg'); if(m2) m2.textContent='Export failed: ' + res.error.message; return; }
    var data = res.data || {};
    var groups = ['evidence', 'decisions', 'exceptions'];
    var pkg = {
      format: 'cearev-audit-package-v1',
      exported_at: new Date().toISOString(),
      evidence: data.evidence || [],
      decisions: data.decisions || [],
      exceptions: data.exceptions || [],
      record_hashes: {}
    };
    var all = [];
    for (var g = 0; g < groups.length; g++) {
      var rows = pkg[groups[g]];
      pkg.record_hashes[groups[g]] = [];
      for (var i = 0; i < rows.length; i++) {
        var h = await sha256Text(stable(rows[i]));
        pkg.record_hashes[groups[g]].push(h);
        all.push(h);
      }
    }
    pkg.record_count = all.length;
    pkg.package_hash = await sha256Text(all.join(''));
    var blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'cearev-audit-package-' + pkg.exported_at.slice(0, 10) + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
    var m3=document.getElementById('audit-export-msg'); if(m3) m3.textContent='Audit package exported: ' + pkg.record_count + ' records.';
  }

  function renderShell() {
    var ws = workspace();
    if (!ws || ws.dataset.ready) return;
    ws.dataset.ready = '1';
    var head = el('div', 'audit-head');
    head.appendChild(el('h2', 'gov-title', t('auditTitle', 'Audit')));
    var intro = el('p', 'gov-sub audit-intro-line');
    var badge = el('span', 'audit-readonly-badge', t('auditReadOnly', 'Read-only'));
    intro.appendChild(badge);
    intro.appendChild(document.createTextNode(
      ' decision evidence. Record views are logged.'));
    head.appendChild(intro);
    var exportRow = el('div', 'audit-export-row');
    var exportBtn = el('button', 'action cearev-btn', 'Export audit package');
    exportBtn.type = 'button';
    exportBtn.id = 'audit-export-btn';
    exportBtn.addEventListener('click', exportPackage);
    exportRow.appendChild(exportBtn);
    var exportMsg = el('span', 'audit-export-msg');
    exportMsg.id = 'audit-export-msg';
    exportMsg.setAttribute('role', 'status');
    exportRow.appendChild(exportMsg);
    head.appendChild(exportRow);
    ws.appendChild(head);

    var controls = el('div', 'audit-controls');
    function field(labelKey, labelFb, control) {
      var wrap = el('label', 'audit-field');
      wrap.appendChild(el('span', '', t(labelKey, labelFb)));
      wrap.appendChild(control);
      return wrap;
    }
    var search = el('input', 'ctrl-input');
    search.id = 'audit-search'; search.type = 'search';
    search.placeholder = t('auditSearchPlaceholder', 'Evidence, person, action');
    controls.appendChild(field('auditSearch', 'Search', search));

    function select(id, options) {
      var s = el('select', 'ctrl-select'); s.id = id;
      options.forEach(function (o) {
        var opt = el('option', '', o[1]); opt.value = o[0]; s.appendChild(opt);
      });
      return s;
    }
    controls.appendChild(field('auditRecordType', 'Record type', select('audit-record-type', [
      ['production', t('drRecordProduction', 'Production')],
      ['test', t('drRecordTest', 'Test (UAT)')],
      ['uat', 'UAT'],
      ['', t('auditAllTypes', 'All record types')],
    ])));
    controls.appendChild(field('auditAction', 'Action', select('audit-action', [
      ['', t('auditAllActions', 'All actions')],
      ['submitted', 'Submitted'], ['approved', 'Approved'],
      ['rejected', 'Rejected'],
      ['changes_requested', 'Changes requested'],
      ['audit_viewed', 'Audit viewed'],
      ['audit_exported', 'Audit exported'],
      ['auditor_granted', 'Auditor granted'],
      ['auditor_revoked', 'Auditor revoked'],
      ['exception_created', 'Exception created'],
      ['exception_approved', 'Exception approved'],
    ])));
    controls.appendChild(field('auditOutcome', 'Outcome', select('audit-outcome', [
      ['', t('auditAllOutcomes', 'All outcomes')],
      ['approved', t('auditOutcomeApproved', 'Approved')],
      ['rejected', t('auditOutcomeRejected', 'Rejected')],
      ['changes_requested', t('auditOutcomeChanges', 'Changes requested')],
    ])));
    controls.appendChild(field('auditDate', 'Date', select('audit-date', [
      ['', t('auditAllDates', 'All dates')],
      ['today', t('auditToday', 'Today')],
      ['7', t('auditLast7', 'Last 7 days')],
      ['30', t('auditLast30', 'Last 30 days')],
    ])));
    ws.appendChild(controls);

    var status = el('p', 'audit-muted audit-status'); status.id = 'audit-status';
    status.setAttribute('role', 'status'); ws.appendChild(status);

    var layout = el('div', 'audit-layout');
    var list = el('div', 'audit-list'); list.id = 'audit-list';
    var detail = el('section', 'audit-detail'); detail.id = 'audit-detail';
    detail.hidden = true;
    layout.appendChild(list); layout.appendChild(detail);
    ws.appendChild(layout);
    var excHead = el('h3', '', t('exceptionTitle', 'Exception register'));
    var excList = el('div', 'audit-list'); excList.id = 'audit-exceptions';
    ws.appendChild(excHead); ws.appendChild(excList);

    search.addEventListener('input', function () {
      clearTimeout(debounce);
      debounce = setTimeout(loadRecords, 350);
    });
    ['audit-record-type', 'audit-action', 'audit-outcome', 'audit-date']
      .forEach(function (id) {
        document.getElementById(id).addEventListener('change', loadRecords);
      });
  }
  function filters() {
    var date = document.getElementById('audit-date').value;
    var from = null;
    if (date === 'today') {
      var d = new Date(); d.setHours(0, 0, 0, 0); from = d.toISOString();
    } else if (date) {
      from = new Date(Date.now() - Number(date) * 86400000).toISOString();
    }
    return {
      search: document.getElementById('audit-search').value.trim() || null,
      recordType: document.getElementById('audit-record-type').value || null,
      action: document.getElementById('audit-action').value || null,
      outcome: document.getElementById('audit-outcome').value || null,
      from: from,
      limit: 100,
    };
  }
  function setStatus(text) {
    var s = document.getElementById('audit-status');
    if (s) s.textContent = text || '';
  }
  async function loadExceptions() {
    var list = document.getElementById('audit-exceptions');
    if (!list || !window.supabaseClient) return;
    try {
      var res = await window.supabaseClient.rpc('list_exceptions_auditor');
      if (res.error) throw res.error;
      var rows = res.data;
      list.replaceChildren();
      if (!rows || !rows.length) {
        list.appendChild(el('p', 'audit-muted',
          t('auditExceptionsEmpty', 'No exceptions recorded.')));
        return;
      }
      rows.forEach(function (x) {
        var row = el('div', 'audit-record' + (x.status === 'expired' ? ' is-expired' : ''));
        row.appendChild(el('strong', '',
          (x.title || x.risk_accepted || 'Exception') + ' — ' + x.status));
        row.appendChild(el('span', '', x.reason || ''));
        row.appendChild(el('span', 'audit-muted',
          [x.evidence_title || x.deck_name, x.owner_name || x.owner,
           (x.expires_at || x.review_due)
             ? 'Expires ' + fmtDate(x.expires_at || x.review_due) : '']
            .filter(Boolean).join(' · ')));
        list.appendChild(row);
      });
    } catch (e) { /* exceptions are best effort beside decision records */ }
  }
  async function loadRecords() {
    renderShell();
    var seq = ++loadSeq;
    setStatus(t('auditLoading', 'Loading decision records…'));
    try {
      var f = filters();
      var res = await window.supabaseClient.rpc('list_audit_decision_records', {
        p_search: f.search, p_record_type: f.recordType,
        p_action: f.action, p_outcome: f.outcome,
        p_from: f.from, p_limit: f.limit,
      });
      if (res.error) throw res.error;
      var rows = res.data;
      if (seq !== loadSeq) return;
      records = Array.isArray(rows) ? rows : [];
      // Defense in depth: the RPC already excludes audit activity
      // before its limit when no Action is chosen. Historical
      // activity still shows when Action explicitly selects it.
      var chosen = document.getElementById('audit-action').value;
      if (AUDIT_ACTIVITY.indexOf(chosen) === -1) {
        records = records.filter(function (r) {
          return AUDIT_ACTIVITY.indexOf(r.action) === -1;
        });
      }
      renderList();
      setStatus(t('auditShowing', 'Showing {n} records', { n: records.length }));
    } catch (e) {
      if (seq !== loadSeq) return;
      records = []; renderList();
      setStatus((e && e.message) || t('auditLoadFailed', 'Audit records could not be loaded.'));
    }
  }
  function renderList() {
    var list = document.getElementById('audit-list');
    if (!list) return;
    list.replaceChildren();
    if (!records.length) {
      list.appendChild(el('p', 'audit-muted',
        t('auditNoRecords', 'No decision records match.')));
      return;
    }
    records.forEach(function (r) {
      var btn = el('button', 'audit-record' + (r.id === selectedId ? ' is-selected' : ''));
      btn.type = 'button'; btn.dataset.auditRecordId = r.id;
      btn.appendChild(el('strong', '', actionLabel(r.action)));
      var isUat = r.record_type === 'test' || r.record_type === 'uat';
      btn.appendChild(el('span', 'record-type-pill ' + (isUat ? 'is-uat' : 'is-production'),
        isUat ? 'UAT' : 'Production'));
      btn.appendChild(el('span', '', r.evidence_title || t('auditNoEvidence', 'No evidence named')));
      btn.appendChild(el('span', 'audit-muted',
        [r.actor_name || r.actor_role, fmtDate(r.created_at)]
          .filter(Boolean).join(' · ')));
      btn.addEventListener('click', function () { openRecord(r.id); });
      list.appendChild(btn);
    });
  }
  async function openRecord(id) {
    selectedId = id; renderList();
    var detail = document.getElementById('audit-detail');
    detail.hidden = false;
    detail.parentElement.classList.add('has-detail');
    detail.replaceChildren(el('p', 'audit-muted',
      t('auditLoadingDetail', 'Loading evidence…')));
    try {
      var res = await window.supabaseClient.rpc('get_audit_decision_record', { p_id: id });
      if (res.error) throw res.error;
      var data = res.data;
      renderDetail(data || {});
    } catch (e) {
      detail.replaceChildren(el('p', 'audit-muted',
        (e && e.message) || t('auditLoadFailed', 'Audit records could not be loaded.')));
    }
  }
  function renderDetail(data) {
    var r = data.record || data;
    var related = Array.isArray(data.related) ? data.related : [];
    var detail = document.getElementById('audit-detail');
    detail.hidden = false;
    if (detail.parentElement) detail.parentElement.classList.add('has-detail');
    detail.replaceChildren();
    detail.appendChild(el('h3', '', actionLabel(r.action)));
    detail.appendChild(detailRow(t('auditEvidence', 'Evidence'),
      r.evidence_title || null));
    detail.appendChild(detailRow(
      t('auditRequirement', 'Requirement or control reference'),
      r.requirement_ref || null));
    detail.appendChild(detailRow(t('auditDescription', 'Description'),
      r.description || null));
    detail.appendChild(detailRow(t('auditSubmitter', 'Submitted by'),
      r.submitter_name || null));
    detail.appendChild(detailRow(t('auditActor', 'Actor'),
      [r.actor_name, r.actor_role].filter(Boolean).join(' · ') || null));
    detail.appendChild(detailRow(t('auditReason', 'Reason'),
      r.comment || r.reason_code || null));
    detail.appendChild(detailRow(t('auditEvidenceStatus', 'Evidence status'),
      r.evidence_status ? actionLabel(r.evidence_status) : null));
    detail.appendChild(detailRow(t('auditRecordType', 'Record type'),
      r.record_type || null));
    detail.appendChild(detailRow(t('auditWhen', 'When'), fmtDate(r.created_at)));
    detail.appendChild(detailRow(t('auditExpiry', 'Expiry or review date'),
      r.expires_at ? fmtDate(r.expires_at) : null));
    detail.appendChild(detailRow(t('auditContentHash', 'Content hash'),
      r.content_hash || null));
    detail.appendChild(detailRow(t('auditVerification', 'Verification'),
      t('auditVerificationNote',
        'This entry is in the append-only decision log. Record views are logged.')));

    detail.appendChild(el('h4', '', t('auditRelated', 'Related decision history')));
    if (!related.length) {
      detail.appendChild(el('p', 'audit-muted',
        t('auditNoRelated', 'No related decision history.')));
    } else {
      related.forEach(function (x) {
        detail.appendChild(el('p', 'audit-history-row',
          [fmtDate(x.created_at), actionLabel(x.action),
           x.actor_name || x.actor_role, x.comment]
            .filter(Boolean).join(' · ')));
      });
    }
  }
  async function openAudit() {
    var current = await refreshAccess();
    if (!current || !(current.isAuditor || current.isAdmin)) {
      setNavVisible(false);
      if (window.setViewMode) window.setViewMode('lists');
      return;
    }
    if (window.setViewMode) window.setViewMode('audit');
    else if (window.setState) window.setState({ viewMode: 'audit' });
    if (location.hash !== HASH) history.replaceState(null, '', HASH);
    document.querySelectorAll('.seg-btn[data-mode]').forEach(function (n) {
      n.classList.toggle('active', n.getAttribute('data-mode') === 'audit');
    });
    var mobileLabel = document.getElementById('mobile-nav-label');
    if (mobileLabel) mobileLabel.textContent = t('auditNav', 'Audit');
    renderShell();
    loadRecords();
    loadExceptions();
  }
  function init() {
    navItems().forEach(function (n) {
      n.addEventListener('click', function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
        e.preventDefault(); openAudit();
      });
    });
    window.addEventListener('cloud-hydrated', function () {
      refreshAccess().then(function () {
        if (location.hash === HASH) openAudit();
      });
    });
    window.addEventListener('cloud-signed-out', function () {
      access = null; setNavVisible(false); applyAuditorNav();
    });
    if (window.subscribe) window.subscribe(function (next, prev) {
      if (next.viewMode !== prev.viewMode) applyAuditorNav();
    });
    window.addEventListener('hashchange', function () {
      if (location.hash === HASH) openAudit();
    });
    window.addEventListener('language-changed', function () {
      var ws = workspace();
      if (ws && window.getState && window.getState().viewMode === 'audit') {
        delete ws.dataset.ready; ws.replaceChildren(); renderShell(); renderList();
      }
    });
    refreshAccess().then(function () {
      if (location.hash === HASH) openAudit();
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else init();
  window.openAuditView = openAudit;
  window.refreshAuditAccess = refreshAccess;
})();
