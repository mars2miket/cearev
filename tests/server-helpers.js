// server-helpers.js — real CEAREV Supabase API calls for
// server-api.spec.js. No mocks. Passwords come from environment
// variables only; never hardcode them and never paste them in chat.
//
// Test accounts (created in Supabase Authentication, Add user,
// auto-confirm on, no role grants for Jane and Mark):
//   Jane Smith  jane.smith@cearev.com   ordinary user A
//   Mark Lee    mark.lee@cearev.com     ordinary user B
//   Auditor     aliasfaker007@gmail.com read-only auditor
//
// Required env (set locally in PowerShell, or as CI secrets):
//   CR_RUN_SERVER_TESTS=1            opt-in switch; without it all skip
//   CR_SUPABASE_ANON_KEY             publishable key (apikey header)
//   CR_JANE_PASSWORD                 Jane Smith password
//   CR_MARK_PASSWORD                 Mark Lee password
//   CR_AUDITOR_PASSWORD              auditor password
// Optional env:
//   CR_SUPABASE_URL                  defaults to the CEAREV project
//   CR_JANE_EMAIL / CR_MARK_EMAIL / CR_AUDITOR_EMAIL  override defaults

const SUPABASE_URL = (process.env.CR_SUPABASE_URL ||
  'https://xedpnqdovxjrcaljprsc.supabase.co').replace(/\/$/, '');
const ANON_KEY = process.env.CR_SUPABASE_ANON_KEY || '';

const ACCOUNTS = {
  jane: {
    email: process.env.CR_JANE_EMAIL || 'jane.smith@cearev.com',
    password: process.env.CR_JANE_PASSWORD || '',
  },
  mark: {
    email: process.env.CR_MARK_EMAIL || 'mark.lee@cearev.com',
    password: process.env.CR_MARK_PASSWORD || '',
  },
  auditor: {
    email: process.env.CR_AUDITOR_EMAIL || 'aliasfaker007@gmail.com',
    password: process.env.CR_AUDITOR_PASSWORD || '',
  },
};

function enabled() {
  return process.env.CR_RUN_SERVER_TESTS === '1' && !!ANON_KEY &&
    Object.values(ACCOUNTS).every((a) => !!a.password);
}

async function signIn(account) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: account.email, password: account.password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`sign-in failed for ${account.email} (${res.status})`);
  }
  return { token: data.access_token, userId: data.user && data.user.id };
}

// PostgREST call as the given user (RLS applies). token=null sends
// only the publishable key, i.e. an anonymous caller.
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

module.exports = { enabled, signIn, rest, ACCOUNTS };
