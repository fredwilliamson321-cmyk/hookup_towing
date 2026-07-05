import { NextRequest } from "next/server";
import { requireRole } from "@/lib/auth/requireRole";
import { createAdminClient } from "@/lib/supabase/admin";
import { DriverAvailabilitySchema } from "@/lib/validation/towingSchemas";
import { getDriverProfile, updateDriverAvailability } from "@/lib/server/repositories/driversRepository";
import { findActiveJobForDriver } from "@/lib/server/repositories/towRequestsRepository";
import { jsonError, jsonOk, parseJson } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  const auth = await requireRole(["driver"]);
  if (!auth.ok) return auth.response;

  const parsed = await parseJson(req, DriverAvailabilitySchema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();
  const { data: driver, error: driverError } = await getDriverProfile(admin, auth.user.id, "status");
  if (driverError) return jsonError(driverError.message, 500);
  const driverRow = driver as any;
  if (driverRow?.status !== "approved") return jsonError("Driver not approved", 403);

  if (parsed.data.is_online && !parsed.data.location) {
    return jsonError("GPS location is required before going online. Allow location access and try again.", 422);
  }

  if (!parsed.data.is_online) {
    const { data: activeJob, error: activeJobError } = await findActiveJobForDriver(admin, auth.user.id);
    if (activeJobError) return jsonError(activeJobError.message, 500);
    if (activeJob) return jsonError("You cannot go offline while handling an active tow. Complete or cancel the job first.", 409);
  }

  const { data, error } = await updateDriverAvailability(admin, {
    userId: auth.user.id,
    isOnline: parsed.data.is_online,
    location: parsed.data.location,
  });

  if (error) return jsonError(error.message, 500);
  return jsonOk({ driver: data });
}
