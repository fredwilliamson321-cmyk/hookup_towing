# v19 Production Debug Report

## Scope
This pass treats the app as a live towing dispatch system with three synchronized surfaces: customer/requester, driver, and admin dispatch.

Recent product updates preserved:
- Guest tow request and recovery
- Tracking code and secure tracking token
- Role-based customer/driver/admin login
- Customer dashboard
- Driver account dashboard
- Driver online/offline toggle
- Active-tow restriction on going offline
- Live tracking page with polling
- Driver details and ETA display
- Admin dispatch board
- Partner mechanics and nearby mechanic destination flow
- Hidden latitude/longitude with GPS/search/map pinning

## Data flow reverse-engineered
1. `/request` creates a tow request through `POST /api/requests`.
2. `createTowRequest()` computes distance/fare, generates `tracking_code` and `tracking_token`, then inserts into `tow_requests`.
3. The requester is sent to `/track/:tracking_token`.
4. `/track/:identifier` polls `GET /api/track/:identifier` every 5 seconds.
5. Driver dashboard reads `/api/driver/me`, `/api/driver/jobs/available`, accepts through `/api/driver/jobs/:id/accept`, and updates status through `/api/driver/jobs/:id/status`.
6. Admin dashboard reads `/api/admin/requests`, `/api/admin/drivers`, and `/api/admin/partner-mechanics`, then assigns/status-updates through admin APIs.
7. All views depend on the same `tow_requests` row and `driver_profiles.current_location`.

## Root causes found

### 1. Insecure public cancellation edge case
The guest cancellation route accepted both tracking tokens and raw UUID request IDs without checking whether the caller was the owner, assigned driver, admin, or holder of the secure tracking token.

Impact: a pending request could be cancelled if someone obtained or guessed the raw request ID.

Fix: `cancelTrackedPendingRequest()` now verifies one of these before cancelling:
- secure tracking token holder
- authenticated customer/driver participant
- admin/super_admin

### 2. Driver could go online without usable GPS
The driver dashboard could toggle online before it had a GPS coordinate. The watchPosition loop would try to update location later, but if permission was denied or delayed, admin dispatch could see an online driver with no reliable location.

Impact: bad ETA, bad assignment decisions, and broken ride-hailing-style experience.

Fix: going online now requires GPS first. The UI requests one immediate position before toggling online, and the API rejects `is_online=true` without location.

### 3. One driver could accept multiple active jobs under concurrency
The UI intended one active tow per driver, but the accept route did not check the driver's existing active job before accepting. Admin assignment had a pre-check, but without a database guard, two near-simultaneous writes could still race.

Impact: one tow driver could end up with multiple accepted/arrived/towing jobs.

Fix:
- Driver accept route now checks for an existing active job before assignment.
- `repair_v19_production.sql` adds a partial unique index on active jobs per driver when existing data is clean.
- Assignment/accept routes translate unique-index collisions into user-friendly 409 responses.

### 4. Tracking recovery phone matching was too weak
Phone normalization did not consistently match Ghana numbers entered as `024...`, `+23324...`, or `233024...`.

Impact: “Track My Tow” could fail even when the phone number and tracking code were correct.

Fix: `normalizePhone()` is now Ghana-aware and `repair_v19_production.sql` normalizes existing `customer_phone_normalized` data.

### 5. Request creation fallback could create untrackable guest requests
Older fallback logic removed tracking columns if the database was missing them, allowing a request to be created without a secure tracking token.

Impact: guest recovery becomes impossible, and `/track/:id` requires authentication.

Fix: request creation now fails clearly if tracking/destination columns are missing and instructs running `supabase/repair_v19_production.sql`.

## Hidden edge cases covered
- Tracking-token cancellation remains allowed for guests.
- UUID cancellation now requires auth + participant/admin authorization.
- Duplicate tracking code/token collisions retry up to 3 times.
- Notifications no longer insert a `null` customer notification for guest requests.
- Existing local Ghana phone numbers are normalized during database repair.
- Unique active-driver index is skipped safely if duplicate active jobs already exist, rather than crashing the repair script.

## Remaining risks
- Full traffic-aware ETA still needs Google Directions API, Mapbox Directions API, or OSRM. Current ETA is distance/speed estimation.
- True atomic dispatch would be strongest as a Supabase RPC transaction. v19 adds application checks plus a DB unique index, which is a strong MVP production guard.
- Driver location streaming still uses browser geolocation from the dashboard. A mobile app or PWA background location will be needed for stronger production tracking.
