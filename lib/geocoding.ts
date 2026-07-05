export type GeocodeResult = {
  id: string;
  label: string;
  lat: number;
  lng: number;
  category?: string;
};

const GHANA_VIEWBOX = "-3.3,11.2,1.2,4.5"; // left,top,right,bottom for Nominatim
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
const SEARCH_TIMEOUT_MS = 8000;
const searchCache = new Map<string, { expiresAt: number; results: GeocodeResult[] }>();

function toNumber(value: unknown) {
  const numeric = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(numeric) ? numeric : null;
}

function compactLabel(displayName: string) {
  return displayName
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 5)
    .join(", ");
}

function cacheKey(query: string) {
  return query.trim().toLowerCase().replace(/\s+/g, " ");
}

function getCachedSearch(key: string) {
  const cached = searchCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt < Date.now()) {
    searchCache.delete(key);
    return null;
  }
  return cached.results;
}

function setCachedSearch(key: string, results: GeocodeResult[]) {
  if (searchCache.size > 80) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
  searchCache.set(key, { expiresAt: Date.now() + SEARCH_CACHE_TTL_MS, results });
}

function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = SEARCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const externalSignal = options.signal;
  const onAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort(externalSignal.reason);
    else externalSignal.addEventListener("abort", onAbort, { once: true });
  }
  const timeout = setTimeout(() => controller.abort(new DOMException("Geocoding timed out", "TimeoutError")), timeoutMs);

  return fetch(url, { ...options, signal: controller.signal }).finally(() => {
    clearTimeout(timeout);
    if (externalSignal) externalSignal.removeEventListener("abort", onAbort);
  });
}

export async function searchGhanaPlaces(query: string, signal?: AbortSignal): Promise<GeocodeResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  const key = cacheKey(trimmed);
  const cached = getCachedSearch(key);
  if (cached) return cached;

  const params = new URLSearchParams({
    q: trimmed,
    format: "jsonv2",
    addressdetails: "1",
    limit: "6",
    countrycodes: "gh",
    viewbox: GHANA_VIEWBOX,
    bounded: "0",
  });

  try {
    const res = await fetchWithTimeout(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: { Accept: "application/json" },
      signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      place_id?: number | string;
      osm_id?: number | string;
      display_name?: string;
      lat?: string | number;
      lon?: string | number;
      type?: string;
      class?: string;
    }>;

    const results: GeocodeResult[] = [];
    for (const [index, item] of data.entries()) {
      const lat = toNumber(item.lat);
      const lng = toNumber(item.lon);
      const label = item.display_name ? compactLabel(item.display_name) : "";
      if (lat == null || lng == null || !label) continue;
      results.push({
        id: String(item.place_id ?? item.osm_id ?? `${label}-${index}`),
        label,
        lat,
        lng,
        category: item.type || item.class,
      });
    }
    setCachedSearch(key, results);
    return results;
  } catch (error) {
    if ((error as DOMException)?.name === "AbortError") throw error;
    return [];
  }
}

export async function geocodeFirstGhanaPlace(query: string, signal?: AbortSignal): Promise<GeocodeResult | null> {
  const results = await searchGhanaPlaces(query, signal);
  return results[0] ?? null;
}
