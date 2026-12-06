import { getGoogleMapsServerKey } from "@/lib/geospatial/google-map-tiles";

export interface GeocodedPlace {
  name: string;
  displayName: string;
  lat: number;
  lng: number;
  bounds: [[number, number], [number, number]]; // [[west, south], [east, north]]
  polygon: GeoJSON.Polygon;
  source: "google" | "nominatim" | "curated";
  placeId?: string;
}

export interface PlaceAutocompleteSuggestion {
  placeId?: string;
  title: string;
  subtitle: string;
  fullText: string;
  center?: [number, number];
  bounds?: [[number, number], [number, number]];
  zoom?: number;
  source: "google" | "nominatim" | "curated";
}

function clampLng(v: number): number {
  return Math.max(-180, Math.min(180, v));
}

function clampLat(v: number): number {
  return Math.max(-90, Math.min(90, v));
}

function squarePolygonFromCenter(
  lng: number,
  lat: number,
  halfDegLng = 0.035,
  halfDegLat = 0.025
): { bounds: [[number, number], [number, number]]; polygon: GeoJSON.Polygon } {
  let west = Number(clampLng(lng - halfDegLng).toFixed(5));
  let east = Number(clampLng(lng + halfDegLng).toFixed(5));
  let south = Number(clampLat(lat - halfDegLat).toFixed(5));
  let north = Number(clampLat(lat + halfDegLat).toFixed(5));
  if (west >= east) {
    west = Number(Math.max(-180, east - 0.01).toFixed(5));
    east = Number(Math.min(180, west + 0.01).toFixed(5));
  }
  if (south >= north) {
    south = Number(Math.max(-90, north - 0.01).toFixed(5));
    north = Number(Math.min(90, south + 0.01).toFixed(5));
  }
  return {
    bounds: [
      [west, south],
      [east, north],
    ],
    polygon: {
      type: "Polygon",
      coordinates: [
        [
          [west, south],
          [east, south],
          [east, north],
          [west, north],
          [west, south],
        ],
      ],
    },
  };
}

function clampBoundingBox(
  west: number,
  south: number,
  east: number,
  north: number,
  maxSpanDeg = 0.2,
  anchorLng?: number,
  anchorLat?: number
): { bounds: [[number, number], [number, number]]; polygon: GeoJSON.Polygon } {
  const centerLng = clampLng(
    typeof anchorLng === "number" && Number.isFinite(anchorLng) ? anchorLng : (west + east) / 2
  );
  const centerLat = clampLat(
    typeof anchorLat === "number" && Number.isFinite(anchorLat) ? anchorLat : (south + north) / 2
  );
  let w = clampLng(west);
  let e = clampLng(east);
  let s = clampLat(south);
  let n = clampLat(north);

  if (e - w > maxSpanDeg) {
    w = clampLng(centerLng - maxSpanDeg / 2);
    e = clampLng(centerLng + maxSpanDeg / 2);
  }
  if (n - s > maxSpanDeg) {
    s = clampLat(centerLat - maxSpanDeg / 2);
    n = clampLat(centerLat + maxSpanDeg / 2);
  }
  if (e - w < 0.015) {
    w = clampLng(centerLng - 0.015);
    e = clampLng(centerLng + 0.015);
  }
  if (n - s < 0.012) {
    s = clampLat(centerLat - 0.012);
    n = clampLat(centerLat + 0.012);
  }
  if (w >= e) {
    w = Math.max(-180, e - 0.015);
    e = Math.min(180, w + 0.015);
  }
  if (s >= n) {
    s = Math.max(-90, n - 0.012);
    n = Math.min(90, s + 0.012);
  }

  return {
    bounds: [
      [Number(w.toFixed(5)), Number(s.toFixed(5))],
      [Number(e.toFixed(5)), Number(n.toFixed(5))],
    ],
    polygon: {
      type: "Polygon",
      coordinates: [
        [
          [Number(w.toFixed(5)), Number(s.toFixed(5))],
          [Number(e.toFixed(5)), Number(s.toFixed(5))],
          [Number(e.toFixed(5)), Number(n.toFixed(5))],
          [Number(w.toFixed(5)), Number(n.toFixed(5))],
          [Number(w.toFixed(5)), Number(s.toFixed(5))],
        ],
      ],
    },
  };
}

const CURATED_PLACES: Array<{
  aliases: string[];
  name: string;
  displayName: string;
  nameZh: string;
  displayNameZh: string;
  lat: number;
  lng: number;
  bounds?: [[number, number], [number, number]];
}> = [
  {
    aliases: ["central park", "new york", "manhattan", "nyc", "纽约", "中央公园", "曼哈顿"],
    name: "Central Park, New York",
    displayName: "Central Park, Manhattan, New York, NY, USA",
    nameZh: "纽约中央公园",
    displayNameZh: "美国纽约市曼哈顿中央公园",
    lat: 40.7825,
    lng: -73.966,
    bounds: [
      [-73.9895, 40.7615],
      [-73.9425, 40.8035],
    ],
  },
  {
    aliases: ["querencia", "querência", "mato grosso", "brazil"],
    name: "Querência, Mato Grosso, Brazil",
    displayName: "Querência, Mato Grosso, Brazil",
    nameZh: "巴西马托格罗索州克伦西亚",
    displayNameZh: "巴西马托格罗索州克伦西亚",
    lat: -12.61,
    lng: -52.19,
  },
  {
    aliases: ["ottawa", "canada", "渥太华"],
    name: "Ottawa, Ontario, Canada",
    displayName: "Ottawa, Ontario, Canada",
    nameZh: "加拿大渥太华",
    displayNameZh: "加拿大安大略省渥太华",
    lat: 45.4215,
    lng: -75.6972,
  },
  {
    aliases: ["tokyo", "东京"],
    name: "Tokyo, Japan",
    displayName: "Tokyo, Japan",
    nameZh: "日本东京",
    displayNameZh: "日本东京都",
    lat: 35.6762,
    lng: 139.6503,
  },
  {
    aliases: ["beijing", "北京"],
    name: "Beijing, China",
    displayName: "Beijing, China",
    nameZh: "北京市",
    displayNameZh: "中国北京市",
    lat: 39.9042,
    lng: 116.4074,
  },
  {
    aliases: ["shanghai", "上海"],
    name: "Shanghai, China",
    displayName: "Shanghai, China",
    nameZh: "上海市",
    displayNameZh: "中国上海市",
    lat: 31.2304,
    lng: 121.4737,
  },
  {
    aliases: ["shenzhen", "深圳"],
    name: "Shenzhen, China",
    displayName: "Shenzhen, Guangdong, China",
    nameZh: "深圳市",
    displayNameZh: "中国广东省深圳市",
    lat: 22.5431,
    lng: 114.0579,
  },
  {
    aliases: ["london", "伦敦"],
    name: "London, United Kingdom",
    displayName: "Greater London, United Kingdom",
    nameZh: "英国伦敦",
    displayNameZh: "英国大伦敦",
    lat: 51.5074,
    lng: -0.1278,
  },
  {
    aliases: ["paris", "巴黎"],
    name: "Paris, France",
    displayName: "Paris, Île-de-France, France",
    nameZh: "法国巴黎",
    displayNameZh: "法国法兰西岛巴黎",
    lat: 48.8566,
    lng: 2.3522,
  },
  {
    aliases: ["san francisco", "旧金山"],
    name: "San Francisco, CA, USA",
    displayName: "San Francisco, California, USA",
    nameZh: "美国旧金山",
    displayNameZh: "美国加利福尼亚州旧金山",
    lat: 37.7749,
    lng: -122.4194,
  },
  {
    aliases: ["singapore", "新加坡"],
    name: "Singapore",
    displayName: "Singapore",
    nameZh: "新加坡",
    displayNameZh: "新加坡",
    lat: 1.3521,
    lng: 103.8198,
  },
  {
    aliases: ["sydney", "悉尼"],
    name: "Sydney, Australia",
    displayName: "Sydney, New South Wales, Australia",
    nameZh: "澳大利亚悉尼",
    displayNameZh: "澳大利亚新南威尔士州悉尼",
    lat: -33.8688,
    lng: 151.2093,
  },
];

const GEOCODE_CACHE_TTL_MS = 15 * 60 * 1000;
const GEOCODE_CACHE_MAX = 256;
const geocodeCache = new Map<string, { expiresAt: number; data: GeocodedPlace[] }>();
let nominatimQueue: Promise<void> = Promise.resolve();
let lastNominatimRequestAt = 0;

function parseDirectCoordinates(query: string): GeocodedPlace | null {
  const match = query.match(
    /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/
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
  const box = squarePolygonFromCenter(lng, lat);
  const label = `${lat.toFixed(4)}°, ${lng.toFixed(4)}°`;
  return {
    name: label,
    displayName: `Coordinates (${label})`,
    lat,
    lng,
    bounds: box.bounds,
    polygon: box.polygon,
    source: "curated",
  };
}

function setGeocodeCache(key: string, data: GeocodedPlace[]): void {
  if (geocodeCache.size >= GEOCODE_CACHE_MAX) {
    const oldestKey = geocodeCache.keys().next().value;
    if (oldestKey) geocodeCache.delete(oldestKey);
  }
  geocodeCache.set(key, {
    expiresAt: Date.now() + GEOCODE_CACHE_TTL_MS,
    data,
  });
}

const PLACES_CACHE_TTL_MS = 5 * 60 * 1000;
const PLACES_CACHE_MAX = 256;
const placesCache = new Map<
  string,
  { expiresAt: number; data: PlaceAutocompleteSuggestion[] }
>();

function setPlacesCache(
  key: string,
  data: PlaceAutocompleteSuggestion[]
): void {
  if (placesCache.size >= PLACES_CACHE_MAX) {
    const oldestKey = placesCache.keys().next().value;
    if (oldestKey) placesCache.delete(oldestKey);
  }
  placesCache.set(key, {
    expiresAt: Date.now() + PLACES_CACHE_TTL_MS,
    data,
  });
}

function throttleNominatim(): Promise<void> {
  const next = nominatimQueue.then(async () => {
    const waitMs = Math.max(0, 1050 - (Date.now() - lastNominatimRequestAt));
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastNominatimRequestAt = Date.now();
  });
  nominatimQueue = next.catch(() => {});
  return next;
}

interface GoogleGeocodeApiResult {
  place_id?: string;
  formatted_address?: string;
  address_components?: Array<{
    long_name?: string;
    short_name?: string;
    types?: string[];
  }>;
  geometry?: {
    location?: { lat?: number; lng?: number };
    viewport?: {
      northeast?: { lat?: number; lng?: number };
      southwest?: { lat?: number; lng?: number };
    };
    bounds?: {
      northeast?: { lat?: number; lng?: number };
      southwest?: { lat?: number; lng?: number };
    };
  };
}

function mapGoogleGeocodeResults(
  items: GoogleGeocodeApiResult[],
  fallbackName: string,
  limit: number
): GeocodedPlace[] {
  return items
    .slice(0, limit)
    .map((item) => {
      const lat = item.geometry?.location?.lat;
      const lng = item.geometry?.location?.lng;
      if (typeof lat !== "number" || typeof lng !== "number") return null;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const rect = item.geometry?.bounds ?? item.geometry?.viewport;
      let box = squarePolygonFromCenter(lng, lat);
      if (
        rect?.southwest &&
        rect?.northeast &&
        typeof rect.southwest.lng === "number" &&
        typeof rect.southwest.lat === "number" &&
        typeof rect.northeast.lng === "number" &&
        typeof rect.northeast.lat === "number"
      ) {
        box = clampBoundingBox(
          rect.southwest.lng,
          rect.southwest.lat,
          rect.northeast.lng,
          rect.northeast.lat,
          0.25,
          lng,
          lat
        );
      }
      const primaryName =
        item.address_components?.[0]?.long_name ||
        item.formatted_address?.split(",")[0] ||
        fallbackName;
      return {
        name: primaryName,
        displayName: item.formatted_address || primaryName,
        lat,
        lng,
        bounds: box.bounds,
        polygon: box.polygon,
        source: "google" as const,
        placeId: item.place_id,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}

export async function geocodePlaceById(
  placeId: string,
  options?: { language?: string }
): Promise<GeocodedPlace | null> {
  const trimmedId = placeId.trim();
  if (!trimmedId) return null;

  const cacheKey = `place_id::${trimmedId}`;
  const cached = geocodeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() && cached.data[0]) {
    return cached.data[0];
  }

  const googleKey = getGoogleMapsServerKey();
  if (!googleKey) return null;

  try {
    const params = new URLSearchParams({
      place_id: trimmedId,
      key: googleKey,
    });
    if (options?.language) {
      params.set("language", options.language);
    }
    const res = await fetch(
      `https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      status?: string;
      results?: GoogleGeocodeApiResult[];
    };
    if (data.status === "OK" && Array.isArray(data.results)) {
      const mapped = mapGoogleGeocodeResults(data.results, trimmedId, 1);
      if (mapped.length > 0) {
        setGeocodeCache(cacheKey, mapped);
        return mapped[0];
      }
    }
  } catch {
    // Fall through
  }
  return null;
}

export async function autocompletePlaces(
  query: string,
  options?: { limit?: number; language?: string }
): Promise<PlaceAutocompleteSuggestion[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const limit = Math.min(Math.max(options?.limit ?? 6, 1), 8);

  // Direct "lat, lng" coordinate queries
  const directCoord = parseDirectCoordinates(trimmed);
  if (directCoord) {
    return [
      {
        title: directCoord.name,
        subtitle: directCoord.displayName,
        fullText: directCoord.name,
        center: [directCoord.lng, directCoord.lat],
        bounds: directCoord.bounds,
        zoom: 13,
        source: "curated",
      },
    ];
  }

  const hasCjk = /[\u4e00-\u9fff]/.test(trimmed);
  const languageCode = options?.language || (hasCjk ? "zh-CN" : "en");
  const cacheKey = `${trimmed.toLowerCase()}::${languageCode}::${limit}`;
  const cached = placesCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const googleKey = getGoogleMapsServerKey();
  if (googleKey) {
    try {
      const res = await fetch(
        "https://places.googleapis.com/v1/places:autocomplete",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": googleKey,
            "X-Goog-FieldMask":
              "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text",
          },
          body: JSON.stringify({
            input: trimmed,
            languageCode,
          }),
          signal: AbortSignal.timeout(4500),
        }
      );

      if (res.ok) {
        const data = (await res.json()) as {
          suggestions?: Array<{
            placePrediction?: {
              placeId?: string;
              text?: { text?: string };
              structuredFormat?: {
                mainText?: { text?: string };
                secondaryText?: { text?: string };
              };
            };
          }>;
        };
        const mapped = (data.suggestions ?? [])
          .slice(0, limit)
          .map((item): PlaceAutocompleteSuggestion | null => {
            const pred = item.placePrediction;
            if (!pred) return null;
            const fullText = pred.text?.text?.trim() || "";
            const mainText =
              pred.structuredFormat?.mainText?.text?.trim() ||
              fullText.split(",")[0]?.trim() ||
              "";
            const secondaryText =
              pred.structuredFormat?.secondaryText?.text?.trim() ||
              fullText
                .split(",")
                .slice(1)
                .join(",")
                .trim();
            if (!mainText) return null;
            return {
              placeId: pred.placeId,
              title: mainText,
              subtitle: secondaryText || fullText,
              fullText: fullText || mainText,
              source: "google",
            };
          })
          .filter((x): x is PlaceAutocompleteSuggestion => x !== null);

        if (mapped.length > 0) {
          setPlacesCache(cacheKey, mapped);
          return mapped;
        }
      }
    } catch {
      // Fall through to geocode fallback
    }
  }

  // Fallback when Google Places API key is not configured or unavailable
  const fallbackPlaces = await geocodeLocation(trimmed, {
    limit,
    language: languageCode,
  });
  const mappedFallback: PlaceAutocompleteSuggestion[] = fallbackPlaces.map(
    (p) => {
      const parts = p.displayName.split(",").map((s) => s.trim());
      const subtitle =
        parts.length > 1 ? parts.slice(1).join(", ") : p.displayName;
      return {
        placeId: p.placeId,
        title: p.name,
        subtitle,
        fullText: p.displayName,
        center: [p.lng, p.lat],
        bounds: p.bounds,
        zoom: 12.2,
        source: p.source,
      };
    }
  );
  if (mappedFallback.length > 0) {
    setPlacesCache(cacheKey, mappedFallback);
  }
  return mappedFallback;
}

export async function geocodeLocation(
  query: string,
  options?: { origin?: string; limit?: number; language?: string }
): Promise<GeocodedPlace[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const limit = Math.min(Math.max(options?.limit ?? 5, 1), 8);

  // 0. Direct "lat, lng" coordinate queries
  const directCoord = parseDirectCoordinates(trimmed);
  if (directCoord) {
    return [directCoord];
  }

  const hasCjk = /[\u4e00-\u9fff]/.test(trimmed);
  const languageCode = options?.language?.trim() || (hasCjk ? "zh-CN" : "en");
  const cacheKey = `${trimmed.toLowerCase()}::${languageCode.toLowerCase()}::${limit}`;
  const cached = geocodeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // 1. Primary: Google Geocoding API (global accuracy for both CJK and international places)
  const googleKey = getGoogleMapsServerKey();
  if (googleKey) {
    try {
      const params = new URLSearchParams({
        address: trimmed,
        key: googleKey,
        language: languageCode,
      });
      const res = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`,
        {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          status?: string;
          results?: GoogleGeocodeApiResult[];
        };
        if (data.status === "OK" && Array.isArray(data.results)) {
          const mapped = mapGoogleGeocodeResults(data.results, trimmed, limit);
          if (mapped.length > 0) {
            setGeocodeCache(cacheKey, mapped);
            return mapped;
          }
        }
      }
    } catch {
      // Fall through to Nominatim
    }
  }

  // 2. Fallback: Live OpenStreetMap Nominatim (free, zero API key, global, rate-limited 1 req/s)
  try {
    await throttleNominatim();
    const nominatimUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=${limit}&q=${encodeURIComponent(
      trimmed
    )}`;
    const res = await fetch(nominatimUrl, {
      headers: {
        "User-Agent": "chat2geo/2.0 (https://chat2geo.com)",
        Accept: "application/json",
        "Accept-Language": languageCode.toLowerCase().startsWith("zh")
          ? "zh-CN,zh;q=0.9,en;q=0.5"
          : languageCode,
      },
      signal: AbortSignal.timeout(6500),
    });

    if (res.ok) {
      const items = (await res.json()) as Array<{
        display_name?: string;
        name?: string;
        lat?: string;
        lon?: string;
        boundingbox?: [string, string, string, string]; // [south, north, west, east]
      }>;
      if (Array.isArray(items) && items.length > 0) {
        const result = items
          .map((item) => {
            const lat = parseFloat(item.lat || "");
            const lng = parseFloat(item.lon || "");
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
            let box = squarePolygonFromCenter(lng, lat);
            if (Array.isArray(item.boundingbox) && item.boundingbox.length === 4) {
              const south = parseFloat(item.boundingbox[0]);
              const north = parseFloat(item.boundingbox[1]);
              const west = parseFloat(item.boundingbox[2]);
              const east = parseFloat(item.boundingbox[3]);
              if (
                Number.isFinite(south) &&
                Number.isFinite(north) &&
                Number.isFinite(west) &&
                Number.isFinite(east)
              ) {
                box = clampBoundingBox(west, south, east, north, 0.2, lng, lat);
              }
            }
            return {
              name: item.name || item.display_name?.split(",")[0] || trimmed,
              displayName: item.display_name || trimmed,
              lat,
              lng,
              bounds: box.bounds,
              polygon: box.polygon,
              source: "nominatim" as const,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);
        if (result.length > 0) {
          setGeocodeCache(cacheKey, result);
          return result;
        }
      }
    }
  } catch {
    // Fall through to curated fallback
  }

  // 3. Curated offline fallback (reject short <3-char substring false positives)
  const lower = trimmed.toLowerCase();
  const isCjk = /[\u4e00-\u9fff]/.test(trimmed);
  const allowSubstring = isCjk ? trimmed.length >= 2 : lower.length >= 3;
  const matched = CURATED_PLACES.filter((p) => {
    const exactMatch = p.aliases.some((a) => a === lower);
    if (exactMatch) return true;
    if (!allowSubstring) return false;
    return (
      p.aliases.some((a) => lower.includes(a) || a.includes(lower)) ||
      p.displayName.toLowerCase().includes(lower)
    );
  });
  if (matched.length > 0) {
    const preferZh = languageCode.toLowerCase().startsWith("zh");
    const result = matched.slice(0, limit).map((p) => {
      const box = p.bounds
        ? clampBoundingBox(p.bounds[0][0], p.bounds[0][1], p.bounds[1][0], p.bounds[1][1])
        : squarePolygonFromCenter(p.lng, p.lat);
      return {
        name: preferZh ? p.nameZh : p.name,
        displayName: preferZh ? p.displayNameZh : p.displayName,
        lat: p.lat,
        lng: p.lng,
        bounds: box.bounds,
        polygon: box.polygon,
        source: "curated" as const,
      };
    });
    setGeocodeCache(cacheKey, result);
    return result;
  }

  return [];
}
