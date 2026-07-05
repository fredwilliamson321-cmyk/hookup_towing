import { NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createTowRequest, listCustomerTowRequests } from "@/lib/server/repositories/towRequestsRepository";
import { haversineKm } from "@/lib/geo";
import { MAX_REASONABLE_TOW_DISTANCE_KM, roundKm } from "@/lib/domain/towing";
import { CreateTowRequestSchema } from "@/lib/validation/towingSchemas";
import { jsonError, jsonOk, parseJson } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  const supabase = createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  const parsed = await parseJson(req, CreateTowRequestSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createAdminClient();
  const { pickup, dropoff, car_type, fault_type_id, notes, destination_type, destination_place_name, destination_notes, partner_mechanic_id } = parsed.data;
  let customerName = parsed.data.customer_name?.trim() || null;
  let customerPhone = parsed.data.customer_phone?.trim() || null;

  if (user) {
    const { data: profile } = await admin.from("profiles").select("full_name, phone").eq("id", user.id).maybeSingle();
    customerName = customerName || profile?.full_name || user.email?.split("@")[0] || "Customer";
    customerPhone = customerPhone || profile?.phone || null;
  }
  if (!user && (!customerName || !customerPhone)) return jsonError("Enter your name and phone number so dispatch and the driver can contact you.", 422);

  const distanceKm = roundKm(haversineKm(pickup.lat, pickup.lng, dropoff.lat, dropoff.lng));
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return jsonError("Pickup and destination points are invalid. Please use GPS, search suggestions, or pin both points on the map and try again.", 422);
  if (distanceKm > MAX_REASONABLE_TOW_DISTANCE_KM) return jsonError(`Pickup and destination appear too far apart (${distanceKm} km). Please check the pickup and destination map pins.`, 422);

  const { data, error } = await createTowRequest(admin, {
    customerId: user?.id ?? null,
    customerName,
    customerPhone,
    pickup,
    dropoff,
    car_type,
    fault_type_id,
    notes,
    destination_type,
    destination_place_name,
    destination_notes,
    partner_mechanic_id,
  });
  if (error) return jsonError(error.message, 500);
  return jsonOk({ request: data }, { status: 201 });
}

export async function GET() {
  const supabase = createServerSupabase();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return jsonError("Not authenticated", 401);
  const { data, error } = await listCustomerTowRequests(supabase, user.id);
  if (error) return jsonError(error.message, 500);
  return jsonOk({ requests: data });
}
