-- ============================================================================
-- HOOK UP TOWING SERVICES — destination choices + partner mechanics
-- Run this once after the core schema/repair files.
-- ============================================================================

create table if not exists public.partner_mechanics (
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

alter table public.partner_mechanics
  add column if not exists name text,
  add column if not exists phone text,
  add column if not exists address text,
  add column if not exists area text,
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists services text[] not null default '{}',
  add column if not exists is_active boolean not null default true,
  add column if not exists is_featured boolean not null default false,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.tow_requests
  add column if not exists destination_type text not null default 'custom'
    check (destination_type in ('custom', 'nearby_mechanic', 'partner_mechanic', 'home', 'dealership', 'workshop')),
  add column if not exists destination_place_name text,
  add column if not exists destination_notes text,
  add column if not exists partner_mechanic_id bigint references public.partner_mechanics(id);

create index if not exists partner_mechanics_active_idx on public.partner_mechanics (is_active, is_featured);
create index if not exists tow_requests_destination_type_idx on public.tow_requests (destination_type);
create index if not exists tow_requests_partner_mechanic_idx on public.tow_requests (partner_mechanic_id);

insert into public.partner_mechanics (name, phone, address, area, latitude, longitude, services, is_active, is_featured)
select * from (values
  ('Demo Partner Mechanic - Accra Central', '0240000000', 'Accra Central, Greater Accra', 'Accra Central', 5.5560, -0.1969, array['General repairs', 'Diagnostics', 'Towing receiving point'], true, true),
  ('Demo Partner Mechanic - East Legon', '0240000001', 'East Legon, Accra', 'East Legon', 5.6500, -0.1500, array['Electrical repairs', 'Battery', 'Diagnostics'], true, true),
  ('Demo Partner Mechanic - Tema', '0240000002', 'Tema Community 1, Greater Accra', 'Tema', 5.6698, -0.0166, array['General repairs', 'Tyres', 'Recovery'], true, false)
) as seed(name, phone, address, area, latitude, longitude, services, is_active, is_featured)
where not exists (select 1 from public.partner_mechanics pm where pm.name = seed.name and pm.address = seed.address);

alter table public.partner_mechanics enable row level security;
drop policy if exists "Partner mechanics are viewable" on public.partner_mechanics;
create policy "Partner mechanics are viewable" on public.partner_mechanics
  for select to authenticated using (is_active = true or public.is_admin());
drop policy if exists "Admins manage partner mechanics" on public.partner_mechanics;
create policy "Admins manage partner mechanics" on public.partner_mechanics
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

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
  left join public.partner_mechanics pm on pm.id = r.partner_mechanic_id
  where r.id = p_request_id
    and (r.customer_id = auth.uid() or r.driver_id = auth.uid() or public.is_admin());
$$;

select 'destination and partner mechanic migration complete' as result;
