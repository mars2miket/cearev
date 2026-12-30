-- CEAREV starter schema
-- Run ONLY in the new CEAREV Supabase project: xedpnqdovxjrcaljprsc
-- Do NOT run in the Vault Recall project.
-- Creates CEAREV tables only. No decks, notes, or quiz tables.
-- Admin and auditor Auth users are created separately in the dashboard.

create extension if not exists pgcrypto;

-- Auditor grants
create table if not exists public.audit_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.audit_access enable row level security;
revoke all on public.audit_access from public, anon, authenticated;

create or replace function public.is_auditor(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.audit_access where user_id = p_user_id
  );
$$;
revoke all on function public.is_auditor(uuid) from public, anon;
grant execute on function public.is_auditor(uuid) to authenticated;

-- Consent, own row only
create table if not exists public.user_consents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  privacy_accepted_at timestamptz not null default now(),
  policy_version text not null check (policy_version <> '')
);
alter table public.user_consents enable row level security;
revoke all on public.user_consents from public, anon;
grant select, insert, update on public.user_consents to authenticated;

drop policy if exists "user_consents_select_own" on public.user_consents;
create policy "user_consents_select_own" on public.user_consents
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "user_consents_insert_own" on public.user_consents;
create policy "user_consents_insert_own" on public.user_consents
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "user_consents_update_own" on public.user_consents;
create policy "user_consents_update_own" on public.user_consents
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Evidence items: documents or evidence submitted for review
create table if not exists public.evidence_items (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  title text not null check (title <> ''),
  description text,
  requirement_ref text,
  status text not null default 'submitted'
    check (status in ('submitted', 'in_review', 'approved', 'rejected', 'changes_requested')),
  record_type text not null default 'test'
    check (record_type in ('test', 'production')),
  content_hash text,
  expires_at timestamptz
);
alter table public.evidence_items enable row level security;
revoke all on public.evidence_items from public, anon;
grant select, insert, update on public.evidence_items to authenticated;

drop policy if exists "evidence_select_own_or_auditor" on public.evidence_items;
create policy "evidence_select_own_or_auditor" on public.evidence_items
  for select to authenticated
  using (auth.uid() = owner_id or public.is_auditor(auth.uid()));

drop policy if exists "evidence_insert_own" on public.evidence_items;
create policy "evidence_insert_own" on public.evidence_items
  for insert to authenticated with check (auth.uid() = owner_id);

drop policy if exists "evidence_update_own" on public.evidence_items;
create policy "evidence_update_own" on public.evidence_items
  for update to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- Append-only decision log
create table if not exists public.decision_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_id uuid references auth.users(id) on delete restrict,
  actor_role text not null default 'reviewer'
    check (actor_role in ('admin', 'reviewer', 'submitter', 'system', 'auditor')),
  action text not null check (action in (
    'submitted', 'assigned', 'unassigned', 'approved', 'rejected',
    'changes_requested', 'human_override', 'exception_created',
    'exception_approved', 'audit_exported', 'audit_viewed',
    'auditor_granted', 'auditor_revoked'
  )),
  record_type text not null default 'test'
    check (record_type in ('test', 'production')),
  evidence_id uuid references public.evidence_items(id) on delete restrict,
  content_hash text,
  comment text,
  reason_code text
);
alter table public.decision_log enable row level security;
revoke all on public.decision_log from public, anon;
grant select, insert on public.decision_log to authenticated;

drop policy if exists "decision_select_actor_or_auditor" on public.decision_log;
create policy "decision_select_actor_or_auditor" on public.decision_log
  for select to authenticated
  using (auth.uid() = actor_id or public.is_auditor(auth.uid()));

drop policy if exists "decision_insert_own" on public.decision_log;
create policy "decision_insert_own" on public.decision_log
  for insert to authenticated with check (auth.uid() = actor_id);

-- Exception register
create table if not exists public.exception_register (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  evidence_id uuid references public.evidence_items(id) on delete restrict,
  title text not null check (title <> ''),
  reason text not null check (reason <> ''),
  status text not null default 'open'
    check (status in ('open', 'approved', 'rejected', 'expired', 'closed')),
  expires_at timestamptz,
  approved_by uuid references auth.users(id) on delete restrict,
  approved_at timestamptz
);
alter table public.exception_register enable row level security;
revoke all on public.exception_register from public, anon;
grant select, insert, update on public.exception_register to authenticated;

drop policy if exists "exception_select_own_or_auditor" on public.exception_register;
create policy "exception_select_own_or_auditor" on public.exception_register
  for select to authenticated
  using (auth.uid() = owner_id or public.is_auditor(auth.uid()));

drop policy if exists "exception_insert_own" on public.exception_register;
create policy "exception_insert_own" on public.exception_register
  for insert to authenticated with check (auth.uid() = owner_id);

drop policy if exists "exception_update_own" on public.exception_register;
create policy "exception_update_own" on public.exception_register
  for update to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- Check what was created
select table_name
from information_schema.tables
where table_schema = 'public'
order by table_name;
