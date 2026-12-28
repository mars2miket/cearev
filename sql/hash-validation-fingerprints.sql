-- Hash validation coverage fingerprints.
-- Run once in Supabase. Returns, for the exception register, user
-- consents, and access grants: row count and SHA-256 over every row
-- (whole-row JSON, ordered), so altering or deleting any row changes
-- the fingerprint. Auditor or review admin only. No consent gate: the
-- daily hash-record job signs in as the auditor account, which may
-- not hold a consent row. No row data leaves the database, only
-- counts and hashes.
create or replace function public.get_hash_validation_fingerprints()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb := '{}'::jsonb;
  v_table text;
  v_key text;
  v_count bigint;
  v_hash text;
begin
  if v_uid is null
     or not (public.is_auditor(v_uid) or public.is_review_admin(v_uid)) then
    raise exception 'Only an auditor or review admin can read hash validation fingerprints'
      using errcode = '42501';
  end if;

  foreach v_table in array array['exception_register', 'user_consents', 'audit_access']
  loop
    v_key := case v_table
      when 'exception_register' then 'exceptions'
      when 'user_consents' then 'consents'
      else 'access_grants'
    end;
    if to_regclass('public.' || v_table) is null then
      v_result := v_result || jsonb_build_object(v_key,
        jsonb_build_object('count', 0, 'hash', null, 'table_missing', true));
      continue;
    end if;
    execute format(
      'select count(*), encode(sha256(convert_to('
      || 'coalesce(string_agg(row_text, E''\n'' order by row_text), ''EMPTY''),'
      || ' ''UTF8'')), ''hex'') '
      || 'from (select to_jsonb(t)::text as row_text from public.%I t) rows',
      v_table)
      into v_count, v_hash;
    v_result := v_result || jsonb_build_object(v_key,
      jsonb_build_object('count', v_count, 'hash', v_hash));
  end loop;

  return v_result;
end;
$$;
revoke all on function public.get_hash_validation_fingerprints() from public, anon;
grant execute on function public.get_hash_validation_fingerprints() to authenticated;
