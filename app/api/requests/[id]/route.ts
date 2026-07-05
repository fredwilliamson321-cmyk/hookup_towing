import { NextRequest, NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";


export const dynamic = "force-dynamic";
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const supabase = createServerSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  // RLS already restricts this to rows the caller is a participant in
  // (customer_id = auth.uid() or driver_id = auth.uid()) or is_admin().
  const { data, error } = await supabase
    .from("tow_requests")
    .select("*, fault_types(label), driver:driver_id(full_name, phone, driver_profiles(truck_plate_number, rating_avg))")
    .eq("id", params.id)
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 404 });
  return NextResponse.json({ request: data });
}
