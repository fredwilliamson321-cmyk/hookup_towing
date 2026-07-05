"use client";

export const dynamic = "force-dynamic";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import nextDynamic from "next/dynamic";
import { createClient } from "@/lib/supabase/client";
import { reverseGeocode } from "@/lib/reverseGeocode";
import { geocodeFirstGhanaPlace, searchGhanaPlaces, type GeocodeResult } from "@/lib/geocoding";
import { DESTINATION_TYPE_LABEL, DESTINATION_TYPES, VEHICLE_TYPES, type DestinationType } from "@/lib/domain/towing";
import { googleMapsSearchHref } from "@/lib/ui/format";

const LiveMap = nextDynamic(() => import("@/components/LiveMap"), { ssr: false });

type FaultType = { id: number; label: string };
type Coords = { lat: number; lng: number };
type PickTarget = "pickup" | "dropoff";
type PartnerMechanic = {
  id: string;
  name: string;
  phone?: string | null;
  address: string;
  area?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  services?: string[] | string | null;
  is_featured?: boolean | null;
};

const GEO_OPTIONS: PositionOptions = { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 };

const DESTINATION_HELP: Record<DestinationType, string> = {
  custom: "Enter any destination the customer chooses.",
  nearby_mechanic: "Use Google Maps to find a mechanic near the pickup, or search/pin a mechanic destination here.",
  partner_mechanic: "Choose from your approved partner mechanic network.",
  home: "Tow the vehicle to the customer's home or residence.",
  dealership: "Tow the vehicle to a dealership or brand workshop.",
  workshop: "Tow the vehicle to a specific workshop or garage.",
};

export default function RequestPage() {
  const router = useRouter();
  const supabase = createClient();

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [faultTypes, setFaultTypes] = useState<FaultType[]>([]);
  const [partnerMechanics, setPartnerMechanics] = useState<PartnerMechanic[]>([]);
  const [pickupAddress, setPickupAddress] = useState("");
  const [pickupCoords, setPickupCoords] = useState<Coords | null>(null);
  const [dropoffAddress, setDropoffAddress] = useState("");
  const [dropoffCoords, setDropoffCoords] = useState<Coords | null>(null);
  const [destinationType, setDestinationType] = useState<DestinationType>("custom");
  const [destinationPlaceName, setDestinationPlaceName] = useState("");
  const [destinationNotes, setDestinationNotes] = useState("");
  const [partnerMechanicId, setPartnerMechanicId] = useState<string | number | null>(null);
  const [carType, setCarType] = useState<(typeof VEHICLE_TYPES)[number]>("sedan");
  const [faultTypeId, setFaultTypeId] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [mapPickTarget, setMapPickTarget] = useState<PickTarget | null>(null);
  const [mapResolving, setMapResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedPartner = useMemo(
    () => partnerMechanics.find((mechanic) => String(mechanic.id) === String(partnerMechanicId)) ?? null,
    [partnerMechanicId, partnerMechanics]
  );

  const nearbyMechanicsHref = useMemo(
    () => googleMapsSearchHref("mechanic auto repair towing workshop", { lat: pickupCoords?.lat, lng: pickupCoords?.lng, address: pickupAddress }),
    [pickupAddress, pickupCoords]
  );

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      setIsLoggedIn(Boolean(data.user));
      if (data.user) {
        const { data: profile } = await supabase.from("profiles").select("full_name, phone").eq("id", data.user.id).maybeSingle();
        setCustomerName(profile?.full_name ?? "");
        setCustomerPhone(profile?.phone ?? "");
      }
      setCheckingAuth(false);
    });
  }, [supabase]);

  useEffect(() => {
    supabase
      .from("fault_types")
      .select("id, label")
      .eq("is_active", true)
      .then(({ data }) => data && setFaultTypes(data));

    fetch("/api/partner-mechanics", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { mechanics: [] }))
      .then((body) => setPartnerMechanics(Array.isArray(body.mechanics) ? body.mechanics : []))
      .catch(() => setPartnerMechanics([]));
  }, [supabase]);

  function setPickupFromPlace(place: GeocodeResult) {
    setPickupAddress(place.label);
    setPickupCoords({ lat: place.lat, lng: place.lng });
    setError(null);
  }

  function setDropoffFromPlace(place: GeocodeResult) {
    setDropoffAddress(place.label);
    setDropoffCoords({ lat: place.lat, lng: place.lng });
    if (!destinationPlaceName) setDestinationPlaceName(place.label.split(",")[0]);
    setError(null);
  }

  function useMyLocation() {
    if (!("geolocation" in navigator)) {
      setError("This browser doesn't support GPS location. Search your pickup address or pin it on the map.");
      return;
    }
    setError(null);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setPickupCoords(coords);
        const address = await reverseGeocode(coords.lat, coords.lng);
        setPickupAddress(address || "Current GPS location");
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        const reasons: Record<number, string> = {
          1: "Location permission was denied. Enable it in your browser/site settings, search the address, or pin the location on the map.",
          2: "Your device couldn't determine a location right now. Try moving outdoors, search the address, or pin the map.",
          3: "Getting your location took too long. Search the address or pin the map instead.",
        };
        setError(reasons[err.code] || "Couldn't get your location — search the address or pin the map.");
      },
      GEO_OPTIONS
    );
  }

  function chooseDestinationType(type: DestinationType) {
    setDestinationType(type);
    setPartnerMechanicId(null);
    if (type === "nearby_mechanic") {
      setDestinationPlaceName("");
      setDropoffAddress("");
      setDropoffCoords(null);
    }
  }

  function selectPartnerMechanic(id: string) {
    const mechanic = partnerMechanics.find((m) => String(m.id) === id);
    setPartnerMechanicId(id || null);
    if (!mechanic) return;
    setDestinationPlaceName(mechanic.name);
    setDropoffAddress(mechanic.address);
    if (mechanic.latitude != null && mechanic.longitude != null) {
      setDropoffCoords({ lat: Number(mechanic.latitude), lng: Number(mechanic.longitude) });
    } else {
      setDropoffCoords(null);
      setError("This partner mechanic does not have map coordinates yet. Pin the destination on the map before submitting.");
    }
  }

  const handleMapPick = useCallback(async (target: PickTarget, point: Coords) => {
    setError(null);
    setMapResolving(true);
    const address = await reverseGeocode(point.lat, point.lng);
    setMapResolving(false);
    const fallback = `Pinned location (${point.lat.toFixed(5)}, ${point.lng.toFixed(5)})`;
    if (target === "pickup") {
      setPickupCoords(point);
      setPickupAddress(address || fallback);
    } else {
      setDropoffCoords(point);
      setDropoffAddress(address || fallback);
      if (!destinationPlaceName && address) setDestinationPlaceName(address.split(",")[0]);
    }
  }, [destinationPlaceName]);

  async function resolveTypedLocations() {
    let resolvedPickup = pickupCoords;
    let resolvedDropoff = dropoffCoords;

    if (!resolvedPickup && pickupAddress.trim().length >= 3) {
      const place = await geocodeFirstGhanaPlace(pickupAddress);
      if (place) {
        resolvedPickup = { lat: place.lat, lng: place.lng };
        setPickupAddress(place.label);
        setPickupCoords(resolvedPickup);
      }
    }

    if (!resolvedDropoff && dropoffAddress.trim().length >= 3) {
      const place = await geocodeFirstGhanaPlace(dropoffAddress);
      if (place) {
        resolvedDropoff = { lat: place.lat, lng: place.lng };
        setDropoffAddress(place.label);
        setDropoffCoords(resolvedDropoff);
        if (!destinationPlaceName) setDestinationPlaceName(place.label.split(",")[0]);
      }
    }

    return { resolvedPickup, resolvedDropoff };
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!isLoggedIn && (!customerName.trim() || !customerPhone.trim())) {
      return setError("Enter your name and phone number so the driver and dispatch can contact you.");
    }

    if (destinationType === "partner_mechanic" && !partnerMechanicId) {
      return setError("Choose a partner mechanic or select a different destination option.");
    }
    if (!faultTypeId) return setError("Select what's wrong with the vehicle.");

    setSubmitting(true);
    const { resolvedPickup, resolvedDropoff } = await resolveTypedLocations();

    if (!resolvedPickup) {
      setSubmitting(false);
      return setError("Set the pickup using GPS, address search, or by pinning it on the map.");
    }
    if (!pickupAddress.trim()) {
      setSubmitting(false);
      return setError("Add a pickup description so the driver can find you quickly.");
    }
    if (!resolvedDropoff) {
      setSubmitting(false);
      return setError("Set the destination using address search, a partner mechanic, or by pinning it on the map.");
    }
    if (!dropoffAddress.trim()) {
      setSubmitting(false);
      return setError("Add a destination address or description.");
    }

    const res = await fetch("/api/requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_name: customerName || undefined,
        customer_phone: customerPhone || undefined,
        pickup: { ...resolvedPickup, address: pickupAddress },
        dropoff: { ...resolvedDropoff, address: dropoffAddress },
        car_type: carType,
        fault_type_id: faultTypeId,
        notes: notes || undefined,
        destination_type: destinationType,
        destination_place_name: destinationPlaceName || undefined,
        destination_notes: destinationNotes || undefined,
        partner_mechanic_id: partnerMechanicId,
      }),
    });
    setSubmitting(false);

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(typeof body.error === "string" ? body.error : "Couldn't submit your request. Please try again.");
      return;
    }
    const { request } = await res.json();
    router.push(`/track/${request.tracking_token || request.id}`);
  }

  if (checkingAuth) {
    return <main className="flex min-h-screen items-center justify-center bg-asphalt text-cream">Loading…</main>;
  }

  return (
    <main className="min-h-screen bg-asphalt px-6 py-10 text-cream">
      <div className="mx-auto max-w-3xl">
        <h1 className="font-display text-3xl font-800">Request a tow truck</h1>
        <p className="mt-1 text-sm text-steel">No latitude or longitude needed. Use GPS, search an address, or pin the pickup and destination on the map.</p>

        <form onSubmit={submit} className="mt-8 space-y-6">
          <section className="rounded-3xl border border-white/10 bg-asphalt2 p-4 md:p-5">
            <p className="font-display text-sm uppercase tracking-widest text-amber">Contact</p>
            <h2 className="mt-1 font-display text-2xl font-800">Who should the driver call?</h2>
            <p className="mt-1 text-sm text-steel">You can request a tow without signing up. We use this for dispatch, tracking recovery, and driver contact.</p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <Field label="Your name"><input className="input" placeholder="Full name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></Field>
              <Field label="Phone number"><input className="input" placeholder="e.g. 0245481305" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} /></Field>
            </div>
            {!isLoggedIn && <p className="mt-3 text-xs text-steel">After submission, save the tracking code or link so you can return if you close the page.</p>}
          </section>

          <section className="rounded-3xl border border-white/10 bg-asphalt2 p-4 md:p-5">
            <p className="font-display text-sm uppercase tracking-widest text-amber">Pickup</p>
            <h2 className="mt-1 font-display text-2xl font-800">Where is the vehicle now?</h2>
            <div className="mt-4 grid gap-3 md:grid-cols-[1fr_auto]">
              <LocationSearchInput
                label="Pickup location"
                value={pickupAddress}
                placeholder="Search landmark, road, junction, shop, or area"
                selectedCoords={pickupCoords}
                onChange={(value) => {
                  setPickupAddress(value);
                  setPickupCoords(null);
                }}
                onSelect={setPickupFromPlace}
              />
              <button type="button" onClick={useMyLocation} className="btn-primary self-end !rounded-xl !px-4 !py-3">
                {locating ? "Locating…" : "Use my current location"}
              </button>
            </div>
            <p className="mt-3 text-xs text-steel">Tip: if the address is not clear, tap “Pin pickup on map” below and click the exact spot.</p>
          </section>

          <div className="grid gap-4 md:grid-cols-2">
            <Field label="What kind of vehicle?">
              <select className="input" value={carType} onChange={(e) => setCarType(e.target.value as typeof carType)}>
                {VEHICLE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.replace("_", " ")}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="What's the problem?">
              <select
                className="input"
                value={faultTypeId ?? ""}
                onChange={(e) => setFaultTypeId(Number(e.target.value))}
              >
                <option value="" disabled>
                  Select a fault
                </option>
                {faultTypes.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <section className="rounded-3xl border border-white/10 bg-asphalt2 p-4 md:p-5">
            <p className="font-display text-sm uppercase tracking-widest text-amber">Destination</p>
            <h2 className="mt-1 font-display text-2xl font-800">Where should we tow the vehicle?</h2>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {DESTINATION_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => chooseDestinationType(type)}
                  className={`rounded-2xl border px-4 py-3 text-left text-sm font-semibold ${destinationType === type ? "border-amber bg-amber/10 text-amber" : "border-white/10 bg-white/5 text-cream"}`}
                >
                  {DESTINATION_TYPE_LABEL[type]}
                </button>
              ))}
            </div>
            <p className="mt-3 text-sm text-steel">{DESTINATION_HELP[destinationType]}</p>

            {destinationType === "nearby_mechanic" && (
              <div className="mt-4 rounded-2xl border border-amber/20 bg-amber/10 p-4 text-sm">
                <p className="font-semibold text-amber">Find nearby mechanics with Google Maps</p>
                <p className="mt-1 text-steel">Open Maps, choose a suitable mechanic, then search or pin that mechanic as the destination here.</p>
                <a href={nearbyMechanicsHref} target="_blank" className="mt-3 inline-flex rounded-full bg-amber px-4 py-2 font-bold text-asphalt">
                  Search nearby mechanics
                </a>
              </div>
            )}

            {destinationType === "partner_mechanic" && (
              <Field label="Choose partner mechanic">
                <select className="input" value={partnerMechanicId == null ? "" : String(partnerMechanicId)} onChange={(e) => selectPartnerMechanic(e.target.value)}>
                  <option value="">Select a partner mechanic</option>
                  {partnerMechanics.map((mechanic) => (
                    <option key={String(mechanic.id)} value={String(mechanic.id)}>
                      {mechanic.name} · {mechanic.area || mechanic.address}
                    </option>
                  ))}
                </select>
                {selectedPartner && (
                  <div className="mt-3 rounded-2xl bg-white/5 p-3 text-sm text-steel">
                    <p className="font-semibold text-cream">{selectedPartner.name}</p>
                    <p>{selectedPartner.address}</p>
                    {selectedPartner.phone && <p>Phone: {selectedPartner.phone}</p>}
                    {mechanicServices(selectedPartner).length ? <p>Services: {mechanicServices(selectedPartner).join(", ")}</p> : null}
                  </div>
                )}
              </Field>
            )}

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <Field label={destinationType === "partner_mechanic" ? "Destination name" : "Destination / place name"}>
                <input
                  className="input"
                  placeholder="e.g. Kwame's Garage, Home, Toyota Ghana"
                  value={destinationPlaceName}
                  onChange={(e) => setDestinationPlaceName(e.target.value)}
                />
              </Field>
              <LocationSearchInput
                label="Destination address"
                value={dropoffAddress}
                placeholder="Search workshop, home area, dealership, landmark"
                selectedCoords={dropoffCoords}
                onChange={(value) => {
                  setDropoffAddress(value);
                  setDropoffCoords(null);
                }}
                onSelect={setDropoffFromPlace}
              />
            </div>

            <Field label="Destination note (optional)">
              <input
                className="input"
                placeholder="e.g. customer prefers this workshop, ask for Kofi at reception"
                value={destinationNotes}
                onChange={(e) => setDestinationNotes(e.target.value)}
              />
            </Field>
          </section>

          <section className="rounded-3xl border border-white/10 bg-asphalt2 p-4 md:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-display text-sm uppercase tracking-widest text-amber">Map pin</p>
                <h2 className="mt-1 font-display text-xl font-800">Fine-tune exact locations</h2>
                <p className="mt-1 text-xs text-steel">Click the map or drag the pins. Coordinates are saved silently in the background.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setMapPickTarget((current) => (current === "pickup" ? null : "pickup"))}
                  className={`rounded-full px-4 py-2 text-sm font-bold ${mapPickTarget === "pickup" ? "bg-amber text-asphalt" : "border border-amber text-amber"}`}
                >
                  Pin pickup
                </button>
                <button
                  type="button"
                  onClick={() => setMapPickTarget((current) => (current === "dropoff" ? null : "dropoff"))}
                  className={`rounded-full px-4 py-2 text-sm font-bold ${mapPickTarget === "dropoff" ? "bg-amber text-asphalt" : "border border-amber text-amber"}`}
                >
                  Pin destination
                </button>
              </div>
            </div>
            {mapResolving && <p className="mt-3 text-xs text-steel">Reading address from map pin…</p>}
            <div className="mt-4">
              <LiveMap pickup={pickupCoords} dropoff={dropoffCoords} activePickTarget={mapPickTarget} onPickPoint={handleMapPick} />
            </div>
          </section>

          <Field label="Anything else the driver should know? (optional)">
            <textarea className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>

          {error && <p className="rounded-lg bg-signal/10 px-4 py-3 text-sm text-signal">{error}</p>}

          <button type="submit" disabled={submitting} className="btn-primary w-full">
            {submitting ? "Finding you a driver…" : "Request tow truck"}
          </button>
        </form>
      </div>

      <style jsx global>{`
        .input {
          width: 100%;
          border-radius: 0.75rem;
          border: 1px solid rgba(255, 255, 255, 0.15);
          background: #122a3d;
          color: #f5f1e8;
          padding: 0.75rem 1rem;
        }
        .btn-primary {
          border-radius: 9999px;
          background: #ffb627;
          color: #0b1e2d;
          font-weight: 700;
          padding: 0.9rem 1.5rem;
        }
        .btn-primary:disabled { opacity: 0.6; }
        .btn-secondary {
          border-radius: 0.75rem;
          border: 1px solid #ffb627;
          color: #ffb627;
          padding: 0 1rem;
          font-size: 0.875rem;
        }
      `}</style>
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-steel">{label}</span>
      {children}
    </label>
  );
}

function LocationSearchInput({
  label,
  value,
  placeholder,
  selectedCoords,
  onChange,
  onSelect,
}: {
  label: string;
  value: string;
  placeholder: string;
  selectedCoords: Coords | null;
  onChange: (value: string) => void;
  onSelect: (place: GeocodeResult) => void;
}) {
  const [query, setQuery] = useState(value);
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 3 || selectedCoords) {
      setResults([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    let disposed = false;
    setLoading(true);

    const timeout = window.setTimeout(async () => {
      try {
        const places = await searchGhanaPlaces(trimmed, controller.signal);
        if (!disposed) {
          setResults(places);
          setOpen(true);
        }
      } catch {
        if (!disposed) setResults([]);
      } finally {
        if (!disposed) setLoading(false);
      }
    }, 350);

    return () => {
      disposed = true;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [query, selectedCoords]);

  function choose(place: GeocodeResult) {
    setQuery(place.label);
    setOpen(false);
    setResults([]);
    onSelect(place);
  }

  return (
    <div className="relative">
      <Field label={label}>
        <input
          className="input"
          placeholder={placeholder}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            onChange(e.target.value);
          }}
          onFocus={() => results.length && setOpen(true)}
        />
      </Field>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-steel">
        {selectedCoords ? (
          <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-emerald-200">Map point saved</span>
        ) : loading ? (
          <span>Searching address suggestions…</span>
        ) : (
          <span>Start typing and select a suggestion, or pin it on the map.</span>
        )}
      </div>
      {open && results.length > 0 && (
        <div className="absolute z-[600] mt-2 max-h-64 w-full overflow-auto rounded-2xl border border-white/10 bg-[#0f2538] shadow-2xl">
          {results.map((place) => (
            <button
              key={place.id}
              type="button"
              onClick={() => choose(place)}
              className="block w-full border-b border-white/5 px-4 py-3 text-left text-sm text-cream hover:bg-white/10"
            >
              <span className="block font-semibold">{place.label}</span>
              {place.category && <span className="text-xs text-steel">{place.category}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}


function mechanicServices(mechanic: PartnerMechanic | null) {
  if (!mechanic?.services) return [];
  if (Array.isArray(mechanic.services)) return mechanic.services.filter(Boolean);
  return String(mechanic.services).split(",").map((part) => part.trim()).filter(Boolean);
}
