const REVERSE_CACHE_TTL_MS = 10 * 60 * 1000;
const REVERSE_TIMEOUT_MS = 8000;
const reverseCache = new Map<string, { expiresAt: number; address: string | null }>();

function cacheKey(lat: number, lng: number) {
  // 5 decimals is precise to roughly a meter while allowing cache reuse after small marker drags.
  return `${lat.toFixed(5)},${lng.toFixed(5)}`;
}

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = REVERSE_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new DOMException("Reverse geocoding timed out", "TimeoutError")), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

// Turns lat/lng into a human-readable address using OpenStreetMap's
// Nominatim service — free, no API key. Fine for an MVP's volume; swap
// for Google Geocoding or Mapbox once you need higher rate limits or
// better Ghana address coverage.
export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  const key = cacheKey(lat, lng);
  const cached = reverseCache.get(key);
  if (cached && cached.expiresAt >= Date.now()) return cached.address;
  if (cached) reverseCache.delete(key);

  try {
    const res = await fetchWithTimeout(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18`,
      { headers: { Accept: "application/json" } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const address = typeof data.display_name === "string" ? data.display_name : null;
    if (reverseCache.size > 120) {
      const oldestKey = reverseCache.keys().next().value;
      if (oldestKey) reverseCache.delete(oldestKey);
    }
    reverseCache.set(key, { expiresAt: Date.now() + REVERSE_CACHE_TTL_MS, address });
    return address;
  } catch {
    return null;
  }
}
