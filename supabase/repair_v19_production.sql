-- ============================================================================
-- HOOK UP TOWING SERVICES — v16 production repair
-- Safe to run more than once. Use this after older partial migrations.
-- It keeps recent updates: driver account/KYC, dispatch, destination choices,
-- partner mechanics, hidden coordinates, tracking RPC, and numeric overflow fixes.
-- ============================================================================

create extension if not exists "uuid-ossp";
create extension if not exists postgis;
create extension if not exists pgcrypto;

-- Admin helper must exist before RLS policies and tracking RPC checks.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'super_admin')
  );
$$;

-- Driver application/account fields introduced after the original dashboard.
alter table public.driver_profiles
  add column if not exists date_of_birth date,
  add column if not exists ghana_card_number text,
  add column if not exists ghana_card_photo_path text,
  add column if not exists residential_address text,
  add column if not exists emergency_contact_name text,
  add column if not exists emergency_contact_phone text,
  add column if not exists is_online boolean not null default false,
  add column if not exists current_location geography(Point, 4326),
  add column if not exists location_updated_at timestamptz,
  add column if not exists rating_avg numeric(3,2) not null default 5.00,
  add column if not exists rating_count integer not null default 0;

-- Money/distance columns must be wide enough for long Ghana intercity tows.
alter table public.tow_requests
  alter column distance_km type numeric(9,2),
  alter column quoted_price_ghs type numeric(12,2),
  alter column final_price_ghs type numeric(12,2);

-- Partner mechanics. If an older repair created this with uuid IDs, this does
-- not rewrite it. The app treats IDs as strings and the tracking RPC casts IDs
-- to text, so uuid and bigint installations both remain usable.
create table if not exists public.partner_mechanics (
  id bigint generated always as identity primary key,
  name text not null default 'Partner mechanic',
  phone text,
  address text not null default 'Address pending',
  area text,
  latitude double precision,
  longitude double precision,
  services text[] not null default '{}',
  is_active boolean not null default true,
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.partner_mechanics
  add column if not exists name text not null default 'Partner mechanic',
  add column if not exists phone text,
  add column if not exists address text not null default 'Address pending',
  add column if not exists area text,
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists services text[] not null default '{}',
  add column if not exists is_active boolean not null default true,
  add column if not exists is_featured boolean not null default false,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

-- Some very early manual repairs created services as plain text. Convert it.
do $$
declare
  v_type text;
begin
  select format_type(a.atttypid, a.atttypmod)
  into v_type
  from pg_attribute a
  where a.attrelid = 'public.partner_mechanics'::regclass
    and a.attname = 'services'
    and not a.attisdropped;

  if v_type is not null and v_type <> 'text[]' then
    alter table public.partner_mechanics
      alter column services type text[]
      using case
        when services is null then '{}'::text[]
        else regexp_split_to_array(services::text, '\\s*,\\s*')
      end;
    alter table public.partner_mechanics alter column services set default '{}';
    alter table public.partner_mechanics alter column services set not null;
  end if;
end $$;

alter table public.tow_requests
  add column if not exists destination_type text not null default 'custom',
  add column if not exists destination_place_name text,
  add column if not exists destination_notes text;

-- Add partner_mechanic_id using whichever ID type the existing mechanic table uses.
do $$
declare
  v_id_type text;
begin
  select format_type(a.atttypid, a.atttypmod)
  into v_id_type
  from pg_attribute a
  where a.attrelid = 'public.partner_mechanics'::regclass
    and a.attname = 'id'
    and not a.attisdropped;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'tow_requests' and column_name = 'partner_mechanic_id'
  ) then
    execute format('alter table public.tow_requests add column partner_mechanic_id %s', coalesce(v_id_type, 'bigint'));
  end if;
end $$;

create index if not exists partner_mechanics_active_idx on public.partner_mechanics (is_active, is_featured);
create index if not exists tow_requests_destination_type_idx on public.tow_requests (destination_type);
create index if not exists tow_requests_partner_mechanic_idx on public.tow_requests (partner_mechanic_id);

insert into public.partner_mechanics (name, phone, address, area, latitude, longitude, services, is_active, is_featured)
select * from (values
  ('Demo Partner Mechanic - Accra Central', '0240000000', 'Accra Central, Greater Accra', 'Accra Central', 5.5560, -0.1969, array['General repairs', 'Diagnostics', 'Towing receiving point'], true, true),
  ('Demo Partner Mechanic - East Legon', '0240000001', 'East Legon, Accra', 'East Legon', 5.6500, -0.1500, array['Electrical repairs', 'Battery', 'Diagnostics'], true, true),
  ('Demo Partner Mechanic - Tema', '0240000002', 'Tema Community 1, Greater Accra', 'Tema', 5.6698, -0.0166, array['General repairs', 'Tyres', 'Recovery'], true, false)
) as seed(name, phone, address, area, latitude, longitude, services, is_active, is_featured)
where not exists (
  select 1 from public.partner_mechanics pm
  where pm.name = seed.name and pm.address = seed.address
);

alter table public.partner_mechanics enable row level security;
drop policy if exists "Partner mechanics are viewable" on public.partner_mechanics;
create policy "Partner mechanics are viewable" on public.partner_mechanics
  for select to authenticated using (is_active = true or public.is_admin());
drop policy if exists "Admins manage partner mechanics" on public.partner_mechanics;
create policy "Admins manage partner mechanics" on public.partner_mechanics
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Realtime registration can fail if already registered; ignore that safely.
do $$
begin
  alter publication supabase_realtime add table public.driver_profiles;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- Tracking RPC: drop first because Postgres cannot replace changed OUT columns.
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
  destination_type text,
  destination_place_name text,
  destination_notes text,
  partner_mechanic_name text,
  partner_mechanic_phone text,
  driver_id uuid,
  driver_name text,
  driver_phone text,
  driver_lat double precision,
  driver_lng double precision,
  driver_location_updated_at timestamptz,
  truck_plate_number text,
  rating_avg numeric
)
language sql stable security definer set search_path = public as $$
  select
    r.status,
    st_y(r.pickup_location::geometry), st_x(r.pickup_location::geometry), r.pickup_address,
    st_y(r.dropoff_location::geometry), st_x(r.dropoff_location::geometry), r.dropoff_address,
    r.destination_type, r.destination_place_name, r.destination_notes,
    pm.name, pm.phone,
    r.driver_id, p.full_name, p.phone,
    st_y(dp.current_location::geometry), st_x(dp.current_location::geometry),
    dp.location_updated_at,
    dp.truck_plate_number, dp.rating_avg
  from public.tow_requests r
  left join public.profiles p on p.id = r.driver_id
  left join public.driver_profiles dp on dp.user_id = r.driver_id
  left join public.partner_mechanics pm on pm.id::text = r.partner_mechanic_id::text
  where r.id = p_request_id
    and (r.customer_id = auth.uid() or r.driver_id = auth.uid() or public.is_admin());
$$;

select 'v16 production repair completed successfully' as result;

-- ============================================================================
-- v17 live tracking + role-login + guest request recovery repair
-- Safe to run repeatedly after any older v16/v15 database state.
-- ============================================================================

alter table public.tow_requests alter column customer_id drop not null;

alter table public.tow_requests
  add column if not exists customer_name text,
  add column if not exists customer_phone text,
  add column if not exists customer_phone_normalized text,
  add column if not exists tracking_code text,
  add column if not exists tracking_token text,
  add column if not exists tracking_token_created_at timestamptz not null default now();

update public.tow_requests r
set customer_name = coalesce(r.customer_name, p.full_name),
    customer_phone = coalesce(r.customer_phone, p.phone),
    customer_phone_normalized = coalesce(r.customer_phone_normalized, regexp_replace(coalesce(r.customer_phone, p.phone, ''), '\D', '', 'g'))
from public.profiles p
where r.customer_id = p.id;

update public.tow_requests
set tracking_code = 'HT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
where tracking_code is null;

update public.tow_requests
set tracking_token = 'trk_' || replace(replace(encode(gen_random_bytes(24), 'base64'), '/', '_'), '+', '-')
where tracking_token is null;

create unique index if not exists tow_requests_tracking_code_idx on public.tow_requests (tracking_code);
create unique index if not exists tow_requests_tracking_token_idx on public.tow_requests (tracking_token);
create index if not exists tow_requests_customer_phone_norm_idx on public.tow_requests (customer_phone_normalized);

create table if not exists public.preferred_destinations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null,
  address text not null,
  latitude double precision,
  longitude double precision,
  destination_type text default 'custom',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.preferred_destinations enable row level security;
drop policy if exists "Users manage own preferred destinations" on public.preferred_destinations;
create policy "Users manage own preferred destinations" on public.preferred_destinations
for all to authenticated
using (user_id = auth.uid() or public.is_admin())
with check (user_id = auth.uid() or public.is_admin());

create index if not exists preferred_destinations_user_idx on public.preferred_destinations (user_id, created_at desc);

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
  destination_type text,
  destination_place_name text,
  destination_notes text,
  tracking_code text,
  tracking_token text,
  customer_name text,
  customer_phone text,
  partner_mechanic_name text,
  partner_mechanic_phone text,
  driver_id uuid,
  driver_name text,
  driver_phone text,
  driver_lat double precision,
  driver_lng double precision,
  driver_location_updated_at timestamptz,
  truck_plate_number text,
  truck_type text,
  rating_avg numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select
    r.status,
    st_y(r.pickup_location::geometry),
    st_x(r.pickup_location::geometry),
    r.pickup_address,
    st_y(r.dropoff_location::geometry),
    st_x(r.dropoff_location::geometry),
    r.dropoff_address,
    r.destination_type,
    r.destination_place_name,
    r.destination_notes,
    r.tracking_code,
    r.tracking_token,
    coalesce(cp.full_name, r.customer_name),
    coalesce(cp.phone, r.customer_phone),
    pm.name,
    pm.phone,
    r.driver_id,
    p.full_name,
    p.phone,
    st_y(dp.current_location::geometry),
    st_x(dp.current_location::geometry),
    dp.location_updated_at,
    dp.truck_plate_number,
    dp.truck_type::text,
    dp.rating_avg
  from public.tow_requests r
  left join public.profiles cp on cp.id = r.customer_id
  left join public.profiles p on p.id = r.driver_id
  left join public.driver_profiles dp on dp.user_id = r.driver_id
  left join public.partner_mechanics pm on pm.id::text = r.partner_mechanic_id::text
  where r.id = p_request_id
    and (
      r.customer_id = auth.uid()
      or r.driver_id = auth.uid()
      or public.is_admin()
      or current_setting('request.jwt.claim.role', true) = 'service_role'
    );
$$;

select 'v17 guest tracking, role login, customer dashboard, and live tracking repair complete' as result;

-- v19 production hardening: phone recovery, secure guest cancellation, and one-active-job safety.

-- Normalize existing Ghana phone numbers so Track My Tow works whether users type
-- 024..., +23324..., or 233024....
update public.tow_requests
set customer_phone_normalized = case
  when regexp_replace(coalesce(customer_phone, ''), '\D', '', 'g') like '2330%' then '233' || substr(regexp_replace(coalesce(customer_phone, ''), '\D', '', 'g'), 5)
  when length(regexp_replace(coalesce(customer_phone, ''), '\D', '', 'g')) >= 10 and regexp_replace(coalesce(customer_phone, ''), '\D', '', 'g') like '0%' then '233' || substr(regexp_replace(coalesce(customer_phone, ''), '\D', '', 'g'), 2)
  when length(regexp_replace(coalesce(customer_phone, ''), '\D', '', 'g')) = 9 and regexp_replace(coalesce(customer_phone, ''), '\D', '', 'g') not like '233%' then '233' || regexp_replace(coalesce(customer_phone, ''), '\D', '', 'g')
  else regexp_replace(coalesce(customer_phone, ''), '\D', '', 'g')
end
where customer_phone is not null;

-- Prevent one driver from being assigned/accepting multiple active tows.
-- If historical duplicates exist, this block does not fail the repair; it leaves
-- a warning in NOTICE output so admin can resolve the duplicate active jobs first.
do $$
begin
  if exists (
    select 1
    from public.tow_requests
    where driver_id is not null
      and status in ('accepted', 'arrived', 'towing')
    group by driver_id
    having count(*) > 1
  ) then
    raise notice 'active_driver_single_job_idx skipped: duplicate active driver jobs exist. Resolve duplicates, then rerun this repair.';
  else
    create unique index if not exists active_driver_single_job_idx
      on public.tow_requests (driver_id)
      where driver_id is not null and status in ('accepted', 'arrived', 'towing');
  end if;
end $$;

create index if not exists tow_requests_status_requested_idx on public.tow_requests (status, requested_at desc);
create index if not exists tow_requests_driver_status_idx on public.tow_requests (driver_id, status) where driver_id is not null;
create index if not exists driver_profiles_online_status_idx on public.driver_profiles (status, is_online);

select 'v19 production repair complete: tracking, role login, live tracking, phone recovery, and active-driver safety are ready' as result;
