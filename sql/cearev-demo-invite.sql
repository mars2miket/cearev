-- CEAREV demo invite: demo flag, expiry, IP tracking, table-level isolation.
create table if not exists public.demo_accounts (
  user_id uuid primary key,
  email text not null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now()
);
alter table public.demo_accounts enable row level security;

alter table public.demo_requests add column if not exists ip_address text;
alter table public.evidence_items add column if not exists is_demo boolean not null default false;

create or replace function public.is_demo_user(p_user uuid)
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from public.demo_accounts
    where user_id = p_user and expires_at > now()
  );
$$;
revoke all on function public.is_demo_user(uuid) from public;
grant execute on function public.is_demo_user(uuid) to authenticated, service_role;

create or replace function public.get_my_demo_status()
returns table (is_demo boolean, expires_at timestamptz)
language sql security definer set search_path = public as $$
  select public.is_demo_user(auth.uid()),
         (select d.expires_at from public.demo_accounts d where d.user_id = auth.uid());
$$;
revoke all on function public.get_my_demo_status() from public;
grant execute on function public.get_my_demo_status() to authenticated;

-- Stamp demo evidence at insert time; the browser cannot set this flag.
create or replace function public.stamp_demo_evidence()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.is_demo := public.is_demo_user(new.owner_id);
  return new;
end;
$$;
drop trigger if exists stamp_demo_evidence on public.evidence_items;
create trigger stamp_demo_evidence
  before insert on public.evidence_items
  for each row execute function public.stamp_demo_evidence();

-- Restrictive policy: demo accounts reach only their own demo rows at
-- table level. RPC functions that run as security definer still need
-- their own demo guard; see delivery note.
drop policy if exists demo_isolation on public.evidence_items;
create policy demo_isolation on public.evidence_items
  as restrictive for all to authenticated
  using (
    not public.is_demo_user(auth.uid())
    or (is_demo and owner_id = auth.uid())
  )
  with check (
    not public.is_demo_user(auth.uid())
    or (is_demo and owner_id = auth.uid())
  );

-- Expired demo cleanup helper. Schedule later with pg_cron if wanted.
create or replace function public.cleanup_expired_demos()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from public.evidence_items
   where is_demo and owner_id in (
     select user_id from public.demo_accounts where expires_at <= now());
  delete from public.demo_accounts where expires_at <= now();
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.cleanup_expired_demos() from public;
grant execute on function public.cleanup_expired_demos() to service_role;
