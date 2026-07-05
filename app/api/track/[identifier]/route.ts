import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { getTrackingPayload } from "@/lib/server/repositories/towRequestsRepository";
import { jsonError, jsonOk } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function GET(_req: NextRequest, { params }: { params: { identifier: string } }) {
  const supabase = createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  const admin = createAdminClient();
  let role: string | null = null;
  if (user) {
    const { data: profile } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle();
    role = profile?.role ?? null;
  }
  const { data, error } = await getTrackingPayload(admin, params.identifier, user ?? null, role);
  if (error || !data) return jsonError(error?.message ?? "Tracking record not found.", (error as any)?.status ?? 404);

  const row: any = data;
  let rpcRow: any = null;
  if (row.id) {
    const rpc = await admin.rpc("get_request_tracking", { p_request_id: row.id });
    rpcRow = Array.isArray(rpc.data) ? rpc.data[0] : null;
  }
  const driverProfile = row.driver_profile ?? {};
  return jsonOk({ request: {
    ...row,
    pickup_lat: rpcRow?.pickup_lat ?? null,
    pickup_lng: rpcRow?.pickup_lng ?? null,
    dropoff_lat: rpcRow?.dropoff_lat ?? null,
    dropoff_lng: rpcRow?.dropoff_lng ?? null,
    driver_lat: rpcRow?.driver_lat ?? null,
    driver_lng: rpcRow?.driver_lng ?? null,
    driver_location_updated_at: rpcRow?.driver_location_updated_at ?? driverProfile.location_updated_at ?? null,
    driver_name: row.driver?.full_name ?? rpcRow?.driver_name ?? null,
    driver_phone: row.driver?.phone ?? rpcRow?.driver_phone ?? null,
    truck_plate_number: driverProfile.truck_plate_number ?? rpcRow?.truck_plate_number ?? null,
    truck_type: driverProfile.truck_type ?? rpcRow?.truck_type ?? null,
    rating_avg: driverProfile.rating_avg ?? rpcRow?.rating_avg ?? null,
    customer_name: row.customer?.full_name ?? row.customer_name ?? rpcRow?.customer_name ?? "Customer",
    customer_phone: row.customer?.phone ?? row.customer_phone ?? rpcRow?.customer_phone ?? null,
    partner_mechanic_name: row.partner_mechanics?.name ?? rpcRow?.partner_mechanic_name ?? null,
    partner_mechanic_phone: row.partner_mechanics?.phone ?? rpcRow?.partner_mechanic_phone ?? null,
  }});
}
