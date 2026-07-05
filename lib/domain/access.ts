import type { UserRole } from "@/lib/domain/towing";

export type LoginIntent = "auto" | "customer" | "driver" | "admin";

export const ROLE_LANDING: Record<UserRole, string> = {
  customer: "/customer/dashboard",
  driver: "/driver/dashboard",
  admin: "/admin/dashboard",
  super_admin: "/admin/dashboard",
};

export function isAdminRole(role?: string | null) {
  return role === "admin" || role === "super_admin";
}

export function landingForRole(role: string | null | undefined) {
  if (role === "admin" || role === "super_admin") return ROLE_LANDING.admin;
  if (role === "driver") return ROLE_LANDING.driver;
  return ROLE_LANDING.customer;
}

export function loginPathForIntent(intent: LoginIntent, redirect?: string) {
  const base = intent === "admin" ? "/admin" : intent === "driver" ? "/driver/login" : intent === "customer" ? "/customer/login" : "/login";
  return redirect ? `${base}?redirect=${encodeURIComponent(redirect)}` : base;
}
