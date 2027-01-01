-- CEAREV role priority, decided in Supabase.
-- Admin outranks auditor, auditor outranks reviewer, reviewer
-- outranks demo. A demo account labels Demo, not User.
create or replace function public.get_my_role()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then return 'guest'; end if;
  if public.is_admin(uid) then return 'admin'; end if;
  if public.is_auditor(uid) then return 'auditor'; end if;
  if public.is_reviewer(uid) then return 'reviewer'; end if;
  if public.is_demo_user(uid) then return 'demo'; end if;
  return 'user';
end;
$$;

revoke all on function public.get_my_role() from public;
grant execute on function public.get_my_role() to authenticated;
