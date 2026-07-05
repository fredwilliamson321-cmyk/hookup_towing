# v20 Performance Engineering Report

## Production data-flow summary

The app has three live views over the same towing job record:

1. Customer/requester creates a `tow_requests` row and receives a tracking token/code.
2. Driver dashboard reads available jobs, accepts one active job, pushes GPS updates to `driver_profiles`, and advances the tow status.
3. Admin dispatch reads requests, drivers, applications, and partner mechanics, then assigns/reassigns jobs or updates status.
4. Tracking pages poll the tracking API and render driver/customer/mechanic information plus map state.

The highest-traffic paths are `/request`, `/track/[id]`, `/driver/dashboard`, and `/admin/dashboard`.

## Bottlenecks found

- Admin dashboard performed four separate HTTP requests on every refresh cycle.
- Realtime database events could trigger several full dashboard reloads in quick succession.
- Polling used `setInterval`, allowing overlapping fetches if the network was slow.
- Polling continued in background tabs, wasting browser/network/server resources.
- Geocoding could fire repeated requests for the same address text and did not abort stale searches when the user kept typing.
- Reverse geocoding map pins had no client cache.
- Leaflet markers recreated icon objects repeatedly and refit the map on every tiny movement.
- Admin request/driver repository queries selected `*`, moving unnecessary columns over the network.
- Admin driver enrichment scanned active jobs without restricting to the loaded drivers.

## Fixes applied

- Added `/api/admin/dispatch` aggregate endpoint to load the dispatch dashboard in one HTTP round-trip.
- Reduced admin dashboard polling from 10s to 15s and kept Supabase realtime as the faster update path.
- Rebuilt `usePolling` to avoid overlapping requests, pause hidden tabs, and resume on visibility change.
- Debounced `useSupabaseRefresh` so bursts of database updates trigger one refresh instead of many.
- Added `apiFetch` timeout handling and abort propagation.
- Added geocoding and reverse-geocoding TTL caches.
- Added abortable address autocomplete requests.
- Optimized `LiveMap` with icon caching, `React.memo`, `preferCanvas`, idle tile updates, marker cleanup, and bounds-change guards.
- Replaced wide `select("*")` admin queries with narrower projections.
- Restricted active-job enrichment to the drivers being displayed.

## Remaining scalability recommendations

For a true high-scale production launch, the next step is not more React polish. The next step is moving dispatch-critical operations into database RPCs:

- `accept_pending_job(request_id, driver_id)` should be a single transactional RPC.
- `assign_driver(request_id, driver_id)` should be a single transactional RPC.
- Driver location writes should be rate-limited server-side.
- Add indexes on `tow_requests(status, requested_at)`, `tow_requests(driver_id, status)`, `tow_requests(tracking_code)`, `tow_requests(tracking_token)`, `driver_profiles(status, is_online)`, and `driver_profiles(location_updated_at)`.
- Add a dedicated read model or materialized view for the admin dispatch board once request volume grows.
- Replace external Nominatim with Google Places/Mapbox/Places API for production-grade geocoding rate limits and SLA.
