
(function () {
  'use strict';
  var GITHUB_RAW = 'https://raw.githubusercontent.com/mars2miket/cearev/main/hash-record.json';
  var pageRecords = [];

  function latest(doc) {
    var rows = (doc && doc.records) || [];
    return rows.length ? rows[rows.length - 1] : null;
  }
  function byDate(doc, date) {
    var rows = (doc && doc.records) || [];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].date === date) return rows[i];
    }
    return null;
  }
  function renderResult(out, pageEntry, ghEntry) {
    var pageHash = pageEntry ? pageEntry.record_hash : '(none loaded)';
    var ghHash = ghEntry ? ghEntry.record_hash : '(none published)';
    var ok = !!pageEntry && !!ghEntry && pageHash === ghHash &&
      pageEntry.date === ghEntry.date;
    out.textContent = '';
    var add = function (cls, text, role) {
      var node = document.createElement('div');
      node.className = cls; node.textContent = text;
      if (role) node.setAttribute('data-role', role);
      out.appendChild(node); return node;
    };
    add('label', 'Hash on this page');
    add('hash-value', '', 'page-hash');
    add('label', 'Hash on GitHub');
    add('hash-value', '', 'github-hash');
    add(ok ? 'match' : 'mismatch', ok ? 'Match' : 'Does not match');
    out.querySelector('[data-role="page-hash"]').textContent = pageHash;
    out.querySelector('[data-role="github-hash"]').textContent = ghHash;
    // Keep the original ids on the latest-result hashes.
    if (out.id === 'verify-result') {
      out.querySelector('[data-role="page-hash"]').id = 'page-hash';
      out.querySelector('[data-role="github-hash"]').id = 'github-hash';
    }
  }
  function verifyEntry(pageEntry, out) {
    out.textContent = 'Checking GitHub…';
    fetch(GITHUB_RAW, { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (doc) {
        renderResult(out, pageEntry,
          pageEntry ? byDate(doc, pageEntry.date) : latest(doc));
      })
      .catch(function () {
        out.textContent = 'Could not reach GitHub to verify.';
      });
  }

  fetch('hash-record.json')
    .then(function (r) { return r.json(); })
    .then(function (doc) {
      pageRecords = ((doc && doc.records) || []).slice();
      var rows = pageRecords.slice().reverse();
      var newest = rows[0] || null;
      document.getElementById('latest-date').textContent =
        newest ? newest.date : 'No hash record published yet.';
      document.getElementById('latest-meta').textContent = newest
        ? newest.record_count + ' records · key ' + (newest.key_id || '')
        : '';
      document.getElementById('latest-hash').textContent =
        newest ? newest.record_hash : '';
      var body = document.getElementById('hash-record-body');
      body.textContent = '';
      if (!rows.length) {
        var emptyRow = document.createElement('tr'); var emptyCell = document.createElement('td'); emptyCell.colSpan = 4; emptyCell.textContent = 'No hash record published yet.'; emptyRow.appendChild(emptyCell); body.appendChild(emptyRow);
        return;
      }
      rows.forEach(function (entry) {
        var tr = document.createElement('tr');
        [entry.date, String(entry.record_count)].forEach(function (text) {
          var td = document.createElement('td');
          td.textContent = text;
          tr.appendChild(td);
        });
        var hashTd = document.createElement('td');
        hashTd.className = 'hash';
        hashTd.textContent = entry.record_hash;
        tr.appendChild(hashTd);
        var actionTd = document.createElement('td');
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'verify-day';
        btn.textContent = 'Verify';
        btn.setAttribute('aria-label', 'Verify ' + entry.date + ' against GitHub');
        btn.addEventListener('click', function () {
          verifyEntry(entry, document.getElementById('day-verify-result'));
        });
        actionTd.appendChild(btn);
        tr.appendChild(actionTd);
        body.appendChild(tr);
      });
    })
    .catch(function () {
      document.getElementById('latest-date').textContent =
        'Could not load the hash record.';
      var errorBody = document.getElementById('hash-record-body'); errorBody.textContent = ''; var errorRow = document.createElement('tr'); var errorCell = document.createElement('td'); errorCell.colSpan = 4; errorCell.textContent = 'Could not load the hash record.'; errorRow.appendChild(errorCell); errorBody.appendChild(errorRow);
    });

  document.getElementById('verify-btn').addEventListener('click', function () {
    verifyEntry(latest({ records: pageRecords }),
      document.getElementById('verify-result'));
  });

  // CEAREV signed export does not exist yet, so Verify does not
  // fetch an export public key. Add that card back with the export.
})();
