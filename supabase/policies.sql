-- ============================================================================
-- ROW LEVEL SECURITY — this is the real access-control boundary.
-- The hidden admin URL is just obscurity; RLS is what actually stops a
-- customer or driver account from ever reading/writing admin-only data,
-- even if they discover the route or call the API directly.
-- ============================================================================

alter table profiles enable row level security;
alter table driver_profiles enable row level security;
alter table tow_requests enable row level security;
alter table request_status_history enable row level security;
alter table payments enable row level security;
alter table ratings enable row level security;
alter table notifications enable row level security;
alter table fault_types enable row level security;

-- Helper: is the current JWT an admin/super_admin?
create or replace function is_admin() returns boolean
language sql stable security definer as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and role in ('admin', 'super_admin')
  );
$$;

-- ---------------------------------------------------------------- profiles
create policy "read own profile" on profiles
  for select using (id = auth.uid() or is_admin());

create policy "update own profile" on profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- role escalation is never allowed via the client — only via the
-- service-role key from a trusted server route (see /api/driver/register)

-- ---------------------------------------------------------- driver_profiles
create policy "driver reads own application" on driver_profiles
  for select using (user_id = auth.uid() or is_admin());

create policy "driver updates own live status" on driver_profiles
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- customers may read minimal driver info only for a driver assigned to
-- one of their own requests (name/rating shown in the UI)
create policy "customer reads assigned driver" on driver_profiles
  for select using (
    exists (
      select 1 from tow_requests r
      where r.driver_id = driver_profiles.user_id
        and r.customer_id = auth.uid()
    )
  );

create policy "admin manages drivers" on driver_profiles
  for all using (is_admin()) with check (is_admin());

-- ------------------------------------------------------------- tow_requests
create policy "customer reads own requests" on tow_requests
  for select using (customer_id = auth.uid());

create policy "customer creates request" on tow_requests
  for insert with check (customer_id = auth.uid());

create policy "customer cancels own pending request" on tow_requests
  for update using (customer_id = auth.uid() and status in ('pending'))
  with check (customer_id = auth.uid());

create policy "driver reads open or own requests" on tow_requests
  for select using (
    (status = 'pending' and exists (
      select 1 from driver_profiles dp
      where dp.user_id = auth.uid() and dp.status = 'approved' and dp.is_online
    ))
    or driver_id = auth.uid()
  );

create policy "driver updates own assigned request" on tow_requests
  for update using (driver_id = auth.uid())
  with check (driver_id = auth.uid());

create policy "admin full access to requests" on tow_requests
  for all using (is_admin()) with check (is_admin());

-- ------------------------------------------------------ status history / payments / ratings
create policy "participants read history" on request_status_history
  for select using (
    exists (
      select 1 from tow_requests r
      where r.id = request_status_history.request_id
        and (r.customer_id = auth.uid() or r.driver_id = auth.uid())
    ) or is_admin()
  );

create policy "participants read payments" on payments
  for select using (
    exists (
      select 1 from tow_requests r
      where r.id = payments.request_id
        and (r.customer_id = auth.uid() or r.driver_id = auth.uid())
    ) or is_admin()
  );

create policy "admin manages payments" on payments
  for all using (is_admin()) with check (is_admin());

create policy "customer creates rating" on ratings
  for insert with check (customer_id = auth.uid());

create policy "participants read ratings" on ratings
  for select using (customer_id = auth.uid() or driver_id = auth.uid() or is_admin());

-- ------------------------------------------------------------- notifications
create policy "user reads own notifications" on notifications
  for select using (user_id = auth.uid());

create policy "user marks own notification read" on notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ------------------------------------------------------------- fault_types
create policy "everyone reads active fault types" on fault_types
  for select using (is_active = true or is_admin());

create policy "admin manages fault types" on fault_types
  for all using (is_admin()) with check (is_admin());

-- ============================================================================
-- SEEDING THE FIRST SUPER ADMIN
-- Never expose a "become admin" endpoint. Create the super admin once,
-- directly in SQL, after they sign up normally through Supabase Auth:
--
--   update profiles set role = 'super_admin' where id = '<their-auth-uid>';
--
-- Do this from the Supabase dashboard SQL editor (service role), never
-- from client code.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Column-level hardening
-- RLS limits rows, not columns. Without these grants, a malicious logged-in
-- user could call Supabase directly and update sensitive columns on their own
-- row, for example `profiles.role` or `driver_profiles.status`.
-- Trusted server routes use the service role key when they need to change
-- driver status, live location, or request status.
-- ---------------------------------------------------------------------------
revoke update on profiles from anon, authenticated;
grant update (full_name, phone, avatar_url, updated_at) on profiles to authenticated;

grant select on profiles to authenticated;
grant select on fault_types to anon, authenticated;
grant select on driver_profiles to authenticated;
grant select on tow_requests to authenticated;
grant select on request_status_history to authenticated;
grant select on payments to authenticated;
grant select on ratings to authenticated;
grant select on notifications to authenticated;
revoke insert, update, delete on driver_profiles from anon, authenticated;
revoke insert, update, delete on tow_requests from anon, authenticated;
revoke insert, update, delete on request_status_history from anon, authenticated;
revoke insert, update, delete on payments from anon, authenticated;
revoke insert, update, delete on notifications from anon, authenticated;
