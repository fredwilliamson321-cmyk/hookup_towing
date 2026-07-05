import { NextRequest } from "next/server";
import { requireRole } from "@/lib/auth/requireRole";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildAdminCounts, listAdminTowRequests } from "@/lib/server/repositories/towRequestsRepository";
import { jsonError, jsonOk, errorMessage } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const warnings: string[] = [];

  try {
    const auth = await requireRole(["admin", "super_admin"]);
    if (!auth.ok) return auth.response;

    const status = req.nextUrl.searchParams.get("status");
    const limitParam = Number(req.nextUrl.searchParams.get("limit") || "150");
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 10), 300) : 150;

    const admin = createAdminClient();
    const result = await listAdminTowRequests(admin, { status, limit, warnings });

    if (result.error) {
      return jsonError(`Could not load tow_requests table: ${result.error.message}`, 500, { warnings });
    }

    const requests = result.data ?? [];
    return jsonOk({ requests, counts: buildAdminCounts(requests), warnings });
  } catch (error) {
    return jsonError(errorMessage(error, "Could not load requests."), 500, { warnings });
  }
}
