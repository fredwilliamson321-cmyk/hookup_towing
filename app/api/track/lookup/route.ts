import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lookupTrackingByPhoneCode } from "@/lib/server/repositories/towRequestsRepository";
import { TrackLookupSchema } from "@/lib/validation/towingSchemas";
import { jsonError, jsonOk, parseJson } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  const parsed = await parseJson(req, TrackLookupSchema);
  if (!parsed.ok) return parsed.response;
  const { data, error } = await lookupTrackingByPhoneCode(createAdminClient(), { phone: parsed.data.phone, trackingCode: parsed.data.tracking_code });
  if (error || !data) return jsonError(error?.message ?? "No matching tow request found.", (error as any)?.status ?? 404);
  return jsonOk({ request: data, tracking_url: `/track/${data.tracking_token}` });
}
