create table if not exists public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  requirement text,
  policy_ref text,
  frequency text,
  owner text,
  reviewer text,
  due_date date,
  valid_through date,
  status text not null default 'draft' check (status in ('draft','published','retired')),
  version int not null default 0,
  created_by uuid,
  published_by uuid,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.checklist_items enable row level security;

create or replace function public.save_checklist_draft(
  p_title text, p_requirement text, p_policy_ref text, p_frequency text,
  p_owner text, p_reviewer text, p_due_date date, p_valid_through date)
returns table(id uuid, version int, status text)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  return query insert into public.checklist_items
    (title, requirement, policy_ref, frequency, owner, reviewer, due_date, valid_through, created_by)
    values (p_title, p_requirement, p_policy_ref, p_frequency, p_owner, p_reviewer,
            p_due_date, p_valid_through, auth.uid())
    returning checklist_items.id, checklist_items.version, checklist_items.status;
end $$;

create or replace function public.publish_checklist(
  p_title text, p_requirement text, p_policy_ref text, p_frequency text,
  p_owner text, p_reviewer text, p_due_date date, p_valid_through date)
returns table(id uuid, version int, status text)
language plpgsql security definer set search_path = public as $$
declare blockers text[]; next_version int;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  blockers := public.validate_checklist_publish(p_frequency, p_owner, p_reviewer, p_due_date);
  if array_length(blockers, 1) is not null then
    raise exception '%', array_to_string(blockers, ' ');
  end if;
  if exists (select 1 from public.checklist_items
             where status = 'published' and title = p_title
               and owner = p_owner and frequency = p_frequency) then
    raise exception 'Possible duplicate control: same title, owner, and frequency already published.';
  end if;
  select coalesce(max(checklist_items.version), 0) + 1 into next_version
    from public.checklist_items where title = p_title;
  return query insert into public.checklist_items
    (title, requirement, policy_ref, frequency, owner, reviewer, due_date, valid_through,
     status, version, created_by, published_by, published_at)
    values (p_title, p_requirement, p_policy_ref, p_frequency, p_owner, p_reviewer,
            p_due_date, p_valid_through, 'published', next_version, auth.uid(), auth.uid(), now())
    returning checklist_items.id, checklist_items.version, checklist_items.status;
end $$;

create or replace function public.list_checklist_items()
returns table(id uuid, title text, owner text, reviewer text, due_date date,
              status text, version int, published_at timestamptz)
language sql stable security definer set search_path = public as $$
  select id, title, owner, reviewer, due_date, status, version, published_at
  from public.checklist_items
  where auth.uid() is not null and status = 'published'
  order by published_at desc;
$$;

revoke all on function public.save_checklist_draft(text,text,text,text,text,text,date,date) from public;
revoke all on function public.publish_checklist(text,text,text,text,text,text,date,date) from public;
revoke all on function public.list_checklist_items() from public;
grant execute on function public.save_checklist_draft(text,text,text,text,text,text,date,date) to authenticated;
grant execute on function public.publish_checklist(text,text,text,text,text,text,date,date) to authenticated;
grant execute on function public.list_checklist_items() to authenticated;
