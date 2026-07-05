"use client";

export const dynamic = "force-dynamic";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiErrorMessage, apiFetch, isAuthError } from "@/lib/client/apiClient";
import { usePolling } from "@/lib/client/usePolling";
import { DESTINATION_TYPE_LABEL, REQUEST_STATUS_LABEL, type DestinationType, type RequestStatus } from "@/lib/domain/towing";
import { compactDateTime, money } from "@/lib/ui/format";

type CustomerRequest = {
  id: string;
  tracking_token?: string | null;
  tracking_code?: string | null;
  status: RequestStatus;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  destination_type?: DestinationType | null;
  destination_place_name?: string | null;
  requested_at?: string | null;
  quoted_price_ghs?: number | string | null;
};

type PreferredDestination = { id: string; label: string; address: string };
type DashboardData = {
  profile?: { full_name?: string | null } | null;
  active: CustomerRequest[];
  past: CustomerRequest[];
  preferred_destinations: PreferredDestination[];
};

export default function CustomerDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const body = await apiFetch<DashboardData>("/api/customer/dashboard");
      setData(body);
      setError(null);
    } catch (err) {
      if (isAuthError(err)) {
        router.replace("/customer/login");
        return;
      }
      setError(apiErrorMessage(err, "Could not load customer dashboard."));
    }
  }, [router]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  usePolling(load, 10000);

  if (error) return <main className="flex min-h-screen items-center justify-center bg-asphalt text-signal">{error}</main>;
  if (!data) return <main className="flex min-h-screen items-center justify-center bg-asphalt text-cream">Loading…</main>;

  return (
    <main className="min-h-screen bg-asphalt px-6 py-10 text-cream">
      <div className="mx-auto max-w-5xl">
        <p className="font-display text-sm uppercase tracking-widest text-amber">Customer account</p>
        <h1 className="mt-1 font-display text-4xl font-800">Welcome, {data.profile?.full_name ?? "customer"}</h1>
        <p className="mt-2 text-steel">Track active tows, reopen tracking links, and review past requests.</p>

        <section className="mt-8 rounded-3xl border border-white/10 bg-asphalt2 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-800">Active requests</h2>
            <a href="/request" className="rounded-full bg-amber px-5 py-2 font-bold text-asphalt">
              Request a tow
            </a>
          </div>
          <RequestList emptyText="No active tow requests." requests={data.active} />
        </section>

        <section className="mt-6 grid gap-6 lg:grid-cols-[1fr_.8fr]">
          <div className="rounded-3xl border border-white/10 bg-asphalt2 p-5">
            <h2 className="font-display text-2xl font-800">Past requests</h2>
            <RequestList emptyText="No past requests yet." requests={data.past} />
          </div>

          <div className="rounded-3xl border border-white/10 bg-asphalt2 p-5">
            <h2 className="font-display text-2xl font-800">Preferred destinations</h2>
            <p className="mt-1 text-sm text-steel">Saved destinations will appear here for faster future requests.</p>
            <div className="mt-4 space-y-3">
              {data.preferred_destinations.length === 0 ? (
                <p className="text-sm text-steel">No saved destinations yet.</p>
              ) : (
                data.preferred_destinations.map((destination) => (
                  <div key={destination.id} className="rounded-2xl bg-white/5 p-3 text-sm">
                    <p className="font-bold">{destination.label}</p>
                    <p className="text-steel">{destination.address}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function RequestList({ emptyText, requests }: { emptyText: string; requests: CustomerRequest[] }) {
  return <div className="mt-4 space-y-3">{requests.length === 0 ? <p className="text-sm text-steel">{emptyText}</p> : requests.map((request) => <RequestCard key={request.id} request={request} />)}</div>;
}

function destinationLabel(request: CustomerRequest) {
  const type = request.destination_type;
  if (!type) return null;
  const label = DESTINATION_TYPE_LABEL[type] ?? type;
  return request.destination_place_name ? `${label}: ${request.destination_place_name}` : label;
}

function RequestCard({ request }: { request: CustomerRequest }) {
  const trackingTarget = request.tracking_token || request.id;
  const status = request.status;

  return (
    <article className="rounded-2xl border border-white/10 bg-white/5 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-widest text-steel">
            {REQUEST_STATUS_LABEL[status] ?? request.status} · {compactDateTime(request.requested_at)}
          </p>
          <h3 className="mt-1 font-display text-xl font-800">
            {request.pickup_address} → {request.dropoff_address}
          </h3>
          {destinationLabel(request) ? <p className="mt-1 text-sm text-steel">{destinationLabel(request)}</p> : null}
          {request.tracking_code ? <p className="mt-2 text-sm text-amber">Tracking code: {request.tracking_code}</p> : null}
        </div>
        <div className="flex flex-col gap-2 text-right">
          <span className="text-sm font-bold text-amber">{money(request.quoted_price_ghs)}</span>
          <a href={`/track/${trackingTarget}`} className="rounded-full border border-white/15 px-4 py-2 text-sm font-bold text-cream">
            Open tracking
          </a>
        </div>
      </div>
    </article>
  );
}
