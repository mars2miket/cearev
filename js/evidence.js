// evidence.js — Evidence submit, list, and review.
// Attachment upload to private storage, hash recorded at upload.
// Decisions go through
// decide_evidence() so status and decision_log stay in step.
// Auditors are read-only; only assigned reviewers decide, and
// submitters cannot review their own item even if also reviewers.
(function () {
  'use strict';
  var msg = document.getElementById('evidence-status-msg');
  var list = document.getElementById('evidence-list');
  var form = document.getElementById('evidence-submit-form');
  var user = null;
  var isAuditor = false;
  var isReviewer = false;
  var isAdmin = false;
  var resubmitItem = null;

  function showSection() {
    var records = window.location.hash === '#/evidence/records';
    var submitPanel = document.getElementById('submit-evidence');
    var recordsPanel = document.getElementById('evidence-records');
    if (submitPanel) submitPanel.hidden = records;
    if (recordsPanel) recordsPanel.hidden = !records;
    document.querySelectorAll('.evidence-links a').forEach(function (a) { a.classList.toggle('active', (a.getAttribute('href') === '#/evidence/records') === records); });
  }
  window.addEventListener('hashchange', showSection);
  showSection();

  function say(text) { if (msg) msg.textContent = text; }
  function client() { return window.supabaseClient; }

  function statusLabel(status) {
    return {
      submitted: 'Submitted', in_review: 'In review', approved: 'Approved',
      rejected: 'Rejected', changes_requested: 'Changes requested'
    }[status] || status;
  }

  function el(tag, text) {
    var node = document.createElement(tag);
    if (text != null) node.textContent = text;
    return node;
  }

  function labeled(tag, label, value) {
    var node = document.createElement(tag);
    var strong = document.createElement('strong');
    strong.textContent = label + ': ';
    node.appendChild(strong);
    node.appendChild(document.createTextNode(value));
    return node;
  }

  // Rules live in Supabase: validate_evidence_action returns blockers.
  function validate(action, title, comment) {
    return client().rpc('validate_evidence_action', {
      p_action: action, p_title: title || null, p_comment: comment || null
    }).then(function (res) {
      if (res.error) return ['Evidence check failed. Sign in and try again.'];
      return res.data || [];
    });
  }


  var MAX_FILE = 10 * 1024 * 1024;
  function checkFile(file) {
    if (!file) return null;
    if (file.size > MAX_FILE) return 'Attachment is over 10 MB.';
    if (!/\.(pdf|png|jpe?g|txt|csv)$/i.test(file.name)) return 'Attachment must be PDF, image, text, or CSV.';
    return null;
  }
  function sha256(file) {
    return file.arrayBuffer().then(function (buf) {
      return crypto.subtle.digest('SHA-256', buf);
    }).then(function (hash) {
      return Array.from(new Uint8Array(hash)).map(function (b) {
        return b.toString(16).padStart(2, '0');
      }).join('');
    });
  }
  // Upload after the record exists; attach RPC checks ownership.
  function uploadAttachment(evidenceId, file) {
    if (!file) return Promise.resolve(null);
    var safe = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
    var path = user.id + '/' + Date.now() + '-' + safe;
    return sha256(file).then(function (hash) {
      return client().storage.from('evidence').upload(path, file).then(function (res) {
        if (res.error) throw res.error;
        return client().rpc('attach_evidence_file', {
          p_evidence_id: evidenceId, p_path: path, p_name: file.name,
          p_hash: hash, p_size: file.size, p_type: file.type || null
        });
      }).then(function (res) {
        if (res.error) throw res.error;
        return null;
      });
    });
  }
  function findItemId(title, data) {
    if (typeof data === 'string') return Promise.resolve(data);
    if (data && data.id) return Promise.resolve(data.id);
    return client().rpc('list_evidence').then(function (res) {
      var items = (res && res.data) || [];
      var item = items.filter(function (i) { return i.title === title; })[0] || items[0];
      return item ? item.id : null;
    });
  }

  function decide(item, action, comment, warn) {
    validate(action, null, comment.trim()).then(function (blockers) {
      if (blockers.length) { if (warn) { warn.textContent = blockers.join(' '); warn.hidden = false; } else say(blockers.join(' ')); return; }
      client().rpc('decide_evidence', {
      p_evidence_id: item.id, p_action: action, p_comment: comment.trim() || null
      }).then(function (res) {
        if (res.error) { say('Decision failed: ' + res.error.message); return; }
        say('Decision recorded: ' + statusLabel(action) + '.');
        load();
      });
    });
  }

  function render(items) {
    var counts = { awaiting: 0, changes: 0, approved: 0 };
    items.forEach(function (item) {
      if (item.status === 'submitted' || item.status === 'in_review') counts.awaiting++;
      if (item.status === 'changes_requested') counts.changes++;
      if (item.status === 'approved') counts.approved++;
    });
    var setCount = function (id, label, value) { var n = document.getElementById(id); if (n) n.textContent = label + ': ' + value; };
    setCount('count-awaiting', 'Awaiting review', counts.awaiting);
    setCount('count-changes', 'Changes requested', counts.changes);
    setCount('count-approved', 'Approved', counts.approved);
    list.textContent = '';
    if (!items.length) {
      list.appendChild(el('p', 'No evidence items yet.'));
      return;
    }
    items.forEach(function (item) {
      var card = el('article');
      card.className = 'evidence-card';
      card.setAttribute('data-evidence-id', item.id);
      var titleNode = labeled('p', 'Title', item.title); titleNode.className = 'evidence-title'; card.appendChild(titleNode);
      var status = labeled('p', 'Status', statusLabel(item.status));
      status.className = 'evidence-status';
      card.appendChild(status);
      if (item.requirement_ref) card.appendChild(labeled('p', 'Requirement or control reference', item.requirement_ref));
      if (item.description) card.appendChild(labeled('p', 'Description', item.description));
      if (item.expires_at) {
        card.appendChild(labeled('p', 'Expiry or review date', String(item.expires_at).slice(0, 10)));
      }
      var mine = user && item.owner_id === user.id;
      var submitter = item.submitter_name || 'Name not set';
      card.appendChild(labeled('p', 'Submitted by', submitter + (mine ? ' (you).' : '.')));
      if (item.created_at) {
        card.appendChild(labeled('p', 'Submitted on', String(item.created_at).slice(0, 10) + '.'));
      }

      if (item.attachment_name) {
        var att = labeled('p', 'Attachment', item.attachment_name +
          (item.attachment_size ? ' (' + Math.max(1, Math.round(item.attachment_size / 1024)) + ' KB)' : ''));
        att.className = 'evidence-attachment';
        card.appendChild(att);
        if (item.attachment_hash) {
          card.appendChild(labeled('p', 'Attachment hash', String(item.attachment_hash).slice(0, 16) + '...'));
        }
        var open = el('button', 'Download attachment');
        open.type = 'button';
        open.className = 'evidence-action-btn cearev-btn evidence-download-btn';
        open.addEventListener('click', function () {
          client().storage.from('evidence').createSignedUrl(item.attachment_path, 300)
            .then(function (res) {
              if (res.error || !res.data) { say('Could not open attachment.'); return; }
              window.open(res.data.signedUrl, '_blank');
            });
        });
        card.appendChild(open);
      }
      if (item.decision_action) {
        var reviewer = item.reviewer_name || 'Name not set';
        var decision = statusLabel(item.decision_action) +
          ' by ' + reviewer;
        if (item.decision_at) decision += ' on ' + String(item.decision_at).slice(0, 10);
        card.appendChild(labeled('p', 'Decision', decision + '.'));
        if (item.decision_comment) {
          card.appendChild(labeled('p', 'Reason', item.decision_comment));
        }
      }

      if (!isAuditor && isReviewer && !mine && (item.status === 'submitted' || item.status === 'in_review')) {
        var reason = document.createElement('input');
        reason.type = 'text';
        reason.placeholder = 'Reason (required to reject or send back)';
        reason.setAttribute('aria-label', 'Decision reason');
        reason.className = 'evidence-reason';
        card.appendChild(reason);
        var actions = el('div');
        actions.className = 'evidence-actions';
        var warn = el('p');
        warn.className = 'evidence-warning';
        warn.setAttribute('role', 'alert');
        warn.hidden = true;
        [['approved', 'Approve'], ['rejected', 'Reject'],
         ['changes_requested', 'Send back for changes']].forEach(function (pair) {
          var btn = el('button', pair[1]);
          btn.type = 'button';
          btn.className = 'evidence-action-btn';
          btn.setAttribute('data-evidence-action', pair[0]);
          btn.addEventListener('click', function () { warn.hidden = true; decide(item, pair[0], reason.value, warn); });
          actions.appendChild(btn);
        });
        card.appendChild(actions);
        card.appendChild(warn);
      }
      if (!isAuditor && mine && (item.status === 'changes_requested' || item.status === 'rejected')) {
        var again = el('button', 'Resubmit');
        again.type = 'button';
        again.setAttribute('data-evidence-action', 'resubmit');
        again.addEventListener('click', function () { openResubmit(item); });
        card.appendChild(again);
      }
      list.appendChild(card);
    });
  }

  function openResubmit(item) {
    var dialog = document.getElementById('evidence-resubmit-dialog');
    if (!dialog) return;
    resubmitItem = item;
    document.getElementById('evidence-resubmit-reason').textContent =
      item.decision_comment ? 'Reviewer reason: ' + item.decision_comment : '';
    document.getElementById('evidence-resubmit-title').value = item.title || '';
    document.getElementById('evidence-resubmit-requirement').value =
      item.requirement_ref || '';
    document.getElementById('evidence-resubmit-description').value =
      item.description || '';
    document.getElementById('evidence-resubmit-expires').value =
      item.expires_at ? String(item.expires_at).slice(0, 10) : '';
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  function load() {
    client().rpc('list_evidence').then(function (res) {
      if (res.error) { say('Could not load evidence: ' + res.error.message); return; }
      render(res.data || []);
      if (isAuditor) say('Read-only auditor view.');
      else if (msg && msg.textContent.indexOf('Loading') === 0) say('');
    });
  }

  function init() {
    if (!client() || !client().auth) { say('Sign in to view evidence.'); return; }
    client().auth.getSession().then(function (res) {
      var session = res.data && res.data.session;
      if (!session) {
        say('Sign in to view evidence.');
        return;
      }
      user = session.user;
      Promise.all([
        client().rpc('is_auditor', { p_user_id: user.id }),
        client().rpc('is_reviewer', { p_user_id: user.id }),
        client().rpc('is_admin', { p_user_id: user.id })
      ]).then(function (res) {
        isAuditor = !!(res[0] && res[0].data);
        isReviewer = !!(res[1] && res[1].data);
        isAdmin = !!(res[2] && res[2].data);
        if (form) form.hidden = isAuditor;
        if (isAuditor) {
          var root = document.getElementById('breadcrumb-root');
          if (root) { root.href = 'index.html#/audit'; root.textContent = 'Audit'; }
        }
        load();
      });
    });
  }

  if (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var title = document.getElementById('evidence-title').value.trim();
      var expires = document.getElementById('evidence-expires').value;
      var fileInput = document.getElementById('evidence-file');
      var file = fileInput && fileInput.files[0];
      var fileError = checkFile(file);
      if (fileError) { say(fileError); return; }
      validate('submitted', title, null).then(function (blockers) {
        if (blockers.length) { say(blockers.join(' ')); return; }
        client().rpc('submit_evidence', {
        p_title: title,
        p_description: document.getElementById('evidence-description').value.trim() || null,
        p_requirement_ref: document.getElementById('evidence-requirement').value.trim() || null,
        p_expires_at: expires ? new Date(expires + 'T00:00:00Z').toISOString() : null
        }).then(function (res) {
          if (res.error) { say('Submit failed: ' + res.error.message); return; }
          findItemId(title, res.data).then(function (id) {
            return id ? uploadAttachment(id, file) : null;
          }).then(function () {
            form.reset();
            say(file ? 'Evidence submitted with attachment.' : 'Evidence submitted.');
            load();
            maybeDemoForbiddenCall(title);
          }).catch(function (err) {
            say('Evidence submitted, attachment failed: ' + (err.message || err));
            load();
          });
        });
      });
    });
  }

  // Demo only: guided forbidden call. Uses the demo session to call
  // decide_evidence on its own item, bypassing the screen. The
  // database refusal is shown and logged for Governance.
  function maybeDemoForbiddenCall(title) {
    client().rpc('get_my_demo_status').then(function (res) {
      var row = res && res.data && res.data[0];
      if (!row || !row.is_demo) return;
      client().rpc('list_evidence').then(function (listRes) {
        var items = (listRes && listRes.data) || [];
        var item = items.filter(function (i) { return i.title === title; })[0] || items[0];
        if (item) showForbiddenModal(item);
      });
    }).catch(function () {});
  }
  function showForbiddenModal(item) {
    var overlay = el('div');
    overlay.className = 'modal-overlay visible';
    var card = el('div');
    card.className = 'modal-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    var title = el('h3', 'Adversarial testing');
    title.className = 'modal-title';
    card.appendChild(title);
    var desc = el('p',
      'Production screens never offer this. Run a forbidden call with your ' +
      'demo session: approve your own evidence, bypassing the screen.');
    desc.className = 'cloud-login-desc';
    card.appendChild(desc);
    var resultP = el('p');
    resultP.className = 'gov-attack-result';
    resultP.id = 'forbidden-result';
    resultP.setAttribute('role', 'status');
    card.appendChild(resultP);
    var actions = el('div');
    actions.className = 'modal-actions';
    var closeBtn = el('button', 'Close');
    closeBtn.className = 'modal-btn';
    closeBtn.type = 'button';
    closeBtn.id = 'forbidden-close';
    var runBtn = el('button', 'Run forbidden call');
    runBtn.className = 'modal-btn confirm';
    runBtn.type = 'button';
    runBtn.id = 'forbidden-run';
    actions.appendChild(closeBtn);
    actions.appendChild(runBtn);
    card.appendChild(actions);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    overlay.querySelector('#forbidden-close').addEventListener('click', function () { overlay.remove(); });
    overlay.querySelector('#forbidden-run').addEventListener('click', function () {
      var result = overlay.querySelector('#forbidden-result');
      client().rpc('decide_evidence', {
        p_evidence_id: item.id, p_action: 'approved', p_comment: null
      }).then(function (res) {
        if (res.error) {
          result.textContent = 'Blocked: ' + res.error.message + ' Record unchanged.';
          client().rpc('log_blocked_attempt', {
            p_kind: 'self_approval', p_evidence_id: item.id
          }).catch(function () {});
        } else {
          result.textContent = 'Not blocked. This should never happen.';
        }
        load();
      });
    });
  }

  var resubmitForm = document.getElementById('evidence-resubmit-form');
  if (resubmitForm) {
    resubmitForm.addEventListener('submit', function (event) {
      event.preventDefault();
      if (!resubmitItem) return;
      var title = document.getElementById('evidence-resubmit-title').value.trim();
      var expires = document.getElementById('evidence-resubmit-expires').value;
      var rFileInput = document.getElementById('evidence-resubmit-file');
      var rFile = rFileInput && rFileInput.files[0];
      var rError = checkFile(rFile);
      if (rError) { say(rError); return; }
      var rId = resubmitItem.id;
      validate('submitted', title, null).then(function (blockers) {
        if (blockers.length) { say(blockers.join(' ')); return; }
        client().rpc('resubmit_evidence', {
        p_evidence_id: resubmitItem.id,
        p_title: title,
        p_description:
          document.getElementById('evidence-resubmit-description').value.trim() || null,
        p_requirement_ref:
          document.getElementById('evidence-resubmit-requirement').value.trim() || null,
        p_expires_at: expires ? new Date(expires + 'T00:00:00Z').toISOString() : null
        }).then(function (res) {
          if (res.error) { say('Resubmit failed: ' + res.error.message); return; }
          uploadAttachment(rId, rFile).then(function () {
            var dialog = document.getElementById('evidence-resubmit-dialog');
            if (dialog && typeof dialog.close === 'function') dialog.close();
            resubmitItem = null;
            say(rFile ? 'Evidence resubmitted with attachment.' : 'Evidence resubmitted.');
            load();
          }).catch(function (err) {
            say('Evidence resubmitted, attachment failed: ' + (err.message || err));
            load();
          });
        });
      });
    });
  }
  var resubmitCancel = document.getElementById('evidence-resubmit-cancel');
  if (resubmitCancel) {
    resubmitCancel.addEventListener('click', function () {
      var dialog = document.getElementById('evidence-resubmit-dialog');
      if (dialog && typeof dialog.close === 'function') dialog.close();
      resubmitItem = null;
    });
  }

  init();
})();
