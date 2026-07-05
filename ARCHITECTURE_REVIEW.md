# Hook Up Towing Services — Senior Engineering Architecture Review

## 1. Reverse-engineered architecture

This is a Next.js App Router application using Supabase as the system of record.

### Frontend surfaces

- Public/customer: `/`, `/request`, `/track`, `/track/[id]`, `/login`, `/signup`, `/customer/login`, `/customer/dashboard`
- Driver: `/driver/login`, `/driver/register`, `/driver/dashboard`
- Admin: `/admin`, `/admin/dashboard`, `/admin/dispatch`, legacy hidden path `/hq-portal-7x2k`

### Backend/API surfaces

- Customer requests: `/api/requests`, `/api/track/*`, `/api/customer/dashboard`
- Driver: `/api/driver/me`, `/api/driver/status`, `/api/driver/jobs/*`, `/api/driver/register`
- Admin: `/api/admin/requests`, `/api/admin/drivers`, `/api/admin/partner-mechanics`, assignment/status endpoints
- Shared auth landing: `/api/auth/landing`

### Data flow

1. Customer submits request from `/request`.
2. API validates payload and creates one row in `tow_requests`.
3. Customer receives a tracking token/code and lands on `/track/[token]`.
4. Driver dashboard reads available pending jobs and active job state.
5. Driver accepts or admin assigns, updating the same `tow_requests` row.
6. Driver status/location updates flow through `driver_profiles` and `tow_requests`.
7. Customer tracking page and admin board refresh from the same source of truth.

Core data tables:

- `profiles`: user role/profile data
- `driver_profiles`: driver KYC, approval, online/offline, truck and current location data
- `tow_requests`: single source of truth for every job
- `partner_mechanics`: partner mechanic network
- `preferred_destinations`: customer dashboard foundation
- `notifications`: operational notifications
- `fault_types`: breakdown/issue categories

## 2. Bad architecture decisions found

### Route handlers were doing too much

Several route handlers mixed auth, validation, business rules, persistence, and response shaping. That made bugs harder to isolate. The repositories added earlier helped, but route-level patterns were still duplicated.

### Client pages had duplicated fetch/poll/realtime logic

Admin, customer, driver, and tracking pages each manually handled fetch parsing, JSON errors, intervals, and realtime subscription cleanup.

### Some API routes could be treated as static during `next build`

Several API routes lacked explicit dynamic route configuration. This created a production build risk where Next.js tried to evaluate Supabase-dependent API routes during build.

### Status workflows are centralized but not yet transactional

Status names and transitions live in the domain layer, which is good. However, driver assignment and acceptance still use normal Supabase updates instead of a database RPC transaction. That leaves a race condition if two drivers accept the same job at the same time.

### Large client components remain too large

`app/request/page.tsx`, `app/driver/dashboard/page.tsx`, and `components/AdminDispatchDashboard.tsx` are still large. This refactor improved shared helpers and split the worst one-line pages, but deeper UI modularization is still needed.

## 3. Duplicate logic identified

- Manual fetch error parsing in several client pages
- Repeated polling setup with `setInterval`
- Repeated Supabase realtime setup/cleanup
- Repeated admin-role landing/redirect logic
- Repeated panel/row markup in tracking/customer UI
- Repeated fallback handling around optional Supabase columns

## 4. Performance bottlenecks

### Admin dashboard full reload

Admin dashboard reloads requests, approved drivers, pending drivers, and mechanics together. This is acceptable for MVP but should become incremental as usage grows.

### Client polling plus realtime

Polling is reliable for MVP, but combining polling and realtime can become wasteful. The app should later use realtime as primary and polling as backup/backoff.

### N+1-style enrichment risk

The repository batches profiles/faults/mechanics fairly well, but active job lookup and driver enrichment can still become expensive as driver count grows.

### Location updates

Driver GPS updates every 10 seconds. That is fine for MVP, but it needs throttling/backoff and active-job-only tracking before scaling.

## 5. Scalability risks

- Job acceptance is not fully atomic at the database layer.
- Manual dispatch and driver assignment can conflict if the driver accepts while admin reassigns.
- Service-role Supabase client is used in APIs; it must stay server-only and role-protected.
- Admin dashboard limit is currently 200. Pagination/search will be needed.
- No background queue yet for SMS/WhatsApp/email notifications.
- No payment/payout ledger yet; quoted prices are not a real accounting system.

## 6. Maintainability issues fixed in this pass

- Added a client API wrapper: `lib/client/apiClient.ts`
- Added reusable polling hook: `lib/client/usePolling.ts`
- Added reusable Supabase realtime refresh hook: `lib/client/useSupabaseRefresh.ts`
- Centralized role landing/access helpers: `lib/domain/access.ts`
- Added shared UI details components: `components/shared/InfoPanel.tsx`
- Added shared tow progress timeline: `components/tracking/TowProgressTimeline.tsx`
- Rewrote `/track/[id]`, `/track`, and `/customer/dashboard` from compressed one-line pages into readable maintainable components.
- Refactored admin dashboard client fetches/actions to use the shared API client.
- Marked every API route as `force-dynamic` to prevent build-time Supabase evaluation.

## 7. Clean architecture breakdown

Recommended target structure:

```text
app/
  route UI and thin API handlers only
components/
  reusable presentation components
lib/client/
  browser-only API and lifecycle helpers
lib/domain/
  status machines, role/access rules, pricing constants
lib/server/
  route response helpers, auth guards, repositories
lib/server/repositories/
  Supabase access layer
lib/supabase/
  client factories and generated DB types
lib/validation/
  Zod request schemas
supabase/
  schema, migrations, repairs, verification SQL
```

## 8. Critical refactoring strategies still recommended

1. Move `acceptPendingJob` and `assignDriverToRequest` into Supabase RPC functions so driver assignment is atomic.
2. Split `app/request/page.tsx` into `LocationPicker`, `DestinationSelector`, `VehicleIssueForm`, and `RequestSummary`.
3. Split `app/driver/dashboard/page.tsx` into `DriverShell`, `DriverProfilePanel`, `ActiveJobPanel`, `AvailableJobsPanel`, `DriverEarningsPanel`, and hooks.
4. Add pagination and search to admin requests/drivers.
5. Introduce a notification outbox table for SMS/WhatsApp/email events.
6. Add a payment ledger before integrating Mobile Money/card processing.

## 9. Verification performed

- `npm run typecheck` passed.
- `npm run build` passed with dummy Supabase environment variables.

Build command used:

```bash
NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy SUPABASE_SERVICE_ROLE_KEY=dummy npm run build
```
