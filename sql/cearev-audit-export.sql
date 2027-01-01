-- Audit export: admin and auditor only, demo records excluded.
create or replace function public.export_audit_package()
returns jsonb language plpgsql stable security definer
set search_path = public as $$
begin
  if auth.uid() is null
     or public.is_demo_user(auth.uid())
     or not (public.is_admin(auth.uid()) or public.is_auditor(auth.uid())) then
    raise exception 'admin or auditor only';
  end if;
  return jsonb_build_object(
    'evidence', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.created_at)
      from (
        select id, created_at, updated_at, owner_id, title, description,
               requirement_ref, status, expires_at,
               attachment_name, attachment_hash, attachment_size,
               attachment_type
        from public.evidence_items
        where not is_demo
      ) e), '[]'::jsonb),
    'decisions', coalesce((
      select jsonb_agg(to_jsonb(d) order by d.created_at)
      from public.decision_log d
      where d.evidence_id is null
         or exists (select 1 from public.evidence_items e
                    where e.id = d.evidence_id and not e.is_demo)
    ), '[]'::jsonb),
    'exceptions', coalesce((
      select jsonb_agg(to_jsonb(x))
      from public.exception_register x
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.export_audit_package() from public;
grant execute on function public.export_audit_package() to authenticated;
