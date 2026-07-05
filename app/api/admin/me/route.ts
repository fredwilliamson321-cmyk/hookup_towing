import { jsonError, jsonOk } from "@/lib/server/api";
import { isAdminRole, requireUser } from "@/lib/server/auth";


export const dynamic = "force-dynamic";
export async function GET() {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const isAdmin = isAdminRole(auth.profile.role);
  if (!isAdmin) {
    return jsonError("This account is not an admin.", 403, { isAdmin: false, role: auth.profile.role });
  }

  return jsonOk({ isAdmin: true, role: auth.profile.role, profile: auth.profile });
}
