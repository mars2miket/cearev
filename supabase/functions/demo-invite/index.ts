// demo-invite Edge Function.
// Checks: valid email, 20 requests per IP per hour, 3 per email per day,
// existing accounts are never invited or changed. Then records the
// request, sends the Supabase invite email, and flags the new account
// as demo with a 7-day expiry.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const MESSAGE = 'Demo requested. Watch your email for an invite.';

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
  const { count: ipCount } = await admin.from('demo_requests')
    .select('id', { count: 'exact', head: true })
    .eq('ip_address', ip).gte('created_at', hourAgo);
  if ((ipCount || 0) >= 20) return reply({ message: 'Too many requests. Try again later.' }, 429);
  const { count: emailCount } = await admin.from('demo_requests')
    .select('id', { count: 'exact', head: true })
    .eq('email', email).gte('created_at', dayAgo);
  if ((emailCount || 0) >= 3) return reply({ message: MESSAGE });

  await admin.from('demo_requests').insert({ email, ip_address: ip });

  // Existing account: never invite, never change its role. Same reply
  // either way so the form does not reveal who has an account.
  const { data: users } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (users?.users.some((u) => (u.email || '').toLowerCase() === email)) {
    return reply({ message: MESSAGE });
  }

  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: 'https://mars2miket.github.io/cearev/',
  });
  if (error || !data?.user) return reply({ message: MESSAGE });

  await admin.from('demo_accounts').insert({ user_id: data.user.id, email });
  await admin.from('demo_requests').update({ status: 'invited' })
    .eq('email', email).eq('status', 'requested');
  return reply({ message: MESSAGE });
});
