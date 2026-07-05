import { NextRequest } from "next/server";
import { requireRole } from "@/lib/auth/requireRole";
import { createAdminClient } from "@/lib/supabase/admin";
import { DriverApprovalSchema } from "@/lib/validation/towingSchemas";
import { approveOrRejectDriver } from "@/lib/server/repositories/driversRepository";
import { jsonError, jsonOk, parseJson } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["admin", "super_admin"]);
  if (!auth.ok) return auth.response;

  const parsed = await parseJson(req, DriverApprovalSchema);
  if (!parsed.ok) return parsed.response;

  const { data, error } = await approveOrRejectDriver(createAdminClient(), {
    driverId: params.id,
    adminId: auth.user.id,
    decision: parsed.data.decision,
    reason: parsed.data.reason,
  });

  if (error) return jsonError(error.message, 500);
  return jsonOk({ driver: data });
}
