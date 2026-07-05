import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { getSupabaseConfig } from "./config";

let browserClient: SupabaseClient<Database> | null = null;

// Used inside client components only. Relies on the public anon key,
// which is safe to ship to the browser because every table is behind RLS.
// The singleton prevents new Supabase clients being created on every render.
export function createClient() {
  if (browserClient) return browserClient;

  const { url, anonKey } = getSupabaseConfig();
  browserClient = createBrowserClient<Database>(url, anonKey);
  return browserClient;
}
