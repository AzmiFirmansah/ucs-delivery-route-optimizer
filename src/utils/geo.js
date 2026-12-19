const EARTH_RADIUS_KM = 6371;
export const DEFAULT_AVG_SPEED_KMH = 35;
export const DEFAULT_ROAD_TORTUOSITY_FACTOR = 1.3;
export const DEFAULT_MAP_CENTER = [-6.1194, 106.166]; // Kota Serang, Banten
export const DEFAULT_MAP_ZOOM = 13;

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
 * Estimasi jarak jalan realistis (km) dari Haversine dikalikan faktor kelokan jalan (1.30x)
 * sebagai fallback saat mode Ikuti Jalan non-aktif atau routing OSRM gagal.
 */
export function estimateRoadDistanceKm(
  lat1,
  lng1,
  lat2,
  lng2,
  factor = DEFAULT_ROAD_TORTUOSITY_FACTOR,
) {
  const straightKm = haversineDistanceKm(lat1, lng1, lat2, lng2);
  return Math.max(0.1, Number((straightKm * factor).toFixed(2)));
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
 * Format jarak konsisten 2 angka di belakang koma agar penjumlahan segmen sama persis (1:1).
 */
export function formatDistanceKm(distanceKm) {
  const val = Number.isFinite(distanceKm) ? distanceKm : 0;
  return `${val.toFixed(2)} km`;
}

/**
 * Format durasi dalam menit atau "X jam Y mnt" jika >= 60 menit.
 */
export function formatDurationMin(durationMin) {
  const val = Number.isFinite(durationMin) ? Math.max(0, durationMin) : 0;
  const rounded = Number(val.toFixed(1));
  if (rounded >= 60) {
    const hours = Math.floor(rounded / 60);
    const rem = Number((rounded % 60).toFixed(1));
    if (rem === 0) return `${hours} jam`;
    const remText = Number.isInteger(rem) ? String(rem) : rem.toFixed(1);
    return `${hours} jam ${remText} mnt`;
  }
  const minText = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${minText} mnt`;
}

/**
 * Menentukan mode kriteria aktif dari bobot w1 dan w2:
 * - "distance": w1 = 1.00, w2 = 0.00
 * - "time": w1 = 0.00, w2 = 1.00
 * - "combined": kombinasi w1 & w2 lainnya
 */
export function getCriterionMode(weights) {
  const w1 = Number((weights?.w1 ?? 0).toFixed(2));
  const w2 = Number((weights?.w2 ?? 0).toFixed(2));
  if (w1 === 1 && w2 === 0) return "distance";
  if (w1 === 0 && w2 === 1) return "time";
  return "combined";
}

/**
 * Membuat ID edge kanonik (tak berarah) agar tidak terjadi duplikasi antara dua node.
 */
export function createEdgeId(nodeA, nodeB) {
  return [nodeA, nodeB].sort().join("__");
}
