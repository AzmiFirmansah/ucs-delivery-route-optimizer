import { searchOfflineSerangStreets } from "./osmRoadGraph.js";

const NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";
const PHOTON_SEARCH_URL = "https://photon.komoot.io/api";
const GEOCODE_CACHE_PREFIX = "ucs_geocode_v1_";
const DEFAULT_GEOCODE_TIMEOUT_MS = 7000;

const memorySearchCache = new Map();
const memoryReverseCache = new Map();

function readSearchCache(key) {
  if (memorySearchCache.has(key)) return memorySearchCache.get(key);
  try {
    const raw = globalThis.localStorage?.getItem(
      `${GEOCODE_CACHE_PREFIX}q_${key}`,
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      memorySearchCache.set(key, parsed);
      return parsed;
    }
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
  return null;
}

function writeSearchCache(key, results) {
  memorySearchCache.set(key, results);
  try {
    globalThis.localStorage?.setItem(
      `${GEOCODE_CACHE_PREFIX}q_${key}`,
      JSON.stringify(results),
    );
  } catch {
    // Abaikan kuota penuh
  }
}

function shortenDisplayName(fullName, fallbackTitle = "") {
  if (!fullName || typeof fullName !== "string") return fallbackTitle;
  const parts = fullName
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return fallbackTitle;
  if (parts.length <= 2) return parts.join(", ");
  return `${parts[0]}, ${parts[1]}`;
}

function parseCoordinateQuery(query) {
  const cleaned = String(query ?? "")
    .trim()
    .replace(/^[([\s]+|[)\]\s]+$/g, "");
  const match = cleaned.match(
    /^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/,
  );
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  const roundedLat = Number(lat.toFixed(5));
  const roundedLng = Number(lng.toFixed(5));
  const label = `${roundedLat.toFixed(4)}, ${roundedLng.toFixed(4)}`;
  return [
    {
      id: `coord-${roundedLat}-${roundedLng}`,
      name: `Titik (${label})`,
      fullAddress: `Koordinat ${roundedLat}, ${roundedLng}`,
      lat: roundedLat,
      lng: roundedLng,
    },
  ];
}

async function fetchNominatimLocations(query, limit, signal) {
  const params = new URLSearchParams({
    format: "jsonv2",
    q: query,
    limit: String(limit),
    addressdetails: "1",
    "accept-language": "id",
    countrycodes: "id",
  });

  const res = await fetch(`${NOMINATIM_SEARCH_URL}?${params.toString()}`, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!res.ok) return [];
  const data = await res.json();
  if (!Array.isArray(data)) return [];

  return data
    .map((item, idx) => {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const fullAddress = String(item.display_name ?? "").trim();
      const shortName =
        item.name?.trim() || shortenDisplayName(fullAddress, query);
      return {
        id: `nom-${item.place_id ?? idx}-${lat.toFixed(5)}`,
        name: shortName,
        fullAddress: fullAddress || shortName,
        lat: Number(lat.toFixed(5)),
        lng: Number(lng.toFixed(5)),
      };
    })
    .filter(Boolean);
}

async function fetchNominatimGlobalLocations(query, limit, signal) {
  const params = new URLSearchParams({
    format: "jsonv2",
    q: query,
    limit: String(limit),
    addressdetails: "1",
    "accept-language": "id",
  });

  const res = await fetch(`${NOMINATIM_SEARCH_URL}?${params.toString()}`, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!res.ok) return [];
  const data = await res.json();
  if (!Array.isArray(data)) return [];

  return data
    .map((item, idx) => {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const fullAddress = String(item.display_name ?? "").trim();
      const shortName =
        item.name?.trim() || shortenDisplayName(fullAddress, query);
      return {
        id: `nomg-${item.place_id ?? idx}-${lat.toFixed(5)}`,
        name: shortName,
        fullAddress: fullAddress || shortName,
        lat: Number(lat.toFixed(5)),
        lng: Number(lng.toFixed(5)),
      };
    })
    .filter(Boolean);
}

async function fetchPhotonLocations(query, limit, signal) {
  const params = new URLSearchParams({
    q: query,
    limit: String(limit),
    lat: "-6.1194",
    lon: "106.1660",
  });

  const res = await fetch(`${PHOTON_SEARCH_URL}/?${params.toString()}`, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!res.ok) return [];
  const data = await res.json();
  const features = data?.features;
  if (!Array.isArray(features)) return [];

  return features
    .map((feat, idx) => {
      const coords = feat?.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) return null;
      const lng = Number(coords[0]);
      const lat = Number(coords[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const props = feat?.properties ?? {};
      const parts = [
        props.name,
        props.street,
        props.district || props.locality,
        props.city || props.county,
        props.state,
      ].filter(Boolean);
      const fullAddress = parts.join(", ") || query;
      const shortName =
        props.name || props.street || shortenDisplayName(fullAddress, query);
      return {
        id: `pho-${props.osm_id ?? idx}-${lat.toFixed(5)}`,
        name: shortName,
        fullAddress,
        lat: Number(lat.toFixed(5)),
        lng: Number(lng.toFixed(5)),
      };
    })
    .filter(Boolean);
}

/**
 * Mencari daftar lokasi berdasarkan nama alamat, tempat, atau koordinat "lat, lng".
 */
export async function searchAddressLocations(
  rawQuery,
  { limit = 6, signal: externalSignal } = {},
) {
  const query = String(rawQuery ?? "").trim();
  if (query.length < 2) return [];

  const coordMatch = parseCoordinateQuery(query);
  if (coordMatch) return coordMatch;

  const offlineMatches = await searchOfflineSerangStreets(query, limit).catch(
    () => [],
  );
  if (offlineMatches.length >= 3) {
    return offlineMatches;
  }

  const cacheKey = `${query.toLowerCase()}__${limit}`;
  const cached = readSearchCache(cacheKey);
  if (cached && cached.length > 0) {
    return offlineMatches.length > 0
      ? [...offlineMatches, ...cached].slice(0, limit)
      : cached;
  }

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(
    () => controller.abort(),
    DEFAULT_GEOCODE_TIMEOUT_MS,
  );
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  try {
    let results = await fetchNominatimLocations(
      query,
      limit,
      controller.signal,
    ).catch(() => []);

    if (results.length === 0 && !controller.signal.aborted) {
      results = await fetchPhotonLocations(
        query,
        limit,
        controller.signal,
      ).catch(() => []);
    }

    if (results.length === 0 && !controller.signal.aborted) {
      results = await fetchNominatimGlobalLocations(
        query,
        limit,
        controller.signal,
      ).catch(() => []);
    }

    if (results.length > 0) {
      writeSearchCache(cacheKey, results);
    }

    if (offlineMatches.length > 0) {
      return [...offlineMatches, ...results].slice(0, limit);
    }

    return results;
  } finally {
    globalThis.clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

/**
 * Reverse geocoding dari titik koordinat di peta ke nama jalan / alamat ringkas.
 */
export async function reverseGeocodeCoord(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  if (memoryReverseCache.has(key)) return memoryReverseCache.get(key);

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 4500);

  try {
    const params = new URLSearchParams({
      format: "jsonv2",
      lat: String(lat),
      lon: String(lng),
      zoom: "17",
      "accept-language": "id",
    });
    const res = await fetch(`${NOMINATIM_REVERSE_URL}?${params.toString()}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const fullAddress = String(data?.display_name ?? "").trim();
    if (!fullAddress) return null;
    const addr = data?.address ?? {};
    const primary =
      data?.name?.trim() ||
      addr.road ||
      addr.neighbourhood ||
      addr.suburb ||
      addr.village ||
      addr.town ||
      addr.city;
    const secondary =
      addr.suburb || addr.city_district || addr.city || addr.town || addr.county;
    const shortName =
      primary && secondary && primary !== secondary
        ? `${primary}, ${secondary}`
        : primary || shortenDisplayName(fullAddress);

    const parsed = {
      name: shortName,
      fullAddress,
      lat: Number(lat.toFixed(5)),
      lng: Number(lng.toFixed(5)),
    };
    memoryReverseCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}
