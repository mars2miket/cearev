-- Stop logging every audit search/filter click (2026-12-28).
-- Run once in Supabase SQL Editor. Replaces only
-- list_audit_decision_records; audit_viewed and audit_exported
-- logging in their own RPCs is unchanged.
--
-- Before: every list call inserted an 'audit_search' decision_log
-- row, and the page hid audit activity after the 100-row limit, so
-- search rows crowded real decisions out of the default list
-- (All actions / All dates showed 0 records).
--
-- Now: searches are not logged. When no Action filter is chosen,
-- audit activity (old audit_search rows, audit_viewed,
-- audit_exported, auditor_granted, auditor_revoked) is excluded
-- server-side before the limit. Choosing one of those actions in
-- the Action filter still shows the historical records.

begin;

create or replace function public.list_audit_decision_records(
  p_search text default null,
  p_record_type text default null,
  p_action text default null,
  p_outcome text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_limit integer default 100
)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_user_id uuid; v_role text; v_result jsonb;
  v_search text := nullif(trim(coalesce(p_search, '')), '');
begin
  -- Access check only; listing/searching is no longer logged.
  select user_id, actor_role into v_user_id, v_role
  from public.require_auditor_or_admin();
  if p_record_type is not null and p_record_type not in ('test', 'production') then
    raise exception 'record_type must be test or production' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(public.audit_record_json(d::public.decision_log)
             order by d.created_at desc, d.id desc), '[]'::jsonb)
  into v_result
  from (
    select * from public.decision_log d
    where (p_record_type is null or d.record_type = p_record_type)
      and (p_action is null or d.action = p_action)
      -- Default list is decision evidence: keep audit activity out
      -- before the limit so it cannot crowd decisions out. An
      -- explicit Action filter still returns those records.
      and (p_action is not null or d.action not in (
        'audit_search', 'audit_viewed', 'audit_exported',
        'auditor_granted', 'auditor_revoked'))
      and (p_outcome is null or d.action = p_outcome or d.new_status = p_outcome)
      and (p_from is null or d.created_at >= p_from)
      and (p_to is null or d.created_at <= p_to)
      and (v_search is null or
           d.deck_name ilike '%' || v_search || '%' or
           d.action ilike '%' || v_search || '%' or
           d.comment ilike '%' || v_search || '%' or
           d.question_front ilike '%' || v_search || '%' or
           exists (
             select 1 from public.profiles p
             where p.user_id = d.actor_id
               and (coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, ''))
                   ilike '%' || v_search || '%'
           ))
    order by d.created_at desc, d.id desc
    limit greatest(1, least(coalesce(p_limit, 100), 500))
  ) d;
  return v_result;
end;
$$;
revoke all on function public.list_audit_decision_records(text, text, text, text, timestamptz, timestamptz, integer)
  from public, anon;
grant execute on function public.list_audit_decision_records(text, text, text, text, timestamptz, timestamptz, integer)
  to authenticated;

commit;
