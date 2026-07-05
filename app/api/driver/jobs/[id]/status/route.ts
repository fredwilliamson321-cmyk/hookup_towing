import { NextRequest } from "next/server";
import { requireRole } from "@/lib/auth/requireRole";
import { createAdminClient } from "@/lib/supabase/admin";
import { DriverJobStatusSchema } from "@/lib/validation/towingSchemas";
import { canDriverTransition } from "@/lib/domain/towing";
import { getTowRequestById, updateDriverJobStatus } from "@/lib/server/repositories/towRequestsRepository";
import { jsonError, jsonOk, parseJson } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["driver"]);
  if (!auth.ok) return auth.response;

  const parsed = await parseJson(req, DriverJobStatusSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();
  const { data: job, error: jobError } = await getTowRequestById(admin, params.id);
  if (jobError || !job || job.driver_id !== auth.user.id) return jsonError("Not your job", 403);

  if (!canDriverTransition(job.status, parsed.data.status)) {
    return jsonError(`Cannot move from ${job.status} to ${parsed.data.status}`, 409);
  }

  const { data, error } = await updateDriverJobStatus(admin, {
    requestId: params.id,
    driverId: auth.user.id,
    status: parsed.data.status,
  });

  if (error) return jsonError(error.message, 500);
  return jsonOk({ request: data });
}
