-- CEAREV: grant auditor access to aliasfaker007@gmail.com
-- Run ONLY in the new CEAREV Supabase project: xedpnqdovxjrcaljprsc
-- Do NOT run in the Vault Recall project.

insert into public.audit_access (user_id, granted_by)
select
  auditor.id,
  (
    select admin_user.id
    from auth.users as admin_user
    where lower(admin_user.email) in (
      'earth2mike2010@gmail.com',
      'mike.pv.tran@gmail.com'
    )
    order by admin_user.created_at
    limit 1
  )
from auth.users as auditor
where lower(auditor.email) = 'aliasfaker007@gmail.com'
on conflict (user_id) do nothing;

-- Verify: should return one row for aliasfaker007@gmail.com
select
  auditor.email as auditor_email,
  grant_row.created_at as granted_at
from public.audit_access as grant_row
join auth.users as auditor on auditor.id = grant_row.user_id
order by grant_row.created_at;
