select 'tow_requests.tracking_code' as check_name, exists (
  select 1 from information_schema.columns where table_schema='public' and table_name='tow_requests' and column_name='tracking_code'
) as ok
union all
select 'tow_requests.tracking_token', exists (
  select 1 from information_schema.columns where table_schema='public' and table_name='tow_requests' and column_name='tracking_token'
)
union all
select 'tow_requests.customer_phone', exists (
  select 1 from information_schema.columns where table_schema='public' and table_name='tow_requests' and column_name='customer_phone'
)
union all
select 'preferred_destinations table', exists (
  select 1 from information_schema.tables where table_schema='public' and table_name='preferred_destinations'
)
union all
select 'partner_mechanics table', exists (
  select 1 from information_schema.tables where table_schema='public' and table_name='partner_mechanics'
)
union all
select 'get_request_tracking function', exists (
  select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='get_request_tracking'
);
