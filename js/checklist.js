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
  document.getElementById('checklist-save-draft').addEventListener('click', function () {
    note.textContent = 'Prototype only. Draft was not saved.';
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
      note.textContent = 'Prototype only. Template was not published.';
    });
  });

  publish.disabled = false;
  refreshCountdown();
  refreshValidCountdown();
})();
