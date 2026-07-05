-- Quick health check after running repair_v16_production.sql
select 'profiles.role' as check_name, exists (
  select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='role'
) as ok
union all
select 'driver_profiles KYC', exists (
  select 1 from information_schema.columns where table_schema='public' and table_name='driver_profiles' and column_name='ghana_card_number'
)
union all
select 'partner_mechanics.area', exists (
  select 1 from information_schema.columns where table_schema='public' and table_name='partner_mechanics' and column_name='area'
)
union all
select 'tow_requests.destination_type', exists (
  select 1 from information_schema.columns where table_schema='public' and table_name='tow_requests' and column_name='destination_type'
)
union all
select 'tracking RPC', exists (
  select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='get_request_tracking'
);
