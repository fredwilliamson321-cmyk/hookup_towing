"use client";

import { useCallback, useEffect, useState } from "react";
import nextDynamic from "next/dynamic";
import { apiErrorMessage, apiFetch } from "@/lib/client/apiClient";
import { usePolling } from "@/lib/client/usePolling";
import { haversineKm, formatEta } from "@/lib/geo";
import {
  CUSTOMER_TRACKING_COPY,
  DESTINATION_TYPE_LABEL,
  REQUEST_STATUS_LABEL,
  type DestinationType,
  type RequestStatus,
} from "@/lib/domain/towing";
import { googleMapsHref, phoneHref } from "@/lib/ui/format";
import { InfoPanel, InfoRow } from "@/components/shared/InfoPanel";
import { TowProgressTimeline } from "@/components/tracking/TowProgressTimeline";

const LiveMap = nextDynamic(() => import("@/components/LiveMap"), { ssr: false });

type TrackingRequest = {
  id: string;
  status: RequestStatus;
  tracking_code?: string | null;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  pickup_lat?: number | string | null;
  pickup_lng?: number | string | null;
  dropoff_lat?: number | string | null;
  dropoff_lng?: number | string | null;
  driver_lat?: number | string | null;
  driver_lng?: number | string | null;
  driver_location_updated_at?: string | null;
  driver_name?: string | null;
  driver_phone?: string | null;
  truck_plate_number?: string | null;
  truck_type?: string | null;
  rating_avg?: number | string | null;
  destination_type?: DestinationType | null;
  destination_place_name?: string | null;
  destination_notes?: string | null;
  partner_mechanic_name?: string | null;
  partner_mechanic_phone?: string | null;
};

type ApiTrackingResponse = { request: TrackingRequest };

type LatLng = { lat: number; lng: number };

function numberOrNull(value: unknown) {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function pointFrom(lat: unknown, lng: unknown): LatLng | null {
  const parsedLat = numberOrNull(lat);
  const parsedLng = numberOrNull(lng);
  return parsedLat === null || parsedLng === null ? null : { lat: parsedLat, lng: parsedLng };
}

function trackingDestinationLabel(request: TrackingRequest) {
  const type = request.destination_type ?? "custom";
  const label = DESTINATION_TYPE_LABEL[type] ?? "Destination";
  const detail = request.destination_place_name || request.partner_mechanic_name;
  return detail ? `${label}: ${detail}` : label;
}

function isDriverLocationStale(updatedAt?: string | null) {
  if (!updatedAt) return false;
  return Date.now() - new Date(updatedAt).getTime() > 2 * 60 * 1000;
}

function TrackingError({ message }: { message: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-asphalt px-6 text-center text-cream">
      <div>
        <p className="text-signal">{message}</p>
        <a href="/track" className="mt-4 inline-flex rounded-full bg-amber px-5 py-2 font-bold text-asphalt">
          Track another tow
        </a>
      </div>
    </main>
  );
}

export default function TrackPage({ params }: { params: { id: string } }) {
  const [request, setRequest] = useState<TrackingRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const body = await apiFetch<ApiTrackingResponse>(`/api/track/${params.id}`);
      setRequest(body.request);
      setError(null);
    } catch (err) {
      setError(apiErrorMessage(err, "Couldn't load this request."));
    }
  }, [params.id]);

  usePolling(load, 5000);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  async function cancel() {
    await apiFetch(`/api/track/${params.id}/cancel`, { method: "POST", body: {} }).catch(() => undefined);
    await load();
  }

  async function copyTrackingLink() {
    await navigator.clipboard?.writeText(window.location.href).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  if (error) return <TrackingError message={error} />;
  if (!request) return <main className="flex min-h-screen items-center justify-center bg-asphalt text-cream">Loading…</main>;

  const pickup = pointFrom(request.pickup_lat, request.pickup_lng);
  const dropoff = pointFrom(request.dropoff_lat, request.dropoff_lng);
  const driverPosition = pointFrom(request.driver_lat, request.driver_lng);
  const etaText = driverPosition && pickup ? formatEta(haversineKm(driverPosition.lat, driverPosition.lng, pickup.lat, pickup.lng)) : null;
  const staleLocation = isDriverLocationStale(request.driver_location_updated_at);
  const status = request.status;

  return (
    <main className="min-h-screen bg-asphalt px-6 py-10 text-cream">
      <div className="mx-auto max-w-3xl">
        <div className="rounded-2xl border border-white/10 bg-asphalt2 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-display text-sm uppercase tracking-widest text-amber">Status</p>
              <h1 className="mt-1 font-display text-3xl font-800">
                {CUSTOMER_TRACKING_COPY[status] ?? REQUEST_STATUS_LABEL[status] ?? "Tracking tow"}
              </h1>
              {request.tracking_code ? (
                <p className="mt-2 text-sm text-steel">
                  Tracking code: <span className="font-bold text-amber">{request.tracking_code}</span>
                </p>
              ) : null}
            </div>
            <button onClick={copyTrackingLink} className="rounded-full border border-white/15 px-4 py-2 text-sm font-bold text-cream">
              {copied ? "Copied" : "Copy tracking link"}
            </button>
          </div>

          {etaText && (status === "accepted" || status === "arrived") ? (
            <p className="mt-4 rounded-2xl border border-amber/30 bg-amber/10 px-4 py-3 text-amber">
              Driver ETA: {etaText}
              {staleLocation ? <span className="ml-2 text-xs text-steel">Location may be slightly old.</span> : null}
            </p>
          ) : null}

          <div className="mt-4">
            <LiveMap pickup={pickup} dropoff={dropoff} mover={driverPosition} moverLabel="Tow driver" />
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <InfoPanel title="Tow details">
              <InfoRow label="Pickup" value={request.pickup_address} />
              <InfoRow label="Destination" value={request.dropoff_address} />
              <InfoRow label="Destination type" value={trackingDestinationLabel(request)} />
              <InfoRow label="Destination notes" value={request.destination_notes} />
              {pickup ? (
                <a className="mt-3 inline-flex rounded-full border border-white/15 px-4 py-2 text-sm font-bold text-cream" href={googleMapsHref(pickup.lat, pickup.lng)} target="_blank">
                  Open pickup map
                </a>
              ) : null}
            </InfoPanel>

            <InfoPanel title={request.driver_name ? "Assigned driver" : "Driver assignment"}>
              {request.driver_name ? (
                <>
                  <InfoRow label="Driver" value={request.driver_name} />
                  <InfoRow label="Phone" value={request.driver_phone} />
                  <InfoRow label="Truck" value={[request.truck_plate_number, request.truck_type].filter(Boolean).join(" · ")} />
                  <InfoRow label="Rating" value={request.rating_avg ? `${Number(request.rating_avg).toFixed(1)} / 5` : undefined} />
                  {request.driver_phone ? (
                    <a href={phoneHref(request.driver_phone)} className="mt-3 inline-flex rounded-full bg-amber px-4 py-2 text-sm font-bold text-asphalt">
                      Call driver
                    </a>
                  ) : null}
                </>
              ) : (
                <p className="text-sm text-steel">Dispatch is finding an available tow driver. Keep this page open or copy the tracking link.</p>
              )}
            </InfoPanel>
          </div>

          <div className="mt-6">
            <TowProgressTimeline status={status} />
          </div>

          {status === "pending" ? (
            <button onClick={cancel} className="mt-6 rounded-full border border-signal px-5 py-2 text-sm text-signal">
              Cancel request
            </button>
          ) : null}
        </div>
      </div>
    </main>
  );
}
