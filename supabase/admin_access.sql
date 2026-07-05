-- ==========================================================================
-- ADMIN ACCESS HELPER
-- Use this to make any existing Supabase Auth user an admin or super admin.
--
-- How to use:
-- 1. First create/sign up the user normally in the website or Supabase Auth.
-- 2. Replace the email/name/phone/role values below.
-- 3. Run this file in Supabase SQL Editor.
-- 4. Sign in at http://localhost:3000/admin or /admin on your live site.
-- ===========================================================================

do $$
declare
  v_email text := 'admin@example.com';        -- CHANGE THIS
  v_full_name text := 'Main Admin';           -- CHANGE THIS
  v_phone text := '0000000000';               -- CHANGE THIS
  v_role public.user_role := 'super_admin';   -- use 'admin' or 'super_admin'
  v_user_id uuid;
begin
  select id into v_user_id
  from auth.users
  where lower(email) = lower(v_email)
  limit 1;

  if v_user_id is null then
    raise exception 'No Supabase Auth user found with email %. Create/sign up this user first, then run this script again.', v_email;
  end if;

  insert into public.profiles (id, full_name, phone, role)
  values (v_user_id, v_full_name, v_phone, v_role)
  on conflict (id) do update set
    full_name = excluded.full_name,
    phone = excluded.phone,
    role = excluded.role,
    updated_at = now();

  raise notice 'Admin access granted: % is now %', v_email, v_role;
end $$;

-- To remove admin access later, run something like:
-- update public.profiles
-- set role = 'customer', updated_at = now()
-- where id = (select id from auth.users where lower(email) = lower('admin@example.com') limit 1);
