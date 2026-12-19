import { estimateDurationMin, haversineDistanceKm } from "./geo.js";

const VALHALLA_URL = "https://valhalla1.openstreetmap.de/route";
const OSRM_BASE_URL = "https://router.project-osrm.org/route/v1";
const DEFAULT_TIMEOUT_MS = 6500;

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
const alternativesCache = new Map();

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

function parseValhallaTrip(trip, fromNode, toNode, modeMeta) {
  const legs = trip?.legs;
  if (!Array.isArray(legs) || legs.length === 0) return null;

  const roadPoints = [];
  for (const leg of legs) {
    const pts = decodePolyline6(leg?.shape);
    if (pts.length > 0) {
      if (roadPoints.length > 0) {
        roadPoints.push(...pts.slice(1));
      } else {
        roadPoints.push(...pts);
      }
    }
  }
  if (roadPoints.length < 2) return null;

  const summary = trip?.summary;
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
}

async function fetchValhallaRoutes(
  locations,
  fromNode,
  toNode,
  modeMeta,
  signal,
  alternates = 0,
) {
  try {
    const payload = {
      locations,
      costing: modeMeta.valhallaCosting,
      directions_options: { units: "kilometers" },
      ...(alternates > 0 && locations.length === 2 ? { alternates } : {}),
    };

    const response = await fetch(VALHALLA_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });
    if (!response.ok) return [];

    const data = await response.json();
    const results = [];
    const primary = parseValhallaTrip(data?.trip, fromNode, toNode, modeMeta);
    if (primary) results.push(primary);

    if (Array.isArray(data?.alternates)) {
      for (const alt of data.alternates) {
        const parsed = parseValhallaTrip(alt?.trip, fromNode, toNode, modeMeta);
        if (parsed) results.push(parsed);
      }
    }
    return results;
  } catch {
    return [];
  }
}

function parseOSRMRoute(route, fromNode, toNode, modeMeta) {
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
}

async function fetchOSRMRoutes(
  waypoints,
  fromNode,
  toNode,
  modeMeta,
  signal,
  alternatives = 0,
) {
  try {
    const coordStr = waypoints.map((p) => `${p.lng},${p.lat}`).join(";");
    const altParam =
      alternatives > 0 && waypoints.length === 2
        ? `&alternatives=${alternatives}`
        : "";
    const url = `${OSRM_BASE_URL}/${modeMeta.osrmProfile}/${coordStr}?overview=simplified&geometries=geojson${altParam}`;
    const response = await fetch(url, { signal });
    if (!response.ok) return [];

    const data = await response.json();
    if (!Array.isArray(data?.routes)) return [];

    return data.routes
      .map((r) => parseOSRMRoute(r, fromNode, toNode, modeMeta))
      .filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Menghitung 2 titik belok tegak lurus sementara (kiri & kanan dari titik tengah A-B)
 * hanya untuk memaksa routing engine mencari jalur jalan raya memutar.
 * Titik ini TIDAK ditambahkan ke graph sebagai node/simpul.
 */
function computeDetourWaypoints(fromNode, toNode) {
  const midLat = (fromNode.lat + toNode.lat) / 2;
  const midLng = (fromNode.lng + toNode.lng) / 2;
  const dLat = toNode.lat - fromNode.lat;
  const dLng = toNode.lng - fromNode.lng;
  const span = Math.hypot(dLat, dLng);

  if (span < 1e-6) return [];

  // Offset tegak lurus ~45% dari bentang garis (minimal ~0.005 derajat / ~550m)
  const offsetScale = Math.max(0.005, span * 0.45);
  const perpLat = (-dLng / span) * offsetScale;
  const perpLng = (dLat / span) * offsetScale;

  return [
    { lat: midLat + perpLat, lng: midLng + perpLng },
    { lat: midLat - perpLat, lng: midLng - perpLng },
  ];
}

function getRouteSignature(route) {
  const pts = route.geometry ?? [];
  const mid = pts[Math.floor(pts.length / 2)] ?? [0, 0];
  const q1 = pts[Math.floor(pts.length / 4)] ?? [0, 0];
  const q3 = pts[Math.floor((pts.length * 3) / 4)] ?? [0, 0];
  return `${route.distanceKm.toFixed(1)}|${q1[0].toFixed(3)},${q1[1].toFixed(3)}|${mid[0].toFixed(3)},${mid[1].toFixed(3)}|${q3[0].toFixed(3)},${q3[1].toFixed(3)}`;
}

function deduplicateAndSortRoutes(routes, maxCount = 3) {
  const sorted = [...routes].sort((a, b) => a.distanceKm - b.distanceKm);
  const unique = [];
  const seenSignatures = new Set();

  for (const r of sorted) {
    const sig = getRouteSignature(r);
    if (seenSignatures.has(sig)) continue;

    // Hindari jalur yang hampir identik panjang & titik tengahnya
    const pts = r.geometry ?? [];
    const mid = pts[Math.floor(pts.length / 2)] ?? [0, 0];
    const isTooSimilar = unique.some((existing) => {
      const ePts = existing.geometry ?? [];
      const eMid = ePts[Math.floor(ePts.length / 2)] ?? [0, 0];
      const midDiff = Math.hypot(mid[0] - eMid[0], mid[1] - eMid[1]);
      const distDiff = Math.abs(existing.distanceKm - r.distanceKm);
      return midDiff < 0.0012 && distDiff < 0.15;
    });

    if (isTooSimilar) continue;
    seenSignatures.add(sig);
    unique.push(r);
    if (unique.length >= maxCount) break;
  }

  return unique;
}

/**
 * Mengambil geometri ruas jalan raya utama antara dua titik sesuai moda kendaraan.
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
    const valhallaList = await fetchValhallaRoutes(
      [
        { lat: fromNode.lat, lon: fromNode.lng },
        { lat: toNode.lat, lon: toNode.lng },
      ],
      fromNode,
      toNode,
      modeMeta,
      controller.signal,
      0,
    );
    if (valhallaList[0]) {
      roadCache.set(cacheKey, valhallaList[0]);
      return valhallaList[0];
    }

    const osrmList = await fetchOSRMRoutes(
      [
        { lat: fromNode.lat, lng: fromNode.lng },
        { lat: toNode.lat, lng: toNode.lng },
      ],
      fromNode,
      toNode,
      modeMeta,
      controller.signal,
      0,
    );
    if (osrmList[0]) {
      roadCache.set(cacheKey, osrmList[0]);
      return osrmList[0];
    }

    return null;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

/**
 * Mengambil jalur utama DAN jalur memutar (percabangan alternatif walaupun jauh)
 * yang menghubungkan dua simpul yang sama tanpa menambahkan simpul/koordinat baru ke graph.
 */
export async function fetchRoadAlternatives(fromNode, toNode, options = {}) {
  if (!fromNode || !toNode) return [];

  const modeMeta = getVehicleModeMeta(options.vehicleMode);
  const maxBranches = options.maxBranches ?? 3;
  const cacheKey = makeCoordCacheKey(
    modeMeta.id,
    fromNode.lat,
    fromNode.lng,
    toNode.lat,
    toNode.lng,
  );
  if (alternativesCache.has(cacheKey)) {
    return alternativesCache.get(cacheKey);
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 8000;
  const timeoutId = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    // 1. Ambil rute utama + alternatif bawaan Valhalla (dan fallback OSRM jika kosong)
    let candidates = await fetchValhallaRoutes(
      [
        { lat: fromNode.lat, lon: fromNode.lng },
        { lat: toNode.lat, lon: toNode.lng },
      ],
      fromNode,
      toNode,
      modeMeta,
      controller.signal,
      3,
    );

    let usedProvider = candidates.length > 0 ? "valhalla" : "osrm";

    if (candidates.length === 0) {
      candidates = await fetchOSRMRoutes(
        [
          { lat: fromNode.lat, lng: fromNode.lng },
          { lat: toNode.lat, lng: toNode.lng },
        ],
        fromNode,
        toNode,
        modeMeta,
        controller.signal,
        3,
      );
    }

    let uniqueRoutes = deduplicateAndSortRoutes(candidates, maxBranches);

    // 2. Jika baru dapat < 2 jalur (atau ingin memastikan ada jalur memutar),
    //    lakukan probe lewat 2 titik belok sementara (tanpa menambah node ke graph).
    if (uniqueRoutes.length < maxBranches) {
      const detourWaypoints = computeDetourWaypoints(fromNode, toNode);
      const detourBatches = await Promise.all(
        detourWaypoints.map((wp) =>
          usedProvider === "valhalla"
            ? fetchValhallaRoutes(
                [
                  { lat: fromNode.lat, lon: fromNode.lng },
                  { lat: wp.lat, lon: wp.lng, type: "through" },
                  { lat: toNode.lat, lon: toNode.lng },
                ],
                fromNode,
                toNode,
                modeMeta,
                controller.signal,
                0,
              )
            : fetchOSRMRoutes(
                [
                  { lat: fromNode.lat, lng: fromNode.lng },
                  { lat: wp.lat, lng: wp.lng },
                  { lat: toNode.lat, lng: toNode.lng },
                ],
                fromNode,
                toNode,
                modeMeta,
                controller.signal,
                0,
              ),
        ),
      );

      candidates = [...candidates, ...detourBatches.flat()];
      uniqueRoutes = deduplicateAndSortRoutes(candidates, maxBranches);
    }

    if (uniqueRoutes.length > 0) {
      roadCache.set(cacheKey, uniqueRoutes[0]);
      alternativesCache.set(cacheKey, uniqueRoutes);
    }

    return uniqueRoutes;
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
