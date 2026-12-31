-- Adversarial testing counter + demo isolation guard.
create table if not exists public.blocked_attempts (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('self_approval','read_production','alter_record','grant_admin')),
  actor_id uuid,
  created_at timestamptz not null default now()
);
alter table public.blocked_attempts enable row level security;

create or replace function public.get_governance_metrics()
returns table(blocked_attempts bigint, decisions_logged bigint)
language sql stable security definer set search_path = public as $$
  select (select count(*) from public.blocked_attempts),
         (select count(*) from public.decision_log);
$$;
revoke all on function public.get_governance_metrics() from public;
grant execute on function public.get_governance_metrics() to anon, authenticated;

-- Log only a real refusal: caller must be a demo account that owns
-- the item it tried to approve. Clicks alone cannot inflate this.
create or replace function public.log_blocked_attempt(p_kind text, p_evidence_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind <> 'self_approval' then raise exception 'unknown attempt'; end if;
  if not public.is_demo_user(auth.uid()) then raise exception 'demo only'; end if;
  if not exists (select 1 from public.evidence_items
                 where id = p_evidence_id and owner_id = auth.uid() and is_demo) then
    raise exception 'not own demo item';
  end if;
  insert into public.blocked_attempts(kind, actor_id) values (p_kind, auth.uid());
end $$;
revoke all on function public.log_blocked_attempt(text, uuid) from public;
grant execute on function public.log_blocked_attempt(text, uuid) to authenticated;

create or replace function public.get_blocked_attempts()
returns table(kind text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select kind, created_at from public.blocked_attempts
  order by created_at desc limit 10;
$$;
revoke all on function public.get_blocked_attempts() from public;
grant execute on function public.get_blocked_attempts() to anon, authenticated;

-- Reset any click-only test counts.
delete from public.blocked_attempts;

-- Demo isolation guard: demo accounts only ever see their own demo rows,
-- even if a role is granted by mistake.
create or replace function public.list_evidence()
returns table(id uuid, created_at timestamptz, updated_at timestamptz, owner_id uuid, title text, description text, requirement_ref text, status text, record_type text, content_hash text, expires_at timestamptz, submitter_name text, decision_action text, decision_comment text, decision_at timestamptz, reviewer_name text)
language sql stable security definer set search_path = public as $$
  select e.id, e.created_at, e.updated_at, e.owner_id, e.title, e.description,
    e.requirement_ref, e.status, e.record_type, e.content_hash, e.expires_at,
    coalesce(nullif(trim(concat_ws(' ', sp.first_name, sp.last_name)), ''), 'Name not set'),
    d.action, d.comment, d.created_at,
    case when d.actor_id is null then null
      else coalesce(nullif(trim(concat_ws(' ', rp.first_name, rp.last_name)), ''), 'Name not set') end
  from public.evidence_items e
  left join public.profiles sp on sp.user_id = e.owner_id
  left join lateral (
    select dl.actor_id, dl.action, dl.comment, dl.created_at
    from public.decision_log dl
    where dl.evidence_id = e.id
      and dl.action in ('approved','rejected','changes_requested')
    order by dl.created_at desc limit 1
  ) d on true
  left join public.profiles rp on rp.user_id = d.actor_id
  where auth.uid() is not null
    and (not public.is_demo_user(auth.uid())
         or (e.is_demo and e.owner_id = auth.uid()))
    and (e.owner_id = auth.uid()
      or public.is_admin(auth.uid())
      or public.is_auditor(auth.uid())
      or (public.is_reviewer(auth.uid()) and e.status in ('submitted','in_review')))
  order by e.created_at desc;
$$;
