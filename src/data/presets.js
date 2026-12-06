import {
  createEdgeId,
  estimateDurationMin,
  haversineDistanceKm,
} from "../utils/geo.js";
import { PRESET_ROAD_GEOMETRIES } from "./presetRoadGeometries.js";

/**
 * Helper untuk membentuk edge dengan geometri ruas jalan raya asli (pre-baked offline)
 * dan fallback jarak Haversine + faktor jalan kota realistis.
 * trafficMultiplier > 1 menandakan ruas jalan lebih padat (waktu tempuh lebih lama).
 */
function buildPresetEdges(presetKey, nodes, connections) {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const roadMap = PRESET_ROAD_GEOMETRIES[presetKey] ?? {};

  return connections.map(([fromId, toId, roadFactor = 1.18, trafficMultiplier = 1.0]) => {
    const a = nodeMap.get(fromId);
    const b = nodeMap.get(toId);
    const id = createEdgeId(fromId, toId);
    const bakedRoad = roadMap[id];

    const straightKm = haversineDistanceKm(a.lat, a.lng, b.lat, b.lng);
    const distanceKm = bakedRoad?.distanceKm
      ? Number(bakedRoad.distanceKm.toFixed(2))
      : Number((straightKm * roadFactor).toFixed(2));
    const durationMin = Number(
      (estimateDurationMin(distanceKm) * trafficMultiplier).toFixed(1)
    );

    return {
      id,
      from: fromId,
      to: toId,
      distanceKm,
      durationMin,
      isManual: false,
      geometry: bakedRoad?.geometry ?? null,
      isRoadSnapped: Boolean(bakedRoad?.geometry),
    };
  });
}

// ============================================================================
// SKENARIO KECIL: Kota Serang Pusat (1 Depot UNIBA + 4 Lokasi Pengantaran)
// ============================================================================
const SMALL_NODES = [
  {
    id: "depot",
    name: "Depot UNIBA (Pakupatan)",
    type: "depot",
    lat: -6.1154,
    lng: 106.1704,
    packages: 0,
  },
  {
    id: "stop-1",
    name: "Terminal Pakupatan",
    type: "stop",
    lat: -6.1202,
    lng: 106.1912,
    packages: 4,
  },
  {
    id: "stop-2",
    name: "Pasar Rau",
    type: "stop",
    lat: -6.1068,
    lng: 106.1564,
    packages: 6,
  },
  {
    id: "stop-3",
    name: "Alun-Alun Kota Serang",
    type: "stop",
    lat: -6.1194,
    lng: 106.1502,
    packages: 3,
  },
  {
    id: "stop-4",
    name: "Cipocok Jaya",
    type: "stop",
    lat: -6.1356,
    lng: 106.1662,
    packages: 5,
  },
];

const SMALL_CONNECTIONS = [
  ["depot", "stop-1", 1.15, 1.15],
  ["depot", "stop-2", 1.18, 1.25],
  ["depot", "stop-4", 1.16, 1.1],
  ["stop-1", "stop-4", 1.2, 1.1],
  ["stop-2", "stop-3", 1.14, 1.2],
  ["stop-3", "stop-4", 1.18, 1.15],
  ["depot", "stop-3", 1.22, 1.3],
  ["stop-1", "stop-2", 1.24, 1.2],
];

// ============================================================================
// SKENARIO BESAR: Wilayah Serang Raya (1 Depot UNIBA + 7 Lokasi Pengantaran)
// Jaringan lebih rapat untuk mendemonstrasikan lonjakan state-space UCS O(N·2^N)
// ============================================================================
const LARGE_NODES = [
  {
    id: "depot",
    name: "Depot UNIBA (Pakupatan)",
    type: "depot",
    lat: -6.1154,
    lng: 106.1704,
    packages: 0,
  },
  {
    id: "stop-1",
    name: "Terminal Pakupatan",
    type: "stop",
    lat: -6.1202,
    lng: 106.1912,
    packages: 5,
  },
  {
    id: "stop-2",
    name: "Kalodran (Walantaka)",
    type: "stop",
    lat: -6.1295,
    lng: 106.2118,
    packages: 4,
  },
  {
    id: "stop-3",
    name: "Pasar Rau",
    type: "stop",
    lat: -6.1068,
    lng: 106.1564,
    packages: 6,
  },
  {
    id: "stop-4",
    name: "Alun-Alun Kota Serang",
    type: "stop",
    lat: -6.1194,
    lng: 106.1502,
    packages: 7,
  },
  {
    id: "stop-5",
    name: "Taktakan (Drangong)",
    type: "stop",
    lat: -6.1088,
    lng: 106.1245,
    packages: 3,
  },
  {
    id: "stop-6",
    name: "KP3B (Curug)",
    type: "stop",
    lat: -6.1578,
    lng: 106.1605,
    packages: 8,
  },
  {
    id: "stop-7",
    name: "Cipocok Jaya",
    type: "stop",
    lat: -6.1356,
    lng: 106.1662,
    packages: 2,
  },
];

const LARGE_CONNECTIONS = [
  ["depot", "stop-1", 1.15, 1.15],
  ["depot", "stop-3", 1.18, 1.25],
  ["depot", "stop-7", 1.16, 1.1],
  ["stop-1", "stop-2", 1.14, 1.1],
  ["stop-1", "stop-7", 1.2, 1.15],
  ["stop-2", "stop-7", 1.22, 1.1],
  ["stop-2", "stop-6", 1.25, 1.15],
  ["stop-3", "stop-4", 1.15, 1.25],
  ["stop-3", "stop-5", 1.18, 1.15],
  ["stop-4", "stop-5", 1.16, 1.2],
  ["stop-4", "stop-7", 1.18, 1.2],
  ["stop-4", "stop-6", 1.2, 1.15],
  ["stop-5", "stop-6", 1.24, 1.2],
  ["stop-6", "stop-7", 1.15, 1.1],
  ["depot", "stop-4", 1.22, 1.3],
];

export const PRESETS = {
  small: {
    key: "small",
    name: "Skenario Kecil (Kota Serang)",
    stopCount: 4,
    nodes: SMALL_NODES,
    edges: buildPresetEdges("small", SMALL_NODES, SMALL_CONNECTIONS),
  },
  large: {
    key: "large",
    name: "Skenario Besar (Serang Raya)",
    stopCount: 7,
    nodes: LARGE_NODES,
    edges: buildPresetEdges("large", LARGE_NODES, LARGE_CONNECTIONS),
  },
};

export const DEFAULT_MAP_CENTER = [-6.1194, 106.166]; // Kota Serang, Banten
export const DEFAULT_MAP_ZOOM = 13;
