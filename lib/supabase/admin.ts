import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { getSupabaseConfig, getSupabaseServiceRoleKey } from "./config";

// DANGER: bypasses every RLS policy. Import this ONLY in files under
// app/api/** that run exclusively on the server, and only after you've
// verified the caller's role yourself (see lib/auth/requireRole.ts).
// The `server-only` import makes Next.js throw a build error if this
// file is ever pulled into client bundle, as a safety net.
export function createAdminClient() {
  const { url } = getSupabaseConfig();
  return createClient<Database>(url, getSupabaseServiceRoleKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
