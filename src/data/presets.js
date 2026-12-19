import {
  createEdgeId,
  DEFAULT_ROAD_TORTUOSITY_FACTOR,
  estimateDurationMin,
  haversineDistanceKm,
} from "../utils/geo.js";
import { PRESET_ROAD_GEOMETRIES } from "./presetRoadGeometries.js";

/**
 * Helper untuk membentuk edge dengan geometri ruas jalan raya asli (pre-baked dari OSRM)
 * dan fallback jarak Haversine + faktor kelokan jalan kota realistis (1.30x).
 * trafficMultiplier > 1 menandakan ruas jalan lebih padat saat fallback offline.
 */
function buildPresetEdges(presetKey, nodes, connections) {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const roadMap = PRESET_ROAD_GEOMETRIES[presetKey] ?? {};

  return connections.map(
    ([
      fromId,
      toId,
      roadFactor = DEFAULT_ROAD_TORTUOSITY_FACTOR,
      trafficMultiplier = 1.0,
    ]) => {
      const a = nodeMap.get(fromId);
      const b = nodeMap.get(toId);
      const id = createEdgeId(fromId, toId);
      const bakedRoad = roadMap[id];

      const straightKm = haversineDistanceKm(a.lat, a.lng, b.lat, b.lng);
      const distanceKm = bakedRoad?.distanceKm
        ? Number(bakedRoad.distanceKm.toFixed(2))
        : Number((straightKm * Math.max(1.25, roadFactor)).toFixed(2));
      const durationMin = bakedRoad?.durationMin
        ? Number(bakedRoad.durationMin.toFixed(1))
        : Number(
            (estimateDurationMin(distanceKm) * trafficMultiplier).toFixed(1),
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
    },
  );
}

// ============================================================================
// SKENARIO KECIL: Kota Serang Pusat (5 Titik Lokasi)
// ============================================================================
const SMALL_NODES = [
  {
    id: "depot",
    name: "Kampus UNIBA",
    lat: -6.1205,
    lng: 106.1912,
  },
  {
    id: "stop-1",
    name: "Cimuncang",
    lat: -6.1122,
    lng: 106.1656,
  },
  {
    id: "stop-2",
    name: "Pasar Rau",
    lat: -6.1068,
    lng: 106.1564,
  },
  {
    id: "stop-3",
    name: "Alun-Alun Kota Serang",
    lat: -6.1194,
    lng: 106.1502,
  },
  {
    id: "stop-4",
    name: "Cipocok Jaya",
    lat: -6.1336,
    lng: 106.1746,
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
// SKENARIO BESAR: Wilayah Serang Raya (8 Titik Lokasi)
// ============================================================================
const LARGE_NODES = [
  {
    id: "depot",
    name: "Kampus UNIBA",
    lat: -6.1205,
    lng: 106.1912,
  },
  {
    id: "stop-1",
    name: "Cimuncang",
    lat: -6.1122,
    lng: 106.1656,
  },
  {
    id: "stop-2",
    name: "Kalodran (Walantaka)",
    lat: -6.1295,
    lng: 106.2118,
  },
  {
    id: "stop-3",
    name: "Pasar Rau",
    lat: -6.1068,
    lng: 106.1564,
  },
  {
    id: "stop-4",
    name: "Alun-Alun Kota Serang",
    lat: -6.1194,
    lng: 106.1502,
  },
  {
    id: "stop-5",
    name: "Kelanggaran",
    lat: -6.1136,
    lng: 106.1206,
  },
  {
    id: "stop-6",
    name: "KP3B (Curug)",
    lat: -6.1578,
    lng: 106.1605,
  },
  {
    id: "stop-7",
    name: "Cipocok Jaya",
    lat: -6.1336,
    lng: 106.1746,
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
    nodeCount: SMALL_NODES.length,
    defaultStartId: "depot",
    defaultEndId: "stop-2",
    nodes: SMALL_NODES,
    edges: buildPresetEdges("small", SMALL_NODES, SMALL_CONNECTIONS),
  },
  large: {
    key: "large",
    name: "Skenario Besar (Serang Raya)",
    nodeCount: LARGE_NODES.length,
    defaultStartId: "stop-5",
    defaultEndId: "depot",
    nodes: LARGE_NODES,
    edges: buildPresetEdges("large", LARGE_NODES, LARGE_CONNECTIONS),
  },
};

export const DEFAULT_MAP_CENTER = [-6.1194, 106.166]; // Kota Serang, Banten
export const DEFAULT_MAP_ZOOM = 13;
