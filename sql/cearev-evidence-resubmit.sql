-- CEAREV evidence resubmission with editable fields
-- Run ONLY in the new CEAREV Supabase project: xedpnqdovxjrcaljprsc
-- Do NOT run in the Vault Recall project.
--
-- Resubmission updates the same evidence record and appends to
-- decision_log. Only the submitter can resubmit, and only after
-- changes were requested or the item was rejected.

drop function if exists public.resubmit_evidence(uuid);

create or replace function public.resubmit_evidence(
  p_evidence_id uuid,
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
  if coalesce(trim(p_title), '') = '' then
    raise exception 'title required' using errcode = '22023';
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
  set title = trim(p_title),
      description = nullif(trim(coalesce(p_description, '')), ''),
      requirement_ref = nullif(trim(coalesce(p_requirement_ref, '')), ''),
      expires_at = p_expires_at,
      status = 'submitted',
      updated_at = now()
  where id = p_evidence_id
  returning * into v_item;
  insert into public.decision_log
    (actor_id, actor_role, action, record_type, evidence_id)
  values (auth.uid(), 'submitter', 'submitted', 'production', p_evidence_id);
  return v_item;
end;
$$;
revoke all on function public.resubmit_evidence(uuid, text, text, text, timestamptz)
  from public, anon;
grant execute on function public.resubmit_evidence(uuid, text, text, text, timestamptz)
  to authenticated;

select proname, pg_get_function_identity_arguments(oid) as arguments
from pg_proc
where pronamespace = 'public'::regnamespace
  and proname = 'resubmit_evidence';
