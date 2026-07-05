import { NextRequest } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { jsonError, jsonOk } from "@/lib/server/api";
import { isAdminRole, landingForRole } from "@/lib/domain/access";


export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const intent = req.nextUrl.searchParams.get("intent") || "auto";
  const role = auth.profile.role;
  if (intent === "admin" && !isAdminRole(role)) return jsonError("Admin access required. This account is not marked as admin or super_admin.", 403);
  if (intent === "driver") {
    if (role !== "driver") {
      const { data: application } = await createAdminClient().from("driver_profiles").select("status").eq("user_id", auth.user.id).maybeSingle();
      if (!application) return jsonOk({ role, landing: "/driver/register", message: "Driver application required." });
    }
    return jsonOk({ role, landing: "/driver/dashboard" });
  }
  if (intent === "customer") return jsonOk({ role, landing: "/customer/dashboard" });
  return jsonOk({ role, landing: landingForRole(role) });
}
