-- CEAREV reviewer grant for audit evidence review
-- Run ONLY in the new CEAREV Supabase project: xedpnqdovxjrcaljprsc
-- Do NOT run in the Vault Recall project.
--
-- Before running, replace the placeholder email on the marked line
-- below with the email of the user who should be an assigned
-- reviewer. Safe to rerun: table, functions, and grant are
-- idempotent. If the placeholder is left in place, everything is
-- created but nobody is granted reviewer access.
--
-- Exposure choice, least first: a signed-in user sees their own
-- evidence items; an assigned reviewer also sees other users'
-- items awaiting review; the auditor sees all, read-only.
-- Only assigned reviewers can decide, enforced in
-- decide_evidence(), and a submitter cannot self-review even if
-- they are also an assigned reviewer.

create table if not exists public.reviewer_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.reviewer_access enable row level security;
revoke all on public.reviewer_access from public, anon, authenticated;

create or replace function public.is_reviewer(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.reviewer_access where user_id = p_user_id
  );
$$;
revoke all on function public.is_reviewer(uuid) from public, anon;
grant execute on function public.is_reviewer(uuid) to authenticated;

create or replace function public.list_evidence()
returns setof public.evidence_items
language sql
stable
security definer
set search_path = public
as $$
  select * from public.evidence_items
  where auth.uid() is not null
    and (
      owner_id = auth.uid()
      or public.is_auditor(auth.uid())
      or (
        public.is_reviewer(auth.uid())
        and status in ('submitted', 'in_review')
      )
    )
  order by created_at desc;
$$;
revoke all on function public.list_evidence() from public, anon;
grant execute on function public.list_evidence() to authenticated;

create or replace function public.decide_evidence(
  p_evidence_id uuid,
  p_action text,
  p_comment text
)
returns public.evidence_items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.evidence_items;
  v_status text;
begin
  if auth.uid() is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if public.is_auditor(auth.uid()) then
    raise exception 'auditors are read-only' using errcode = '42501';
  end if;
  if p_action not in ('approved', 'rejected', 'changes_requested') then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  if p_action in ('rejected', 'changes_requested')
     and coalesce(trim(p_comment), '') = '' then
    raise exception 'reason required' using errcode = '22023';
  end if;
  select * into v_item from public.evidence_items
  where id = p_evidence_id for update;
  if not found then
    raise exception 'evidence not found' using errcode = 'P0002';
  end if;
  if v_item.owner_id = auth.uid() then
    raise exception 'submitter cannot review own evidence' using errcode = '42501';
  end if;
  if not public.is_reviewer(auth.uid()) then
    raise exception 'assigned reviewer access required' using errcode = '42501';
  end if;
  if v_item.status not in ('submitted', 'in_review') then
    raise exception 'evidence is not awaiting review' using errcode = '22023';
  end if;
  v_status := p_action;
  update public.evidence_items
  set status = v_status, updated_at = now()
  where id = p_evidence_id
  returning * into v_item;
  insert into public.decision_log
    (actor_id, actor_role, action, record_type, evidence_id, comment)
  values (auth.uid(), 'reviewer', p_action, 'production', p_evidence_id,
          nullif(trim(coalesce(p_comment, '')), ''));
  return v_item;
end;
$$;
revoke all on function public.decide_evidence(uuid, text, text) from public, anon;
grant execute on function public.decide_evidence(uuid, text, text) to authenticated;

-- Grant assigned reviewer access. REPLACE the placeholder email
-- on the next marked line with the reviewer's email, then run.
insert into public.reviewer_access (user_id, granted_by)
select
  reviewer.id,
  (
    select admin_user.id
    from auth.users as admin_user
    where lower(admin_user.email) in (
      'earth2mike2010@gmail.com',
      'mike.pv.tran@gmail.com'
    )
    order by admin_user.created_at
    limit 1
  )
from auth.users as reviewer
where lower(reviewer.email) = 'REPLACE_WITH_REVIEWER_EMAIL@example.com'  -- <-- replace this email
on conflict (user_id) do nothing;

-- Verify: should return the reviewer email and the function names.
select
  reviewer.email as reviewer_email,
  grant_row.created_at as granted_at
from public.reviewer_access as grant_row
join auth.users as reviewer on reviewer.id = grant_row.user_id
order by grant_row.created_at;

select proname from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('is_reviewer', 'list_evidence', 'decide_evidence')
order by proname;
