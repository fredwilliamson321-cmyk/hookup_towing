export function money(value?: number | string | null) {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num) || num <= 0) return "—";
  return `GHS ${num.toFixed(2)}`;
}

export function compactDateTime(value?: string | Date | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function phoneHref(phone?: string | null) {
  if (!phone) return undefined;
  return `tel:${phone.replace(/\s+/g, "")}`;
}

export function googleMapsHref(lat?: number | null, lng?: number | null, address?: string | null) {
  if (lat != null && lng != null) return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  if (address) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  return undefined;
}

export function googleMapsSearchHref(query: string, near?: { lat?: number | null; lng?: number | null; address?: string | null }) {
  const base = query.trim() || "mechanic near me";
  const location = near?.lat != null && near?.lng != null ? ` near ${near.lat},${near.lng}` : near?.address ? ` near ${near.address}` : "";
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${base}${location}`)}`;
}

export function formatPhoneOrDash(value?: string | null) {
  return value && value.trim() ? value : "—";
}
