import { requireRole } from "@/lib/auth/requireRole";
import { createAdminClient } from "@/lib/supabase/admin";
import { getDriverJob } from "@/lib/server/repositories/towRequestsRepository";
import { jsonError, jsonOk } from "@/lib/server/api";


export const dynamic = "force-dynamic";
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireRole(["driver"]);
  if (!auth.ok) return auth.response;

  const { data, error } = await getDriverJob(createAdminClient(), params.id);
  if (error || !data) return jsonError("Job not found.", 404);
  if (data.driver_id !== auth.user.id) return jsonError("Not your job.", 403);

  return jsonOk({ job: data });
}
