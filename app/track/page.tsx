"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiErrorMessage, apiFetch } from "@/lib/client/apiClient";

type TrackLookupResponse = { tracking_url: string };

export default function TrackLookupPage() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [trackingCode, setTrackingCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const body = await apiFetch<TrackLookupResponse>("/api/track/lookup", {
        method: "POST",
        body: { phone, tracking_code: trackingCode },
      });
      router.push(body.tracking_url);
    } catch (err) {
      setError(apiErrorMessage(err, "No tow request found."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-asphalt px-6 text-cream">
      <form onSubmit={submit} className="w-full max-w-md rounded-3xl border border-white/10 bg-asphalt2 p-8">
        <p className="font-display text-sm uppercase tracking-widest text-amber">Track my tow</p>
        <h1 className="mt-2 font-display text-3xl font-800">Find an existing tow request</h1>
        <p className="mt-2 text-sm text-steel">Enter the phone number used for the request and the tracking code shown after submission.</p>

        <div className="mt-6 space-y-4">
          <input required className="input" placeholder="Phone number" value={phone} onChange={(event) => setPhone(event.target.value)} />
          <input
            required
            className="input uppercase"
            placeholder="Tracking code e.g. HT-7K92Q"
            value={trackingCode}
            onChange={(event) => setTrackingCode(event.target.value)}
          />
        </div>

        {error ? <p className="mt-4 rounded-lg bg-signal/10 px-4 py-3 text-sm text-signal">{error}</p> : null}

        <button disabled={loading} className="btn-primary mt-6 w-full">
          {loading ? "Checking…" : "Open tracking page"}
        </button>
      </form>
    </main>
  );
}
