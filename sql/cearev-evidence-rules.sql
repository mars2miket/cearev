-- Evidence rules in Supabase. Returns blockers; empty array means allowed.
create or replace function public.validate_evidence_action(
  p_action text,
  p_title text,
  p_comment text
)
returns text[]
language plpgsql
security definer
set search_path = public
as $$
declare
  blockers text[] := '{}';
begin
  if auth.uid() is null then
    return array['Sign in to continue.'];
  end if;
  if p_action = 'submitted' and coalesce(btrim(p_title), '') = '' then
    blockers := array_append(blockers, 'Title is required.');
  end if;
  if p_action in ('rejected', 'changes_requested')
     and coalesce(btrim(p_comment), '') = '' then
    blockers := array_append(blockers,
      'A reason is required to reject or send back for changes.');
  end if;
  if p_action not in ('submitted', 'approved', 'rejected', 'changes_requested') then
    blockers := array_append(blockers, 'Unknown evidence action.');
  end if;
  return blockers;
end;
$$;

revoke all on function public.validate_evidence_action(text, text, text) from public;
grant execute on function public.validate_evidence_action(text, text, text) to authenticated;
