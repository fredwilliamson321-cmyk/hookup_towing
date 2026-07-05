import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { ACTIVE_DRIVER_JOB_STATUSES } from "@/lib/domain/towing";

type AdminClient = ReturnType<typeof createAdminClient>;

export async function getDriverProfile(admin: AdminClient, userId: string, select = "*") {
  return admin.from("driver_profiles").select(select).eq("user_id", userId).single();
}

export async function getDriverApplication(admin: AdminClient, userId: string) {
  return admin
    .from("driver_profiles")
    .select(
      "user_id, status, rejection_reason, is_online, date_of_birth, ghana_card_number, ghana_card_photo_path, residential_address, emergency_contact_name, emergency_contact_phone, truck_plate_number, truck_type, truck_capacity_tons, license_number, license_photo_url, rating_avg, rating_count, created_at, approved_at, location_updated_at"
    )
    .eq("user_id", userId)
    .maybeSingle();
}

export async function upsertDriverApplication(
  admin: AdminClient,
  input: { userId: string; fullName: string; phone: string; application: Record<string, unknown> }
) {
  const profile = await admin.from("profiles").upsert({
    id: input.userId,
    role: "driver",
    full_name: input.fullName,
    phone: input.phone,
    updated_at: new Date().toISOString(),
  });
  if (profile.error) return { data: null, error: profile.error };

  return admin
    .from("driver_profiles")
    .upsert({ user_id: input.userId, ...input.application, status: "pending" }, { onConflict: "user_id" })
    .select()
    .single();
}

export async function updateDriverAccount(
  admin: AdminClient,
  input: { userId: string; profile: Record<string, unknown>; driver: Record<string, unknown> }
) {
  if (Object.keys(input.profile).length) {
    const { error } = await admin
      .from("profiles")
      .update({ ...input.profile, updated_at: new Date().toISOString() })
      .eq("id", input.userId);
    if (error) return { data: null, error };
  }

  if (Object.keys(input.driver).length) {
    const { error } = await admin.from("driver_profiles").update(input.driver).eq("user_id", input.userId);
    if (error) return { data: null, error };
  }

  return getDriverApplication(admin, input.userId);
}

export async function updateDriverAvailability(
  admin: AdminClient,
  input: { userId: string; isOnline: boolean; location?: { lat: number; lng: number } }
) {
  const locationUpdate = input.location
    ? {
        current_location: `SRID=4326;POINT(${input.location.lng} ${input.location.lat})`,
        location_updated_at: new Date().toISOString(),
      }
    : {};

  return admin
    .from("driver_profiles")
    .update({ is_online: input.isOnline, ...locationUpdate })
    .eq("user_id", input.userId)
    .select("status, is_online, location_updated_at")
    .single();
}

export async function listDriversForAdmin(
  admin: AdminClient,
  input: { status?: string | null; online?: string | null; warnings: string[] }
) {
  let query = admin
    .from("driver_profiles")
    .select(
      "user_id,status,rejection_reason,is_online,residential_address,emergency_contact_name,emergency_contact_phone,truck_plate_number,truck_type,truck_capacity_tons,license_number,rating_avg,rating_count,created_at,approved_at,location_updated_at"
    );

  if (input.status) query = query.eq("status", input.status);
  if (input.online === "true") query = query.eq("is_online", true);
  if (input.online === "false") query = query.eq("is_online", false);

  let result = await query.order("is_online", { ascending: false }).order("created_at", { ascending: false });
  if (result.error && /is_online|created_at|column/i.test(result.error.message)) {
    input.warnings.push(`driver ordering skipped: ${result.error.message}`);
    result = await query;
  }

  if (result.error) return result;

  const drivers = result.data ?? [];
  const enriched = await enrichDrivers(admin, drivers, input.warnings);
  return { ...result, data: enriched };
}

async function enrichDrivers(admin: AdminClient, drivers: any[], warnings: string[]) {
  const driverIds = Array.from(new Set(drivers.map((driver: any) => driver.user_id).filter(Boolean)));

  const profileById = new Map<string, { full_name?: string | null; phone?: string | null }>();
  if (driverIds.length) {
    const { data: profiles, error } = await admin.from("profiles").select("id, full_name, phone").in("id", driverIds);
    if (error) warnings.push(`driver profile lookup skipped: ${error.message}`);
    else for (const profile of profiles ?? []) profileById.set(profile.id, profile);
  }

  let jobByDriver = new Map<string, any>();
  if (driverIds.length) {
    const { data: activeJobs, error: jobsError } = await admin
      .from("tow_requests")
      .select("id, driver_id, status, pickup_address, dropoff_address, quoted_price_ghs")
      .in("driver_id", driverIds)
      .in("status", ACTIVE_DRIVER_JOB_STATUSES);

    if (jobsError) warnings.push(`active job lookup skipped: ${jobsError.message}`);
    else jobByDriver = new Map((activeJobs ?? []).filter((job: any) => job.driver_id).map((job: any) => [job.driver_id, job]));
  }

  return drivers.map((driver: any) => ({
    ...driver,
    profiles: profileById.get(driver.user_id) ?? null,
    active_job: jobByDriver.get(driver.user_id) ?? null,
  }));
}

export async function approveOrRejectDriver(
  admin: AdminClient,
  input: { driverId: string; adminId: string; decision: "approve" | "reject"; reason?: string }
) {
  const now = new Date().toISOString();
  const update =
    input.decision === "approve"
      ? { status: "approved", approved_by: input.adminId, approved_at: now, rejection_reason: null }
      : { status: "rejected", rejection_reason: input.reason || "Application rejected by admin." };

  return admin.from("driver_profiles").update(update).eq("user_id", input.driverId).select().single();
}
