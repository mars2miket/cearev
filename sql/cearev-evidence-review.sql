-- CEAREV evidence review
-- Run ONLY in the new CEAREV Supabase project: xedpnqdovxjrcaljprsc
-- Adds reviewer access to evidence_items through functions only.
-- No broad select policy: signed-in reviewers list through
-- list_evidence(), decisions go through decide_evidence(), and
-- every submit, resubmit, and decision appends to decision_log
-- in the same transaction. Auditors are read-only.

create or replace function public.list_evidence()
returns setof public.evidence_items
language sql
stable
security definer
set search_path = public
as $$
  select * from public.evidence_items
  where auth.uid() is not null
  order by created_at desc;
$$;
revoke all on function public.list_evidence() from public, anon;
grant execute on function public.list_evidence() to authenticated;

create or replace function public.submit_evidence(
  p_title text,
  p_description text,
  p_requirement_ref text,
  p_expires_at timestamptz
)
returns public.evidence_items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.evidence_items;
begin
  if auth.uid() is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if public.is_auditor(auth.uid()) then
    raise exception 'auditors are read-only' using errcode = '42501';
  end if;
  if coalesce(trim(p_title), '') = '' then
    raise exception 'title required' using errcode = '22023';
  end if;
  insert into public.evidence_items
    (owner_id, title, description, requirement_ref, status, record_type, expires_at)
  values
    (auth.uid(), trim(p_title), nullif(trim(coalesce(p_description, '')), ''),
     nullif(trim(coalesce(p_requirement_ref, '')), ''), 'submitted', 'production', p_expires_at)
  returning * into v_item;
  insert into public.decision_log
    (actor_id, actor_role, action, record_type, evidence_id)
  values (auth.uid(), 'submitter', 'submitted', 'production', v_item.id);
  return v_item;
end;
$$;
revoke all on function public.submit_evidence(text, text, text, timestamptz) from public, anon;
grant execute on function public.submit_evidence(text, text, text, timestamptz) to authenticated;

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

create or replace function public.resubmit_evidence(p_evidence_id uuid)
returns public.evidence_items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.evidence_items;
begin
  if auth.uid() is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  select * into v_item from public.evidence_items
  where id = p_evidence_id for update;
  if not found then
    raise exception 'evidence not found' using errcode = 'P0002';
  end if;
  if v_item.owner_id <> auth.uid() then
    raise exception 'only the submitter can resubmit' using errcode = '42501';
  end if;
  if v_item.status not in ('changes_requested', 'rejected') then
    raise exception 'evidence cannot be resubmitted now' using errcode = '22023';
  end if;
  update public.evidence_items
  set status = 'submitted', updated_at = now()
  where id = p_evidence_id
  returning * into v_item;
  insert into public.decision_log
    (actor_id, actor_role, action, record_type, evidence_id)
  values (auth.uid(), 'submitter', 'submitted', 'production', p_evidence_id);
  return v_item;
end;
$$;
revoke all on function public.resubmit_evidence(uuid) from public, anon;
grant execute on function public.resubmit_evidence(uuid) to authenticated;

-- Decision history for one evidence item: submitter, reviewer who
-- acted, and auditors can read it through the existing policies;
-- add the submitter of the evidence item.
drop policy if exists "decision_select_evidence_owner" on public.decision_log;
create policy "decision_select_evidence_owner" on public.decision_log
  for select to authenticated
  using (exists (
    select 1 from public.evidence_items e
    where e.id = decision_log.evidence_id and e.owner_id = auth.uid()
  ));

select proname from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('list_evidence', 'submit_evidence', 'decide_evidence', 'resubmit_evidence')
order by proname;
