import { createAdminClient } from "@/lib/supabase/admin";
import { listActivePartnerMechanics } from "@/lib/server/repositories/partnerMechanicsRepository";
import { jsonError, jsonOk } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function GET() {
  const admin = createAdminClient();
  const { data, error } = await listActivePartnerMechanics(admin);
  if (error) return jsonError(error.message, 500);
  return jsonOk({ mechanics: data ?? [] });
}
