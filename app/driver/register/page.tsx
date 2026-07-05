"use client";

export const dynamic = "force-dynamic";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { uploadDriverDocument } from "@/lib/uploadDriverDocument";

export default function DriverRegisterPage() {
  const router = useRouter();
  const supabase = createClient();

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);

  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    date_of_birth: "",
    ghana_card_number: "",
    residential_address: "",
    emergency_contact_name: "",
    emergency_contact_phone: "",
    license_number: "",
    truck_plate_number: "",
    truck_type: "heavy_truck",
    truck_capacity_tons: "",
  });
  const [ghanaCardFile, setGhanaCardFile] = useState<File | null>(null);
  const [licenseFile, setLicenseFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let alive = true;

    async function loadUserProfile() {
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        router.replace("/driver/login?redirect=/driver/register");
        return;
      }

      if (!alive) return;
      setUserId(data.user.id);

      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name, phone")
        .eq("id", data.user.id)
        .maybeSingle();

      if (alive && profile) {
        setForm((current) => ({
          ...current,
          full_name: profile.full_name ?? "",
          phone: profile.phone ?? "",
        }));
      }

      if (alive) setCheckingAuth(false);
    }

    loadUserProfile();
    return () => {
      alive = false;
    };
  }, [supabase, router]);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!userId) return;
    if (!ghanaCardFile) return setError("Upload a photo of your Ghana Card.");
    if (!licenseFile) return setError("Upload a photo of your driving license.");

    setSubmitting(true);
    try {
      const [ghanaCardPath, licensePath] = await Promise.all([
        uploadDriverDocument(userId, ghanaCardFile, "ghana-card"),
        uploadDriverDocument(userId, licenseFile, "license"),
      ]);

      const res = await fetch("/api/driver/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          truck_capacity_tons: form.truck_capacity_tons ? Number(form.truck_capacity_tons) : undefined,
          ghana_card_photo_path: ghanaCardPath,
          license_photo_url: licensePath,
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (res.status === 401) {
          router.replace("/driver/login?redirect=/driver/register");
          return;
        }
        throw new Error(typeof body.error === "string" ? body.error : "Registration failed.");
      }

      router.push("/driver/dashboard?applied=1");
    } catch (err: any) {
      setError(err.message || "Something went wrong uploading your documents. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (checkingAuth) {
    return <main className="flex min-h-screen items-center justify-center bg-asphalt text-cream">Loading…</main>;
  }

  return (
    <main className="min-h-screen bg-asphalt px-6 py-10 text-cream">
      <div className="mx-auto max-w-md">
        <h1 className="font-display text-3xl font-800">Driver application</h1>
        <p className="mt-1 text-sm text-steel">
          We verify every driver before they can go online. This takes a couple of minutes to fill out.
        </p>

        <form onSubmit={submit} className="mt-8 space-y-6">
          <fieldset className="space-y-4">
            <legend className="mb-1 font-display text-sm uppercase tracking-widest text-amber">
              Personal identification
            </legend>
            <input
              required
              placeholder="Driver full name"
              className="input"
              value={form.full_name}
              onChange={(e) => set("full_name", e.target.value)}
            />
            <input
              required
              type="tel"
              placeholder="Driver phone number"
              className="input"
              value={form.phone}
              onChange={(e) => set("phone", e.target.value)}
            />
            <input
              required
              type="date"
              aria-label="Date of birth"
              className="input"
              value={form.date_of_birth}
              onChange={(e) => set("date_of_birth", e.target.value)}
            />
            <input
              required
              placeholder="Ghana Card number (GHA-XXXXXXXXX-X)"
              className="input"
              value={form.ghana_card_number}
              onChange={(e) => set("ghana_card_number", e.target.value)}
            />
            <FileField label="Photo of Ghana Card (front)" onChange={setGhanaCardFile} />
            <input
              required
              placeholder="Residential address"
              className="input"
              value={form.residential_address}
              onChange={(e) => set("residential_address", e.target.value)}
            />
            <input
              required
              placeholder="Emergency contact name"
              className="input"
              value={form.emergency_contact_name}
              onChange={(e) => set("emergency_contact_name", e.target.value)}
            />
            <input
              required
              placeholder="Emergency contact phone"
              className="input"
              value={form.emergency_contact_phone}
              onChange={(e) => set("emergency_contact_phone", e.target.value)}
            />
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="mb-1 font-display text-sm uppercase tracking-widest text-amber">
              License &amp; vehicle
            </legend>
            <input
              required
              placeholder="Driving license number"
              className="input"
              value={form.license_number}
              onChange={(e) => set("license_number", e.target.value)}
            />
            <FileField label="Photo of driving license" onChange={setLicenseFile} />
            <input
              required
              placeholder="Truck plate number"
              className="input"
              value={form.truck_plate_number}
              onChange={(e) => set("truck_plate_number", e.target.value)}
            />
            <select className="input" value={form.truck_type} onChange={(e) => set("truck_type", e.target.value)}>
              <option value="heavy_truck">Heavy tow truck</option>
              <option value="pickup">Pickup with tow bar</option>
              <option value="other">Other</option>
            </select>
            <input
              placeholder="Towing capacity in tons (optional)"
              type="number"
              className="input"
              value={form.truck_capacity_tons}
              onChange={(e) => set("truck_capacity_tons", e.target.value)}
            />
          </fieldset>

          {error && <p className="rounded-lg bg-signal/10 px-4 py-3 text-sm text-signal">{error}</p>}

          <button disabled={submitting} className="btn-primary w-full">
            {submitting ? "Submitting…" : "Submit application"}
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
          width: 100%;
          border-radius: 9999px;
          background: #ffb627;
          color: #0b1e2d;
          font-weight: 700;
          padding: 0.9rem;
        }
        .btn-primary:disabled {
          opacity: 0.6;
        }
      `}</style>
    </main>
  );
}

function FileField({ label, onChange }: { label: string; onChange: (f: File | null) => void }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm text-steel">{label}</span>
      <input
        required
        type="file"
        accept="image/*"
        className="input"
        onChange={(e) => onChange(e.target.files?.[0] ?? null)}
      />
    </label>
  );
}
