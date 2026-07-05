import { requireRole } from "@/lib/auth/requireRole";
import { createAdminClient } from "@/lib/supabase/admin";
import { ACTIVE_REQUEST_STATUSES } from "@/lib/domain/towing";
import { jsonError, jsonOk } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function GET() {
  const auth = await requireRole(["customer", "driver", "admin", "super_admin"]);
  if (!auth.ok) return auth.response;
  const admin = createAdminClient();
  const { data: requests, error } = await admin
    .from("tow_requests")
    .select("id, status, pickup_address, dropoff_address, destination_type, destination_place_name, tracking_code, tracking_token, quoted_price_ghs, requested_at, completed_at, cancelled_at")
    .eq("customer_id", auth.user.id)
    .order("requested_at", { ascending: false })
    .limit(80);
  if (error) return jsonError(error.message, 500);
  let preferredDestinations: any[] = [];
  const preferred = await admin.from("preferred_destinations").select("id, label, address, latitude, longitude, destination_type, created_at").eq("user_id", auth.user.id).order("created_at", { ascending: false }).limit(20);
  if (!preferred.error) preferredDestinations = preferred.data ?? [];
  const rows = requests ?? [];
  return jsonOk({ profile: auth.profile, active: rows.filter((row: any) => ACTIVE_REQUEST_STATUSES.includes(row.status)), past: rows.filter((row: any) => !ACTIVE_REQUEST_STATUSES.includes(row.status)), preferred_destinations: preferredDestinations });
}
