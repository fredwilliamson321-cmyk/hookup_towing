import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ACTIVE_REQUEST_STATUSES,
  ACTIVE_DRIVER_JOB_STATUSES,
  isRequestStatus,
  isTerminalRequestStatus,
  quoteTowPriceGhs,
  roundKm,
  resetAssignmentFields,
  timestampUpdateForStatus,
  type RequestStatus,
} from "@/lib/domain/towing";
import { haversineKm } from "@/lib/geo";
import { generateTrackingCode, generateTrackingToken, normalizePhone, isUuid } from "@/lib/tracking";

export type AdminClient = ReturnType<typeof createAdminClient>;
type Row = Record<string, any>;

function asString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asNumber(value: unknown) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function isUniqueTrackingCollision(message?: string | null) {
  return /duplicate key|unique constraint|tracking_code|tracking_token/i.test(String(message ?? ""));
}

function isSchemaDriftError(message?: string | null) {
  return /customer_name|customer_phone|tracking_code|tracking_token|destination_type|destination_place_name|destination_notes|partner_mechanic_id|column|schema cache/i.test(
    String(message ?? "")
  );
}

const ADMIN_TOW_REQUEST_SELECT = [
  "id",
  "customer_id",
  "customer_name",
  "customer_phone",
  "driver_id",
  "status",
  "pickup_address",
  "dropoff_address",
  "destination_type",
  "destination_place_name",
  "destination_notes",
  "partner_mechanic_id",
  "car_type",
  "fault_type_id",
  "notes",
  "distance_km",
  "quoted_price_ghs",
  "final_price_ghs",
  "requested_at",
  "accepted_at",
  "arrived_at",
  "towing_started_at",
  "completed_at",
  "cancelled_at",
].join(",");

const TRACKING_TOW_REQUEST_SELECT = [
  "id",
  "customer_id",
  "customer_name",
  "customer_phone",
  "driver_id",
  "status",
  "tracking_code",
  "tracking_token",
  "pickup_address",
  "dropoff_address",
  "destination_type",
  "destination_place_name",
  "destination_notes",
  "partner_mechanic_id",
  "car_type",
  "fault_type_id",
  "notes",
  "distance_km",
  "quoted_price_ghs",
  "final_price_ghs",
  "requested_at",
  "accepted_at",
  "arrived_at",
  "towing_started_at",
  "completed_at",
  "cancelled_at",
].join(",");

export async function createTowRequest(
  admin: AdminClient,
  input: {
    customerId: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
    pickup: { lat: number; lng: number; address: string };
    dropoff: { lat: number; lng: number; address: string };
    car_type: string;
    fault_type_id: number;
    notes?: string;
    destination_type?: string;
    destination_place_name?: string;
    destination_notes?: string;
    partner_mechanic_id?: string | number | null;
  }
) {
  const distanceKm = roundKm(haversineKm(input.pickup.lat, input.pickup.lng, input.dropoff.lat, input.dropoff.lng));

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const insertPayload: Record<string, unknown> = {
      customer_id: input.customerId,
      customer_name: input.customerName || null,
      customer_phone: input.customerPhone || null,
      customer_phone_normalized: input.customerPhone ? normalizePhone(input.customerPhone) : null,
      tracking_code: generateTrackingCode(),
      tracking_token: generateTrackingToken(),
      pickup_location: `SRID=4326;POINT(${input.pickup.lng} ${input.pickup.lat})`,
      pickup_address: input.pickup.address,
      dropoff_location: `SRID=4326;POINT(${input.dropoff.lng} ${input.dropoff.lat})`,
      dropoff_address: input.dropoff.address,
      car_type: input.car_type,
      fault_type_id: input.fault_type_id,
      notes: input.notes || null,
      distance_km: distanceKm,
      quoted_price_ghs: quoteTowPriceGhs(distanceKm),
      status: "pending",
      destination_type: input.destination_type ?? "custom",
      destination_place_name: input.destination_place_name || null,
      destination_notes: input.destination_notes || null,
      partner_mechanic_id: input.partner_mechanic_id ?? null,
    };

    const result = await admin.from("tow_requests").insert(insertPayload).select().single();
    if (!result.error) return result;

    if (isUniqueTrackingCollision(result.error.message) && attempt < 2) continue;

    // Guest tracking and recovery are now core product behavior. Creating a tow
    // without tracking_code/tracking_token silently breaks recovery, so do not
    // fallback to an untrackable insert. Surface a clear repair instruction.
    if (isSchemaDriftError(result.error.message)) {
      return {
        data: null,
        error: {
          ...result.error,
          message:
            "The tow request database is missing required tracking/destination columns. Run supabase/repair_v19_production.sql, then try again.",
        },
      };
    }

    return result;
  }

  return { data: null, error: { message: "Could not generate a unique tracking code. Please try again.", status: 500 } };
}

export async function listCustomerTowRequests(supabase: any, customerId: string) {
  return supabase
    .from("tow_requests")
    .select("*, fault_types(label)")
    .eq("customer_id", customerId)
    .order("requested_at", { ascending: false });
}

export async function cancelCustomerPendingRequest(
  admin: AdminClient,
  input: { requestId: string; customerId: string; reason?: string }
) {
  return admin
    .from("tow_requests")
    .update({
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      cancel_reason: input.reason ?? null,
    })
    .eq("id", input.requestId)
    .eq("customer_id", input.customerId)
    .eq("status", "pending")
    .select()
    .single();
}

export async function getDriverJob(admin: AdminClient, requestId: string) {
  const result = await admin
    .from("tow_requests")
    .select("*, customer:customer_id(full_name, phone), fault_types(label), partner_mechanics(name, phone, address, area, services)")
    .eq("id", requestId)
    .single();

  if (result.error && /partner_mechanics|relationship|schema cache/i.test(result.error.message)) {
    return admin
      .from("tow_requests")
      .select("*, customer:customer_id(full_name, phone), fault_types(label)")
      .eq("id", requestId)
      .single();
  }

  return result;
}

export async function listAvailableDriverJobs(admin: AdminClient) {
  const result = await admin
    .from("tow_requests")
    .select("id, pickup_address, dropoff_address, car_type, distance_km, quoted_price_ghs, requested_at, destination_type, destination_place_name, partner_mechanic_id, fault_types(label), partner_mechanics(name, phone, address, area)")
    .eq("status", "pending")
    .order("requested_at", { ascending: true })
    .limit(20);

  if (result.error && /destination_type|destination_place_name|partner_mechanic_id|partner_mechanics|relationship|schema cache|column/i.test(result.error.message)) {
    return admin
      .from("tow_requests")
      .select("id, pickup_address, dropoff_address, car_type, distance_km, quoted_price_ghs, requested_at, fault_types(label)")
      .eq("status", "pending")
      .order("requested_at", { ascending: true })
      .limit(20);
  }

  return result;
}

export async function acceptPendingJob(admin: AdminClient, requestId: string, driverId: string) {
  const { data: activeJob, error: activeJobError } = await findActiveJobForDriver(admin, driverId);
  if (activeJobError) return { data: null, error: activeJobError };
  if (activeJob) return { data: null, error: { message: "Complete your active tow before accepting another job.", status: 409 } };

  const result = await admin
    .from("tow_requests")
    .update({ driver_id: driverId, status: "accepted", accepted_at: new Date().toISOString() })
    .eq("id", requestId)
    .eq("status", "pending")
    .select()
    .single();

  if (result.error && /active_driver_single_job_idx|duplicate key|unique constraint/i.test(result.error.message)) {
    return { data: null, error: { message: "Complete your active tow before accepting another job.", status: 409 } };
  }

  return result;
}

export async function findActiveJobForDriver(admin: AdminClient, driverId: string) {
  return admin
    .from("tow_requests")
    .select("id, status")
    .eq("driver_id", driverId)
    .in("status", ACTIVE_DRIVER_JOB_STATUSES)
    .order("requested_at", { ascending: false })
    .limit(1)
    .maybeSingle();
}

export async function updateDriverJobStatus(
  admin: AdminClient,
  input: { requestId: string; driverId: string; status: RequestStatus }
) {
  return admin
    .from("tow_requests")
    .update({ status: input.status, ...timestampUpdateForStatus(input.status) })
    .eq("id", input.requestId)
    .eq("driver_id", input.driverId)
    .select()
    .single();
}

export async function getTowRequestById(admin: AdminClient, requestId: string): Promise<any> {
  return admin.from("tow_requests").select(ADMIN_TOW_REQUEST_SELECT).eq("id", requestId).single();
}

export async function listAdminTowRequests(
  admin: AdminClient,
  input: { status?: string | null; limit: number; warnings: string[] }
) {
  let query = admin.from("tow_requests").select(ADMIN_TOW_REQUEST_SELECT).limit(input.limit);
  if (input.status && isRequestStatus(input.status)) query = query.eq("status", input.status);

  let result = await query.order("requested_at", { ascending: false });
  if (result.error && /requested_at|column/i.test(result.error.message)) {
    input.warnings.push(`requested_at ordering skipped: ${result.error.message}`);
    result = await query;
  }

  if (result.error) return result;

  const requests = await enrichTowRequests(admin, result.data ?? [], input.warnings);
  return { ...result, data: requests };
}

async function enrichTowRequests(admin: AdminClient, rows: Row[], warnings: string[]) {
  const profileIds = Array.from(
    new Set(rows.flatMap((row) => [asString(row.customer_id), asString(row.driver_id)]).filter(Boolean) as string[])
  );
  const faultIds = Array.from(
    new Set(rows.map((row) => asNumber(row.fault_type_id)).filter((value): value is number => typeof value === "number"))
  );
  const partnerMechanicIds = Array.from(
    new Set(
      rows
        .map((row) => (row.partner_mechanic_id == null ? null : String(row.partner_mechanic_id)))
        .filter((value): value is string => typeof value === "string" && value.length > 0)
    )
  );

  const profileById = new Map<string, { full_name?: string | null; phone?: string | null }>();
  if (profileIds.length) {
    const { data, error } = await admin.from("profiles").select("id, full_name, phone").in("id", profileIds);
    if (error) warnings.push(`profiles lookup skipped: ${error.message}`);
    else for (const profile of data ?? []) profileById.set(profile.id, profile);
  }

  const faultById = new Map<number, { label?: string | null }>();
  if (faultIds.length) {
    const { data, error } = await admin.from("fault_types").select("id, label").in("id", faultIds);
    if (error) warnings.push(`fault_types lookup skipped: ${error.message}`);
    else for (const fault of data ?? []) faultById.set(Number(fault.id), fault);
  }

  const mechanicById = new Map<string, Record<string, unknown>>();
  if (partnerMechanicIds.length) {
    const { data, error } = await admin
      .from("partner_mechanics")
      .select("id, name, phone, address, area, services")
      .in("id", partnerMechanicIds);
    if (error) warnings.push(`partner_mechanics lookup skipped: ${error.message}`);
    else for (const mechanic of data ?? []) mechanicById.set(String(mechanic.id), mechanic);
  }

  return rows.map((row) => ({
    ...row,
    customer: row.customer_id ? profileById.get(String(row.customer_id)) ?? { full_name: row.customer_name ?? "Customer", phone: row.customer_phone ?? null } : { full_name: row.customer_name ?? "Guest customer", phone: row.customer_phone ?? null },
    driver: row.driver_id ? profileById.get(String(row.driver_id)) ?? null : null,
    fault_types: row.fault_type_id ? faultById.get(Number(row.fault_type_id)) ?? null : null,
    partner_mechanics: row.partner_mechanic_id ? mechanicById.get(String(row.partner_mechanic_id)) ?? null : null,
  }));
}

export async function getTrackingPayload(admin: AdminClient, identifier: string, user?: { id: string } | null, userRole?: string | null) {
  const lookupColumn = isUuid(identifier) ? "id" : "tracking_token";
  const { data: rawRow, error } = await admin.from("tow_requests").select(TRACKING_TOW_REQUEST_SELECT).eq(lookupColumn, identifier).maybeSingle();
  const row = rawRow as Row | null;
  if (error) return { data: null, error };
  if (!row) return { data: null, error: { message: "Tracking record not found.", status: 404 } };

  const hasTokenAccess = !isUuid(identifier) && row.tracking_token === identifier;
  const isParticipant = Boolean(user && (row.customer_id === user.id || row.driver_id === user.id));
  const isAdmin = userRole === "admin" || userRole === "super_admin";
  if (!hasTokenAccess && !isParticipant && !isAdmin) {
    return { data: null, error: { message: "Not allowed to view this tow request.", status: user ? 403 : 401 } };
  }

  const enriched = (await enrichTowRequests(admin, [row], [])).at(0) ?? row;
  let driverProfile: any = null;
  if (row.driver_id) {
    const { data } = await admin
      .from("driver_profiles")
      .select("truck_plate_number, truck_type, rating_avg, rating_count, current_location, location_updated_at")
      .eq("user_id", row.driver_id)
      .maybeSingle();
    driverProfile = data ?? null;
  }

  return { data: { ...enriched, driver_profile: driverProfile }, error: null };
}

export async function lookupTrackingByPhoneCode(admin: AdminClient, input: { phone: string; trackingCode: string }) {
  const phone = normalizePhone(input.phone);
  const code = input.trackingCode.trim().toUpperCase();
  const { data, error } = await admin
    .from("tow_requests")
    .select("id, tracking_token, tracking_code, customer_phone, customer_phone_normalized, status, pickup_address, dropoff_address, requested_at")
    .eq("tracking_code", code)
    .limit(5);
  if (error) return { data: null, error };
  const match = (data ?? []).find((row: any) => normalizePhone(row.customer_phone_normalized ?? row.customer_phone) === phone);
  if (!match) return { data: null, error: { message: "No tow request matched that phone number and tracking code.", status: 404 } };
  if (!match.tracking_token) return { data: null, error: { message: "This request is missing a secure tracking link. Contact dispatch with the tracking code.", status: 409 } };
  return { data: match, error: null };
}

export async function cancelTrackedPendingRequest(
  admin: AdminClient,
  input: { identifier: string; user?: { id: string } | null; userRole?: string | null; reason?: string }
) {
  const lookupColumn = isUuid(input.identifier) ? "id" : "tracking_token";
  const { data: rawExisting, error: readError } = await admin
    .from("tow_requests")
    .select("id, tracking_token, customer_id, driver_id, status")
    .eq(lookupColumn, input.identifier)
    .maybeSingle();
  const existing = rawExisting as Row | null;

  if (readError) return { data: null, error: readError };
  if (!existing) return { data: null, error: { message: "Tracking record not found.", status: 404 } };
  if (existing.status !== "pending") return { data: null, error: { message: "Unable to cancel — request may already be assigned.", status: 409 } };

  const hasTokenAccess = !isUuid(input.identifier) && existing.tracking_token === input.identifier;
  const isParticipant = Boolean(input.user && (existing.customer_id === input.user.id || existing.driver_id === input.user.id));
  const isAdmin = input.userRole === "admin" || input.userRole === "super_admin";
  if (!hasTokenAccess && !isParticipant && !isAdmin) {
    return { data: null, error: { message: "Not allowed to cancel this tow request.", status: input.user ? 403 : 401 } };
  }

  return admin
    .from("tow_requests")
    .update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancel_reason: input.reason ?? "Cancelled by requester." })
    .eq("id", existing.id)
    .eq("status", "pending")
    .select()
    .single();
}

export function buildAdminCounts(requests: Row[]) {
  return requests.reduce(
    (acc: Record<string, number>, row: Row) => {
      const rowStatus = typeof row.status === "string" ? row.status : "unknown";
      acc.total += 1;
      acc[rowStatus] = (acc[rowStatus] ?? 0) + 1;
      if (ACTIVE_REQUEST_STATUSES.includes(rowStatus as RequestStatus)) acc.active += 1;
      return acc;
    },
    { total: 0, active: 0, pending: 0, accepted: 0, arrived: 0, towing: 0, completed: 0, cancelled: 0 }
  );
}

export async function assignDriverToRequest(
  admin: AdminClient,
  input: { requestId: string; driverId: string }
) {
  const { data: rawRequest, error: requestError } = await getTowRequestById(admin, input.requestId);
  const request = rawRequest as Row | null;
  if (requestError || !request) return { data: null, error: { message: "Request not found.", status: 404 } };
  if (isTerminalRequestStatus(request.status)) {
    return { data: null, error: { message: "Completed or cancelled jobs cannot be assigned.", status: 409 } };
  }

  const { data: busyJob, error: busyError } = await admin
    .from("tow_requests")
    .select("id, status")
    .eq("driver_id", input.driverId)
    .in("status", ACTIVE_DRIVER_JOB_STATUSES)
    .neq("id", input.requestId)
    .maybeSingle();

  if (busyError) return { data: null, error: { message: busyError.message, status: 500 } };
  if (busyJob) return { data: null, error: { message: "This driver is already handling another active job.", status: 409 } };

  const now = new Date().toISOString();
  const update: Record<string, string | null> = { driver_id: input.driverId, status: "accepted" };
  if (!request.accepted_at) update.accepted_at = now;

  const updated = await admin.from("tow_requests").update(update).eq("id", input.requestId).select(ADMIN_TOW_REQUEST_SELECT).single();
  if (updated.error) {
    const status = /active_driver_single_job_idx|duplicate key|unique constraint/i.test(updated.error.message) ? 409 : 500;
    const message = status === 409 ? "This driver is already handling another active job." : updated.error.message;
    return { data: null, error: { message, status } };
  }

  await admin
    .from("notifications")
    .insert([
      {
        user_id: input.driverId,
        title: "New tow job assigned",
        body: `Pickup: ${request.pickup_address ?? "pickup"}. Destination: ${request.dropoff_address ?? "destination"}.`,
        request_id: input.requestId,
      },
      ...(request.customer_id
        ? [
            {
              user_id: request.customer_id,
              title: "Driver assigned",
              body: "A tow driver has been assigned and is on the way.",
              request_id: input.requestId,
            },
          ]
        : []),
    ])
    .then(() => null);

  return { data: updated.data, error: null };
}

export async function adminUpdateRequestStatus(
  admin: AdminClient,
  input: { requestId: string; status: RequestStatus; clearDriver?: boolean; cancelReason?: string }
) {
  const update: Record<string, unknown> = { status: input.status };

  if (input.status === "pending" || input.clearDriver) Object.assign(update, resetAssignmentFields());
  Object.assign(update, timestampUpdateForStatus(input.status));

  if (input.status === "cancelled") {
    update.cancel_reason = input.cancelReason || "Cancelled by admin dispatch.";
  }

  return admin.from("tow_requests").update(update).eq("id", input.requestId).select(ADMIN_TOW_REQUEST_SELECT).single();
}

export async function listDriverJobHistory(admin: AdminClient, driverId: string, limit = 30) {
  const result = await admin
    .from("tow_requests")
    .select("id, status, pickup_address, dropoff_address, destination_type, destination_place_name, car_type, distance_km, quoted_price_ghs, final_price_ghs, requested_at, completed_at, cancelled_at, fault_types(label), partner_mechanics(name, phone, address, area)")
    .eq("driver_id", driverId)
    .in("status", ["completed", "cancelled"])
    .order("requested_at", { ascending: false })
    .limit(limit);

  if (result.error && /destination_type|destination_place_name|partner_mechanics|relationship|schema cache|column/i.test(result.error.message)) {
    return admin
      .from("tow_requests")
      .select("id, status, pickup_address, dropoff_address, car_type, distance_km, quoted_price_ghs, final_price_ghs, requested_at, completed_at, cancelled_at, fault_types(label)")
      .eq("driver_id", driverId)
      .in("status", ["completed", "cancelled"])
      .order("requested_at", { ascending: false })
      .limit(limit);
  }

  return result;
}

export async function getDriverEarningsSummary(admin: AdminClient, driverId: string) {
  const { data, error } = await admin
    .from("tow_requests")
    .select("id, status, quoted_price_ghs, final_price_ghs, completed_at, requested_at")
    .eq("driver_id", driverId)
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .limit(200);

  if (error) return { data: null, error };

  const todayKey = new Date().toISOString().slice(0, 10);
  const jobs = data ?? [];
  const totalGross = jobs.reduce((sum: number, job: any) => sum + Number(job.final_price_ghs ?? job.quoted_price_ghs ?? 0), 0);
  const todayJobs = jobs.filter((job: any) => String(job.completed_at ?? job.requested_at ?? "").startsWith(todayKey));
  const todayGross = todayJobs.reduce((sum: number, job: any) => sum + Number(job.final_price_ghs ?? job.quoted_price_ghs ?? 0), 0);

  return {
    data: {
      completed_jobs: jobs.length,
      today_jobs: todayJobs.length,
      total_gross_ghs: Math.round(totalGross * 100) / 100,
      today_gross_ghs: Math.round(todayGross * 100) / 100,
      estimated_platform_fee_ghs: Math.round(totalGross * 0.2 * 100) / 100,
      estimated_driver_share_ghs: Math.round(totalGross * 0.8 * 100) / 100,
    },
    error: null,
  };
}
