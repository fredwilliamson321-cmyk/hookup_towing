# Fixes Applied — v20 Performance Optimized

This build keeps v19 functionality and focuses on speed, memory usage, rendering stability, and scalability.

## Client performance

- Added timeout/abort-aware API client behavior.
- Rebuilt polling to avoid overlapping requests.
- Polling pauses while the browser tab is hidden.
- Realtime refreshes are debounced to avoid refresh storms.
- Address search now aborts stale requests as users continue typing.
- Address search results are cached for 5 minutes.
- Reverse-geocode map pin results are cached for 10 minutes.
- Leaflet map marker/icon handling is memoized and cleaned up safely.
- Map auto-fit only runs when rounded map points actually change.

## Server/API performance

- Added `GET /api/admin/dispatch` to load dashboard requests, drivers, pending applications, mechanics, and counts in one API call.
- Admin dashboard now uses the aggregate endpoint instead of four separate API calls.
- Admin request queries use explicit projected columns instead of `select("*")`.
- Admin driver queries use explicit projected columns instead of `select("*")`.
- Active job lookup for admin drivers is restricted to the displayed driver IDs.

## Validation

Confirmed locally in the container:

```bash
npm run typecheck
```

Passed.

```bash
NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy SUPABASE_SERVICE_ROLE_KEY=dummy npm run build
```

Passed.
