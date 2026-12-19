import { estimateDurationMin, haversineDistanceKm } from "./geo.js";

const VALHALLA_URL = "https://valhalla1.openstreetmap.de/route";
const OSRM_BASE_URL = "https://router.project-osrm.org/route/v1";
const DEFAULT_TIMEOUT_MS = 6000;

/**
 * Daftar profil moda kendaraan nyata yang didukung oleh routing engine.
 * - Valhalla mendukung profil native: auto, motorcycle, bicycle, pedestrian.
 * - OSRM dipakai sebagai fallback otomatis jika Valhalla tidak tersedia.
 */
export const VEHICLE_MODES = [
  {
    id: "driving",
    label: "Mobil",
    valhallaCosting: "auto",
    osrmProfile: "driving",
    fallbackSpeedKmh: 35,
    osrmDurationFactor: 1.0,
  },
  {
    id: "motorcycle",
    label: "Motor",
    valhallaCosting: "motorcycle",
    osrmProfile: "driving",
    fallbackSpeedKmh: 42,
    osrmDurationFactor: 0.85,
  },
  {
    id: "bicycle",
    label: "Sepeda",
    valhallaCosting: "bicycle",
    osrmProfile: "bike",
    fallbackSpeedKmh: 15,
    osrmDurationFactor: 1.0,
  },
  {
    id: "pedestrian",
    label: "Jalan Kaki",
    valhallaCosting: "pedestrian",
    osrmProfile: "foot",
    fallbackSpeedKmh: 5,
    osrmDurationFactor: 1.0,
  },
];

export function getVehicleModeMeta(modeId) {
  return VEHICLE_MODES.find((m) => m.id === modeId) ?? VEHICLE_MODES[0];
}

// In-memory cache per profil & pasangan koordinat untuk mencegah request berulang
const roadCache = new Map();

function makeCoordCacheKey(modeId, lat1, lng1, lat2, lng2) {
  return `${modeId}__${lat1.toFixed(5)},${lng1.toFixed(5)}__${lat2.toFixed(5)},${lng2.toFixed(5)}`;
}

/**
 * Mendekode encoded polyline berpresisi 6 (format standar Valhalla) ke array [lat, lng].
 */
function decodePolyline6(encoded) {
  if (!encoded || typeof encoded !== "string") return [];
  const coords = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    coords.push([
      Number((lat / 1e6).toFixed(5)),
      Number((lng / 1e6).toFixed(5)),
    ]);
  }

  return coords;
}

function attachAnchors(roadPoints, fromNode, toNode) {
  const startAnchor = [
    Number(fromNode.lat.toFixed(5)),
    Number(fromNode.lng.toFixed(5)),
  ];
  const endAnchor = [
    Number(toNode.lat.toFixed(5)),
    Number(toNode.lng.toFixed(5)),
  ];
  return [startAnchor, ...roadPoints, endAnchor];
}

async function fetchFromValhalla(fromNode, toNode, modeMeta, signal) {
  try {
    const payload = {
      locations: [
        { lat: fromNode.lat, lon: fromNode.lng },
        { lat: toNode.lat, lon: toNode.lng },
      ],
      costing: modeMeta.valhallaCosting,
      directions_options: { units: "kilometers" },
    };

    const response = await fetch(VALHALLA_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });
    if (!response.ok) return null;

    const data = await response.json();
    const leg = data?.trip?.legs?.[0];
    const summary = data?.trip?.summary;
    const roadPoints = decodePolyline6(leg?.shape);
    if (roadPoints.length < 2) return null;

    const rawDistanceKm = Number((summary?.length ?? 0).toFixed(2));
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
    const rawDurationMin = Number(((summary?.time ?? 0) / 60).toFixed(1));
    const durationMin = Math.max(
      1,
      Number.isFinite(rawDurationMin) && rawDurationMin > 0
        ? rawDurationMin
        : estimateDurationMin(distanceKm, modeMeta.fallbackSpeedKmh),
    );

    return {
      geometry: attachAnchors(roadPoints, fromNode, toNode),
      distanceKm,
      durationMin,
      isRoadSnapped: true,
      provider: "valhalla",
    };
  } catch {
    return null;
  }
}

async function fetchFromOSRM(fromNode, toNode, modeMeta, signal) {
  try {
    const url = `${OSRM_BASE_URL}/${modeMeta.osrmProfile}/${fromNode.lng},${fromNode.lat};${toNode.lng},${toNode.lat}?overview=simplified&geometries=geojson`;
    const response = await fetch(url, { signal });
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
    const rawDurationMin = Number(
      (((route.duration / 60) * modeMeta.osrmDurationFactor) || 0).toFixed(1),
    );
    const durationMin = Math.max(
      1,
      Number.isFinite(rawDurationMin) && rawDurationMin > 0
        ? rawDurationMin
        : estimateDurationMin(distanceKm, modeMeta.fallbackSpeedKmh),
    );

    return {
      geometry: attachAnchors(roadPoints, fromNode, toNode),
      distanceKm,
      durationMin,
      isRoadSnapped: true,
      provider: "osrm",
    };
  } catch {
    return null;
  }
}

/**
 * Mengambil geometri ruas jalan raya antara dua titik sesuai moda kendaraan.
 * HANYA digunakan untuk visualisasi ruas jalan & estimasi jarak/waktu per edge,
 * BUKAN untuk pencarian urutan rute (pencarian rute 100% tetap di ucsAlgorithm.js).
 *
 * Mengembalikan null jika offline / timeout / gagal sehingga UI bisa fallback ke estimasi lokal.
 */
export async function fetchRoadSegment(fromNode, toNode, options = {}) {
  if (!fromNode || !toNode) return null;

  const modeMeta = getVehicleModeMeta(options.vehicleMode);
  const cacheKey = makeCoordCacheKey(
    modeMeta.id,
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
    // Prioritaskan Valhalla agar profil motor/mobil/sepeda/jalan kaki benar-benar berbeda;
    // jika gagal, fallback ke OSRM.
    const valhallaResult = await fetchFromValhalla(
      fromNode,
      toNode,
      modeMeta,
      controller.signal,
    );
    if (valhallaResult) {
      roadCache.set(cacheKey, valhallaResult);
      return valhallaResult;
    }

    const osrmResult = await fetchFromOSRM(
      fromNode,
      toNode,
      modeMeta,
      controller.signal,
    );
    if (osrmResult) {
      roadCache.set(cacheKey, osrmResult);
      return osrmResult;
    }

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
