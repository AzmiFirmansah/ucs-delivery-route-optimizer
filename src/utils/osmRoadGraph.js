import {
  createEdgeId,
  estimateDurationMin,
  haversineDistanceKm,
} from "./geo.js";
import { getVehicleModeMeta } from "./roadRouting.js";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

// Wilayah Kota Serang & sekitarnya yang sudah dibundel offline penuh (termasuk gang & jalan buntu)
export const SERANG_OFFLINE_BBOX = {
  south: -6.175,
  west: 106.10,
  north: -6.075,
  east: 106.23,
};

let serangOfflinePromise = null;
let serangOfflineData = null;
let serangStreetIndex = null;

function isPointInsideBbox(lat, lng, bbox) {
  return (
    lat >= bbox.south &&
    lat <= bbox.north &&
    lng >= bbox.west &&
    lng <= bbox.east
  );
}

export async function loadSerangOfflineRoads() {
  if (serangOfflineData) return serangOfflineData;
  if (!serangOfflinePromise) {
    serangOfflinePromise = fetch("/data/serang-osm-roads.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json && Array.isArray(json.ways)) {
          serangOfflineData = json;
        }
        return serangOfflineData;
      })
      .catch(() => null);
  }
  return serangOfflinePromise;
}

function extractElementsFromOfflineSerang(dataset, bbox, highwayRegex) {
  if (!dataset?.ways) return null;
  const hwPattern = new RegExp(highwayRegex);
  const elements = [];

  for (const w of dataset.ways) {
    if (!hwPattern.test(w.hw)) continue;
    const [minLat, minLng, maxLat, maxLng] = w.bb;
    if (
      maxLat < bbox.south ||
      minLat > bbox.north ||
      maxLng < bbox.west ||
      minLng > bbox.east
    ) {
      continue;
    }

    elements.push({
      type: "way",
      id: w.id,
      nodes: w.n,
      tags: {
        highway: w.hw,
        ...(w.nm ? { name: w.nm } : {}),
        ...(w.ac ? { access: w.ac } : {}),
        ...(w.mv ? { motor_vehicle: w.mv } : {}),
        ...(w.ms ? { maxspeed: w.ms } : {}),
      },
      geometry: w.g.map(([lat, lon]) => ({ lat, lon })),
    });
  }

  return elements.length > 0 ? elements : null;
}

/**
 * Mencari nama jalan di wilayah Kota Serang langsung dari dataset offline lokal (0 ms).
 */
export async function searchOfflineSerangStreets(query, limit = 5) {
  const q = String(query ?? "").trim().toLowerCase();
  if (q.length < 2) return [];

  const dataset = await loadSerangOfflineRoads();
  if (!dataset?.ways) return [];

  if (!serangStreetIndex) {
    const byName = new Map();
    for (const w of dataset.ways) {
      if (!w.nm) continue;
      const key = w.nm.toLowerCase();
      if (byName.has(key)) continue;
      const mid = w.g[Math.floor(w.g.length / 2)];
      if (!mid) continue;
      byName.set(key, {
        id: `offline-serang-${w.id}`,
        name: w.nm,
        fullAddress: `${w.nm}, Kota Serang, Banten (Offline)`,
        lat: Number(mid[0].toFixed(5)),
        lng: Number(mid[1].toFixed(5)),
        isOffline: true,
      });
    }
    serangStreetIndex = Array.from(byName.values());
  }

  const matches = [];
  for (const item of serangStreetIndex) {
    if (item.name.toLowerCase().includes(q)) {
      matches.push(item);
      if (matches.length >= limit) break;
    }
  }
  return matches;
}

// Cache wilayah (bbox -> { bbox, highwayRegex, elements }) agar perpindahan titik di area yang sama 0ms
const REGION_CACHE = [];
const MAX_REGION_CACHE_ENTRIES = 16;
const OSM_STORAGE_PREFIX = "ucs_osm_region_v3_";
const OSM_STORAGE_INDEX_KEY = "ucs_osm_region_index_v3";

// Ingat mirror Overpass tercepat terakhir supaya langsung ditembak duluan
let fastestMirrorEndpoint = OVERPASS_ENDPOINTS[0];

function bboxContains(outer, inner) {
  return (
    outer.south <= inner.south &&
    outer.west <= inner.west &&
    outer.north >= inner.north &&
    outer.east >= inner.east
  );
}

function hydrateRegionCacheFromStorage() {
  if (REGION_CACHE.length > 0) return;
  try {
    const rawIdx = globalThis.localStorage?.getItem(OSM_STORAGE_INDEX_KEY);
    if (!rawIdx) return;
    const keys = JSON.parse(rawIdx);
    if (!Array.isArray(keys)) return;
    for (const k of keys) {
      const raw = globalThis.localStorage?.getItem(`${OSM_STORAGE_PREFIX}${k}`);
      if (!raw) continue;
      const entry = JSON.parse(raw);
      if (
        entry?.bbox &&
        Array.isArray(entry?.elements) &&
        entry.elements.length > 0
      ) {
        REGION_CACHE.push(entry);
      }
    }
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
}

function findCoveringCachedElements(bbox, highwayRegex) {
  hydrateRegionCacheFromStorage();
  for (let i = REGION_CACHE.length - 1; i >= 0; i -= 1) {
    const entry = REGION_CACHE[i];
    if (entry.highwayRegex === highwayRegex && bboxContains(entry.bbox, bbox)) {
      return entry.elements;
    }
  }
  return null;
}

function saveRegionCache(bbox, highwayRegex, elements) {
  const key = `${bbox.south.toFixed(3)}_${bbox.west.toFixed(3)}_${bbox.north.toFixed(3)}_${bbox.east.toFixed(3)}`;
  const entry = { key, bbox, highwayRegex, elements };

  const existingIdx = REGION_CACHE.findIndex((e) => e.key === key);
  if (existingIdx >= 0) {
    REGION_CACHE.splice(existingIdx, 1);
  }
  REGION_CACHE.push(entry);
  while (REGION_CACHE.length > MAX_REGION_CACHE_ENTRIES) {
    REGION_CACHE.shift();
  }

  try {
    if (elements.length <= 6000) {
      globalThis.localStorage?.setItem(
        `${OSM_STORAGE_PREFIX}${key}`,
        JSON.stringify(entry),
      );
      const keys = REGION_CACHE.slice(-6).map((e) => e.key);
      globalThis.localStorage?.setItem(
        OSM_STORAGE_INDEX_KEY,
        JSON.stringify(keys),
      );
    }
  } catch {
    // Abaikan kuota localStorage penuh
  }
}

/**
 * Kecepatan rata-rata realistis (km/jam) tiap kelas jalan OSM menurut moda kendaraan
 * untuk menghitung bobot waktu tempuh edge pada algoritma UCS.
 */
const HIGHWAY_SPEED_KMH = {
  driving: {
    motorway: 80,
    motorway_link: 50,
    trunk: 60,
    trunk_link: 42,
    primary: 48,
    primary_link: 36,
    secondary: 40,
    secondary_link: 32,
    tertiary: 34,
    tertiary_link: 28,
    residential: 24,
    unclassified: 26,
    living_street: 15,
    service: 18,
  },
  motorcycle: {
    motorway: 70,
    motorway_link: 48,
    trunk: 58,
    trunk_link: 42,
    primary: 50,
    primary_link: 38,
    secondary: 44,
    secondary_link: 35,
    tertiary: 38,
    tertiary_link: 30,
    residential: 28,
    unclassified: 30,
    living_street: 18,
    service: 20,
  },
  bicycle: {
    primary: 17,
    primary_link: 15,
    secondary: 16,
    secondary_link: 15,
    tertiary: 15,
    tertiary_link: 14,
    residential: 14,
    unclassified: 14,
    cycleway: 18,
    living_street: 12,
    path: 12,
    service: 13,
  },
  pedestrian: {
    primary: 4.8,
    secondary: 5.0,
    tertiary: 5.0,
    residential: 5.0,
    unclassified: 4.8,
    living_street: 5.0,
    footway: 5.0,
    pedestrian: 5.0,
    path: 4.5,
    service: 4.8,
  },
};

function getHighwayFilterRegex(vehicleMode, straightDistKm) {
  // Untuk jarak jauh, fokus pada jalan arteri/kolektor agar ukuran graph tetap responsif di browser
  if (straightDistKm > 25) {
    return "^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link)$";
  }
  if (straightDistKm > 10) {
    return "^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link)$";
  }
  if (vehicleMode === "pedestrian") {
    return "^(primary|secondary|tertiary|residential|unclassified|living_street|footway|pedestrian|path|service)$";
  }
  if (vehicleMode === "bicycle") {
    return "^(primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|residential|unclassified|living_street|cycleway|service)$";
  }
  if (straightDistKm > 4.5) {
    return "^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential)$";
  }
  return "^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|residential|unclassified|living_street)$";
}

function computeBoundingBox(startNode, endNode) {
  const straightKm = Math.max(
    0.25,
    haversineDistanceKm(startNode.lat, startNode.lng, endNode.lat, endNode.lng),
  );

  // Margin cukup ketat di sekitar Start & End (350m - 1.6km) agar gang & jalan buntu tetap lengkap
  // namun ukuran area yang diunduh jauh lebih cepat daripada radius lebar
  const padKm = Math.min(1.6, Math.max(0.35, straightKm * 0.25));
  const padDegLat = padKm / 111.0;
  const meanLatRad = (((startNode.lat + endNode.lat) / 2) * Math.PI) / 180;
  const padDegLng = padKm / (111.0 * Math.max(0.25, Math.cos(meanLatRad)));

  const south = Number(
    (Math.min(startNode.lat, endNode.lat) - padDegLat).toFixed(5),
  );
  const north = Number(
    (Math.max(startNode.lat, endNode.lat) + padDegLat).toFixed(5),
  );
  const west = Number(
    (Math.min(startNode.lng, endNode.lng) - padDegLng).toFixed(5),
  );
  const east = Number(
    (Math.max(startNode.lng, endNode.lng) + padDegLng).toFixed(5),
  );

  return { south, west, north, east, straightKm };
}

async function fetchSingleOverpassMirror(
  endpoint,
  query,
  timeoutMs,
  parentSignal,
) {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  parentSignal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = await res.json();
    if (!Array.isArray(json?.elements) || json.elements.length === 0) {
      throw new Error("Empty OSM elements");
    }
    return json.elements;
  } finally {
    globalThis.clearTimeout(timer);
    parentSignal?.removeEventListener("abort", onParentAbort);
  }
}

/**
 * Mengambil data jaringan jalan nyata dari Overpass API menggunakan single-pass `out geom qt;`
 * (jauh lebih ringan dan cepat ~3-5x dibanding `out body;>;out skel qt;` sambil tetap menyertakan
 * seluruh gang residential/living_street beserta jalan buntunya).
 */
async function queryOverpassWays(
  bbox,
  highwayRegex,
  { onProgress, externalSignal } = {},
) {
  const { south, west, north, east } = bbox;
  const query = `[out:json][timeout:14];way["highway"~"${highwayRegex}"](${south},${west},${north},${east});out geom qt;`;

  const orderedMirrors = [
    fastestMirrorEndpoint,
    ...OVERPASS_ENDPOINTS.filter((ep) => ep !== fastestMirrorEndpoint),
  ];

  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (externalSignal?.aborted) return null;

    if (attempt > 1) {
      onProgress?.(
        `Server peta sedang padat, mencoba kembali memuat jalan & gang (percobaan ${attempt}/${maxAttempts})...`,
      );
      await new Promise((resolve) => globalThis.setTimeout(resolve, 650));
      if (externalSignal?.aborted) return null;
    }

    const raceController = new AbortController();
    const onExtAbort = () => raceController.abort();
    externalSignal?.addEventListener("abort", onExtAbort, { once: true });

    try {
      const promises = orderedMirrors.map(
        (endpoint, idx) =>
          new Promise((resolve, reject) => {
            // Tembak 2 mirror teratas serentak (0ms), sisanya 150ms kemudian sebagai cadangan cepat
            const delay = idx < 2 ? 0 : 150;
            const startTimer = globalThis.setTimeout(() => {
              if (raceController.signal.aborted) {
                reject(new Error("Aborted"));
                return;
              }
              fetchSingleOverpassMirror(
                endpoint,
                query,
                15000,
                raceController.signal,
              ).then((elements) => resolve({ endpoint, elements }), reject);
            }, delay);

            raceController.signal.addEventListener(
              "abort",
              () => {
                globalThis.clearTimeout(startTimer);
                reject(new Error("Aborted"));
              },
              { once: true },
            );
          }),
      );

      const winner = await Promise.any(promises);
      raceController.abort();
      if (winner?.elements?.length > 0) {
        fastestMirrorEndpoint = winner.endpoint;
        return winner.elements;
      }
    } catch {
      // Semua mirror gagal pada percobaan ini, lanjut ke attempt berikutnya
    } finally {
      raceController.abort();
      externalSignal?.removeEventListener("abort", onExtAbort);
    }
  }

  return null;
}

function estimateSegmentSpeedKmh(highwayType, maxspeedTag, vehicleMode) {
  const modeMeta = getVehicleModeMeta(vehicleMode);
  const table = HIGHWAY_SPEED_KMH[vehicleMode] ?? HIGHWAY_SPEED_KMH.driving;
  const baseSpeed = table[highwayType] ?? modeMeta.fallbackSpeedKmh;

  if (
    (vehicleMode === "driving" || vehicleMode === "motorcycle") &&
    typeof maxspeedTag === "string"
  ) {
    const parsed = parseFloat(maxspeedTag);
    if (Number.isFinite(parsed) && parsed >= 10 && parsed <= 120) {
      // Kecepatan rata-rata perkotaan sekitar 75% dari batas kecepatan rambu
      return Math.max(12, Math.round(parsed * 0.75));
    }
  }

  return baseSpeed;
}

function computePolylineDistanceKm(coords) {
  let sum = 0;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const [lat1, lng1] = coords[i];
    const [lat2, lng2] = coords[i + 1];
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    sum += 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  return sum;
}

/**
 * Mengonversi elemen mentah OSM (`way` & `node`) menjadi Graph Persimpangan Jalan terkompresi:
 * - Hanya titik persimpangan (derajat >= 2 antar jalan), ujung jalan, serta titik terdekat ke Start/End
 *   yang dijadikan simpul graph (`nodes`), sehingga geometri kelokan jalan tetap presisi pada `edge.geometry`
 *   sementara UCS murni yang melakukan ekspansi Open List & Closed List di setiap persimpangan jalan.
 */
function compileCompressedRoadGraph({
  elements,
  startNode,
  endNode,
  vehicleMode,
}) {
  const osmCoords = new Map();
  const ways = [];

  for (const el of elements) {
    if (
      el.type === "node" &&
      Number.isFinite(el.lat) &&
      Number.isFinite(el.lon)
    ) {
      osmCoords.set(el.id, [
        Number(el.lat.toFixed(6)),
        Number(el.lon.toFixed(6)),
      ]);
    } else if (
      el.type === "way" &&
      Array.isArray(el.nodes) &&
      el.nodes.length >= 2
    ) {
      // Abaikan jalan akses privat tertutup jika bukan jalan kaki
      const access = el.tags?.access;
      if (
        vehicleMode !== "pedestrian" &&
        (access === "private" || access === "no")
      ) {
        continue;
      }
      if (
        (vehicleMode === "driving" || vehicleMode === "motorcycle") &&
        el.tags?.motor_vehicle === "no"
      ) {
        continue;
      }

      // Ekstrak koordinat langsung dari `el.geometry` (hasil `out geom qt;`)
      if (
        Array.isArray(el.geometry) &&
        el.geometry.length === el.nodes.length
      ) {
        for (let i = 0; i < el.nodes.length; i += 1) {
          const pt = el.geometry[i];
          if (pt && Number.isFinite(pt.lat) && Number.isFinite(pt.lon)) {
            osmCoords.set(el.nodes[i], [
              Number(pt.lat.toFixed(6)),
              Number(pt.lon.toFixed(6)),
            ]);
          }
        }
      }
      ways.push(el);
    }
  }

  if (ways.length === 0 || osmCoords.size < 2) return null;

  // Hitung berapa kali sebuah node OSM dipakai lintas way untuk mendeteksi persimpangan jalan
  const nodeRefCount = new Map();
  for (const way of ways) {
    const validIds = way.nodes.filter((nid) => osmCoords.has(nid));
    if (validIds.length < 2) continue;
    way._validIds = validIds;

    validIds.forEach((nid, idx) => {
      const prev = nodeRefCount.get(nid) ?? 0;
      // Ujung awal dan ujung akhir way selalu ditandai sebagai titik simpul
      const inc = idx === 0 || idx === validIds.length - 1 ? 2 : 1;
      nodeRefCount.set(nid, prev + inc);
    });
  }

  // Pastikan titik OSM yang paling dekat dengan koordinat Start dan End juga menjadi simpul persimpangan
  let nearestStartOsmId = null;
  let nearestStartDist = Infinity;
  let nearestEndOsmId = null;
  let nearestEndDist = Infinity;

  for (const [nid] of nodeRefCount.entries()) {
    const coord = osmCoords.get(nid);
    if (!coord) continue;
    const ds = Math.hypot(coord[0] - startNode.lat, coord[1] - startNode.lng);
    if (ds < nearestStartDist) {
      nearestStartDist = ds;
      nearestStartOsmId = nid;
    }
    const de = Math.hypot(coord[0] - endNode.lat, coord[1] - endNode.lng);
    if (de < nearestEndDist) {
      nearestEndDist = de;
      nearestEndOsmId = nid;
    }
  }

  const isJunctionOsmNode = (nid) =>
    (nodeRefCount.get(nid) ?? 0) >= 2 ||
    nid === nearestStartOsmId ||
    nid === nearestEndOsmId;

  const junctionNodesMap = new Map();
  const streetNamesByJunction = new Map();

  const registerJunction = (osmId, streetName) => {
    const key = `osm-${osmId}`;
    if (!junctionNodesMap.has(key)) {
      const [lat, lng] = osmCoords.get(osmId);
      junctionNodesMap.set(key, {
        id: key,
        osmId,
        lat,
        lng,
        isRoadJunction: true,
      });
    }
    if (streetName) {
      if (!streetNamesByJunction.has(key)) {
        streetNamesByJunction.set(key, new Set());
      }
      streetNamesByJunction.get(key).add(streetName);
    }
    return key;
  };

  // Pecah setiap way di titik-titik persimpangan menjadi edge jalan raya
  const edgeByPair = new Map();
  let edgeSeq = 0;

  for (const way of ways) {
    const ids = way._validIds;
    if (!ids || ids.length < 2) continue;

    const highwayType = way.tags?.highway ?? "residential";
    const streetName = way.tags?.name?.trim() || "";
    const speedKmh = estimateSegmentSpeedKmh(
      highwayType,
      way.tags?.maxspeed,
      vehicleMode,
    );

    let segStartIdx = 0;
    for (let i = 1; i < ids.length; i += 1) {
      const isEnd = i === ids.length - 1 || isJunctionOsmNode(ids[i]);
      if (!isEnd) continue;

      const fromOsmId = ids[segStartIdx];
      const toOsmId = ids[i];
      if (fromOsmId !== toOsmId) {
        const uKey = registerJunction(fromOsmId, streetName);
        const vKey = registerJunction(toOsmId, streetName);

        const sliceCoords = [];
        for (let k = segStartIdx; k <= i; k += 1) {
          sliceCoords.push(osmCoords.get(ids[k]));
        }

        const rawDistKm = computePolylineDistanceKm(sliceCoords);
        const distKm = Math.max(0.01, Number(rawDistKm.toFixed(3)));
        const durMin = Math.max(
          0.1,
          Number(((rawDistKm / Math.max(4, speedKmh)) * 60).toFixed(2)),
        );

        const pairKey = createEdgeId(uKey, vKey);
        const existing = edgeByPair.get(pairKey);

        // Jika ada 2 ruas paralel antara 2 simpang yang sama, simpan yang lebih pendek sebagai utama
        // dan yang lebih panjang sebagai cabang memutar
        const geometry = uKey < vKey ? sliceCoords : [...sliceCoords].reverse();
        const [canonFrom, canonTo] = uKey < vKey ? [uKey, vKey] : [vKey, uKey];

        if (!existing) {
          edgeSeq += 1;
          edgeByPair.set(pairKey, {
            id: `road-${edgeSeq}__${pairKey}`,
            from: canonFrom,
            to: canonTo,
            distanceKm: distKm,
            durationMin: durMin,
            streetName: streetName || null,
            highwayType,
            isManual: false,
            geometry,
            isRoadSnapped: true,
          });
        } else if (distKm < existing.distanceKm) {
          edgeByPair.set(pairKey, {
            ...existing,
            distanceKm: distKm,
            durationMin: durMin,
            streetName: streetName || existing.streetName,
            highwayType,
            geometry,
          });
        }
      }

      segStartIdx = i;
    }
  }

  if (junctionNodesMap.size === 0 || edgeByPair.size === 0) return null;

  // Beri nama informatif pada setiap simpul persimpangan jalan (untuk ditampilkan di Log Open/Closed UCS)
  let simpangCounter = 0;
  const junctionNodes = [];
  for (const [key, jn] of junctionNodesMap.entries()) {
    simpangCounter += 1;
    const streets = Array.from(streetNamesByJunction.get(key) ?? []);
    let label = `Simpang #${simpangCounter}`;
    if (streets.length >= 2) {
      label = `Simpang ${streets[0]} / ${streets[1]}`;
    } else if (streets.length === 1) {
      label = `${streets[0]} (#${simpangCounter})`;
    }
    junctionNodes.push({
      ...jn,
      name: label,
    });
  }

  const roadEdges = Array.from(edgeByPair.values());

  // Hubungkan titik Start dan titik End tepat ke persimpangan terdekat yang berada pada komponen terhubung
  const adj = new Map();
  for (const jn of junctionNodes) adj.set(jn.id, []);
  for (const e of roadEdges) {
    adj.get(e.from)?.push(e.to);
    adj.get(e.to)?.push(e.from);
  }

  // Cari komponen terhubung terbesar agar Start dan End tidak tersambung ke potongan gang terisolasi
  const compByNode = new Map();
  const compSizes = new Map();
  let compIdx = 0;

  for (const jn of junctionNodes) {
    if (compByNode.has(jn.id)) continue;
    compIdx += 1;
    let size = 0;
    const queue = [jn.id];
    compByNode.set(jn.id, compIdx);
    while (queue.length > 0) {
      const curr = queue.shift();
      size += 1;
      for (const nb of adj.get(curr) ?? []) {
        if (!compByNode.has(nb)) {
          compByNode.set(nb, compIdx);
          queue.push(nb);
        }
      }
    }
    compSizes.set(compIdx, size);
  }

  // Pilih komponen besar yang paling dekat ke titik Start sekaligus titik End
  let bestComp = null;
  let bestCompScore = Infinity;
  for (const [cid, size] of compSizes.entries()) {
    if (size < Math.min(4, junctionNodes.length)) continue;
    let minS = Infinity;
    let minE = Infinity;
    for (const jn of junctionNodes) {
      if (compByNode.get(jn.id) !== cid) continue;
      const ds = haversineDistanceKm(
        startNode.lat,
        startNode.lng,
        jn.lat,
        jn.lng,
      );
      const de = haversineDistanceKm(endNode.lat, endNode.lng, jn.lat, jn.lng);
      if (ds < minS) minS = ds;
      if (de < minE) minE = de;
    }
    const score = minS + minE;
    if (score < bestCompScore) {
      bestCompScore = score;
      bestComp = cid;
    }
  }

  const candidateJunctions =
    bestComp !== null
      ? junctionNodes.filter((jn) => compByNode.get(jn.id) === bestComp)
      : junctionNodes;

  const candidateIdSet = new Set(candidateJunctions.map((jn) => jn.id));
  const filteredEdges = roadEdges.filter(
    (e) => candidateIdSet.has(e.from) && candidateIdSet.has(e.to),
  );

  const modeMeta = getVehicleModeMeta(vehicleMode);

  const buildConnectorEdges = (endpointNode, prefix) => {
    const nearest = [...candidateJunctions]
      .map((jn) => ({
        jn,
        distKm: haversineDistanceKm(
          endpointNode.lat,
          endpointNode.lng,
          jn.lat,
          jn.lng,
        ),
      }))
      .sort((a, b) => a.distKm - b.distKm)
      .slice(0, 2);

    return nearest.map(({ jn, distKm }, idx) => {
      const safeDist = Math.max(0.01, Number(distKm.toFixed(3)));
      const safeDur = Math.max(
        0.1,
        Number(
          estimateDurationMin(safeDist, modeMeta.fallbackSpeedKmh).toFixed(2),
        ),
      );
      return {
        id: `${prefix}-conn-${idx + 1}__${createEdgeId(endpointNode.id, jn.id)}`,
        from: endpointNode.id,
        to: jn.id,
        distanceKm: safeDist,
        durationMin: safeDur,
        isManual: false,
        geometry: [
          [endpointNode.lat, endpointNode.lng],
          [jn.lat, jn.lng],
        ],
        isRoadSnapped: true,
        isEndpointConnector: true,
      };
    });
  };

  const startConnectors = buildConnectorEdges(startNode, "start");
  const endConnectors = buildConnectorEdges(endNode, "end");

  return {
    nodes: [startNode, ...candidateJunctions, endNode],
    edges: [...startConnectors, ...filteredEdges, ...endConnectors],
    source: "osm-overpass",
  };
}

/**
 * Mengambil Graph Jaringan Jalan Raya Nyata (persimpangan sebagai Node, segmen jalan sebagai Edge)
 * di antara 2 titik Start dan End agar pencarian jalan dilakukan MURNI oleh algoritma UCS
 * (melalui ekspansi Open List / Min-Heap dan Closed List), tanpa pernah membuat grid garis lurus palsu.
 */
export async function buildRealRoadNetworkForUCS({
  startNode,
  endNode,
  vehicleMode = "driving",
  onProgress,
  signal,
}) {
  if (!startNode || !endNode) {
    return { success: false, nodes: [], edges: [], source: "empty" };
  }

  const bbox = computeBoundingBox(startNode, endNode);
  const highwayRegex = getHighwayFilterRegex(vehicleMode, bbox.straightKm);

  let rawElements = null;

  // 1. Cek apakah kedua titik berada di wilayah offline Kota Serang (0 ms, tanpa loading internet)
  if (
    isPointInsideBbox(startNode.lat, startNode.lng, SERANG_OFFLINE_BBOX) &&
    isPointInsideBbox(endNode.lat, endNode.lng, SERANG_OFFLINE_BBOX)
  ) {
    onProgress?.("Memuat jaringan jalan & gang lokal Kota Serang (Offline)...");
    const offlineDataset = await loadSerangOfflineRoads();
    if (offlineDataset) {
      rawElements = extractElementsFromOfflineSerang(
        offlineDataset,
        bbox,
        highwayRegex,
      );
    }
  }

  // 2. Jika di luar wilayah offline Serang, cek cache wilayah di memori / localStorage
  if (!rawElements) {
    rawElements = findCoveringCachedElements(bbox, highwayRegex);
  }

  // 3. Jika belum ada di cache, baru unduh dari Overpass API
  if (!rawElements) {
    // Tambahkan sedikit buffer pada bbox unduhan supaya perpindahan titik sedikit di sekitar area ini langsung kena cache 0ms
    const fetchBbox = {
      ...bbox,
      south: Number((bbox.south - 0.0025).toFixed(5)),
      north: Number((bbox.north + 0.0025).toFixed(5)),
      west: Number((bbox.west - 0.0025).toFixed(5)),
      east: Number((bbox.east + 0.0025).toFixed(5)),
    };

    onProgress?.("Mengunduh jaringan jalan & gang nyata (OpenStreetMap)...");
    rawElements = await queryOverpassWays(fetchBbox, highwayRegex, {
      onProgress,
      externalSignal: signal,
    });
    if (signal?.aborted) {
      return {
        success: false,
        aborted: true,
        nodes: [startNode, endNode],
        edges: [],
        source: "aborted",
      };
    }
    if (rawElements) {
      saveRegionCache(fetchBbox, highwayRegex, rawElements);
    }
  }

  if (rawElements) {
    onProgress?.("Menyusun graph persimpangan jalan untuk algoritma UCS...");
    const compiled = compileCompressedRoadGraph({
      elements: rawElements,
      startNode,
      endNode,
      vehicleMode,
    });
    if (compiled && compiled.edges.length > 0) {
      return {
        success: true,
        ...compiled,
      };
    }
  }

  return {
    success: false,
    nodes: [startNode, endNode],
    edges: [],
    source: "error",
    error:
      "Server data jalan OpenStreetMap sedang sibuk atau koneksi terputus. Klik 'Muat Ulang Jalan' untuk mencoba lagi.",
  };
}

const activePrefetchKeys = new Set();

/**
 * Mengunduh jaringan jalan & gang di latar belakang untuk radius sekitar satu titik
 * (misal pusat peta awal atau titik Start yang baru dipilih) agar saat titik End ditentukan,
 * graph jalan raya + gang buntu langsung tersedia instan (0ms) dari cache wilayah.
 */
export async function prefetchRoadAreaAround(
  lat,
  lng,
  { radiusKm = 2.6, vehicleMode = "driving" } = {},
) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

  // Jika titik berada di wilayah offline Kota Serang, cukup preload file JSON lokalnya (tanpa hit Overpass)
  if (isPointInsideBbox(lat, lng, SERANG_OFFLINE_BBOX)) {
    await loadSerangOfflineRoads();
    return;
  }

  const padDegLat = radiusKm / 111.0;
  const padDegLng =
    radiusKm / (111.0 * Math.max(0.25, Math.cos((lat * Math.PI) / 180)));

  const bbox = {
    south: Number((lat - padDegLat).toFixed(5)),
    north: Number((lat + padDegLat).toFixed(5)),
    west: Number((lng - padDegLng).toFixed(5)),
    east: Number((lng + padDegLng).toFixed(5)),
    straightKm: radiusKm,
  };

  const highwayRegex = getHighwayFilterRegex(vehicleMode, 2.5);
  if (findCoveringCachedElements(bbox, highwayRegex)) return;

  const key = `${vehicleMode}_${lat.toFixed(2)}_${lng.toFixed(2)}`;
  if (activePrefetchKeys.has(key)) return;
  activePrefetchKeys.add(key);

  try {
    const elements = await queryOverpassWays(bbox, highwayRegex);
    if (elements && elements.length > 0) {
      saveRegionCache(bbox, highwayRegex, elements);
    }
  } catch {
    // Abaikan kegagalan prefetch latar belakang
  } finally {
    activePrefetchKeys.delete(key);
  }
}
