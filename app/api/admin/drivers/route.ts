import { NextRequest } from "next/server";
import { requireRole } from "@/lib/auth/requireRole";
import { createAdminClient } from "@/lib/supabase/admin";
import { listDriversForAdmin } from "@/lib/server/repositories/driversRepository";
import { jsonError, jsonOk, errorMessage } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const warnings: string[] = [];

  try {
    const auth = await requireRole(["admin", "super_admin"]);
    if (!auth.ok) return auth.response;

    const admin = createAdminClient();
    const result = await listDriversForAdmin(admin, {
      status: req.nextUrl.searchParams.get("status"),
      online: req.nextUrl.searchParams.get("online"),
      warnings,
    });

    if (result.error) {
      return jsonError(`Could not load driver_profiles table: ${result.error.message}`, 500, { warnings });
    }

    return jsonOk({ drivers: result.data ?? [], warnings });
  } catch (error) {
    return jsonError(errorMessage(error, "Could not load driver records."), 500, { warnings });
  }
}
