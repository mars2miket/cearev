-- CEAREV identity and admin access for audit evidence
-- Run ONLY in the new CEAREV Supabase project: xedpnqdovxjrcaljprsc
-- Do NOT run in the Vault Recall project.
--
-- Admin can see all evidence and decision history. Admin does not
-- bypass separation of duties: only an assigned reviewer can decide,
-- and nobody can review their own evidence. The admin grant itself
-- is intentionally not hardcoded here.

create table if not exists public.admin_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.admin_access enable row level security;
revoke all on public.admin_access from public, anon, authenticated;

create or replace function public.is_admin(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_access where user_id = p_user_id
  );
$$;
revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated;

drop policy if exists "evidence_select_admin" on public.evidence_items;
create policy "evidence_select_admin" on public.evidence_items
  for select to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "decision_select_admin" on public.decision_log;
create policy "decision_select_admin" on public.decision_log
  for select to authenticated
  using (public.is_admin(auth.uid()));

drop function if exists public.list_evidence();
create function public.list_evidence()
returns table (
  id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  owner_id uuid,
  title text,
  description text,
  requirement_ref text,
  status text,
  record_type text,
  content_hash text,
  expires_at timestamptz,
  submitter_name text,
  decision_action text,
  decision_comment text,
  decision_at timestamptz,
  reviewer_name text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    e.id,
    e.created_at,
    e.updated_at,
    e.owner_id,
    e.title,
    e.description,
    e.requirement_ref,
    e.status,
    e.record_type,
    e.content_hash,
    e.expires_at,
    coalesce(
      nullif(trim(concat_ws(' ', sp.first_name, sp.last_name)), ''),
      'Name not set'
    ) as submitter_name,
    d.action as decision_action,
    d.comment as decision_comment,
    d.created_at as decision_at,
    case
      when d.actor_id is null then null
      else coalesce(
        nullif(trim(concat_ws(' ', rp.first_name, rp.last_name)), ''),
        'Name not set'
      )
    end as reviewer_name
  from public.evidence_items e
  left join public.profiles sp on sp.user_id = e.owner_id
  left join lateral (
    select dl.actor_id, dl.action, dl.comment, dl.created_at
    from public.decision_log dl
    where dl.evidence_id = e.id
      and dl.action in ('approved', 'rejected', 'changes_requested')
    order by dl.created_at desc
    limit 1
  ) d on true
  left join public.profiles rp on rp.user_id = d.actor_id
  where auth.uid() is not null
    and (
      e.owner_id = auth.uid()
      or public.is_admin(auth.uid())
      or public.is_auditor(auth.uid())
      or (
        public.is_reviewer(auth.uid())
        and e.status in ('submitted', 'in_review')
      )
    )
  order by e.created_at desc;
$$;
revoke all on function public.list_evidence() from public, anon;
grant execute on function public.list_evidence() to authenticated;

select proname from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('is_admin', 'list_evidence')
order by proname;
