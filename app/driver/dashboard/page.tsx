"use client";

export const dynamic = "force-dynamic";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import nextDynamic from "next/dynamic";
import { createClient } from "@/lib/supabase/client";
import { haversineKm, formatEta } from "@/lib/geo";
import {
  DESTINATION_TYPE_LABEL,
  DRIVER_STATUS_COPY,
  DRIVER_WORKFLOW_STEPS,
  REQUEST_STATUS_LABEL,
  type DestinationType,
  type RequestStatus,
} from "@/lib/domain/towing";
import { compactDateTime, googleMapsHref, money, phoneHref } from "@/lib/ui/format";

const LiveMap = nextDynamic(() => import("@/components/LiveMap"), { ssr: false });

const GEO_OPTIONS: PositionOptions = { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 };
const LOCATION_PUSH_INTERVAL_MS = 10000;

function getCurrentPositionOnce(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("This device doesn't support GPS location."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        const reasons: Record<number, string> = {
          1: "Location permission denied. Allow GPS before going online.",
          2: "Can't determine your location right now. Move outdoors or try again.",
          3: "Getting your location timed out. Try again.",
        };
        reject(new Error(reasons[err.code] || "Could not get your GPS location."));
      },
      GEO_OPTIONS
    );
  });
}

type Tab = "jobs" | "profile" | "earnings" | "history" | "support";

type ProfileForm = {
  full_name: string;
  phone: string;
  residential_address: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  truck_plate_number: string;
  truck_type: "pickup" | "heavy_truck" | "other";
  truck_capacity_tons: string;
};

const emptyProfileForm: ProfileForm = {
  full_name: "",
  phone: "",
  residential_address: "",
  emergency_contact_name: "",
  emergency_contact_phone: "",
  truck_plate_number: "",
  truck_type: "heavy_truck",
  truck_capacity_tons: "",
};

export default function DriverDashboard() {
  const supabase = createClient();
  const router = useRouter();

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [applicationStatus, setApplicationStatus] = useState<string | null>(null);
  const [application, setApplication] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [profileForm, setProfileForm] = useState<ProfileForm>(emptyProfileForm);
  const [earnings, setEarnings] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<Tab>("jobs");
  const [isOnline, setIsOnline] = useState(false);
  const [jobs, setJobs] = useState<any[]>([]);
  const [activeJob, setActiveJob] = useState<any>(null);
  const [myPos, setMyPos] = useState<{ lat: number; lng: number } | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [busy, setBusy] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const lastPushRef = useRef<number>(0);

  const onlineBadge = useMemo(() => (isOnline ? "Online and receiving jobs" : "Offline"), [isOnline]);
  const cannotGoOffline = Boolean(activeJob && isOnline);

  const loadActiveJobDetails = useCallback(
    async (requestId: string, fallbackStatus?: string) => {
      const [trackingResult, detailsRes] = await Promise.all([
        supabase.rpc("get_request_tracking", { p_request_id: requestId }),
        fetch(`/api/driver/jobs/${requestId}`, { cache: "no-store" }),
      ]);

      const tracking = trackingResult.data?.[0] ?? {};
      let details: any = {};
      if (detailsRes.ok) details = (await detailsRes.json()).job ?? {};

      setActiveJob({
        ...details,
        ...tracking,
        id: requestId,
        status: tracking.status ?? details.status ?? fallbackStatus,
      });
    },
    [supabase]
  );

  const hydrateDriverState = useCallback(
    async (keepLoading = false) => {
      try {
        if (!keepLoading) setCheckingAuth(true);
        const res = await fetch("/api/driver/me", { cache: "no-store" });

        if (res.status === 401) {
          router.replace("/driver/login?redirect=/driver/dashboard");
          return;
        }

        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(typeof body.error === "string" ? body.error : "Could not load your driver application.");
        }

        setProfile(body.profile ?? null);
        setApplication(body.application ?? null);
        setApplicationStatus(body.application?.status ?? null);
        setIsOnline(!!body.application?.is_online);
        setHistory(Array.isArray(body.history) ? body.history : []);
        setEarnings(body.earnings ?? null);
        setProfileForm({
          full_name: body.profile?.full_name ?? "",
          phone: body.profile?.phone ?? "",
          residential_address: body.application?.residential_address ?? "",
          emergency_contact_name: body.application?.emergency_contact_name ?? "",
          emergency_contact_phone: body.application?.emergency_contact_phone ?? "",
          truck_plate_number: body.application?.truck_plate_number ?? "",
          truck_type: body.application?.truck_type ?? "heavy_truck",
          truck_capacity_tons: body.application?.truck_capacity_tons != null ? String(body.application.truck_capacity_tons) : "",
        });

        if (body.active_job?.id) await loadActiveJobDetails(body.active_job.id, body.active_job.status);
        else setActiveJob(null);
      } catch (err: any) {
        setActionError(err.message || "Could not load your driver dashboard.");
      } finally {
        setCheckingAuth(false);
      }
    },
    [loadActiveJobDetails, router]
  );

  useEffect(() => {
    hydrateDriverState();
  }, [hydrateDriverState]);

  const loadJobs = useCallback(async () => {
    setLoadingJobs(true);
    const res = await fetch("/api/driver/jobs/available", { cache: "no-store" });
    if (res.ok) setJobs((await res.json()).jobs ?? []);
    setLoadingJobs(false);
  }, []);

  useEffect(() => {
    if (!isOnline) {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (!("geolocation" in navigator)) {
      setLocationError("This device doesn't support GPS.");
      return;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setMyPos(coords);
        setLocationError(null);

        const now = Date.now();
        if (now - lastPushRef.current < LOCATION_PUSH_INTERVAL_MS) return;
        lastPushRef.current = now;

        await fetch("/api/driver/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_online: true, location: coords }),
        });
      },
      (err) => {
        const reasons: Record<number, string> = {
          1: "Location permission denied. Turn it on to receive nearby jobs.",
          2: "Can't determine your location right now.",
          3: "Getting your location timed out. Retrying…",
        };
        setLocationError(reasons[err.code] || "Location error.");
      },
      GEO_OPTIONS
    );

    return () => {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
    };
  }, [isOnline]);

  useEffect(() => {
    if (isOnline && !activeJob) {
      loadJobs();
      const t = setInterval(loadJobs, 8000);
      return () => clearInterval(t);
    }
  }, [isOnline, activeJob, loadJobs]);

  useEffect(() => {
    if (!activeJob?.id) return;
    const channel = supabase
      .channel(`driver-active-job-${activeJob.id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "tow_requests", filter: `id=eq.${activeJob.id}` }, () => loadActiveJobDetails(activeJob.id, activeJob.status))
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, activeJob?.id, activeJob?.status, loadActiveJobDetails]);

  async function toggleOnline() {
    const next = !isOnline;
    setActionError(null);
    setSuccess(null);
    setBusy(true);

    try {
      if (!next && activeJob) {
        setActionError("You cannot go offline while handling an active tow. Complete or cancel the job first.");
        return;
      }

      let location = myPos;
      if (next && !location) {
        location = await getCurrentPositionOnce();
        setMyPos(location);
      }

      const res = await fetch("/api/driver/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_online: next, location: next ? location : undefined }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setActionError(typeof body.error === "string" ? body.error : "Could not update your driver status.");
        return;
      }
      setIsOnline(next);
      setSuccess(next ? "You are online and available for towing jobs." : "You are now offline.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update your driver status.");
    } finally {
      setBusy(false);
    }
  }

  async function accept(jobId: string) {
    setActionError(null);
    setSuccess(null);
    setBusy(true);
    const res = await fetch(`/api/driver/jobs/${jobId}/accept`, { method: "POST" });
    if (res.ok) {
      const { request } = await res.json();
      await loadActiveJobDetails(request.id, request.status);
      setActiveTab("jobs");
    } else {
      const body = await res.json().catch(() => ({}));
      setActionError(typeof body.error === "string" ? body.error : "Couldn't accept — try another job.");
      loadJobs();
    }
    setBusy(false);
  }

  async function advance(next: RequestStatus) {
    if (!activeJob) return;
    setBusy(true);
    setActionError(null);
    setSuccess(null);
    const res = await fetch(`/api/driver/jobs/${activeJob.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    if (res.ok) {
      if (next === "completed" || next === "cancelled") {
        setActiveJob(null);
        setSuccess(next === "completed" ? "Job completed. You can now go offline or accept another tow." : "Job cancelled.");
        await hydrateDriverState(true);
        await loadJobs();
      } else {
        await loadActiveJobDetails(activeJob.id, next);
      }
    } else {
      const body = await res.json().catch(() => ({}));
      setActionError(typeof body.error === "string" ? body.error : "Could not update this job.");
    }
    setBusy(false);
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setActionError(null);
    setSuccess(null);
    setBusy(true);

    const body = {
      ...profileForm,
      truck_capacity_tons: profileForm.truck_capacity_tons ? Number(profileForm.truck_capacity_tons) : null,
    };

    const res = await fetch("/api/driver/me", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setActionError(typeof err.error === "string" ? err.error : "Could not save profile.");
    } else {
      setSuccess("Driver profile updated.");
      await hydrateDriverState(true);
    }
    setBusy(false);
  }

  if (checkingAuth) {
    return <main className="flex min-h-screen items-center justify-center bg-asphalt text-cream">Loading driver dashboard…</main>;
  }

  if (applicationStatus !== "approved") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-asphalt px-6 text-center text-cream">
        <div>
          <h1 className="font-display text-2xl font-800">
            {applicationStatus ? "Application under review" : "No application on file"}
          </h1>
          <p className="mt-2 text-steel">
            {applicationStatus === "pending" && "We're reviewing your documents. You'll be able to receive jobs once admin approves you."}
            {applicationStatus === "rejected" && "Your last application wasn't approved. Contact support for details."}
            {!applicationStatus && "Register as a driver to start receiving towing jobs."}
          </p>
          {!applicationStatus && (
            <a href="/driver/register" className="mt-4 inline-block rounded-full bg-amber px-6 py-2 font-semibold text-asphalt">
              Start application
            </a>
          )}
        </div>
      </main>
    );
  }

  const pickup = activeJob?.pickup_lat && activeJob?.pickup_lng ? { lat: activeJob.pickup_lat, lng: activeJob.pickup_lng } : null;
  const dropoff = activeJob?.dropoff_lat && activeJob?.dropoff_lng ? { lat: activeJob.dropoff_lat, lng: activeJob.dropoff_lng } : null;
  const etaText = activeJob && myPos && pickup ? formatEta(haversineKm(myPos.lat, myPos.lng, pickup.lat, pickup.lng)) : null;
  const pickupDirections = activeJob ? googleMapsHref(activeJob.pickup_lat, activeJob.pickup_lng, activeJob.pickup_address) : undefined;
  const dropoffDirections = activeJob ? googleMapsHref(activeJob.dropoff_lat, activeJob.dropoff_lng, activeJob.dropoff_address) : undefined;
  const stageIndex = activeJob ? DRIVER_WORKFLOW_STEPS.findIndex((step) => step.status === activeJob.status) : -1;

  return (
    <main className="min-h-screen bg-asphalt px-4 py-6 text-cream md:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="font-display text-sm uppercase tracking-[0.25em] text-amber">Tow driver</p>
            <h1 className="mt-1 font-display text-3xl font-800 md:text-5xl">Driver dashboard</h1>
            <p className="mt-2 text-sm text-steel">Manage your account, availability, towing jobs, earnings, and customer updates.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-4 py-2 text-sm font-bold ${isOnline ? "bg-amber text-asphalt" : "bg-white/10 text-steel"}`}>{onlineBadge}</span>
            <button
              onClick={toggleOnline}
              disabled={cannotGoOffline || busy}
              className="rounded-full border border-white/15 px-5 py-2 text-sm font-semibold text-cream disabled:cursor-not-allowed disabled:opacity-50"
              title={cannotGoOffline ? "Complete or cancel your active tow before going offline." : undefined}
            >
              {isOnline ? "Go offline" : "Go online"}
            </button>
          </div>
        </header>

        <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Stat label="Status" value={isOnline ? "Online" : "Offline"} />
          <Stat label="Active tow" value={activeJob ? REQUEST_STATUS_LABEL[activeJob.status as RequestStatus] ?? "Active" : "None"} />
          <Stat label="Today jobs" value={String(earnings?.today_jobs ?? 0)} />
          <Stat label="Today gross" value={money(earnings?.today_gross_ghs)} />
          <Stat label="Rating" value={`${Number(application?.rating_avg ?? 5).toFixed(1)} ★`} />
        </section>

        {locationError && <p className="mt-4 rounded-xl border border-signal/30 bg-signal/10 px-4 py-3 text-sm text-signal">{locationError}</p>}
        {actionError && <p className="mt-4 rounded-xl border border-signal/30 bg-signal/10 px-4 py-3 text-sm text-signal">{actionError}</p>}
        {success && <p className="mt-4 rounded-xl border border-emerald-300/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">{success}</p>}

        <nav className="mt-7 flex gap-2 overflow-x-auto pb-2">
          {([
            ["jobs", "Jobs"],
            ["profile", "Profile"],
            ["earnings", "Earnings"],
            ["history", "History"],
            ["support", "Support"],
          ] as Array<[Tab, string]>).map(([key, label]) => (
            <button key={key} onClick={() => setActiveTab(key)} className={`rounded-full px-4 py-2 text-sm font-bold ${activeTab === key ? "bg-amber text-asphalt" : "border border-white/10 text-steel"}`}>
              {label}
            </button>
          ))}
        </nav>

        {activeTab === "jobs" && (
          <div className="mt-5 grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
            <section>
              {activeJob ? (
                <article className="rounded-3xl border border-amber/40 bg-asphalt2 p-5 md:p-6">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <p className="font-display text-sm uppercase tracking-widest text-amber">Active job</p>
                      <h2 className="mt-1 font-display text-2xl font-800">{DRIVER_STATUS_COPY[activeJob.status as keyof typeof DRIVER_STATUS_COPY] ?? "Active towing job"}</h2>
                      {etaText && activeJob.status !== "towing" && <p className="mt-2 text-sm font-semibold text-amber">ETA to pickup: {etaText}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {pickupDirections && (
                        <a href={pickupDirections} target="_blank" className="rounded-full bg-amber px-4 py-2 text-sm font-bold text-asphalt">
                          Navigate to pickup
                        </a>
                      )}
                      {dropoffDirections && (
                        <a href={dropoffDirections} target="_blank" className="rounded-full bg-amber px-4 py-2 text-sm font-bold text-asphalt">
                          Navigate to destination
                        </a>
                      )}
                      {activeJob.customer?.phone && (
                        <a href={phoneHref(activeJob.customer.phone)} className="rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-cream">
                          Call customer
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
                    <div>{pickup && dropoff && <LiveMap pickup={pickup} dropoff={dropoff} mover={myPos} moverLabel="You" />}</div>
                    <div className="space-y-3">
                      <Info label="Customer" value={`${activeJob.customer?.full_name ?? "Customer"}${activeJob.customer?.phone ? ` · ${activeJob.customer.phone}` : ""}`} />
                      <Info label="Pickup" value={activeJob.pickup_address} />
                      <Info label="Destination" value={activeJob.dropoff_address} />
                      <Info label="Destination type" value={destinationLabel(activeJob)} />
                      <Info label="Partner mechanic" value={activeJob.partner_mechanics?.name ? `${activeJob.partner_mechanics.name} · ${activeJob.partner_mechanics.phone ?? "No phone"}` : undefined} />
                      <Info label="Vehicle / issue" value={`${activeJob.car_type ?? "vehicle"} · ${activeJob.fault_types?.label ?? "towing request"}`} />
                      <Info label="Fare" value={money(activeJob.final_price_ghs ?? activeJob.quoted_price_ghs)} />
                      <Info label="Requested" value={compactDateTime(activeJob.requested_at)} />
                      {activeJob.notes && <Info label="Customer notes" value={activeJob.notes} />}
                      {activeJob.destination_notes && <Info label="Destination notes" value={activeJob.destination_notes} />}
                    </div>
                  </div>

                  <div className="mt-6 rounded-2xl border border-white/10 bg-asphalt p-4">
                    <p className="text-xs uppercase tracking-widest text-steel">Tow workflow</p>
                    <div className="mt-4 grid gap-3 md:grid-cols-4">
                      {DRIVER_WORKFLOW_STEPS.map((step, index) => {
                        const done = stageIndex > index || activeJob.status === "completed";
                        const current = stageIndex === index;
                        return (
                          <div key={step.status} className={`rounded-2xl border p-3 ${done ? "border-emerald-300/40 bg-emerald-400/10" : current ? "border-amber/50 bg-amber/10" : "border-white/10 bg-white/5"}`}>
                            <p className="font-bold">{step.label}</p>
                            <p className="mt-1 text-xs text-steel">{step.description}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2">
                    {activeJob.status === "accepted" && <button disabled={busy} onClick={() => advance("arrived")} className="btn-primary">Mark arrived</button>}
                    {activeJob.status === "arrived" && <button disabled={busy} onClick={() => advance("towing")} className="btn-primary">Vehicle loaded / start towing</button>}
                    {activeJob.status === "towing" && <button disabled={busy} onClick={() => advance("completed")} className="btn-primary">Complete job</button>}
                    {(activeJob.status === "accepted" || activeJob.status === "arrived") && (
                      <button disabled={busy} onClick={() => advance("cancelled")} className="rounded-full border border-signal px-5 py-2 text-sm font-bold text-signal disabled:opacity-50">
                        Cannot continue
                      </button>
                    )}
                  </div>
                </article>
              ) : (
                <AvailableJobs isOnline={isOnline} loadingJobs={loadingJobs} jobs={jobs} busy={busy} refresh={loadJobs} accept={accept} />
              )}
            </section>

            <aside className="space-y-4">
              <Panel title="Driver account">
                <Info label="Name" value={profile?.full_name} />
                <Info label="Phone" value={profile?.phone} />
                <Info label="Truck" value={`${application?.truck_plate_number ?? "—"} · ${application?.truck_type ?? "—"}`} />
                <Info label="License" value={application?.license_number} />
                <button onClick={() => setActiveTab("profile")} className="mt-3 rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-cream">Manage profile</button>
              </Panel>
              <Panel title="Operations rules">
                <p className="text-sm text-steel">Stay online only when ready to accept a job. Once you accept a tow, you cannot go offline until the job is completed or cancelled.</p>
              </Panel>
            </aside>
          </div>
        )}

        {activeTab === "profile" && (
          <section className="mt-5 grid gap-6 lg:grid-cols-[1fr_0.8fr]">
            <form onSubmit={saveProfile} className="rounded-3xl border border-white/10 bg-asphalt2 p-5 md:p-6">
              <h2 className="font-display text-2xl font-800">Driver profile</h2>
              <p className="mt-1 text-sm text-steel">This is your driver account. Keep contact, emergency, and truck information accurate.</p>
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                <Input label="Full name" value={profileForm.full_name} onChange={(value) => setProfileForm((p) => ({ ...p, full_name: value }))} />
                <Input label="Phone" value={profileForm.phone} onChange={(value) => setProfileForm((p) => ({ ...p, phone: value }))} />
                <Input label="Residential address" value={profileForm.residential_address} onChange={(value) => setProfileForm((p) => ({ ...p, residential_address: value }))} />
                <Input label="Emergency contact name" value={profileForm.emergency_contact_name} onChange={(value) => setProfileForm((p) => ({ ...p, emergency_contact_name: value }))} />
                <Input label="Emergency contact phone" value={profileForm.emergency_contact_phone} onChange={(value) => setProfileForm((p) => ({ ...p, emergency_contact_phone: value }))} />
                <Input label="Truck plate number" value={profileForm.truck_plate_number} onChange={(value) => setProfileForm((p) => ({ ...p, truck_plate_number: value }))} />
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-steel">Truck type</span>
                  <select className="input" value={profileForm.truck_type} onChange={(e) => setProfileForm((p) => ({ ...p, truck_type: e.target.value as ProfileForm["truck_type"] }))}>
                    <option value="pickup">Pickup</option>
                    <option value="heavy_truck">Heavy truck</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <Input label="Truck capacity tons" type="number" value={profileForm.truck_capacity_tons} onChange={(value) => setProfileForm((p) => ({ ...p, truck_capacity_tons: value }))} />
              </div>
              <button disabled={busy} className="btn-primary mt-5">Save profile</button>
            </form>

            <Panel title="Verification details">
              <Info label="Application status" value={application?.status} />
              <Info label="Ghana Card" value={application?.ghana_card_number} />
              <Info label="Date of birth" value={application?.date_of_birth} />
              <Info label="Approved at" value={compactDateTime(application?.approved_at)} />
              <Info label="Rating" value={`${Number(application?.rating_avg ?? 5).toFixed(1)} from ${application?.rating_count ?? 0} ratings`} />
              <p className="mt-4 text-xs text-steel">Sensitive KYC documents stay visible to admins. Drivers can update operational details here without resubmitting the entire application.</p>
            </Panel>
          </section>
        )}

        {activeTab === "earnings" && (
          <section className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Stat label="Completed jobs" value={String(earnings?.completed_jobs ?? 0)} />
            <Stat label="Total gross" value={money(earnings?.total_gross_ghs)} />
            <Stat label="Est. platform fee" value={money(earnings?.estimated_platform_fee_ghs)} />
            <Stat label="Est. driver share" value={money(earnings?.estimated_driver_share_ghs)} />
            <div className="rounded-3xl border border-white/10 bg-asphalt2 p-5 md:col-span-2 xl:col-span-4">
              <h2 className="font-display text-2xl font-800">Payout note</h2>
              <p className="mt-2 text-sm text-steel">These are operational estimates from completed tow jobs. When payment processing is added, this page should separate paid, pending payout, cash collected, and platform commission.</p>
            </div>
          </section>
        )}

        {activeTab === "history" && (
          <section className="mt-5 rounded-3xl border border-white/10 bg-asphalt2 p-5">
            <h2 className="font-display text-2xl font-800">Job history</h2>
            <div className="mt-4 space-y-3">
              {history.length === 0 ? (
                <p className="text-sm text-steel">No completed or cancelled jobs yet.</p>
              ) : (
                history.map((job) => <HistoryCard key={job.id} job={job} />)
              )}
            </div>
          </section>
        )}

        {activeTab === "support" && (
          <section className="mt-5 grid gap-4 md:grid-cols-2">
            <Panel title="Report a job problem">
              <p className="text-sm text-steel">Use this when the customer is unreachable, the vehicle is unsafe to load, payment is disputed, or the destination changes unexpectedly.</p>
              <a href="tel:" className="mt-4 inline-flex rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-cream">Call dispatch/support</a>
            </Panel>
            <Panel title="Safety checklist">
              <ul className="list-disc space-y-2 pl-5 text-sm text-steel">
                <li>Confirm customer identity and vehicle before loading.</li>
                <li>Photograph vehicle condition before towing when possible.</li>
                <li>Use cones/reflectors when parked on a busy road.</li>
                <li>Do not start towing until the vehicle is secured.</li>
              </ul>
            </Panel>
          </section>
        )}
      </div>

      <style jsx global>{`
        .btn-primary {
          border-radius: 9999px;
          background: #ffb627;
          color: #0b1e2d;
          font-weight: 800;
          padding: 0.7rem 1.25rem;
          font-size: 0.875rem;
        }
        .btn-primary:disabled { opacity: 0.55; }
        .input {
          width: 100%;
          border-radius: 0.75rem;
          border: 1px solid rgba(255, 255, 255, 0.15);
          background: #122a3d;
          color: #f5f1e8;
          padding: 0.75rem 1rem;
        }
      `}</style>
    </main>
  );
}

function AvailableJobs({ isOnline, loadingJobs, jobs, busy, refresh, accept }: { isOnline: boolean; loadingJobs: boolean; jobs: any[]; busy: boolean; refresh: () => void; accept: (id: string) => void }) {
  return (
    <section className="rounded-3xl border border-white/10 bg-asphalt2 p-5 md:p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-800">Available towing jobs</h2>
          <p className="text-sm text-steel">Accept only when you can respond immediately.</p>
        </div>
        <button onClick={refresh} className="rounded-full border border-white/15 px-4 py-2 text-sm text-cream">Refresh</button>
      </div>
      {!isOnline ? (
        <div className="mt-6 rounded-2xl border border-dashed border-white/10 p-8 text-center text-sm text-steel">You are offline. Go online to receive jobs from admin or customers.</div>
      ) : loadingJobs ? (
        <p className="mt-6 text-sm text-steel">Checking for requests…</p>
      ) : jobs.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-white/10 p-8 text-center text-sm text-steel">No pending towing jobs right now. Keep this page open.</div>
      ) : (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {jobs.map((job) => (
            <div key={job.id} className="rounded-2xl border border-white/10 bg-asphalt p-4">
              <p className="text-xs uppercase tracking-widest text-amber">New request</p>
              <h3 className="mt-2 font-bold leading-snug">{job.pickup_address}</h3>
              <p className="mt-1 text-sm text-steel">To: {job.dropoff_address}</p>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-steel">
                <span className="rounded-full bg-white/5 px-3 py-2">{job.fault_types?.label ?? "Tow request"}</span>
                <span className="rounded-full bg-white/5 px-3 py-2">{job.car_type}</span>
                <span className="rounded-full bg-white/5 px-3 py-2">{Number(job.distance_km ?? 0).toFixed(1)} km</span>
                <span className="rounded-full bg-white/5 px-3 py-2">{money(job.quoted_price_ghs)}</span>
              </div>
              <p className="mt-3 text-xs text-steel">Destination: {destinationLabel(job)}</p>
              <button disabled={busy} onClick={() => accept(job.id)} className="btn-primary mt-4 w-full">Accept job</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function HistoryCard({ job }: { job: any }) {
  return (
    <article className="rounded-2xl border border-white/10 bg-asphalt p-4">
      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="font-semibold">{job.pickup_address} <span className="text-amber">→</span> {job.dropoff_address}</p>
          <p className="mt-1 text-sm text-steel">{destinationLabel(job)} · {job.fault_types?.label ?? "Tow request"} · {compactDateTime(job.completed_at ?? job.cancelled_at ?? job.requested_at)}</p>
        </div>
        <div className="text-left md:text-right">
          <p className="font-bold text-cream">{money(job.final_price_ghs ?? job.quoted_price_ghs)}</p>
          <p className="text-xs uppercase tracking-widest text-steel">{job.status}</p>
        </div>
      </div>
    </article>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-white/10 bg-asphalt2 p-5">
      <h2 className="font-display text-2xl font-800">{title}</h2>
      <div className="mt-4 space-y-3">{children}</div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-asphalt2 p-4">
      <p className="text-xs uppercase tracking-widest text-steel">{label}</p>
      <p className="mt-2 font-display text-xl font-800 text-cream">{value}</p>
    </div>
  );
}

function Info({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-asphalt p-4">
      <p className="text-xs uppercase tracking-widest text-steel">{label}</p>
      <p className="mt-1 text-sm font-semibold text-cream">{value || "—"}</p>
    </div>
  );
}

function Input({ label, value, onChange, type = "text" }: { label: string; value: string; onChange: (value: string) => void; type?: string }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-steel">{label}</span>
      <input className="input" type={type} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function destinationLabel(job: any) {
  const type = job.destination_type as DestinationType | undefined;
  const typeLabel = type ? DESTINATION_TYPE_LABEL[type] ?? type : "Destination";
  const place = job.partner_mechanics?.name ?? job.destination_place_name;
  return place ? `${typeLabel}: ${place}` : typeLabel;
}
