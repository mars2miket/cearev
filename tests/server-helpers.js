// server-helpers.js — real CEAREV Supabase API calls for
// server-api.spec.js. No mocks. Credentials come from environment
// variables only; never hardcode them and never paste them in chat.
//
// Required env (set locally in PowerShell, or as CI secrets):
//   CR_RUN_SERVER_TESTS=1            opt-in switch; without it all skip
//   CR_SUPABASE_ANON_KEY             publishable key (apikey header)
//   CR_TEST_A_EMAIL / CR_TEST_A_PASSWORD     ordinary test account A
//   CR_TEST_B_EMAIL / CR_TEST_B_PASSWORD     ordinary test account B
//   CR_AUDITOR_EMAIL / CR_AUDITOR_PASSWORD   auditor account
//                                    (aliasfaker007, already granted)
// Optional env:
//   CR_SUPABASE_URL                  defaults to the CEAREV project

const SUPABASE_URL = (process.env.CR_SUPABASE_URL ||
  'https://xedpnqdovxjrcaljprsc.supabase.co').replace(/\/$/, '');
const ANON_KEY = process.env.CR_SUPABASE_ANON_KEY || '';

const REQUIRED = [
  'CR_SUPABASE_ANON_KEY',
  'CR_TEST_A_EMAIL', 'CR_TEST_A_PASSWORD',
  'CR_TEST_B_EMAIL', 'CR_TEST_B_PASSWORD',
  'CR_AUDITOR_EMAIL', 'CR_AUDITOR_PASSWORD',
];

function enabled() {
  return process.env.CR_RUN_SERVER_TESTS === '1' &&
    REQUIRED.every((name) => !!process.env[name]);
}

async function signIn(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`sign-in failed for test account (${res.status})`);
  }
  return { token: data.access_token, userId: data.user && data.user.id };
}

// PostgREST table call as the given user (RLS applies). token=null
// sends only the publishable key, i.e. an anonymous caller.
async function rest(token, path, options = {}) {
  const headers = { apikey: ANON_KEY, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.prefer) headers.Prefer = options.prefer;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
  return { status: res.status, data };
}

module.exports = { enabled, signIn, rest };
