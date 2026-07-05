import "server-only";
import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { UserRole } from "@/lib/domain/towing";
export { isAdminRole } from "@/lib/domain/access";

export type AuthProfile = {
  id: string;
  role: UserRole;
  full_name: string;
  phone: string;
};

export type AuthenticatedUser = {
  user: User;
  profile: AuthProfile;
};

export type AuthResult =
  | ({ ok: true } & AuthenticatedUser)
  | { ok: false; response: NextResponse };

export async function requireUser(): Promise<AuthResult> {
  const supabase = createServerSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return { ok: false, response: NextResponse.json({ error: "Not authenticated" }, { status: 401 }) };
  }

  const admin = createAdminClient();
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("id, role, full_name, phone")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    return { ok: false, response: NextResponse.json({ error: profileError.message }, { status: 500 }) };
  }

  if (!profile) {
    return { ok: false, response: NextResponse.json({ error: "Profile not found" }, { status: 403 }) };
  }

  return { ok: true, user, profile: profile as AuthProfile };
}

export async function requireRoles(allowed: UserRole[]): Promise<AuthResult> {
  const auth = await requireUser();
  if (!auth.ok) return auth;
  if (!allowed.includes(auth.profile.role)) {
    return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return auth;
}

