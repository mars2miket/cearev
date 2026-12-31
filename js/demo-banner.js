// demo-banner.js — Show demo status and expiry for demo accounts.
(function () {
  'use strict';
  function show() {
    var banner = document.getElementById('demo-banner');
    if (!banner || !window.supabaseClient) return;
    window.supabaseClient.rpc('get_my_demo_status').then(function (res) {
      var row = res.data && res.data[0];
      if (res.error || !row || !row.is_demo) { banner.hidden = true; return; }
      var when = row.expires_at ? new Date(row.expires_at).toLocaleDateString() : '';
      banner.textContent = 'Demo account' + (when ? ' · expires ' + when : '') +
        ' · Demo records stay separate from production.';
      banner.hidden = false;
    });
  }
  document.addEventListener('DOMContentLoaded', function () { setTimeout(show, 800); });
  window.addEventListener('hashchange', show);
})();
