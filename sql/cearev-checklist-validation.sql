-- CEAREV checklist publish validation, enforced in Supabase.
-- Returns blocker messages; empty array means publish may proceed.
create or replace function public.validate_checklist_publish(
  p_frequency text,
  p_owner text,
  p_reviewer text,
  p_due_date date
)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  blockers text[] := '{}';
  missing text[] := '{}';
begin
  if coalesce(trim(p_frequency), '') = '' then missing := array_append(missing, 'frequency'); end if;
  if coalesce(trim(p_owner), '') = '' then missing := array_append(missing, 'owner'); end if;
  if coalesce(trim(p_reviewer), '') = '' then missing := array_append(missing, 'reviewer'); end if;
  if p_due_date is null then missing := array_append(missing, 'due date'); end if;

  if array_length(missing, 1) is not null then
    blockers := array_append(blockers, 'To publish: select ' || array_to_string(missing, ', ') || '.');
  end if;

  if coalesce(trim(p_owner), '') <> ''
     and coalesce(trim(p_reviewer), '') <> ''
     and trim(p_owner) = trim(p_reviewer) then
    blockers := array_append(blockers, 'Owner and reviewer cannot be the same person.');
  end if;

  return blockers;
end;
$$;

revoke all on function public.validate_checklist_publish(text, text, text, date) from public;
grant execute on function public.validate_checklist_publish(text, text, text, date) to authenticated;
