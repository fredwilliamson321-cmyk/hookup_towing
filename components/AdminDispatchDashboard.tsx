"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { apiErrorMessage, apiFetch, isAuthError } from "@/lib/client/apiClient";
import { usePolling } from "@/lib/client/usePolling";
import { useSupabaseRefresh } from "@/lib/client/useSupabaseRefresh";
import { createClient } from "@/lib/supabase/client";
import { ACTIVE_REQUEST_STATUSES, DESTINATION_TYPE_LABEL, REQUEST_STATUS_LABEL, type DestinationType, type RequestStatus } from "@/lib/domain/towing";
import { compactDateTime, money, phoneHref } from "@/lib/ui/format";

type Status = RequestStatus;

type TowRequest = {
  id: string;
  status: Status;
  pickup_address: string;
  dropoff_address: string;
  destination_type?: DestinationType | null;
  destination_place_name?: string | null;
  destination_notes?: string | null;
  car_type: string;
  notes?: string | null;
  distance_km?: number | string | null;
  quoted_price_ghs?: number | string | null;
  final_price_ghs?: number | string | null;
  requested_at: string;
  accepted_at?: string | null;
  customer?: { full_name?: string | null; phone?: string | null } | null;
  driver?: { full_name?: string | null; phone?: string | null } | null;
  fault_types?: { label?: string | null } | null;
  partner_mechanics?: { name?: string | null; phone?: string | null; address?: string | null; area?: string | null } | null;
};

type Driver = {
  user_id: string;
  status: "pending" | "approved" | "rejected" | "suspended";
  is_online: boolean;
  truck_plate_number: string;
  truck_type: string;
  truck_capacity_tons?: number | string | null;
  license_number: string;
  rating_avg?: number | string | null;
  rating_count?: number | string | null;
  location_updated_at?: string | null;
  profiles?: { full_name?: string | null; phone?: string | null } | null;
  active_job?: null | { id: string; status: Status; pickup_address: string; dropoff_address: string; quoted_price_ghs?: number | string | null };
};

const STATUS_STYLES: Record<Status, string> = {
  pending: "border-amber/30 bg-amber/10 text-amber",
  accepted: "border-sky-300/30 bg-sky-400/10 text-sky-200",
  arrived: "border-indigo-300/30 bg-indigo-400/10 text-indigo-200",
  towing: "border-emerald-300/30 bg-emerald-400/10 text-emerald-200",
  completed: "border-white/20 bg-white/10 text-cream",
  cancelled: "border-signal/30 bg-signal/10 text-signal",
};

export default function AdminDashboard() {
  const supabase = createClient();
  const router = useRouter();
  const [requests, setRequests] = useState<TowRequest[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [pendingDrivers, setPendingDrivers] = useState<Driver[]>([]);
  const [partnerMechanics, setPartnerMechanics] = useState<any[]>([]);
  const [selectedStatus, setSelectedStatus] = useState<Status | "all" | "active">("active");
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const approvedDrivers = useMemo(() => drivers.filter((d) => d.status === "approved"), [drivers]);
  const onlineFreeDrivers = useMemo(
    () => approvedDrivers.filter((d) => d.is_online && !d.active_job),
    [approvedDrivers]
  );

  const filteredRequests = useMemo(() => {
    if (selectedStatus === "all") return requests;
    if (selectedStatus === "active") return requests.filter((r) => ACTIVE_REQUEST_STATUSES.includes(r.status));
    return requests.filter((r) => r.status === selectedStatus);
  }, [requests, selectedStatus]);

  const stats = useMemo(() => {
    const base: Record<string, number> = { total: requests.length, active: 0, pending: 0, accepted: 0, arrived: 0, towing: 0, completed: 0, cancelled: 0 };
    for (const req of requests) {
      base[req.status] = (base[req.status] ?? 0) + 1;
      if (ACTIVE_REQUEST_STATUSES.includes(req.status)) base.active += 1;
    }
    return base;
  }, [requests]);

  const loadAll = useCallback(async () => {
    setError(null);

    try {
      const body = await apiFetch<{
        requests: TowRequest[];
        drivers: Driver[];
        pending_drivers: Driver[];
        mechanics: any[];
        warnings?: string[];
      }>("/api/admin/dispatch?limit=200", { timeoutMs: 20000 });

      setRequests(body.requests ?? []);
      setDrivers(body.drivers ?? []);
      setPendingDrivers(body.pending_drivers ?? []);
      setPartnerMechanics(body.mechanics ?? []);

      const warnings = Array.isArray(body.warnings) ? body.warnings : [];

      if (warnings.length) setError(warnings.join(" | "));
      setLastUpdated(new Date());
    } catch (err) {
      if (isAuthError(err)) {
        router.replace("/admin");
        return;
      }
      throw err;
    }
  }, [router]);

  useEffect(() => {
    let alive = true;
    async function firstLoad() {
      try {
        setLoading(true);
        await loadAll();
      } catch (e) {
        if (alive) setError(apiErrorMessage(e, "Something went wrong."));
      } finally {
        if (alive) setLoading(false);
      }
    }
    firstLoad();
    return () => {
      alive = false;
    };
  }, [loadAll]);

  usePolling(() => loadAll().catch((e) => setError(apiErrorMessage(e, "Refresh failed."))), 15000, !loading);

  useSupabaseRefresh(
    supabase,
    "admin-dispatch-board",
    [
      { table: "tow_requests" },
      { table: "driver_profiles" },
    ],
    () => loadAll(),
    !loading
  );

  async function decide(driverId: string, decision: "approve" | "reject") {
    setBusyId(driverId);
    setError(null);
    try {
      await apiFetch(`/api/admin/drivers/${driverId}/approve`, { method: "POST", body: { decision } });
      await loadAll();
    } catch (err) {
      setError(apiErrorMessage(err, "Driver decision failed."));
    } finally {
      setBusyId(null);
    }
  }

  async function assignDriver(requestId: string) {
    const driverId = assignments[requestId];
    if (!driverId) {
      setError("Select a driver before assigning the job.");
      return;
    }

    setBusyId(requestId);
    setError(null);
    try {
      await apiFetch(`/api/admin/requests/${requestId}/assign`, { method: "POST", body: { driver_id: driverId } });
      await loadAll();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not assign this driver."));
    } finally {
      setBusyId(null);
    }
  }

  async function updateStatus(requestId: string, status: Status, clearDriver = false) {
    setBusyId(requestId);
    setError(null);
    try {
      await apiFetch(`/api/admin/requests/${requestId}/status`, { method: "POST", body: { status, clear_driver: clearDriver } });
      await loadAll();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not update job status."));
    } finally {
      setBusyId(null);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/admin");
  }

  return (
    <main className="min-h-screen bg-asphalt px-4 py-6 text-cream md:px-8 md:py-8">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="font-display text-sm uppercase tracking-[0.25em] text-amber">Hook Up Towing Services</p>
            <h1 className="mt-1 font-display text-3xl font-800 md:text-5xl">Dispatch command center</h1>
            <p className="mt-2 max-w-2xl text-sm text-steel">
              Manage live breakdown requests, assign approved tow drivers, approve new operators, and keep customers moving.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {lastUpdated && <span className="rounded-full border border-white/10 px-3 py-2 text-xs text-steel">Updated {compactDateTime(lastUpdated.toISOString())}</span>}
            <button onClick={() => loadAll().catch((e) => setError(e instanceof Error ? e.message : "Refresh failed."))} className="rounded-full border border-white/15 px-4 py-2 text-sm text-cream">
              Refresh
            </button>
            <button onClick={signOut} className="rounded-full border border-signal/60 px-4 py-2 text-sm text-signal">
              Sign out
            </button>
          </div>
        </header>

        {error && <div className="mt-5 rounded-xl border border-signal/30 bg-signal/10 px-4 py-3 text-sm text-signal">{error}</div>}

        <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Stat label="Active jobs" value={stats.active} />
          <Stat label="Searching" value={stats.pending} />
          <Stat label="Online free drivers" value={onlineFreeDrivers.length} />
          <Stat label="Pending applications" value={pendingDrivers.length} />
          <Stat label="Partner mechanics" value={partnerMechanics.length} />
        </section>

        <div className="mt-8 grid gap-6 xl:grid-cols-[1fr_380px]">
          <section className="rounded-3xl border border-white/10 bg-asphalt2/70 p-4 md:p-5">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <h2 className="font-display text-2xl font-800">Tow requests</h2>
                <p className="text-sm text-steel">Assign pending jobs or intervene in active trips.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(["active", "all", "pending", "accepted", "arrived", "towing", "completed", "cancelled"] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => setSelectedStatus(s)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold ${selectedStatus === s ? "bg-amber text-asphalt" : "border border-white/10 text-steel"}`}
                  >
                    {s === "active" ? "Active" : s === "all" ? "All" : REQUEST_STATUS_LABEL[s as Status]}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <p className="mt-8 text-sm text-steel">Loading dispatch board…</p>
            ) : filteredRequests.length === 0 ? (
              <div className="mt-6 rounded-2xl border border-dashed border-white/10 p-8 text-center text-sm text-steel">
                No requests in this view.
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                {filteredRequests.map((request) => (
                  <RequestCard
                    key={request.id}
                    request={request}
                    drivers={approvedDrivers}
                    selectedDriverId={assignments[request.id] ?? ""}
                    setSelectedDriverId={(value) => setAssignments((prev) => ({ ...prev, [request.id]: value }))}
                    assignDriver={() => assignDriver(request.id)}
                    updateStatus={(status, clearDriver) => updateStatus(request.id, status, clearDriver)}
                    busy={busyId === request.id}
                  />
                ))}
              </div>
            )}
          </section>

          <aside className="space-y-6">
            <section className="rounded-3xl border border-white/10 bg-asphalt2/70 p-5">
              <h2 className="font-display text-2xl font-800">Drivers</h2>
              <p className="mt-1 text-sm text-steel">Approved operators and their current availability.</p>
              <div className="mt-4 space-y-3">
                {approvedDrivers.length === 0 && <p className="text-sm text-steel">No approved drivers yet.</p>}
                {approvedDrivers.map((driver) => (
                  <DriverCard key={driver.user_id} driver={driver} />
                ))}
              </div>
            </section>

            <section className="rounded-3xl border border-white/10 bg-asphalt2/70 p-5">
              <h2 className="font-display text-2xl font-800">Partner mechanics</h2>
              <p className="mt-1 text-sm text-steel">Preferred mechanic destinations customers can choose before requesting a tow.</p>
              <div className="mt-4 space-y-3">
                {partnerMechanics.length === 0 && <p className="text-sm text-steel">No partner mechanics yet. Add seed rows with the v13 SQL file.</p>}
                {partnerMechanics.slice(0, 6).map((mechanic) => (
                  <div key={mechanic.id} className="rounded-2xl border border-white/10 bg-asphalt p-4">
                    <p className="font-semibold">{mechanic.name}</p>
                    <p className="text-sm text-steel">{mechanic.area || mechanic.address}</p>
                    {mechanic.phone && <p className="mt-1 text-xs text-steel">{mechanic.phone}</p>}
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-3xl border border-white/10 bg-asphalt2/70 p-5">
              <h2 className="font-display text-2xl font-800">Driver applications</h2>
              <p className="mt-1 text-sm text-steel">Approve vetted drivers after checking documents.</p>
              <div className="mt-4 space-y-3">
                {pendingDrivers.length === 0 && <p className="text-sm text-steel">Nothing pending.</p>}
                {pendingDrivers.map((driver) => (
                  <div key={driver.user_id} className="rounded-2xl border border-white/10 bg-asphalt p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold">{driver.profiles?.full_name ?? "Unnamed driver"}</p>
                        <p className="text-sm text-steel">{driver.profiles?.phone ?? "No phone"}</p>
                        <p className="mt-1 text-xs text-steel">Plate {driver.truck_plate_number} · License {driver.license_number}</p>
                      </div>
                    </div>
                    <div className="mt-3 flex gap-2">
                      <button disabled={busyId === driver.user_id} onClick={() => decide(driver.user_id, "approve")} className="rounded-full bg-amber px-4 py-2 text-xs font-bold text-asphalt disabled:opacity-50">
                        Approve
                      </button>
                      <button disabled={busyId === driver.user_id} onClick={() => decide(driver.user_id, "reject")} className="rounded-full border border-signal px-4 py-2 text-xs font-bold text-signal disabled:opacity-50">
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </aside>
        </div>
      </div>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-asphalt2 p-4">
      <p className="text-xs uppercase tracking-widest text-steel">{label}</p>
      <p className="mt-2 font-display text-3xl font-800 text-cream">{value}</p>
    </div>
  );
}

function RequestCard({
  request,
  drivers,
  selectedDriverId,
  setSelectedDriverId,
  assignDriver,
  updateStatus,
  busy,
}: {
  request: TowRequest;
  drivers: Driver[];
  selectedDriverId: string;
  setSelectedDriverId: (value: string) => void;
  assignDriver: () => void;
  updateStatus: (status: Status, clearDriver?: boolean) => void;
  busy: boolean;
}) {
  const assignable = !["completed", "cancelled"].includes(request.status);
  const freeDrivers = drivers.filter((d) => !d.active_job || d.user_id === selectedDriverId || request.driver?.full_name === d.profiles?.full_name);

  return (
    <article className="rounded-2xl border border-white/10 bg-asphalt p-4 shadow-2xl shadow-black/10">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${STATUS_STYLES[request.status]}`}>
              {REQUEST_STATUS_LABEL[request.status]}
            </span>
            <span className="text-xs text-steel">#{request.id.slice(0, 8)}</span>
            <span className="text-xs text-steel">Requested {compactDateTime(request.requested_at)}</span>
          </div>
          <h3 className="mt-3 text-lg font-bold leading-snug">
            {request.pickup_address} <span className="text-amber">→</span> {request.dropoff_address}
          </h3>
          <div className="mt-3 grid gap-2 text-sm text-steel md:grid-cols-2">
            <Info label="Customer" value={request.customer?.full_name ?? "—"} />
            <Info label="Phone" value={request.customer?.phone ?? "—"} href={phoneHref(request.customer?.phone)} />
            <Info label="Vehicle" value={request.car_type} />
            <Info label="Fault" value={request.fault_types?.label ?? "—"} />
            <Info label="Destination type" value={destinationLabel(request)} />
            <Info label="Fare" value={money(request.final_price_ghs ?? request.quoted_price_ghs)} />
            <Info label="Driver" value={request.driver?.full_name ?? "Unassigned"} />
          </div>
          {request.partner_mechanics?.name && <p className="mt-3 rounded-xl bg-amber/10 p-3 text-sm text-amber">Partner mechanic: {request.partner_mechanics.name} · {request.partner_mechanics.phone ?? "No phone"}</p>}
          {request.destination_notes && <p className="mt-3 rounded-xl bg-white/5 p-3 text-sm text-steel">Destination note: {request.destination_notes}</p>}
          {request.notes && <p className="mt-3 rounded-xl bg-white/5 p-3 text-sm text-steel">Note: {request.notes}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={`/track/${request.id}`} target="_blank" className="rounded-full border border-white/10 px-3 py-1.5 text-xs font-semibold text-cream">
              Open tracking page
            </a>
            {request.customer?.phone && (
              <a href={phoneHref(request.customer.phone)} className="rounded-full border border-white/10 px-3 py-1.5 text-xs font-semibold text-cream">
                Call customer
              </a>
            )}
          </div>
        </div>

        <div className="w-full rounded-2xl border border-white/10 bg-asphalt2 p-3 lg:w-80">
          <p className="text-xs font-semibold uppercase tracking-widest text-steel">Dispatch action</p>
          {assignable ? (
            <div className="mt-3 space-y-3">
              <select value={selectedDriverId} onChange={(e) => setSelectedDriverId(e.target.value)} className="input-small">
                <option value="">Select approved driver</option>
                {freeDrivers.map((driver) => (
                  <option key={driver.user_id} value={driver.user_id}>
                    {driver.profiles?.full_name ?? "Driver"} · {driver.is_online ? "online" : "offline"} · {driver.truck_plate_number}
                  </option>
                ))}
              </select>
              <button disabled={busy || !selectedDriverId} onClick={assignDriver} className="btn-admin-primary w-full disabled:opacity-50">
                {request.driver ? "Reassign driver" : "Assign driver"}
              </button>
              <div className="grid grid-cols-2 gap-2">
                {request.status === "pending" && (
                  <button disabled={busy} onClick={() => updateStatus("cancelled")} className="btn-admin-danger">
                    Cancel
                  </button>
                )}
                {request.status === "accepted" && (
                  <button disabled={busy} onClick={() => updateStatus("arrived")} className="btn-admin-secondary">
                    Mark arrived
                  </button>
                )}
                {request.status === "arrived" && (
                  <button disabled={busy} onClick={() => updateStatus("towing")} className="btn-admin-secondary">
                    Start towing
                  </button>
                )}
                {request.status === "towing" && (
                  <button disabled={busy} onClick={() => updateStatus("completed")} className="btn-admin-secondary">
                    Complete
                  </button>
                )}
                {request.driver && request.status !== "pending" && request.status !== "completed" && request.status !== "cancelled" && (
                  <button disabled={busy} onClick={() => updateStatus("pending", true)} className="btn-admin-muted">
                    Unassign
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="mt-3 text-sm text-steel">No dispatch actions available for this job.</p>
          )}
        </div>
      </div>
      <style jsx global>{`
        .input-small {
          width: 100%;
          border-radius: 0.75rem;
          border: 1px solid rgba(255, 255, 255, 0.15);
          background: #0b1e2d;
          color: #f5f1e8;
          padding: 0.7rem 0.8rem;
          font-size: 0.875rem;
        }
        .btn-admin-primary {
          border-radius: 9999px;
          background: #ffb627;
          color: #0b1e2d;
          font-weight: 800;
          padding: 0.7rem 1rem;
          font-size: 0.875rem;
        }
        .btn-admin-secondary,
        .btn-admin-muted,
        .btn-admin-danger {
          border-radius: 9999px;
          border: 1px solid rgba(255, 255, 255, 0.12);
          padding: 0.6rem 0.8rem;
          font-size: 0.75rem;
          font-weight: 700;
        }
        .btn-admin-secondary { color: #f5f1e8; }
        .btn-admin-muted { color: #5c6670; }
        .btn-admin-danger { color: #e63946; border-color: rgba(230, 57, 70, 0.6); }
      `}</style>
    </article>
  );
}

function DriverCard({ driver }: { driver: Driver }) {
  const isBusy = !!driver.active_job;
  return (
    <div className="rounded-2xl border border-white/10 bg-asphalt p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{driver.profiles?.full_name ?? "Unnamed driver"}</p>
          <p className="text-sm text-steel">{driver.profiles?.phone ?? "No phone"}</p>
          <p className="mt-1 text-xs text-steel">{driver.truck_plate_number} · {driver.truck_type}</p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${driver.is_online ? "bg-amber text-asphalt" : "bg-white/10 text-steel"}`}>
          {driver.is_online ? "Online" : "Offline"}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs text-steel">
        <span className="rounded-full bg-white/5 px-2.5 py-1">{isBusy ? "Busy" : "Free"}</span>
        <span className="rounded-full bg-white/5 px-2.5 py-1">Rating {Number(driver.rating_avg ?? 0).toFixed(1)}</span>
        {driver.location_updated_at && <span className="rounded-full bg-white/5 px-2.5 py-1">GPS {compactDateTime(driver.location_updated_at)}</span>}
      </div>
      {driver.active_job && (
        <p className="mt-3 rounded-xl bg-amber/10 p-3 text-xs text-amber">
          Active: {driver.active_job.pickup_address} → {driver.active_job.dropoff_address}
        </p>
      )}
    </div>
  );
}

function Info({ label, value, href }: { label: string; value?: string; href?: string }) {
  return (
    <div className="rounded-xl bg-white/5 px-3 py-2">
      <p className="text-[11px] uppercase tracking-widest text-steel">{label}</p>
      {href ? (
        <a className="mt-1 block font-semibold text-cream" href={href}>{value}</a>
      ) : (
        <p className="mt-1 font-semibold text-cream">{value}</p>
      )}
    </div>
  );
}


function destinationLabel(request: TowRequest) {
  const type = request.destination_type ?? "custom";
  const typeLabel = DESTINATION_TYPE_LABEL[type] ?? "Destination";
  const place = request.partner_mechanics?.name ?? request.destination_place_name;
  return place ? `${typeLabel}: ${place}` : typeLabel;
}
