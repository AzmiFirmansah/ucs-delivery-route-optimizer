import { estimateDurationMin, haversineDistanceKm } from "./geo.js";

const OSRM_BASE_URL = "https://router.project-osrm.org/route/v1/driving";
const DEFAULT_TIMEOUT_MS = 5500;

// In-memory cache untuk mencegah request berulang pada pasangan koordinat yang sama
const roadCache = new Map();

function makeCoordCacheKey(lat1, lng1, lat2, lng2) {
  return `${lat1.toFixed(5)},${lng1.toFixed(5)}__${lat2.toFixed(5)},${lng2.toFixed(5)}`;
}

/**
 * Mengambil geometri ruas jalan raya antara dua titik dari OSRM.
 * HANYA digunakan untuk visualisasi ruas jalan & estimasi jarak/waktu per edge,
 * BUKAN untuk pencarian urutan rute (pencarian rute 100% tetap di ucsAlgorithm.js).
 *
 * Mengembalikan null jika offline / timeout / gagal sehingga UI bisa fallback ke garis lurus.
 */
export async function fetchRoadSegment(fromNode, toNode, options = {}) {
  if (!fromNode || !toNode) return null;

  const cacheKey = makeCoordCacheKey(
    fromNode.lat,
    fromNode.lng,
    toNode.lat,
    toNode.lng,
  );
  if (roadCache.has(cacheKey)) {
    return roadCache.get(cacheKey);
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timeoutId = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `${OSRM_BASE_URL}/${fromNode.lng},${fromNode.lat};${toNode.lng},${toNode.lat}?overview=simplified&geometries=geojson`;
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;

    const data = await response.json();
    const route = data?.routes?.[0];
    const coords = route?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return null;

    // GeoJSON menggunakan [lng, lat] -> konversi ke Leaflet [lat, lng]
    const roadPoints = coords.map(([lng, lat]) => [
      Number(lat.toFixed(5)),
      Number(lng.toFixed(5)),
    ]);

    // Pastikan ujung garis tersambung rapi tepat ke koordinat marker
    const startAnchor = [
      Number(fromNode.lat.toFixed(5)),
      Number(fromNode.lng.toFixed(5)),
    ];
    const endAnchor = [
      Number(toNode.lat.toFixed(5)),
      Number(toNode.lng.toFixed(5)),
    ];

    const geometry = [startAnchor, ...roadPoints, endAnchor];
    const rawDistanceKm = Number((route.distance / 1000).toFixed(2));
    const distanceKm = Math.max(
      0.1,
      Number.isFinite(rawDistanceKm) && rawDistanceKm > 0
        ? rawDistanceKm
        : haversineDistanceKm(
            fromNode.lat,
            fromNode.lng,
            toNode.lat,
            toNode.lng,
          ),
    );
    const rawDurationMin = Number((route.duration / 60).toFixed(1));
    const durationMin = Math.max(
      1,
      Number.isFinite(rawDurationMin) && rawDurationMin > 0
        ? rawDurationMin
        : estimateDurationMin(distanceKm),
    );

    const result = {
      geometry,
      distanceKm,
      durationMin,
      isRoadSnapped: true,
    };

    roadCache.set(cacheKey, result);
    return result;
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

/**
 * Mengembalikan array posisi [lat, lng] untuk sebuah edge sesuai arah traversal (fromNode -> toNode).
 * Jika followRoads = false atau edge belum memiliki geometri jalan, mengembalikan garis lurus.
 */
export function getEdgePolyline(edge, fromNode, toNode, followRoads = true) {
  if (!fromNode || !toNode) return [];

  const straightLine = [
    [fromNode.lat, fromNode.lng],
    [toNode.lat, toNode.lng],
  ];

  if (
    !followRoads ||
    !edge ||
    !Array.isArray(edge.geometry) ||
    edge.geometry.length < 2
  ) {
    return straightLine;
  }

  if (fromNode.id === edge.from && toNode.id === edge.to) {
    return edge.geometry;
  }
  if (fromNode.id === edge.to && toNode.id === edge.from) {
    return [...edge.geometry].reverse();
  }

  return straightLine;
}
