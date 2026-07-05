"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

type AdminLoginFormProps = {
  title?: string;
};

export default function AdminLoginForm({ title = "Admin sign in" }: AdminLoginFormProps) {
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password });

    if (signInErr) {
      setLoading(false);
      setError("Invalid admin email or password.");
      return;
    }

    // Sign-in alone is not enough. The account must also have role
    // `admin` or `super_admin` in public.profiles. This avoids the old
    // behaviour where a normal customer/driver could sign in successfully
    // and then get bounced away from the dashboard with no clear message.
    const res = await fetch("/api/admin/me", { cache: "no-store" });

    if (!res.ok) {
      await supabase.auth.signOut();
      setLoading(false);
      setError(
        "This login is valid, but this account is not an admin yet. In Supabase, set this user's public.profiles.role to admin or super_admin."
      );
      return;
    }

    // Hard navigation makes the new Supabase session cookie available to
    // middleware immediately before it checks the dashboard route.
    window.location.assign("/admin/dashboard");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-asphalt px-6 text-cream">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-white/10 bg-asphalt2 p-8 shadow-2xl">
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-amber">Hook Up Towing</p>
        <h1 className="mt-3 font-display text-2xl font-800">{title}</h1>
        <p className="mt-2 text-sm text-steel">Use an account marked as admin or super_admin in Supabase.</p>

        <div className="mt-6 space-y-4">
          <input
            required
            type="email"
            placeholder="Admin email"
            className="input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
          <input
            required
            type="password"
            placeholder="Admin password"
            className="input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </div>

        {error && <p className="mt-4 rounded-lg bg-signal/10 px-4 py-3 text-sm text-signal">{error}</p>}

        <button disabled={loading} className="btn-primary mt-6 w-full disabled:opacity-60">
          {loading ? "Checking admin access…" : "Sign in"}
        </button>

        <p className="mt-4 text-center text-xs text-steel">
          Admin access is controlled in Supabase Auth + public.profiles.role, not by hardcoded details in the website.
        </p>
      </form>
      <style jsx global>{`
        .input {
          width: 100%;
          border-radius: 0.75rem;
          border: 1px solid rgba(255, 255, 255, 0.15);
          background: #0b1e2d;
          color: #f5f1e8;
          padding: 0.75rem 1rem;
          outline: none;
        }
        .input:focus {
          border-color: rgba(255, 182, 39, 0.8);
          box-shadow: 0 0 0 3px rgba(255, 182, 39, 0.12);
        }
        .btn-primary {
          border-radius: 9999px;
          background: #ffb627;
          color: #0b1e2d;
          font-weight: 800;
          padding: 0.75rem;
        }
      `}</style>
    </main>
  );
}
