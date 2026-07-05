import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireRoles } from "@/lib/server/auth";

// Backwards-compatible wrapper kept so older route files can keep importing
// `requireRole` while the implementation lives in the shared server auth module.
export async function requireRole(allowed: Parameters<typeof requireRoles>[0]) {
  const result = await requireRoles(allowed);
  if (!result.ok) return result;
  return { ...result, supabase: createServerSupabase() };
}
