-- ============================================================================
-- HOOK UP TOWING SERVICES — Admin dispatch repair helper
-- Run this if the admin dashboard opens but says "Could not load requests".
-- It safely adds missing columns used by the dispatch board.
-- ============================================================================

create extension if not exists "uuid-ossp";
create extension if not exists postgis;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type user_role as enum ('customer', 'driver', 'admin', 'super_admin');
  end if;
  if not exists (select 1 from pg_type where typname = 'driver_status') then
    create type driver_status as enum ('pending', 'approved', 'rejected', 'suspended');
  end if;
  if not exists (select 1 from pg_type where typname = 'request_status') then
    create type request_status as enum ('pending', 'accepted', 'arrived', 'towing', 'completed', 'cancelled');
  end if;
  if not exists (select 1 from pg_type where typname = 'vehicle_type') then
    create type vehicle_type as enum ('sedan', 'suv', 'pickup', 'minivan', 'bus', 'motorbike', 'heavy_truck', 'other');
  end if;
end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role user_role not null default 'customer',
  full_name text not null default 'New user',
  phone text not null default 'Not provided',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists role user_role not null default 'customer',
  add column if not exists full_name text not null default 'New user',
  add column if not exists phone text not null default 'Not provided',
  add column if not exists avatar_url text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.fault_types (
  id smallint generated always as identity primary key,
  label text not null unique,
  icon text,
  is_active boolean not null default true
);

insert into public.fault_types (label, icon)
values
  ('Engine failure', 'engine'),
  ('Flat tyre / no spare', 'tyre'),
  ('Accident / collision', 'accident'),
  ('Ran out of fuel', 'fuel'),
  ('Flat battery', 'battery'),
  ('Vehicle won''t start', 'key'),
  ('Stuck / off-road recovery', 'mud'),
  ('Other', 'other')
on conflict (label) do nothing;

create table if not exists public.driver_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  license_number text not null default 'Not provided',
  license_photo_url text,
  truck_plate_number text not null default 'Not provided',
  truck_type vehicle_type not null default 'heavy_truck',
  truck_capacity_tons numeric(5,2),
  status driver_status not null default 'pending',
  rejection_reason text,
  is_online boolean not null default false,
  current_location geography(Point, 4326),
  location_updated_at timestamptz,
  rating_avg numeric(3,2) not null default 5.00,
  rating_count integer not null default 0,
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.driver_profiles
  add column if not exists license_number text not null default 'Not provided',
  add column if not exists license_photo_url text,
  add column if not exists truck_plate_number text not null default 'Not provided',
  add column if not exists truck_type vehicle_type not null default 'heavy_truck',
  add column if not exists truck_capacity_tons numeric(5,2),
  add column if not exists status driver_status not null default 'pending',
  add column if not exists rejection_reason text,
  add column if not exists is_online boolean not null default false,
  add column if not exists current_location geography(Point, 4326),
  add column if not exists location_updated_at timestamptz,
  add column if not exists rating_avg numeric(3,2) not null default 5.00,
  add column if not exists rating_count integer not null default 0,
  add column if not exists approved_by uuid references public.profiles(id),
  add column if not exists approved_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists date_of_birth date,
  add column if not exists ghana_card_number text,
  add column if not exists ghana_card_photo_path text,
  add column if not exists residential_address text,
  add column if not exists emergency_contact_name text,
  add column if not exists emergency_contact_phone text;

create table if not exists public.tow_requests (
  id uuid primary key default uuid_generate_v4(),
  customer_id uuid not null references public.profiles(id),
  driver_id uuid references public.profiles(id),
  pickup_location geography(Point, 4326),
  pickup_address text not null default 'Pickup location',
  dropoff_location geography(Point, 4326),
  dropoff_address text not null default 'Destination',
  car_type vehicle_type not null default 'sedan',
  fault_type_id smallint references public.fault_types(id),
  notes text,
  status request_status not null default 'pending',
  distance_km numeric(6,2),
  quoted_price_ghs numeric(10,2),
  final_price_ghs numeric(10,2),
  requested_at timestamptz not null default now(),
  accepted_at timestamptz,
  arrived_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text
);

alter table public.tow_requests
  add column if not exists customer_id uuid references public.profiles(id),
  add column if not exists driver_id uuid references public.profiles(id),
  add column if not exists pickup_location geography(Point, 4326),
  add column if not exists pickup_address text not null default 'Pickup location',
  add column if not exists dropoff_location geography(Point, 4326),
  add column if not exists dropoff_address text not null default 'Destination',
  add column if not exists car_type vehicle_type not null default 'sedan',
  add column if not exists fault_type_id smallint references public.fault_types(id),
  add column if not exists notes text,
  add column if not exists status request_status not null default 'pending',
  add column if not exists distance_km numeric(6,2),
  add column if not exists quoted_price_ghs numeric(10,2),
  add column if not exists final_price_ghs numeric(10,2),
  add column if not exists requested_at timestamptz not null default now(),
  add column if not exists accepted_at timestamptz,
  add column if not exists arrived_at timestamptz,
  add column if not exists completed_at timestamptz,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancel_reason text;

create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  request_id uuid references public.tow_requests(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists tow_requests_status_idx on public.tow_requests (status);
create index if not exists tow_requests_customer_idx on public.tow_requests (customer_id);
create index if not exists tow_requests_driver_idx on public.tow_requests (driver_id);
create index if not exists driver_profiles_online_idx on public.driver_profiles (is_online) where status = 'approved';

-- Mark this script succeeded.
select 'admin dispatch schema repair complete' as result;

-- ---------------------------------------------------------------------------
-- v13 destination choices + partner mechanics repair
-- ---------------------------------------------------------------------------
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

alter table public.tow_requests
  add column if not exists destination_type text not null default 'custom',
  add column if not exists destination_place_name text,
  add column if not exists destination_notes text,
  add column if not exists partner_mechanic_id bigint references public.partner_mechanics(id);

create index if not exists partner_mechanics_active_idx on public.partner_mechanics (is_active, is_featured);
create index if not exists tow_requests_destination_type_idx on public.tow_requests (destination_type);
create index if not exists tow_requests_partner_mechanic_idx on public.tow_requests (partner_mechanic_id);

insert into public.partner_mechanics (name, phone, address, area, latitude, longitude, services, is_active, is_featured)
values
  ('Demo Partner Mechanic - Accra Central', '0240000000', 'Accra Central, Greater Accra', 'Accra Central', 5.5560, -0.1969, array['General repairs', 'Diagnostics', 'Towing receiving point'], true, true),
  ('Demo Partner Mechanic - East Legon', '0240000001', 'East Legon, Accra', 'East Legon', 5.6500, -0.1500, array['Electrical repairs', 'Battery', 'Diagnostics'], true, true),
  ('Demo Partner Mechanic - Tema', '0240000002', 'Tema Community 1, Greater Accra', 'Tema', 5.6698, -0.0166, array['General repairs', 'Tyres', 'Recovery'], true, false)
on conflict do nothing;
