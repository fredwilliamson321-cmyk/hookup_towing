// Distance and ETA math shared by the tracking page and driver dashboard.
// Kept dependency-free so it works identically on client and server.

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Average moving speed assumption for Ghanaian urban/peri-urban roads.
// Tune this per city once you have real trip data — Accra traffic at
// peak hours is a lot slower than an open highway recovery job.
const AVG_SPEED_KMH = 25;

export function etaMinutes(distanceKm: number) {
  return Math.max(1, Math.round((distanceKm / AVG_SPEED_KMH) * 60));
}

export function formatEta(distanceKm: number) {
  const mins = etaMinutes(distanceKm);
  const km = distanceKm.toFixed(1);
  return mins < 60 ? `${mins} min · ${km} km away` : `${Math.round(mins / 60)} hr ${mins % 60} min · ${km} km away`;
}
