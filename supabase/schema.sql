-- ============================================================================
-- HOOK UP TOWING SERVICES — Core schema
-- Run in Supabase SQL editor, or via `supabase db push`
-- ============================================================================

create extension if not exists "uuid-ossp";
create extension if not exists postgis; -- geo distance queries for matching

-- ----------------------------------------------------------------------------
-- ENUMS
-- ----------------------------------------------------------------------------
create type user_role as enum ('customer', 'driver', 'admin', 'super_admin');
create type driver_status as enum ('pending', 'approved', 'rejected', 'suspended');
create type request_status as enum (
  'pending',        -- created, searching for a driver
  'accepted',        -- driver assigned, en route to pickup
  'arrived',         -- driver at pickup location
  'towing',          -- vehicle hooked, en route to destination
  'completed',
  'cancelled'
);
create type vehicle_type as enum ('sedan', 'suv', 'pickup', 'minivan', 'bus', 'motorbike', 'heavy_truck', 'other');

-- ----------------------------------------------------------------------------
-- PROFILES — 1:1 with auth.users, holds role for every person in the system
-- ----------------------------------------------------------------------------
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role user_role not null default 'customer',
  full_name text not null,
  phone text not null,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- FAULT TYPES — lookup table, admin-editable, seeded below
-- ----------------------------------------------------------------------------
create table fault_types (
  id smallint generated always as identity primary key,
  label text not null unique,
  icon text,
  is_active boolean not null default true
);

insert into fault_types (label, icon) values
  ('Engine failure', 'engine'),
  ('Flat tyre / no spare', 'tyre'),
  ('Accident / collision', 'accident'),
  ('Ran out of fuel', 'fuel'),
  ('Flat battery', 'battery'),
  ('Vehicle won''t start', 'key'),
  ('Stuck / off-road recovery', 'mud'),
  ('Other', 'other');

-- ----------------------------------------------------------------------------
-- PARTNER MECHANICS — preferred destinations customers can choose for towing
-- ----------------------------------------------------------------------------
create table partner_mechanics (
  id bigint generated always as identity primary key,
  name text not null,
  phone text,
  address text not null,
  area text,
  latitude double precision,
  longitude double precision,
  services text[] not null default '{}',
  is_active boolean not null default true,
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index partner_mechanics_active_idx on partner_mechanics (is_active, is_featured);

-- ----------------------------------------------------------------------------
-- DRIVER PROFILES — application + live status for tow-truck operators
-- ----------------------------------------------------------------------------
create table driver_profiles (
  user_id uuid primary key references profiles(id) on delete cascade,
  license_number text not null,
  license_photo_url text,
  truck_plate_number text not null,
  truck_type vehicle_type not null default 'heavy_truck',
  truck_capacity_tons numeric(5,2),
  date_of_birth date,
  ghana_card_number text,
  ghana_card_photo_path text,
  residential_address text,
  emergency_contact_name text,
  emergency_contact_phone text,
  status driver_status not null default 'pending',
  rejection_reason text,
  is_online boolean not null default false,
  current_location geography(Point, 4326),
  location_updated_at timestamptz,
  rating_avg numeric(3,2) not null default 5.00,
  rating_count integer not null default 0,
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create index driver_profiles_online_idx on driver_profiles (is_online) where status = 'approved';
create index driver_profiles_geo_idx on driver_profiles using gist (current_location);

-- ----------------------------------------------------------------------------
-- TOW REQUESTS — the core job object, mirrors an Uber/Bolt "trip"
-- ----------------------------------------------------------------------------
create table tow_requests (
  id uuid primary key default uuid_generate_v4(),
  customer_id uuid not null references profiles(id),
  driver_id uuid references profiles(id),

  pickup_location geography(Point, 4326) not null,
  pickup_address text not null,
  dropoff_location geography(Point, 4326) not null,
  dropoff_address text not null,
  destination_type text not null default 'custom'
    check (destination_type in ('custom', 'nearby_mechanic', 'partner_mechanic', 'home', 'dealership', 'workshop')),
  destination_place_name text,
  destination_notes text,
  partner_mechanic_id bigint references partner_mechanics(id),

  car_type vehicle_type not null,
  fault_type_id smallint not null references fault_types(id),
  notes text,

  status request_status not null default 'pending',
  distance_km numeric(9,2),
  quoted_price_ghs numeric(12,2),
  final_price_ghs numeric(12,2),

  requested_at timestamptz not null default now(),
  accepted_at timestamptz,
  arrived_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text
);

create index tow_requests_status_idx on tow_requests (status);
create index tow_requests_customer_idx on tow_requests (customer_id);
create index tow_requests_driver_idx on tow_requests (driver_id);
create index tow_requests_pickup_geo_idx on tow_requests using gist (pickup_location);
create index tow_requests_destination_type_idx on tow_requests (destination_type);
create index tow_requests_partner_mechanic_idx on tow_requests (partner_mechanic_id);

-- ----------------------------------------------------------------------------
-- STATUS HISTORY — full audit trail of every state transition
-- ----------------------------------------------------------------------------
create table request_status_history (
  id bigint generated always as identity primary key,
  request_id uuid not null references tow_requests(id) on delete cascade,
  status request_status not null,
  changed_by uuid references profiles(id),
  changed_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- PAYMENTS
-- ----------------------------------------------------------------------------
create type payment_method as enum ('cash', 'mobile_money', 'card');
create type payment_status as enum ('pending', 'paid', 'failed', 'refunded');

create table payments (
  id uuid primary key default uuid_generate_v4(),
  request_id uuid not null references tow_requests(id) on delete cascade,
  amount_ghs numeric(12,2) not null,
  method payment_method not null default 'mobile_money',
  status payment_status not null default 'pending',
  provider_reference text,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- RATINGS
-- ----------------------------------------------------------------------------
create table ratings (
  id bigint generated always as identity primary key,
  request_id uuid not null references tow_requests(id) on delete cascade unique,
  driver_id uuid not null references profiles(id),
  customer_id uuid not null references profiles(id),
  stars smallint not null check (stars between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- NOTIFICATIONS (in-app; SMS/WhatsApp dispatched by an edge function)
-- ----------------------------------------------------------------------------
create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  title text not null,
  body text not null,
  request_id uuid references tow_requests(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- updated_at trigger helper
-- ----------------------------------------------------------------------------
create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger profiles_set_updated_at before update on profiles
  for each row execute function set_updated_at();

-- ----------------------------------------------------------------------------
-- Auto-log status changes on tow_requests
-- ----------------------------------------------------------------------------
create or replace function log_request_status_change() returns trigger as $$
begin
  if (tg_op = 'INSERT') or (old.status is distinct from new.status) then
    insert into request_status_history (request_id, status, changed_by)
    values (new.id, new.status, auth.uid());
  end if;
  return new;
end;
$$ language plpgsql security definer;

create trigger tow_requests_log_status
  after insert or update on tow_requests
  for each row execute function log_request_status_change();

-- ----------------------------------------------------------------------------
-- Auto-create profile row when a new auth user signs up
-- role defaults to 'customer'; drivers are upgraded via the driver
-- registration API route (service role), admins are created only via
-- the seed script below — never through public sign-up.
-- ----------------------------------------------------------------------------
create or replace function handle_new_user() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_name text;
  v_phone text;
begin
  -- Never trust public signup metadata for roles. Every public signup starts
  -- as a customer; driver/admin upgrades happen only through trusted server
  -- code or the Supabase SQL editor.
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

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ----------------------------------------------------------------------------
-- Nearby-drivers matching function (replaces a naive full-table scan)
-- ----------------------------------------------------------------------------
create or replace function nearby_available_drivers(
  pickup_lat double precision,
  pickup_lng double precision,
  radius_km double precision default 15
)
returns table (driver_id uuid, distance_km double precision)
language sql stable as $$
  select
    dp.user_id as driver_id,
    st_distance(dp.current_location, st_setsrid(st_makepoint(pickup_lng, pickup_lat), 4326)) / 1000.0 as distance_km
  from driver_profiles dp
  where dp.status = 'approved'
    and dp.is_online = true
    and dp.current_location is not null
    and st_dwithin(
      dp.current_location,
      st_setsrid(st_makepoint(pickup_lng, pickup_lat), 4326),
      radius_km * 1000
    )
  order by distance_km asc;
$$;
