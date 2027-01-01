(function () {
  'use strict';
  var due = document.getElementById('checklist-due');
  var countdown = document.getElementById('checklist-countdown');
  var validThrough = document.getElementById('checklist-valid-through');
  var validCountdown = document.getElementById('checklist-valid-countdown');
  var frequency = document.getElementById('checklist-frequency');
  var owner = document.getElementById('checklist-owner');
  var reviewer = document.getElementById('checklist-reviewer');
  var publish = document.getElementById('checklist-publish');
  var blockers = document.getElementById('checklist-blockers');
  var note = document.getElementById('checklist-note');
  if (!due || !countdown || !frequency || !owner || !reviewer || !publish || !blockers) return;

  function refreshCountdown() {
    if (due.value) {
      var today = new Date();
      today.setHours(0, 0, 0, 0);
      var dueDate = new Date(due.value + 'T00:00:00');
      var days = Math.round((dueDate - today) / 86400000);
      if (days > 0) countdown.textContent = 'Due in ' + days + ' day' + (days === 1 ? '' : 's');
      else if (days === 0) countdown.textContent = 'Due today';
      else countdown.textContent = 'Overdue by ' + Math.abs(days) + ' day' + (Math.abs(days) === 1 ? '' : 's');
      countdown.classList.toggle('is-overdue', days < 0);
    } else {
      countdown.textContent = '';
      countdown.classList.remove('is-overdue');
    }
  }

  due.addEventListener('change', refreshCountdown);
  due.addEventListener('input', refreshCountdown);

  function refreshValidCountdown() {
    if (!validThrough || !validCountdown) return;
    if (!validThrough.value) { validCountdown.textContent = ''; return; }
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var days = Math.round((new Date(validThrough.value + 'T00:00:00') - today) / 86400000);
    if (days > 0) validCountdown.textContent = 'Valid for ' + days + ' more day' + (days === 1 ? '' : 's');
    else if (days === 0) validCountdown.textContent = 'Valid through today';
    else validCountdown.textContent = 'Expired ' + Math.abs(days) + ' day' + (Math.abs(days) === 1 ? '' : 's') + ' ago';
    validCountdown.classList.toggle('is-overdue', days < 0);
  }
  if (validThrough) {
    validThrough.addEventListener('change', refreshValidCountdown);
    validThrough.addEventListener('input', refreshValidCountdown);
  }

  document.getElementById('checklist-form').addEventListener('submit', function (event) {
    event.preventDefault();
  });
  function formValues() {
    return {
      p_title: document.getElementById('checklist-title').value.trim(),
      p_requirement: document.getElementById('checklist-requirement').value.trim(),
      p_policy_ref: document.getElementById('checklist-policy').value.trim() || null,
      p_frequency: frequency.value || null,
      p_owner: owner.value || null,
      p_reviewer: reviewer.value || null,
      p_due_date: due.value || null,
      p_valid_through: validThrough && validThrough.value ? validThrough.value : null
    };
  }
  function loadList() {
    var host = document.getElementById('checklist-list');
    if (!host || !window.supabaseClient) return;
    window.supabaseClient.rpc('list_checklist_items').then(function (res) {
      if (res.error || !Array.isArray(res.data)) return;
      host.innerHTML = res.data.map(function (row) {
        return '<div class="checklist-list-row"><strong>' + row.title + '</strong> · v' +
          row.version + ' · ' + row.status + ' · Owner: ' + (row.owner || '—') +
          ' · Reviewer: ' + (row.reviewer || '—') + ' · Due: ' + (row.due_date || '—') + '</div>';
      }).join('') || '<p>No published controls yet.</p>';
    }).catch(function () {});
  }
  var newBtn = document.getElementById('checklist-new');
  if (newBtn) newBtn.addEventListener('click', function () {
    ['checklist-title','checklist-requirement','checklist-policy'].forEach(function (id) {
      var f = document.getElementById(id); if (f) f.value = '';
    });
    frequency.value = ''; owner.value = ''; reviewer.value = '';
    due.value = ''; if (validThrough) validThrough.value = '';
    refreshCountdown(); refreshValidCountdown();
    blockers.textContent = ''; blockers.hidden = true; note.textContent = '';
    var title = document.getElementById('checklist-title'); if (title) title.focus();
  });
  document.getElementById('checklist-save-draft').addEventListener('click', function () {
    if (!window.supabaseClient) { note.textContent = 'Sign in to save.'; return; }
    window.supabaseClient.rpc('save_checklist_draft', formValues()).then(function (res) {
      note.textContent = res.error ? 'Save failed: ' + res.error.message : 'Draft saved.';
      loadList();
    });
  });

  // Publish validation is enforced in Supabase (validate_checklist_publish).
  // This file only sends the values and displays the blockers returned.
  publish.addEventListener('click', function () {
    blockers.textContent = '';
    blockers.hidden = true;
    note.textContent = '';
    if (!window.supabaseClient) {
      blockers.textContent = 'Sign in to publish.';
      blockers.hidden = false;
      return;
    }
    publish.disabled = true;
    window.supabaseClient.rpc('validate_checklist_publish', {
      p_frequency: frequency.value || null,
      p_owner: owner.value || null,
      p_reviewer: reviewer.value || null,
      p_due_date: due.value || null
    }).then(function (res) {
      publish.disabled = false;
      if (res.error) {
        blockers.textContent = 'Publish check failed. Sign in and try again.';
        blockers.hidden = false;
        return;
      }
      var messages = res.data || [];
      if (messages.length) {
        blockers.textContent = messages.join(' ');
        blockers.hidden = false;
        return;
      }
      window.supabaseClient.rpc('publish_checklist', formValues()).then(function (pub) {
        if (pub.error) {
          blockers.textContent = 'Publish failed: ' + pub.error.message;
          blockers.hidden = false;
          return;
        }
        var row = Array.isArray(pub.data) ? pub.data[0] : pub.data;
        note.textContent = 'Published version ' + (row && row.version) + '.';
        loadList();
      });
    });
  });

  publish.disabled = false;
  refreshCountdown();
  refreshValidCountdown();
  loadList();
  if (window.supabaseClient) {
    window.supabaseClient.rpc('get_latest_checklist_draft').then(function (res) {
      var row = Array.isArray(res.data) ? res.data[0] : null;
      if (!row) return;
      document.getElementById('checklist-title').value = row.title || '';
      document.getElementById('checklist-requirement').value = row.requirement || '';
      document.getElementById('checklist-policy').value = row.policy_ref || '';
      frequency.value = row.frequency || '';
      owner.value = row.owner || '';
      reviewer.value = row.reviewer || '';
      due.value = row.due_date || '';
      if (validThrough) validThrough.value = row.valid_through || '';
      refreshCountdown(); refreshValidCountdown();
    }).catch(function () {});
  }

  document.querySelectorAll('[data-cr-tab]').forEach(function (tab) {
    tab.addEventListener('click', function () {
      document.querySelectorAll('[data-cr-tab]').forEach(function (t) {
        t.classList.toggle('is-active', t === tab);
      });
      document.querySelectorAll('[data-cr-panel]').forEach(function (p) {
        p.hidden = p.dataset.crPanel !== tab.dataset.crTab;
      });
    });
  });
})();
