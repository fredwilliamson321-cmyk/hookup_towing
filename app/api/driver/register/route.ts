import { NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DriverApplicationSchema } from "@/lib/validation/towingSchemas";
import { upsertDriverApplication } from "@/lib/server/repositories/driversRepository";
import { jsonError, jsonOk, parseJson } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  const supabase = createServerSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) return jsonError("Not authenticated", 401);

  const parsed = await parseJson(req, DriverApplicationSchema);
  if (!parsed.ok) return parsed.response;

  const { full_name, phone, ...application } = parsed.data;
  const { data, error } = await upsertDriverApplication(createAdminClient(), {
    userId: user.id,
    fullName: full_name,
    phone,
    application,
  });

  if (error) return jsonError(error.message, 500);
  return jsonOk({ application: data }, { status: 201 });
}
