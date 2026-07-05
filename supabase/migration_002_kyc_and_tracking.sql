-- ============================================================================
-- MIGRATION 002 — driver KYC fields + live tracking support
-- Run this in the SQL editor AFTER schema.sql and policies.sql already exist.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Personal identification fields for driver applications.
--    (full_name, phone, email already live on `profiles` via auth.users)
-- ---------------------------------------------------------------------------
alter table driver_profiles
  add column if not exists date_of_birth date,
  add column if not exists ghana_card_number text,
  add column if not exists ghana_card_photo_path text,
  add column if not exists residential_address text,
  add column if not exists emergency_contact_name text,
  add column if not exists emergency_contact_phone text;

-- ---------------------------------------------------------------------------
-- 2. Enable Realtime replication on driver_profiles so a customer's
--    tracking screen gets pushed updates the instant a driver's location
--    changes (RLS still applies to realtime — a customer only receives
--    rows their existing SELECT policy already allows).
-- ---------------------------------------------------------------------------
do $$
begin
  alter publication supabase_realtime add table driver_profiles;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Tracking RPC — returns plain lat/lng instead of raw EWKB geography,
--    which is painful to parse in JS. Security is enforced inside the
--    function itself (only a participant or admin gets rows back), so it's
--    safe to call from the browser with the anon key.
-- ---------------------------------------------------------------------------
drop function if exists public.get_request_tracking(uuid);

create or replace function public.get_request_tracking(p_request_id uuid)
returns table (
  status request_status,
  pickup_lat double precision,
  pickup_lng double precision,
  pickup_address text,
  dropoff_lat double precision,
  dropoff_lng double precision,
  dropoff_address text,
  driver_id uuid,
  driver_name text,
  driver_phone text,
  driver_lat double precision,
  driver_lng double precision,
  driver_location_updated_at timestamptz,
  truck_plate_number text,
  rating_avg numeric
)
language sql stable security definer as $$
  select
    r.status,
    st_y(r.pickup_location::geometry), st_x(r.pickup_location::geometry), r.pickup_address,
    st_y(r.dropoff_location::geometry), st_x(r.dropoff_location::geometry), r.dropoff_address,
    r.driver_id, p.full_name, p.phone,
    st_y(dp.current_location::geometry), st_x(dp.current_location::geometry),
    dp.location_updated_at,
    dp.truck_plate_number, dp.rating_avg
  from tow_requests r
  left join profiles p on p.id = r.driver_id
  left join driver_profiles dp on dp.user_id = r.driver_id
  where r.id = p_request_id
    and (r.customer_id = auth.uid() or r.driver_id = auth.uid() or public.is_admin());
$$;

-- ---------------------------------------------------------------------------
-- 4. Storage bucket for driver KYC documents (Ghana Card + license photos).
--    Buckets can't be created via plain SQL — do this once in the dashboard:
--
--    Storage → New bucket → name: "driver-documents" → Private (not public)
--
--    Then run this policy so a driver can upload only into their own
--    folder (path convention: `<user_id>/ghana-card.jpg`, `<user_id>/license.jpg`),
--    and only admins can read across all drivers' documents.
-- ---------------------------------------------------------------------------
create policy "driver uploads own documents"
  on storage.objects for insert
  with check (
    bucket_id = 'driver-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "driver reads own documents"
  on storage.objects for select
  using (
    bucket_id = 'driver-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "admin reads all driver documents"
  on storage.objects for select
  using (bucket_id = 'driver-documents' and is_admin());
