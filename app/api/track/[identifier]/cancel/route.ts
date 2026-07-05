import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { cancelTrackedPendingRequest } from "@/lib/server/repositories/towRequestsRepository";
import { CancelTowRequestSchema } from "@/lib/validation/towingSchemas";
import { jsonError, jsonOk, parseJson } from "@/lib/server/api";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: { identifier: string } }) {
  const parsed = await parseJson(req, CancelTowRequestSchema);
  if (!parsed.ok) return parsed.response;

  const supabase = createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const admin = createAdminClient();
  let role: string | null = null;
  if (user) {
    const { data: profile } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle();
    role = profile?.role ?? null;
  }

  const { data, error } = await cancelTrackedPendingRequest(admin, {
    identifier: params.identifier,
    user: user ?? null,
    userRole: role,
    reason: parsed.data?.reason,
  });

  if (error || !data) return jsonError(error?.message ?? "Unable to cancel — request may already be assigned.", (error as any)?.status ?? 409);
  return jsonOk({ request: data });
}
