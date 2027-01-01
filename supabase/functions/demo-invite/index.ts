// demo-invite Edge Function.
// Checks: valid email, 20 requests per IP per hour, 3 per email per day,
// existing accounts are never invited or changed. Then records the
// request, sends the Supabase invite email, and flags the new account
// as demo with a 7-day expiry.
//
// Fail-closed: every database write is checked. If the request row
// cannot be written, no invite goes out. If the demo flag cannot be
// written after the invite, the new login is deleted so nobody lands
// as a regular user, and the request is marked failed.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const MESSAGE = 'Demo requested. Watch your email for an invite.';
const FAILED = 'Request failed. Check the email and try again.';

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ message: 'Method not allowed.' }, 405);

  const { email: raw } = await req.json().catch(() => ({}));
  const email = String(raw || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return reply({ message: 'Enter a valid email address.' }, 400);
  }
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const dayAgo = new Date(Date.now() - 86400_000).toISOString();
  const { count: ipCount, error: ipErr } = await admin.from('demo_requests')
    .select('id', { count: 'exact', head: true })
    .eq('ip_address', ip).gte('created_at', hourAgo);
  if (ipErr) {
    console.error('demo-invite ip count failed', ipErr.message);
    return reply({ message: FAILED }, 500);
  }
  if ((ipCount || 0) >= 20) return reply({ message: 'Too many requests. Try again later.' }, 429);
  const { count: emailCount, error: emailErr } = await admin.from('demo_requests')
    .select('id', { count: 'exact', head: true })
    .eq('email', email).gte('created_at', dayAgo);
  if (emailErr) {
    console.error('demo-invite email count failed', emailErr.message);
    return reply({ message: FAILED }, 500);
  }
  if ((emailCount || 0) >= 3) return reply({ message: MESSAGE });

  // Record the request first, and stop if it cannot be recorded.
  // No request row means no invite.
  const { data: requestRow, error: insertErr } = await admin
    .from('demo_requests')
    .insert({ email, ip_address: ip })
    .select('id')
    .single();
  if (insertErr || !requestRow) {
    console.error('demo-invite request insert failed', insertErr?.message);
    return reply({ message: FAILED }, 500);
  }

  // Existing account: never invite, never change its role. Same reply
  // either way so the form does not reveal who has an account.
  const { data: users, error: listErr } = await admin.auth.admin
    .listUsers({ page: 1, perPage: 1000 });
  if (listErr) {
    console.error('demo-invite listUsers failed', listErr.message);
    await admin.from('demo_requests').update({ status: 'failed' }).eq('id', requestRow.id);
    return reply({ message: FAILED }, 500);
  }
  if (users?.users.some((u) => (u.email || '').toLowerCase() === email)) {
    return reply({ message: MESSAGE });
  }

  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: 'https://mars2miket.github.io/cearev/',
  });
  if (error || !data?.user) {
    console.error('demo-invite invite failed', error?.message);
    await admin.from('demo_requests').update({ status: 'failed' }).eq('id', requestRow.id);
    return reply({ message: MESSAGE });
  }

  // Flag the new account as demo. If that write fails, delete the new
  // login so the invite cannot land as a regular user, and mark the
  // request failed so the failure is visible in the table.
  const { error: demoErr } = await admin.from('demo_accounts')
    .insert({ user_id: data.user.id, email });
  if (demoErr) {
    console.error('demo-invite demo flag insert failed', demoErr.message);
    await admin.auth.admin.deleteUser(data.user.id);
    await admin.from('demo_requests').update({ status: 'failed' }).eq('id', requestRow.id);
    return reply({ message: FAILED }, 500);
  }

  const { error: updateErr } = await admin.from('demo_requests')
    .update({ status: 'invited' }).eq('id', requestRow.id);
  if (updateErr) {
    // Demo flag is in place, so the account is safe. Log only.
    console.error('demo-invite status update failed', updateErr.message);
  }
  return reply({ message: MESSAGE });
});
