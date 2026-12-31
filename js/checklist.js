(function () {
  'use strict';
  var due = document.getElementById('checklist-due');
  var countdown = document.getElementById('checklist-countdown');
  var frequency = document.getElementById('checklist-frequency');
  var owner = document.getElementById('checklist-owner');
  var reviewer = document.getElementById('checklist-reviewer');
  var publish = document.getElementById('checklist-publish');
  var blockers = document.getElementById('checklist-blockers');
  var note = document.getElementById('checklist-note');
  if (!due || !countdown || !frequency || !owner || !reviewer || !publish || !blockers) return;

  function refresh() {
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

    var missing = [];
    if (!frequency.value) missing.push('frequency');
    if (!owner.value) missing.push('owner');
    if (!reviewer.value) missing.push('reviewer');
    if (!due.value) missing.push('due date');

    var message = '';
    if (missing.length) message = 'To publish: select ' + missing.join(', ') + '.';
    if (owner.value && reviewer.value && owner.value === reviewer.value) {
      message += (message ? ' ' : '') + 'Owner and reviewer cannot be the same person.';
    }
    blockers.textContent = message;
    blockers.hidden = !message;
    publish.disabled = !!message;
  }

  [due, frequency, owner, reviewer].forEach(function (field) {
    field.addEventListener('change', refresh);
  });

  document.getElementById('checklist-form').addEventListener('submit', function (event) {
    event.preventDefault();
  });
  document.getElementById('checklist-save-draft').addEventListener('click', function () {
    note.textContent = 'Prototype only. Draft was not saved.';
  });
  publish.addEventListener('click', function () {
    note.textContent = 'Prototype only. Template was not published.';
  });

  refresh();
})();
