"use client";

export const dynamic = "force-dynamic";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Intent = "auto" | "customer" | "driver" | "admin";
const INTENT_COPY: Record<Intent, { title: string; helper: string; fallback: string }> = {
  auto: { title: "Log in", helper: "We will send you to the correct dashboard based on your account role.", fallback: "/request" },
  customer: { title: "Customer login", helper: "Manage active tow requests, tracking links, saved destinations, and receipts.", fallback: "/customer/dashboard" },
  driver: { title: "Driver login", helper: "Tow operators only. You need an approved driver account to receive jobs.", fallback: "/driver/dashboard" },
  admin: { title: "Admin login", helper: "Dispatch/admin accounts only.", fallback: "/admin/dashboard" },
};

function LoginForm() {
  const supabase = createClient();
  const router = useRouter();
  const params = useSearchParams();
  const intent = useMemo<Intent>(() => {
    const raw = params.get("intent") || params.get("role") || "auto";
    return raw === "customer" || raw === "driver" || raw === "admin" ? raw : "auto";
  }, [params]);
  const redirectTo = params.get("redirect");
  const copy = INTENT_COPY[intent];
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const { error: signInErr } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (signInErr) { setSubmitting(false); setError(signInErr.message); return; }
    const landingRes = await fetch(`/api/auth/landing?intent=${intent}`, { cache: "no-store" });
    const landingBody = await landingRes.json().catch(() => ({}));
    setSubmitting(false);
    if (!landingRes.ok) {
      await supabase.auth.signOut();
      setError(typeof landingBody.error === "string" ? landingBody.error : "This account cannot access that section.");
      return;
    }
    const safeRedirect = redirectTo?.startsWith("/") ? redirectTo : null;
    const landing = safeRedirect && intent !== "admin" && intent !== "driver" ? safeRedirect : landingBody.landing || copy.fallback;
    router.push(landing);
    router.refresh();
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-asphalt px-6 text-cream">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-white/10 bg-asphalt2 p-8">
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-amber">Hook Up Towing</p>
        <h1 className="mt-3 font-display text-2xl font-800">{copy.title}</h1>
        <p className="mt-2 text-sm text-steel">{copy.helper}</p>
        <div className="mt-6 grid grid-cols-3 gap-2 text-xs">
          <a className={`rounded-full border px-3 py-2 text-center ${intent === "customer" ? "border-amber text-amber" : "border-white/10 text-steel"}`} href="/login?intent=customer">Customer</a>
          <a className={`rounded-full border px-3 py-2 text-center ${intent === "driver" ? "border-amber text-amber" : "border-white/10 text-steel"}`} href="/login?intent=driver">Driver</a>
          <a className={`rounded-full border px-3 py-2 text-center ${intent === "admin" ? "border-amber text-amber" : "border-white/10 text-steel"}`} href="/admin">Admin</a>
        </div>
        <div className="mt-6 space-y-4">
          <input required type="email" placeholder="Email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input required type="password" placeholder="Password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <p className="mt-4 rounded-lg bg-signal/10 px-4 py-3 text-sm text-signal">{error}</p>}
        <button disabled={submitting} className="btn-primary mt-6 w-full">{submitting ? "Signing in…" : "Log in"}</button>
        <p className="mt-4 text-center text-sm text-steel">No account yet? <a href={`/signup?redirect=${encodeURIComponent(copy.fallback)}`} className="text-amber">Sign up</a></p>
      </form>
      <style jsx global>{`.input{width:100%;border-radius:.75rem;border:1px solid rgba(255,255,255,.15);background:#0b1e2d;color:#f5f1e8;padding:.75rem 1rem}.btn-primary{border-radius:9999px;background:#ffb627;color:#0b1e2d;font-weight:700;padding:.75rem}.btn-primary:disabled{opacity:.6}`}</style>
    </main>
  );
}
export default function LoginPage() { return <Suspense fallback={<main className="flex min-h-screen items-center justify-center bg-asphalt text-cream">Loading…</main>}><LoginForm /></Suspense>; }
