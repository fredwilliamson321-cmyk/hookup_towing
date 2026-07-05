import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/requireRole";
import { createAdminClient } from "@/lib/supabase/admin";


export const dynamic = "force-dynamic";
export async function GET() {
  const auth = await requireRole(["admin", "super_admin"]);
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const checks: Record<string, any> = {
    signed_in_as: auth.profile,
    env: {
      has_url: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
      has_anon_key: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
      has_service_role_key: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    },
    tables: {},
  };

  const tables = ["profiles", "driver_profiles", "tow_requests", "fault_types", "notifications", "partner_mechanics"];
  for (const table of tables) {
    const { data, error, count } = await admin.from(table).select("*", { count: "exact" }).limit(1);
    checks.tables[table] = error
      ? { ok: false, error: error.message }
      : { ok: true, count, sample_keys: Object.keys(data?.[0] ?? {}) };
  }

  return NextResponse.json(checks, { headers: { "Cache-Control": "no-store" } });
}
