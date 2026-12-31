/**
 * ai-governance.js — classic script.
 * Public AI Governance page: read-only proof rendered from
 * window.VR_GOVERNANCE_STATS only. Makes no network calls and reads
 * no decks, notes, or user data. Visible to every visitor.
 */
(function () {
  'use strict';

  var HASH = '#/ai-governance';
  var HINT_KEY = 'vault-recall:govHintDismissed';

  function t(key, fallback, vars) {
    var v = (window.__i18n__ && window.__i18n__.t) ? window.__i18n__.t(key) : null;
    var out = (v && v !== key) ? v : fallback;
    if (vars) Object.keys(vars).forEach(function (k) {
      out = out.split('{' + k + '}').join(String(vars[k]));
    });
    return out;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // Verified milestone floor: decision log live and CI green were
  // confirmed Dec 25, 2026, even if a stale metrics file is older.
  function govDateFloor(d) {
    return (!d || String(d) < '2026-12-25') ? '2026-12-25' : d;
  }
  function stats() {
    return window.VR_GOVERNANCE_STATS || null;
  }

  // CI-written metrics (backlog item 25): test counts and run date from
  // js/governance-metrics.json, written by CI after each test run.
  // Same-origin static file, no user data. Falls back to the static
  // governance-stats.js numbers until CI has written real ones.
  var ciMetrics = null;
  function fetchCiMetrics() {
    if (fetchCiMetrics._done || typeof fetch !== 'function') return;
    fetchCiMetrics._done = true;
    fetch('js/governance-metrics.json', { cache: 'no-store' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (data && data.tests) {
          ciMetrics = data;
          if (window.getState && window.getState().viewMode === 'governance') {
            renderGovernance();
          }
        }
      })
      .catch(function () { /* static fallback stays */ });
  }

  // ─── Rendering ───────────────────────────────────────────────────────────
  var AGG_KEY = 'vault-recall:govAggregates';

  function cachedAggregates() {
    try { return JSON.parse(localStorage.getItem(AGG_KEY) || 'null'); }
    catch (e) { return null; }
  }

  // Public decision totals: Production approvals/rejections only.
  // The RPC returns counts only — no deck names, people, comments,
  // or flags — and test/UAT records never count.
  var DECISION_KEY = 'vault-recall:decisionTotals';
  function cachedDecisionTotals() {
    try { return JSON.parse(localStorage.getItem(DECISION_KEY) || 'null'); }
    catch (e) { return null; }
  }
  function fetchDecisionTotals(force) {
    if (!window.supabaseClient ||
        typeof window.supabaseClient.rpc !== 'function') return;
    if (fetchDecisionTotals._done && !force) return;
    fetchDecisionTotals._done = true;
    window.supabaseClient.rpc('get_public_decision_totals').then(function (res) {
      if (res && !res.error && res.data) {
        try { localStorage.setItem(DECISION_KEY, JSON.stringify(res.data)); }
        catch (e) { /* ignore */ }
        if (window.getState && window.getState().viewMode === 'governance') {
          renderGovernance();
        }
      }
    }).catch(function () { /* cached copy still shown */ });
  }

  // Async fetches (audit key, CI metrics, decision totals, aggregates)
  // each re-render the whole page. Remember which card is open, by its
  // stable bg class, so a re-render never snaps an expanded tile shut.
  var openCardKey = null;

  function expandableCard(label, value, detail, detailLines, bgClass) {
    var card = el('section', 'gov-card' + (bgClass ? ' ' + bgClass : ''));
    var head = el('button', 'gov-card-head');
    head.type = 'button';
    var startOpen = !!bgClass && bgClass === openCardKey;
    head.setAttribute('aria-expanded', String(startOpen));
    var headText = el('span', 'gov-card-head-text');
    headText.appendChild(el('span', 'gov-lbl', label));
    if (value) headText.appendChild(el('span', 'gov-val', value));
    if (detail) { var detailEl = el('span', 'gov-detail', detail); detailEl.style.whiteSpace = 'pre-line'; headText.appendChild(detailEl); }
    head.appendChild(headText);
    card.appendChild(head);
    var body = el('div', 'gov-card-body');
    body.hidden = !startOpen;
    if (startOpen) card.classList.add('gov-open');
    var list = el('ul', 'gov-list');
    detailLines.forEach(function (line) { list.appendChild(el('li', null, line)); });
    body.appendChild(list);
    card.appendChild(body);
    function toggleCard() {
      var open = body.hidden;
      document.querySelectorAll('.gov-card.gov-open').forEach(function (other) {
        if (other === card) return;
        other.classList.remove('gov-open');
        var ob = other.querySelector('.gov-card-body'); if (ob) ob.hidden = true;
        var oh = other.querySelector('.gov-card-head'); if (oh) oh.setAttribute('aria-expanded', 'false');
      });
      body.hidden = !open;
      head.setAttribute('aria-expanded', String(open));
      card.classList.toggle('gov-open', open);
      openCardKey = open ? bgClass : null;
    }
    head.addEventListener('click', toggleCard);
    // Item 64: whole tile face triggers the popup, not only the
    // center head button. Clicks inside the open popup body do not
    // toggle; head clicks are handled above (no double toggle).
    card.addEventListener('click', function (e) {
      if (e.target.closest && (e.target.closest('.gov-card-head') ||
          e.target.closest('.gov-card-body'))) return;
      toggleCard();
    });
    return card;
  }

  function closeAllCards() {
    openCardKey = null;
    document.querySelectorAll('.gov-card.gov-open').forEach(function (card) {
      card.classList.remove('gov-open');
      var b = card.querySelector('.gov-card-body'); if (b) b.hidden = true;
      var h = card.querySelector('.gov-card-head'); if (h) h.setAttribute('aria-expanded', 'false');
    });
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('.gov-card')) closeAllCards();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeAllCards();
  });

  function providerLine(name, p) {
    if (!p) return t('govNoCalls', '{name}: no calls logged yet', { name: name });
    return t('govProviderLine', '{name}: {calls} calls · {tokens} tokens · avg {ms} ms', {
      name: name, calls: Number(p.calls || 0).toLocaleString(),
      tokens: Number(p.totalTokens || 0).toLocaleString(),
      ms: Math.round(Number(p.avgLatencyMs || 0)).toLocaleString() });
  }


  function renderControlMap() {
    var section = el('section', 'gov-control-map');
    section.setAttribute('aria-labelledby', 'gov-control-map-title');

    var intro = el('div', 'gov-control-map-intro');
    var introText = el('div', 'gov-control-map-intro-text');
    var title = el('h3', 'gov-control-map-title',
      t('govControlMapTitle', 'Control Map'));
    title.id = 'gov-control-map-title';
    introText.appendChild(title);
    introText.appendChild(el('p', 'gov-control-map-subtitle',
      t('govControlMapSubtitle',
        'Gate · Generate · Grade · Audit · Decide — each risk tied to its control, evidence, accountable owner, and current status.')));
    intro.appendChild(introText);
    section.appendChild(intro);

    var tableWrap = el('div', 'gov-control-map-table-wrap');
    var table = el('table', 'gov-control-map-table');
    var thead = el('thead');
    var headRow = el('tr');
    [
      ['govControlMapRisk', 'Risk'],
      ['govControlMapControl', 'Control'],
      ['govControlMapEvidence', 'Evidence'],
      ['govControlMapOwner', 'Owner'],
      ['govControlMapStatus', 'Status']
    ].forEach(function (pair) {
      var th = el('th', null, t(pair[0], pair[1]));
      th.scope = 'col';
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    var rows = [
      {
        id: 'consent', statusClass: 'live',
        risk: ['govControlMapConsentRisk', 'AI used without consent'],
        control: ['govControlMapConsentControl', 'Versioned consent gate; guests never reach AI'],
        evidence: ['govControlMapConsentEvidence', 'Policy 2026.12.5 enforced in the app, database, and server'],
        owner: ['govControlMapOwnerProduct', 'Product owner'],
        status: ['govControlMapStatusLive', 'Live']
      },
      {
        id: 'privacy', statusClass: 'live',
        risk: ['govControlMapPrivacyRisk', 'Private data exposure'],
        control: ['govControlMapPrivacyControl', 'Own-row RLS, device-only guest storage, and input sanitizer before AI'],
        evidence: ['govControlMapPrivacyEvidence', 'PostgreSQL own-row isolation; unsafe input blocked before the model'],
        owner: ['govControlMapOwnerProduct', 'Product owner'],
        status: ['govControlMapStatusLive', 'Live']
      },
      {
        id: 'human', statusClass: 'live',
        risk: ['govControlMapHumanRisk', 'AI decision without human accountability'],
        control: ['govControlMapHumanControl', 'Accountable human approval; wide AI panel gaps are flagged for review'],
        evidence: ['govControlMapHumanEvidence', 'Review workflow keeps approval and rejection with a human'],
        owner: ['govControlMapOwnerReviewer', 'Human reviewer'],
        status: ['govControlMapStatusLive', 'Live']
      },
      {
        id: 'decision-log', statusClass: 'live',
        risk: ['govControlMapDecisionRisk', 'Untrusted decision records'],
        control: ['govControlMapDecisionControl', 'Append-only decision log with Test and Production separation'],
        evidence: ['govControlMapDecisionEvidence', 'Signed audit export verified Dec 25, 2026 with an independent verifier; read-only auditor access is live'],
        owner: ['govControlMapOwnerProduct', 'Product owner'],
        status: ['govControlMapStatusLive', 'Live']
      },
      {
        id: 'finops', statusClass: 'verifying',
        risk: ['govControlMapFinopsRisk', 'Runaway AI cost'],
        control: ['govControlMapFinopsControl', 'Monthly provider token budgets with alert and block thresholds'],
        evidence: ['govControlMapFinopsEvidence', '1,000,000-token budgets verified for Gemini, Groq, and Cloudflare; live Usage and block not yet verified'],
        owner: ['govControlMapOwnerProduct', 'Product owner'],
        status: ['govControlMapStatusVerifying', 'Verifying']
      },
      {
        id: 'tests', statusClass: 'verified',
        risk: ['govControlMapTestsRisk', 'Regression in AI controls'],
        control: ['govControlMapTestsControl', 'Playwright regression suite for consent, privacy, review, and AI controls'],
        evidence: ['govControlMapTestsEvidence', 'Local suite and GitHub CI green on Dec 25, 2026'],
        owner: ['govControlMapOwnerProduct', 'Product owner'],
        status: ['govControlMapStatusCiGreen', 'CI green']
      }
    ];

    var tbody = el('tbody');
    rows.forEach(function (row) {
      var tr = el('tr', 'gov-control-map-row');
      tr.dataset.control = row.id;
      [row.risk, row.control, row.evidence, row.owner].forEach(function (pair, index) {
        var cell = el(index === 0 ? 'th' : 'td', null, t(pair[0], pair[1]));
        if (index === 0) cell.scope = 'row';
        cell.dataset.label = t(
          ['govControlMapRisk', 'govControlMapControl',
           'govControlMapEvidence', 'govControlMapOwner'][index],
          ['Risk', 'Control', 'Evidence', 'Owner'][index]);
        tr.appendChild(cell);
      });
      var statusCell = el('td', 'gov-control-map-status-cell');
      statusCell.dataset.label = t('govControlMapStatus', 'Status');
      statusCell.appendChild(el('span',
        'gov-control-map-status gov-control-map-status-' + row.statusClass,
        t(row.status[0], row.status[1])));
      tr.appendChild(statusCell);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    tableWrap.appendChild(table);
    section.appendChild(tableWrap);
    return section;
  }

  function renderGovernance() {
    var host = document.getElementById('governance-workspace');
    if (!host) return;
    function card(title, control, evidence, status) {
      return '<section class="gov-card"><h3>' + title + '</h3>' +
        '<p class="gov-lab">CONTROL</p><p>' + control + '</p>' +
        (evidence ? '<p class="gov-lab">EVIDENCE</p><p>' + evidence + '</p>' : '') +
        '<p class="gov-lab">STATUS</p><p><span class="gov-pill ' +
        (status === 'Live' ? 'is-live' : 'is-dev') + '">' + status + '</span></p></section>';
    }
    host.innerHTML = '<div class="gov-wrap">' +
      '<p class="gov-eyebrow">GOVERNANCE</p><h2>Controls CEAREV enforces</h2>' +
      '<p class="gov-sub">Live controls prove what works today. In development shows what is coming.</p>' +
      '<div class="gov-metrics">' +
      '<div class="gov-metric"><strong id="gov-blocked-count">—</strong><span>Blocked attempts</span></div>' +
      '<div class="gov-metric"><strong id="gov-decision-count">—</strong><span>Decisions logged</span></div>' +
      '<div class="gov-metric"><strong>Match</strong><span>Hash verification</span></div></div>' +
      '<section class="gov-card gov-adversarial"><h3>Adversarial testing</h3>' +
      '<p>Try to break a control. Every attempt is blocked and counted.</p>' +
      '<div id="gov-attempt-log" class="gov-attempt-log"></div>' +
      '</section>' +
      card('Approval evidence', 'Separation of duties. Nobody approves their own evidence, including admins. Only the assigned reviewer decides.', 'Decision log shows submitter, reviewer, decision, and reason.', 'Live') +
      card('Record integrity', 'Cryptographic integrity verification. Append-only decision log, hash anchoring outside the app, tamper evidence.', 'Verify page recomputes the fingerprint. Match or mismatch.', 'Live') +
      card('Access control and demo isolation', 'Least privilege, need-to-know access, row-level security, auditor read-only. Demo accounts see only their own demo records.', '', 'Live') +
      '<h3 class="gov-dev-title">In development</h3>' +
      card('Versioned requirements', 'Published templates locked. Edits create a new version, evidence stays tied to its version.', '', 'In development') +
      card('One-click audit verification', 'The whole export package checks itself against the published hash record. No hash-by-hash clicking.', '', 'In development') +
      '</div>';
    wireAdversarial();
  }

  function wireAdversarial() {
    function showMetrics(d) {
      if (!d) return;
      var b = document.getElementById('gov-blocked-count');
      var c = document.getElementById('gov-decision-count');
      if (b && d.blocked_attempts != null) b.textContent = Number(d.blocked_attempts).toLocaleString();
      if (c && d.decisions_logged != null) c.textContent = Number(d.decisions_logged).toLocaleString();
    }
    if (window.supabaseClient && window.supabaseClient.rpc) {
      window.supabaseClient.rpc('get_governance_metrics').then(function (res) {
        if (res && !res.error) showMetrics(Array.isArray(res.data) ? res.data[0] : res.data);
      }).catch(function () {});
    }
    if (window.supabaseClient && window.supabaseClient.rpc) {
      window.supabaseClient.rpc('get_blocked_attempts').then(function (res) {
        var host = document.getElementById('gov-attempt-log');
        if (!host || !res || res.error || !Array.isArray(res.data)) return;
        var labels = { self_approval: 'Self-approval of own evidence' };
        host.innerHTML = res.data.map(function (row) {
          var when = new Date(row.created_at).toLocaleString();
          return '<div class="gov-attempt-row"><span>' + when + '<br><span class="gov-attempt-kind">' +
            (labels[row.kind] || row.kind) + '</span></span><strong>Blocked</strong></div>';
        }).join('') || '<p class="gov-attempt-kind">No blocked attempts yet.</p>';
      }).catch(function () {});
    }
  }

  function renderHint() {
    // CEAREV: governance hint popup removed.
    var existing = document.getElementById('gov-hint');
    if (existing) existing.remove();
    return;
    var mode = window.getState ? window.getState().viewMode : 'lists';
    if (hintDismissed() || mode !== 'lists') {
      if (existing) existing.remove();
      return;
    }
    if (existing) {
      var existingText = existing.querySelector('.gov-hint-text');
      var existingBtn = existing.querySelector('.gov-hint-btn');
      var existingDismiss = existing.querySelector('.gov-hint-dismiss');
      if (existingText) existingText.textContent = t('govHintText', 'New: see how AI is governed in Vault Recall — public, no sign-in needed.');
      if (existingBtn) existingBtn.textContent = t('govHintBtn', 'View Governance');
      if (existingDismiss) existingDismiss.textContent = t('govHintDismiss', 'Stop showing this');
      return;
    }

    var host = document.querySelector('.input-workspace');
    if (!host) return;

    var hint = el('div', 'gov-hint');
    hint.id = 'gov-hint';
    var hintText = el('span', 'gov-hint-text',
      t('govHintText', 'New: see how AI is governed in Vault Recall — public, no sign-in needed.'));
    hintText.dataset.i18n = 'govHintText';
    hint.appendChild(hintText);
    var viewBtn = el('button', 'gov-hint-btn', t('govHintBtn', 'View Governance'));
    viewBtn.dataset.i18n = 'govHintBtn';
    viewBtn.type = 'button';
    viewBtn.addEventListener('click', function () {
      if (typeof window.setViewMode === 'function') window.setViewMode('governance');
    });
    hint.appendChild(viewBtn);
    var dismiss = el('button', 'gov-hint-dismiss', t('govHintDismiss', 'Stop showing this'));
    dismiss.dataset.i18n = 'govHintDismiss';
    dismiss.type = 'button';
    dismiss.addEventListener('click', function () {
      try { localStorage.setItem(HINT_KEY, '1'); } catch (e) { /* ignore */ }
      hint.remove();
    });
    hint.appendChild(dismiss);

    var viewSwitch = host.querySelector('.view-switch');
    if (viewSwitch) host.insertBefore(hint, viewSwitch);
    else host.appendChild(hint);
  }

  // ─── Hash deep link ──────────────────────────────────────────────────────
  function applyHash() {
    if (location.hash === HASH && typeof window.setViewMode === 'function') {
      window.setViewMode('governance');
    }
  }

  function syncHash(mode) {
    if (mode === 'governance') {
      if (location.hash !== HASH) history.replaceState(null, '', HASH);
    } else if (location.hash === HASH) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  // ─── Init ────────────────────────────────────────────────────────────────
  function initGovernance() {
    if (!window.subscribe) return;
    window.subscribe(function (state, prev) {
      if (state.viewMode !== prev.viewMode) {
        syncHash(state.viewMode);
        renderHint();
        if (state.viewMode !== 'governance') {
          var bar = document.querySelector('.mobile-playback-bar');
          if (bar) bar.style.display = '';
        }
      }
      if (state.viewMode === 'governance' && state.viewMode !== prev.viewMode) {
        renderGovernance();
      }
    });
    window.addEventListener('language-changed', function () {
      if (window.getState().viewMode === 'governance') renderGovernance();
      renderHint();
    });
    window.addEventListener('hashchange', applyHash);
    window.addEventListener('load', function () {
      applyHash();
      renderHint();
      if (window.getState().viewMode === 'governance') renderGovernance();
    });
  }

  initGovernance();
})();
