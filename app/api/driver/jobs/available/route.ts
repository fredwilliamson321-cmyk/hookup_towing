import { requireRole } from "@/lib/auth/requireRole";
import { createAdminClient } from "@/lib/supabase/admin";
import { getDriverProfile } from "@/lib/server/repositories/driversRepository";
import { listAvailableDriverJobs } from "@/lib/server/repositories/towRequestsRepository";
import { jsonError, jsonOk } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function GET() {
  const auth = await requireRole(["driver"]);
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const { data: driver, error: driverError } = await getDriverProfile(admin, auth.user.id, "status, is_online");
  if (driverError) return jsonError(driverError.message, 500);
  const driverRow = driver as any;
  if (driverRow?.status !== "approved") return jsonError("Driver not approved", 403);
  if (!driverRow.is_online) return jsonOk({ jobs: [] });

  const { data, error } = await listAvailableDriverJobs(admin);
  if (error) return jsonError(error.message, 500);
  return jsonOk({ jobs: data ?? [] });
}
