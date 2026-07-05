import { NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { cancelCustomerPendingRequest } from "@/lib/server/repositories/towRequestsRepository";
import { CancelTowRequestSchema } from "@/lib/validation/towingSchemas";
import { jsonError, jsonOk, parseJson } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const supabase = createServerSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) return jsonError("Not authenticated", 401);

  const parsed = await parseJson(req, CancelTowRequestSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();
  const { data, error } = await cancelCustomerPendingRequest(admin, {
    requestId: params.id,
    customerId: user.id,
    reason: parsed.data?.reason,
  });

  if (error || !data) {
    return jsonError("Unable to cancel — request may already be assigned.", 409);
  }

  return jsonOk({ request: data });
}
