-- CEAREV: profiles table for first and last name
-- Run ONLY in the new CEAREV Supabase project: xedpnqdovxjrcaljprsc
-- Do NOT run in the Vault Recall project.

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null default '',
  last_name text not null default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon;
grant select, insert, update on public.profiles to authenticated;

drop policy if exists "profiles own row select" on public.profiles;
create policy "profiles own row select" on public.profiles
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "profiles own row insert" on public.profiles;
create policy "profiles own row insert" on public.profiles
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "profiles own row update" on public.profiles;
create policy "profiles own row update" on public.profiles
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name = 'profiles';
