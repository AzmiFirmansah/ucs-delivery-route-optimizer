const EARTH_RADIUS_KM = 6371;
export const DEFAULT_AVG_SPEED_KMH = 35;

/**
 * Menghitung jarak garis lurus (km) antara dua koordinat menggunakan rumus Haversine.
 */
export function haversineDistanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

/**
 * Estimasi waktu tempuh (menit) dengan asumsi kecepatan rata-rata 35 km/jam.
 */
export function estimateDurationMin(distanceKm, speedKmh = DEFAULT_AVG_SPEED_KMH) {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return 1;
  const minutes = (distanceKm / speedKmh) * 60;
  return Math.max(1, Number(minutes.toFixed(1)));
}

/**
 * Membuat ID edge kanonik (tak berarah) agar tidak terjadi duplikasi antara dua node.
 */
export function createEdgeId(nodeA, nodeB) {
  return [nodeA, nodeB].sort().join("__");
}
