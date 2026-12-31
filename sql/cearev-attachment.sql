-- Evidence attachment upload: private storage bucket, hash recorded.
alter table public.evidence_items
  add column if not exists attachment_path text,
  add column if not exists attachment_name text,
  add column if not exists attachment_hash text,
  add column if not exists attachment_size bigint,
  add column if not exists attachment_type text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidence', 'evidence', false, 10485760,
  array['application/pdf','image/png','image/jpeg','text/plain','text/csv'])
on conflict (id) do update
  set public = false, file_size_limit = 10485760,
      allowed_mime_types = excluded.allowed_mime_types;

-- Upload only into own folder: <user id>/<file>
drop policy if exists evidence_upload_own on storage.objects;
create policy evidence_upload_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'evidence'
    and (storage.foldername(name))[1] = auth.uid()::text);

-- Read only through an evidence record the caller may already see.
drop policy if exists evidence_read_linked on storage.objects;
create policy evidence_read_linked on storage.objects
  for select to authenticated
  using (bucket_id = 'evidence' and exists (
    select 1 from public.evidence_items e
    where e.attachment_path = storage.objects.name
      and (not public.is_demo_user(auth.uid())
           or (e.is_demo and e.owner_id = auth.uid()))
      and (e.owner_id = auth.uid()
        or public.is_admin(auth.uid())
        or public.is_auditor(auth.uid())
        or (public.is_reviewer(auth.uid())
            and e.status in ('submitted','in_review')))));

-- Link an uploaded file to own evidence. Path must be in own folder.
create or replace function public.attach_evidence_file(
  p_evidence_id uuid, p_path text, p_name text,
  p_hash text, p_size bigint, p_type text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if split_part(p_path, '/', 1) <> auth.uid()::text then
    raise exception 'path outside own folder';
  end if;
  if p_size is null or p_size <= 0 or p_size > 10485760 then
    raise exception 'file size not allowed';
  end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'hash required';
  end if;
  update public.evidence_items
     set attachment_path = p_path, attachment_name = p_name,
         attachment_hash = p_hash, attachment_size = p_size,
         attachment_type = p_type, updated_at = now()
   where id = p_evidence_id and owner_id = auth.uid()
     and status in ('submitted','in_review','changes_requested','rejected');
  if not found then raise exception 'not own open evidence item'; end if;
end $$;
revoke all on function public.attach_evidence_file(uuid, text, text, text, bigint, text) from public;
grant execute on function public.attach_evidence_file(uuid, text, text, text, bigint, text) to authenticated;

-- list_evidence gains attachment fields. Return type changes: drop first.
drop function if exists public.list_evidence();
create function public.list_evidence()
returns table(id uuid, created_at timestamptz, updated_at timestamptz, owner_id uuid, title text, description text, requirement_ref text, status text, record_type text, content_hash text, expires_at timestamptz, submitter_name text, decision_action text, decision_comment text, decision_at timestamptz, reviewer_name text, attachment_path text, attachment_name text, attachment_hash text, attachment_size bigint, attachment_type text)
language sql stable security definer set search_path = public as $$
  select e.id, e.created_at, e.updated_at, e.owner_id, e.title, e.description,
    e.requirement_ref, e.status, e.record_type, e.content_hash, e.expires_at,
    coalesce(nullif(trim(concat_ws(' ', sp.first_name, sp.last_name)), ''), 'Name not set'),
    d.action, d.comment, d.created_at,
    case when d.actor_id is null then null
      else coalesce(nullif(trim(concat_ws(' ', rp.first_name, rp.last_name)), ''), 'Name not set') end,
    e.attachment_path, e.attachment_name, e.attachment_hash,
    e.attachment_size, e.attachment_type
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
revoke all on function public.list_evidence() from public;
grant execute on function public.list_evidence() to authenticated;
