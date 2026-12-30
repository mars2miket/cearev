-- CEAREV Audit records
-- Run ONLY in the CEAREV Supabase project: xedpnqdovxjrcaljprsc
-- Do NOT run in the Vault Recall project.
--
-- Admin and auditor accounts can read the append-only decision log.
-- Opening one record appends an audit_viewed entry. Searches are not
-- logged. Nobody can update or delete decision-log rows through these
-- functions.

create or replace function public.list_audit_decision_records(
  p_search text default null,
  p_record_type text default null,
  p_action text default null,
  p_outcome text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_limit integer default 100
)
returns table (
  id uuid,
  created_at timestamptz,
  actor_id uuid,
  actor_name text,
  actor_role text,
  action text,
  record_type text,
  evidence_id uuid,
  evidence_title text,
  requirement_ref text,
  evidence_status text,
  submitter_name text,
  comment text,
  reason_code text,
  content_hash text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null
     or not (public.is_admin(auth.uid()) or public.is_auditor(auth.uid())) then
    raise exception 'admin or auditor access required' using errcode = '42501';
  end if;

  return query
  select
    d.id,
    d.created_at,
    d.actor_id,
    coalesce(
      nullif(trim(concat_ws(' ', ap.first_name, ap.last_name)), ''),
      'Name not set'
    ) as actor_name,
    d.actor_role,
    d.action,
    d.record_type,
    d.evidence_id,
    e.title as evidence_title,
    e.requirement_ref,
    e.status as evidence_status,
    coalesce(
      nullif(trim(concat_ws(' ', sp.first_name, sp.last_name)), ''),
      'Name not set'
    ) as submitter_name,
    d.comment,
    d.reason_code,
    coalesce(d.content_hash, e.content_hash) as content_hash
  from public.decision_log d
  left join public.evidence_items e on e.id = d.evidence_id
  left join public.profiles ap on ap.user_id = d.actor_id
  left join public.profiles sp on sp.user_id = e.owner_id
  where (p_record_type is null or d.record_type = p_record_type)
    and (p_action is null or d.action = p_action)
    and (p_outcome is null or d.action = p_outcome)
    and (p_from is null or d.created_at >= p_from)
    and (p_to is null or d.created_at <= p_to)
    and (
      p_action is not null
      or d.action not in (
        'audit_viewed', 'audit_exported',
        'auditor_granted', 'auditor_revoked'
      )
    )
    and (
      nullif(trim(coalesce(p_search, '')), '') is null
      or e.title ilike '%' || trim(p_search) || '%'
      or e.requirement_ref ilike '%' || trim(p_search) || '%'
      or d.action ilike '%' || trim(p_search) || '%'
      or d.comment ilike '%' || trim(p_search) || '%'
      or concat_ws(' ', ap.first_name, ap.last_name)
           ilike '%' || trim(p_search) || '%'
      or concat_ws(' ', sp.first_name, sp.last_name)
           ilike '%' || trim(p_search) || '%'
    )
  order by d.created_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 100);
end;
$$;
revoke all on function public.list_audit_decision_records(
  text, text, text, text, timestamptz, timestamptz, integer
) from public, anon;
grant execute on function public.list_audit_decision_records(
  text, text, text, text, timestamptz, timestamptz, integer
) to authenticated;

create or replace function public.get_audit_decision_record(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_record public.decision_log%rowtype;
  v_result jsonb;
begin
  if auth.uid() is null
     or not (public.is_admin(auth.uid()) or public.is_auditor(auth.uid())) then
    raise exception 'admin or auditor access required' using errcode = '42501';
  end if;

  select * into v_record
  from public.decision_log
  where id = p_id;
  if not found then
    raise exception 'decision record not found' using errcode = 'P0002';
  end if;

  insert into public.decision_log
    (actor_id, actor_role, action, record_type, evidence_id, comment)
  values (
    auth.uid(),
    case when public.is_admin(auth.uid()) then 'admin' else 'auditor' end,
    'audit_viewed',
    v_record.record_type,
    v_record.evidence_id,
    'Viewed decision record ' || v_record.id::text
  );

  select jsonb_build_object(
    'record', jsonb_build_object(
      'id', d.id,
      'created_at', d.created_at,
      'actor_id', d.actor_id,
      'actor_name', coalesce(
        nullif(trim(concat_ws(' ', ap.first_name, ap.last_name)), ''),
        'Name not set'
      ),
      'actor_role', d.actor_role,
      'action', d.action,
      'record_type', d.record_type,
      'evidence_id', d.evidence_id,
      'evidence_title', e.title,
      'requirement_ref', e.requirement_ref,
      'description', e.description,
      'evidence_status', e.status,
      'expires_at', e.expires_at,
      'submitter_name', coalesce(
        nullif(trim(concat_ws(' ', sp.first_name, sp.last_name)), ''),
        'Name not set'
      ),
      'comment', d.comment,
      'reason_code', d.reason_code,
      'content_hash', coalesce(d.content_hash, e.content_hash)
    ),
    'related', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'created_at', r.created_at,
          'actor_name', coalesce(
            nullif(trim(concat_ws(' ', rp.first_name, rp.last_name)), ''),
            'Name not set'
          ),
          'actor_role', r.actor_role,
          'action', r.action,
          'comment', r.comment
        )
        order by r.created_at
      )
      from public.decision_log r
      left join public.profiles rp on rp.user_id = r.actor_id
      where (v_record.evidence_id is not null and r.evidence_id = v_record.evidence_id)
         or (v_record.evidence_id is null and r.id = v_record.id)
    ), '[]'::jsonb)
  )
  into v_result
  from public.decision_log d
  left join public.evidence_items e on e.id = d.evidence_id
  left join public.profiles ap on ap.user_id = d.actor_id
  left join public.profiles sp on sp.user_id = e.owner_id
  where d.id = p_id;

  return v_result;
end;
$$;
revoke all on function public.get_audit_decision_record(uuid)
  from public, anon;
grant execute on function public.get_audit_decision_record(uuid)
  to authenticated;

create or replace function public.list_exceptions_auditor()
returns table (
  id uuid,
  created_at timestamptz,
  title text,
  reason text,
  status text,
  expires_at timestamptz,
  evidence_id uuid,
  evidence_title text,
  owner_name text,
  approved_by_name text,
  approved_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null
     or not (public.is_admin(auth.uid()) or public.is_auditor(auth.uid())) then
    raise exception 'admin or auditor access required' using errcode = '42501';
  end if;

  return query
  select
    x.id,
    x.created_at,
    x.title,
    x.reason,
    x.status,
    x.expires_at,
    x.evidence_id,
    e.title as evidence_title,
    coalesce(
      nullif(trim(concat_ws(' ', op.first_name, op.last_name)), ''),
      'Name not set'
    ) as owner_name,
    case
      when x.approved_by is null then null
      else coalesce(
        nullif(trim(concat_ws(' ', bp.first_name, bp.last_name)), ''),
        'Name not set'
      )
    end as approved_by_name,
    x.approved_at
  from public.exception_register x
  left join public.evidence_items e on e.id = x.evidence_id
  left join public.profiles op on op.user_id = x.owner_id
  left join public.profiles bp on bp.user_id = x.approved_by
  order by x.created_at desc
  limit 100;
end;
$$;
revoke all on function public.list_exceptions_auditor()
  from public, anon;
grant execute on function public.list_exceptions_auditor()
  to authenticated;

select proname
from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in (
    'list_audit_decision_records',
    'get_audit_decision_record',
    'list_exceptions_auditor'
  )
order by proname;
