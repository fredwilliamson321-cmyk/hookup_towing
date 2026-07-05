import { NextRequest } from "next/server";
import { requireRole } from "@/lib/auth/requireRole";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminRequestStatusSchema } from "@/lib/validation/towingSchemas";
import { adminUpdateRequestStatus } from "@/lib/server/repositories/towRequestsRepository";
import { jsonError, jsonOk, parseJson } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["admin", "super_admin"]);
  if (!auth.ok) return auth.response;

  const parsed = await parseJson(req, AdminRequestStatusSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();
  const { data, error } = await adminUpdateRequestStatus(admin, {
    requestId: params.id,
    status: parsed.data.status,
    clearDriver: parsed.data.clear_driver,
    cancelReason: parsed.data.cancel_reason,
  });

  if (error) return jsonError(error.message, 500);
  return jsonOk({ request: data });
}
