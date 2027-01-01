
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
    out.classList.toggle('is-match', ok);
    out.classList.toggle('is-mismatch', !ok);
    var add = function (cls, text, role) {
      var node = document.createElement('div');
      node.className = cls; node.textContent = text;
      if (role) node.setAttribute('data-role', role);
      out.appendChild(node); return node;
    };
    if (ok) {
      add('match', 'Match — same hash on GitHub');
      add('hash-value', '', 'github-hash');
      out.querySelector('[data-role="github-hash"]').textContent = ghHash;
    } else {
      add('mismatch', 'Does not match');
      add('label', 'Hash on this page');
      add('hash-value', '', 'page-hash');
      add('label', 'Hash on GitHub');
      add('hash-value', '', 'github-hash');
      out.querySelector('[data-role="page-hash"]').textContent = pageHash;
      out.querySelector('[data-role="github-hash"]').textContent = ghHash;
    }
    // Keep the original ids on the latest-result hashes.
    if (out.id === 'verify-result') {
      var pageNode = out.querySelector('[data-role="page-hash"]');
      if (pageNode) pageNode.id = 'page-hash';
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
        var empty = document.createElement('p');
        empty.textContent = 'No hash record published yet.';
        body.appendChild(empty);
        return;
      }
      rows.forEach(function (entry) {
        var row = document.createElement('div');
        row.className = 'hash-record-row';
        var head = document.createElement('div');
        head.className = 'hash-record-head';
        var title = document.createElement('div');
        var date = document.createElement('strong');
        date.textContent = entry.date;
        title.appendChild(date);
        title.appendChild(document.createTextNode(
          ' · ' + entry.record_count +
          (entry.record_count === 1 ? ' record' : ' records')));
        head.appendChild(title);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'verify-day';
        btn.textContent = 'Check';
        btn.setAttribute('aria-label', 'Verify ' + entry.date + ' against GitHub');
        head.appendChild(btn);
        row.appendChild(head);
        var hash = document.createElement('div');
        hash.className = 'hash-record-hash';
        hash.textContent = entry.record_hash;
        row.appendChild(hash);
        var result = document.createElement('div');
        result.className = 'verify-result hash-record-result';
        result.setAttribute('aria-live', 'polite');
        row.appendChild(result);
        btn.addEventListener('click', function () {
          verifyEntry(entry, result);
        });
        body.appendChild(row);
      });
    })
    .catch(function () {
      document.getElementById('latest-date').textContent =
        'Could not load the hash record.';
      var errorBody = document.getElementById('hash-record-body'); errorBody.textContent = ''; var errorNote = document.createElement('p'); errorNote.textContent = 'Could not load the hash record.'; errorBody.appendChild(errorNote);
    });

  document.getElementById('verify-btn').addEventListener('click', function () {
    verifyEntry(latest({ records: pageRecords }),
      document.getElementById('verify-result'));
  });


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

  function verifyPackage(file, out) {
    out.textContent = 'Checking package...';
    file.text().then(function (text) {
      var pkg = JSON.parse(text);
      if (pkg.format !== 'cearev-audit-package-v1') throw new Error('format');
      var groups = ['evidence', 'decisions', 'exceptions'];
      var all = [];
      var chain = Promise.resolve();
      var bad = 0;
      groups.forEach(function (g) {
        (pkg[g] || []).forEach(function (row, i) {
          chain = chain.then(function () {
            return sha256Text(stable(row)).then(function (h) {
              all.push(h);
              if (!pkg.record_hashes || pkg.record_hashes[g][i] !== h) bad++;
            });
          });
        });
      });
      return chain.then(function () {
        return sha256Text(all.join('')).then(function (packageHash) {
          var ok = bad === 0 && packageHash === pkg.package_hash &&
            all.length === pkg.record_count;
          out.classList.toggle('is-match', ok);
          out.classList.toggle('is-mismatch', !ok);
          out.textContent = ok
            ? 'PASS: ' + all.length + ' records checked, no tampering detected.'
            : 'FAIL: package does not match its hashes. ' +
              bad + ' record(s) changed.';
        });
      });
    }).catch(function () {
      out.classList.add('is-mismatch');
      out.textContent = 'FAIL: not a readable CEAREV audit package.';
    });
  }
  var packageBtn = document.getElementById('package-verify-btn');
  if (packageBtn) {
    packageBtn.addEventListener('click', function () {
      var input = document.getElementById('package-file');
      var out = document.getElementById('package-result');
      if (!input.files[0]) { out.textContent = 'Choose a package file first.'; return; }
      verifyPackage(input.files[0], out);
    });
  }

  // Package hashes detect changes after export; not a signature.
  // CEAREV signed export does not exist yet, so Verify does not
  // fetch an export public key. Add that card back with the export.
})();
