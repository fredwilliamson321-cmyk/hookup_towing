import { NextRequest } from "next/server";
import { jsonError, jsonOk, parseJson } from "@/lib/server/api";
import { requireUser } from "@/lib/server/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { DriverProfileUpdateSchema } from "@/lib/validation/towingSchemas";
import { getDriverApplication, updateDriverAccount } from "@/lib/server/repositories/driversRepository";
import { findActiveJobForDriver, getDriverEarningsSummary, listDriverJobHistory } from "@/lib/server/repositories/towRequestsRepository";


export const dynamic = "force-dynamic";
export async function GET() {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const { data: application, error: applicationError } = await getDriverApplication(admin, auth.user.id);
  if (applicationError) return jsonError(applicationError.message, 500);

  const { data: activeJob, error: activeJobError } = await findActiveJobForDriver(admin, auth.user.id);
  if (activeJobError) return jsonError(activeJobError.message, 500);

  const [{ data: history, error: historyError }, { data: earnings, error: earningsError }] = await Promise.all([
    listDriverJobHistory(admin, auth.user.id, 20),
    getDriverEarningsSummary(admin, auth.user.id),
  ]);

  if (historyError) return jsonError(historyError.message, 500);
  if (earningsError) return jsonError(earningsError.message, 500);

  return jsonOk({
    user: { id: auth.user.id, email: auth.user.email ?? null },
    profile: auth.profile,
    application,
    active_job: activeJob ?? null,
    history: history ?? [],
    earnings,
  });
}

export async function PUT(req: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const parsed = await parseJson(req, DriverProfileUpdateSchema);
  if (!parsed.ok) return parsed.response;

  const profile: Record<string, unknown> = {};
  const driver: Record<string, unknown> = {};

  for (const key of ["full_name", "phone"] as const) {
    if (parsed.data[key] !== undefined) profile[key] = parsed.data[key];
  }

  for (const key of [
    "residential_address",
    "emergency_contact_name",
    "emergency_contact_phone",
    "truck_plate_number",
    "truck_type",
    "truck_capacity_tons",
  ] as const) {
    if (parsed.data[key] !== undefined) driver[key] = parsed.data[key];
  }

  const admin = createAdminClient();
  const { data, error } = await updateDriverAccount(admin, { userId: auth.user.id, profile, driver });
  if (error) return jsonError(error.message, 500);

  return jsonOk({ application: data });
}
