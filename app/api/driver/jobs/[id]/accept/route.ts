import { requireRole } from "@/lib/auth/requireRole";
import { createAdminClient } from "@/lib/supabase/admin";
import { getDriverProfile } from "@/lib/server/repositories/driversRepository";
import { acceptPendingJob } from "@/lib/server/repositories/towRequestsRepository";
import { jsonError, jsonOk } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireRole(["driver"]);
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const { data: driver, error: driverError } = await getDriverProfile(admin, auth.user.id, "status, is_online");
  if (driverError) return jsonError(driverError.message, 500);
  const driverRow = driver as any;
  if (driverRow?.status !== "approved" || !driverRow.is_online) return jsonError("Driver not eligible", 403);

  const { data, error } = await acceptPendingJob(admin, params.id, auth.user.id);
  if (error || !data) return jsonError(error?.message ?? "Job already taken", (error as any)?.status ?? 409);

  return jsonOk({ request: data });
}
