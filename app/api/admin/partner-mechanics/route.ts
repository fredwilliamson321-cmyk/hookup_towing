import { NextRequest } from "next/server";
import { requireRole } from "@/lib/auth/requireRole";
import { createAdminClient } from "@/lib/supabase/admin";
import { jsonError, jsonOk, parseJson } from "@/lib/server/api";
import { PartnerMechanicSchema } from "@/lib/validation/towingSchemas";
import { listPartnerMechanicsForAdmin, upsertPartnerMechanic } from "@/lib/server/repositories/partnerMechanicsRepository";


export const dynamic = "force-dynamic";
export async function GET() {
  const auth = await requireRole(["admin", "super_admin"]);
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const { data, error } = await listPartnerMechanicsForAdmin(admin);
  if (error) return jsonError(error.message, 500);
  return jsonOk({ mechanics: data ?? [] });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["admin", "super_admin"]);
  if (!auth.ok) return auth.response;

  const parsed = await parseJson(req, PartnerMechanicSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();
  const { data, error } = await upsertPartnerMechanic(admin, parsed.data);
  if (error) return jsonError(error.message, 500);
  return jsonOk({ mechanic: data }, { status: 201 });
}
