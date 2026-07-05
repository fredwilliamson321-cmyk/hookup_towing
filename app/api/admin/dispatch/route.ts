import { NextRequest } from "next/server";
import { requireRole } from "@/lib/auth/requireRole";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildAdminCounts, listAdminTowRequests } from "@/lib/server/repositories/towRequestsRepository";
import { listDriversForAdmin } from "@/lib/server/repositories/driversRepository";
import { listPartnerMechanicsForAdmin } from "@/lib/server/repositories/partnerMechanicsRepository";
import { errorMessage, jsonError, jsonOk } from "@/lib/server/api";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const warnings: string[] = [];

  try {
    const auth = await requireRole(["admin", "super_admin"]);
    if (!auth.ok) return auth.response;

    const limitParam = Number(req.nextUrl.searchParams.get("limit") || "200");
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 20), 300) : 200;
    const admin = createAdminClient();

    const [requestsResult, driversResult, mechanicsResult] = await Promise.all([
      listAdminTowRequests(admin, { status: null, limit, warnings }),
      listDriversForAdmin(admin, { status: null, online: null, warnings }),
      listPartnerMechanicsForAdmin(admin),
    ]);

    if (requestsResult.error) {
      return jsonError(`Could not load tow_requests table: ${requestsResult.error.message}`, 500, { warnings });
    }
    if (driversResult.error) {
      return jsonError(`Could not load driver_profiles table: ${driversResult.error.message}`, 500, { warnings });
    }
    if (mechanicsResult.error) {
      warnings.push(`partner mechanics lookup skipped: ${mechanicsResult.error.message}`);
    }

    const requests = requestsResult.data ?? [];
    const drivers = driversResult.data ?? [];

    return jsonOk({
      requests,
      drivers: drivers.filter((driver: any) => driver.status === "approved"),
      pending_drivers: drivers.filter((driver: any) => driver.status === "pending"),
      mechanics: mechanicsResult.data ?? [],
      counts: buildAdminCounts(requests),
      warnings,
    });
  } catch (error) {
    return jsonError(errorMessage(error, "Could not load dispatch dashboard."), 500, { warnings });
  }
}
