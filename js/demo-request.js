// demo-request.js — Request a demo from the sign-in screen.
// Records the request in Supabase (request_demo). Rate limits and
// validation live in Supabase, not here.
(function () {
  'use strict';
  var btn = document.getElementById('demo-request-btn');
  var email = document.getElementById('demo-email');
  var status = document.getElementById('demo-request-status');
  if (!btn || !email || !status) return;
  btn.addEventListener('click', function () {
    if (!window.supabaseClient) { status.textContent = 'Demo requests are unavailable right now.'; return; }
    btn.disabled = true;
    status.textContent = '';
    window.supabaseClient.rpc('request_demo', { p_email: email.value.trim() })
      .then(function (res) {
        btn.disabled = false;
        if (res.error) { status.textContent = 'Request failed. Check the email and try again.'; return; }
        status.textContent = res.data || 'Demo requested. Watch your email for an invite.';
        email.value = '';
      });
  });
})();
