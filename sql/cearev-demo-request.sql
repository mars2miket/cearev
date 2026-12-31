-- Demo requests: recorded, rate-limited, admin reads the queue and
-- sends the Supabase Auth invite. Demo records stay isolated later
-- via is_demo; this table only holds requests.
create table if not exists public.demo_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  status text not null default 'requested',
  created_at timestamptz not null default now()
);
alter table public.demo_requests enable row level security;

create or replace function public.request_demo(p_email text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text := lower(btrim(coalesce(p_email, '')));
  recent int;
begin
  if clean !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Enter a valid email address.';
  end if;
  select count(*) into recent from public.demo_requests
   where email = clean and created_at > now() - interval '24 hours';
  if recent >= 3 then
    return 'Demo already requested. Watch your email for an invite.';
  end if;
  insert into public.demo_requests (email) values (clean);
  return 'Demo requested. Watch your email for an invite.';
end;
$$;

revoke all on function public.request_demo(text) from public;
grant execute on function public.request_demo(text) to anon, authenticated;
