import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

type MechanicRow = Record<string, unknown>;

function normalizeServices(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value === "string") {
    return value
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
  }
  return [];
}

function normalizeMechanic(row: MechanicRow) {
  return { ...row, id: String(row.id), services: normalizeServices(row.services) };
}

function normalizeMechanics(data: MechanicRow[] | null) {
  return (data ?? []).map(normalizeMechanic);
}

export async function listActivePartnerMechanics(admin: AdminClient) {
  const result = await admin
    .from("partner_mechanics")
    .select("id, name, phone, address, area, latitude, longitude, services, is_active, is_featured, created_at")
    .eq("is_active", true)
    .order("is_featured", { ascending: false })
    .order("name", { ascending: true });

  return result.error ? result : { ...result, data: normalizeMechanics(result.data as MechanicRow[] | null) };
}

export async function listPartnerMechanicsForAdmin(admin: AdminClient) {
  const result = await admin
    .from("partner_mechanics")
    .select("id, name, phone, address, area, latitude, longitude, services, is_active, is_featured, created_at")
    .order("is_active", { ascending: false })
    .order("is_featured", { ascending: false })
    .order("name", { ascending: true });

  return result.error ? result : { ...result, data: normalizeMechanics(result.data as MechanicRow[] | null) };
}

export async function getPartnerMechanicById(admin: AdminClient, id: string | number) {
  const result = await admin
    .from("partner_mechanics")
    .select("id, name, phone, address, area, latitude, longitude, services, is_active, is_featured")
    .eq("id", id)
    .maybeSingle();

  return result.error || !result.data ? result : { ...result, data: normalizeMechanic(result.data as MechanicRow) };
}

export async function upsertPartnerMechanic(admin: AdminClient, input: Record<string, unknown> & { id?: string | number }) {
  const result = await admin.from("partner_mechanics").upsert(input).select().single();
  return result.error || !result.data ? result : { ...result, data: normalizeMechanic(result.data as MechanicRow) };
}
