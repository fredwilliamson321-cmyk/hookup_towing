"use client";

export const dynamic = "force-dynamic";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

function SignupForm() {
  const supabase = createClient();
  const router = useRouter();
  const params = useSearchParams();
  const redirectTo = params.get("redirect") || "/request";

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const safeRedirect = redirectTo.startsWith("/") ? redirectTo : "/request";
    const emailRedirectTo = `${window.location.origin}/login?redirect=${encodeURIComponent(safeRedirect)}`;

    const { data, error: signUpErr } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        emailRedirectTo,
        data: { full_name: fullName.trim(), phone: phone.trim() },
      },
    });
    setSubmitting(false);

    if (signUpErr) {
      const likelyTriggerFailure = signUpErr.status && signUpErr.status >= 500;
      setError(
        likelyTriggerFailure
          ? "Supabase could not create the account. Run supabase/fix_signup.sql in your Supabase SQL editor, then try again."
          : signUpErr.message
      );
      return;
    }

    // If your Supabase project has "Confirm email" turned on (default),
    // there's no session yet — the user must click the emailed link first.
    if (!data.session) {
      setCheckEmail(true);
      return;
    }

    router.push(safeRedirect);
    router.refresh();
  }

  if (checkEmail) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-asphalt px-6 text-cream">
        <div className="max-w-sm text-center">
          <h1 className="font-display text-2xl font-800">Check your email</h1>
          <p className="mt-3 text-sm text-steel">
            We sent a confirmation link to <span className="text-cream">{email}</span>. Click it, then come back
            and log in.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-asphalt px-6 text-cream">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-white/10 bg-asphalt2 p-8">
        <h1 className="font-display text-2xl font-800">Create your account</h1>
        <p className="mt-1 text-sm text-steel">Needed to request a tow or register as a driver.</p>

        <div className="mt-6 space-y-4">
          <input required placeholder="Full name" className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          <input required placeholder="Phone number" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <input required type="email" placeholder="Email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input
            required
            type="password"
            placeholder="Password (min 6 characters)"
            minLength={6}
            className="input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        {error && <p className="mt-4 rounded-lg bg-signal/10 px-4 py-3 text-sm text-signal">{error}</p>}

        <button disabled={submitting} className="btn-primary mt-6 w-full">
          {submitting ? "Creating account…" : "Sign up"}
        </button>

        <p className="mt-4 text-center text-sm text-steel">
          Already have an account?{" "}
          <a href={`/login?redirect=${encodeURIComponent(redirectTo)}`} className="text-amber">
            Log in
          </a>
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
        }
        .btn-primary {
          border-radius: 9999px;
          background: #ffb627;
          color: #0b1e2d;
          font-weight: 700;
          padding: 0.75rem;
        }
        .btn-primary:disabled {
          opacity: 0.6;
        }
      `}</style>
    </main>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<main className="flex min-h-screen items-center justify-center bg-asphalt text-cream">Loading…</main>}>
      <SignupForm />
    </Suspense>
  );
}
