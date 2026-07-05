import { NextRequest } from "next/server";
import { requireRole } from "@/lib/auth/requireRole";
import { createAdminClient } from "@/lib/supabase/admin";
import { AssignDriverSchema } from "@/lib/validation/towingSchemas";
import { getDriverProfile } from "@/lib/server/repositories/driversRepository";
import { assignDriverToRequest } from "@/lib/server/repositories/towRequestsRepository";
import { jsonError, jsonOk, parseJson } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["admin", "super_admin"]);
  if (!auth.ok) return auth.response;

  const parsed = await parseJson(req, AssignDriverSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();
  const { data: driver, error: driverError } = await getDriverProfile(admin, parsed.data.driver_id);
  if (driverError || !driver) return jsonError("Driver not found.", 404);
  const driverRow = driver as any;
  if (driverRow.status !== "approved") return jsonError("Only approved drivers can be assigned.", 409);

  const result = await assignDriverToRequest(admin, { requestId: params.id, driverId: parsed.data.driver_id });
  if (result.error) return jsonError(result.error.message, result.error.status);

  return jsonOk({ request: result.data });
}
