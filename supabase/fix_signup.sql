-- ============================================================================
-- FIX SIGNUP 500 ERRORS + ROLE ESCALATION RISK
-- Run this in Supabase SQL editor if /auth/v1/signup returns 500.
-- It safely replaces the auth.users trigger that creates public.profiles.
-- ============================================================================

create extension if not exists "uuid-ossp";

-- Ensure the enum exists on older/incomplete databases.
do $$
begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type public.user_role as enum ('customer', 'driver', 'admin', 'super_admin');
  end if;
end $$;

-- Ensure the profiles table exists on older/incomplete databases.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.user_role not null default 'customer',
  full_name text not null default 'New user',
  phone text not null default 'Not provided',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_updated_at() returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_name text;
  v_phone text;
begin
  -- Public users must never be allowed to choose their own role through
  -- raw_user_meta_data. Every signup starts as customer.
  v_full_name := nullif(trim(coalesce(new.raw_user_meta_data->>'full_name', '')), '');
  v_phone := nullif(trim(coalesce(new.raw_user_meta_data->>'phone', '')), '');

  insert into public.profiles (id, full_name, phone, role)
  values (
    new.id,
    coalesce(v_full_name, split_part(coalesce(new.email, ''), '@', 1), 'New user'),
    coalesce(v_phone, 'Not provided'),
    'customer'
  )
  on conflict (id) do update set
    full_name = excluded.full_name,
    phone = excluded.phone,
    updated_at = now();

  return new;
exception
  when others then
    raise log 'handle_new_user failed for auth user %: %', new.id, sqlerrm;
    raise;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


create or replace function public.is_admin() returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'super_admin')
  );
$$;

alter table public.profiles enable row level security;

drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles
  for select using (id = auth.uid() or public.is_admin());

drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Column-level hardening: users may edit their contact details, not role.
revoke update on public.profiles from anon, authenticated;
grant update (full_name, phone, avatar_url, updated_at) on public.profiles to authenticated;
grant select on public.profiles to authenticated;

grant usage on schema public to anon, authenticated;
