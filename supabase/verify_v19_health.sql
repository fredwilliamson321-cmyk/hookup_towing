with required_columns as (
  select * from (values
    ('tow_requests','tracking_code'),
    ('tow_requests','tracking_token'),
    ('tow_requests','customer_phone_normalized'),
    ('tow_requests','destination_type'),
    ('tow_requests','destination_place_name'),
    ('tow_requests','partner_mechanic_id'),
    ('partner_mechanics','area'),
    ('partner_mechanics','is_featured'),
    ('driver_profiles','is_online'),
    ('driver_profiles','current_location'),
    ('driver_profiles','location_updated_at'),
    ('preferred_destinations','user_id')
  ) as t(table_name, column_name)
), column_checks as (
  select
    rc.table_name,
    rc.column_name,
    exists (
      select 1
      from information_schema.columns c
      where c.table_schema = 'public'
        and c.table_name = rc.table_name
        and c.column_name = rc.column_name
    ) as ok
  from required_columns rc
), function_checks as (
  select
    'function' as table_name,
    'get_request_tracking(uuid)' as column_name,
    exists (
      select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'get_request_tracking'
    ) as ok
), index_checks as (
  select
    'index' as table_name,
    'active_driver_single_job_idx' as column_name,
    exists (
      select 1
      from pg_indexes
      where schemaname = 'public'
        and indexname = 'active_driver_single_job_idx'
    ) as ok
), duplicate_active_driver_jobs as (
  select
    'data' as table_name,
    'no_duplicate_active_driver_jobs' as column_name,
    not exists (
      select 1
      from public.tow_requests
      where driver_id is not null
        and status in ('accepted', 'arrived', 'towing')
      group by driver_id
      having count(*) > 1
    ) as ok
)
select * from column_checks
union all select * from function_checks
union all select * from index_checks
union all select * from duplicate_active_driver_jobs
order by ok, table_name, column_name;
