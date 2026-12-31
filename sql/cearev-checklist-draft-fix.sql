create or replace function public.get_latest_checklist_draft()
returns table(id uuid, title text, requirement text, policy_ref text, frequency text,
              owner text, reviewer text, due_date date, valid_through date)
language sql stable security definer set search_path = public as $$
  select checklist_items.id, checklist_items.title, checklist_items.requirement, checklist_items.policy_ref, checklist_items.frequency, checklist_items.owner, checklist_items.reviewer, checklist_items.due_date, checklist_items.valid_through
  from public.checklist_items
  where checklist_items.created_by = auth.uid() and checklist_items.status = 'draft'
  order by checklist_items.updated_at desc, checklist_items.created_at desc
  limit 1;
$$;

create or replace function public.save_checklist_draft(
  p_title text, p_requirement text, p_policy_ref text, p_frequency text,
  p_owner text, p_reviewer text, p_due_date date, p_valid_through date)
returns table(id uuid, version int, status text)
language plpgsql security definer set search_path = public as $$
declare existing uuid;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  select checklist_items.id into existing from public.checklist_items
    where checklist_items.created_by = auth.uid() and checklist_items.status = 'draft' and checklist_items.title = p_title
    order by checklist_items.updated_at desc limit 1;
  if existing is not null then
    return query update public.checklist_items set
      requirement = p_requirement, policy_ref = p_policy_ref, frequency = p_frequency,
      owner = p_owner, reviewer = p_reviewer, due_date = p_due_date,
      valid_through = p_valid_through, updated_at = now()
      where checklist_items.id = existing
      returning checklist_items.id, checklist_items.version, checklist_items.status;
    return;
  end if;
  return query insert into public.checklist_items
    (title, requirement, policy_ref, frequency, owner, reviewer, due_date, valid_through, created_by)
    values (p_title, p_requirement, p_policy_ref, p_frequency, p_owner, p_reviewer,
            p_due_date, p_valid_through, auth.uid())
    returning checklist_items.id, checklist_items.version, checklist_items.status;
end $$;

revoke all on function public.get_latest_checklist_draft() from public;
grant execute on function public.get_latest_checklist_draft() to authenticated;
