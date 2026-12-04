export interface GeocodedPlace {
  name: string;
  displayName: string;
  lat: number;
  lng: number;
  bounds: [[number, number], [number, number]]; // [[west, south], [east, north]]
  polygon: GeoJSON.Polygon;
  source: "tianditu" | "nominatim" | "curated";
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
  lat: number;
  lng: number;
  bounds?: [[number, number], [number, number]];
}> = [
  {
    aliases: ["central park", "new york", "manhattan", "nyc"],
    name: "Central Park, New York",
    displayName: "Central Park, Manhattan, New York, NY, USA",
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
    lat: -12.61,
    lng: -52.19,
  },
  {
    aliases: ["ottawa", "canada"],
    name: "Ottawa, Ontario, Canada",
    displayName: "Ottawa, Ontario, Canada",
    lat: 45.4215,
    lng: -75.6972,
  },
  {
    aliases: ["tokyo", "东京"],
    name: "Tokyo, Japan",
    displayName: "Tokyo, Japan",
    lat: 35.6762,
    lng: 139.6503,
  },
  {
    aliases: ["beijing", "北京"],
    name: "Beijing, China",
    displayName: "Beijing, China",
    lat: 39.9042,
    lng: 116.4074,
  },
  {
    aliases: ["shanghai", "上海"],
    name: "Shanghai, China",
    displayName: "Shanghai, China",
    lat: 31.2304,
    lng: 121.4737,
  },
  {
    aliases: ["shenzhen", "深圳"],
    name: "Shenzhen, China",
    displayName: "Shenzhen, Guangdong, China",
    lat: 22.5431,
    lng: 114.0579,
  },
  {
    aliases: ["london", "伦敦"],
    name: "London, United Kingdom",
    displayName: "Greater London, United Kingdom",
    lat: 51.5074,
    lng: -0.1278,
  },
  {
    aliases: ["paris", "巴黎"],
    name: "Paris, France",
    displayName: "Paris, Île-de-France, France",
    lat: 48.8566,
    lng: 2.3522,
  },
  {
    aliases: ["san francisco", "旧金山"],
    name: "San Francisco, CA, USA",
    displayName: "San Francisco, California, USA",
    lat: 37.7749,
    lng: -122.4194,
  },
  {
    aliases: ["singapore", "新加坡"],
    name: "Singapore",
    displayName: "Singapore",
    lat: 1.3521,
    lng: 103.8198,
  },
  {
    aliases: ["sydney", "悉尼"],
    name: "Sydney, Australia",
    displayName: "Sydney, New South Wales, Australia",
    lat: -33.8688,
    lng: 151.2093,
  },
];

const GEOCODE_CACHE_TTL_MS = 15 * 60 * 1000;
const GEOCODE_CACHE_MAX = 256;
const geocodeCache = new Map<string, { expiresAt: number; data: GeocodedPlace[] }>();
let nominatimQueue: Promise<void> = Promise.resolve();
let lastNominatimRequestAt = 0;

function sanitizeOrigin(raw?: string): string {
  const fallback = process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : process.env.BASE_URL || "http://localhost:3000";
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.origin;
    }
  } catch {
    // Ignore invalid origin
  }
  return fallback;
}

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

// Circuit breaker so overseas datacenter hosts (e.g. Vercel) don't repeatedly
// burn timeout latency when Tianditu CloudWAF blocks server-side IPs (HTTP 418).
const TIANDITU_BLOCKED_TTL_MS = 10 * 60 * 1000;
let tiandituBlockedUntil = 0;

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

export async function geocodeLocation(
  query: string,
  options?: { origin?: string; limit?: number }
): Promise<GeocodedPlace[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const limit = Math.min(Math.max(options?.limit ?? 5, 1), 8);

  // 0. Direct "lat, lng" coordinate queries
  const directCoord = parseDirectCoordinates(trimmed);
  if (directCoord) {
    return [directCoord];
  }

  const cacheKey = `${trimmed.toLowerCase()}::${limit}`;
  const cached = geocodeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const tiandituKey = process.env.TIANDITU_KEY;
  const hasCjk = /[\u4e00-\u9fff]/.test(trimmed);

  const queryTianditu = async (): Promise<GeocodedPlace[] | null> => {
    if (!tiandituKey || Date.now() < tiandituBlockedUntil) return null;
    try {
      const ds = JSON.stringify({ keyWord: trimmed });
      const url = `https://api.tianditu.gov.cn/geocoder?ds=${encodeURIComponent(
        ds
      )}&tk=${tiandituKey}`;
      const deploymentOrigin = sanitizeOrigin(options?.origin);

      const res = await fetch(url, {
        method: "GET",
        headers: {
          Origin: deploymentOrigin,
          Referer: `${deploymentOrigin}/`,
          "User-Agent": "chat2geo/2.0 (GeoRetina-compatible geospatial platform)",
        },
        signal: AbortSignal.timeout(2500),
      });
      if (res.status === 418 || res.status === 403) {
        tiandituBlockedUntil = Date.now() + TIANDITU_BLOCKED_TTL_MS;
        return null;
      }
      if (res.ok) {
        const raw = await res.text();
        let data: {
          status?: string | number;
          location?: { lon?: string | number; lat?: string | number; address?: string; keyWord?: string };
        };
        try {
          data = JSON.parse(raw);
        } catch {
          tiandituBlockedUntil = Date.now() + TIANDITU_BLOCKED_TTL_MS;
          return null;
        }
        const statusStr = String(data.status ?? "");
        const ok = statusStr === "0" || statusStr === "200";
        const lon = parseFloat(String(data.location?.lon ?? ""));
        const lat = parseFloat(String(data.location?.lat ?? ""));
        if (ok && Number.isFinite(lon) && Number.isFinite(lat)) {
          const box = squarePolygonFromCenter(lon, lat);
          return [
            {
              name: data.location?.keyWord || trimmed,
              displayName: data.location?.address || data.location?.keyWord || trimmed,
              lat,
              lng: lon,
              bounds: box.bounds,
              polygon: box.polygon,
              source: "tianditu",
            },
          ];
        }
      }
    } catch {
      tiandituBlockedUntil = Date.now() + TIANDITU_BLOCKED_TTL_MS;
      // Fall through
    }
    return null;
  };

  // 1. Tianditu Geocoder first for CJK / Chinese place queries
  if (tiandituKey && hasCjk) {
    const tdtRes = await queryTianditu();
    if (tdtRes && tdtRes.length > 0) {
      setGeocodeCache(cacheKey, tdtRes);
      return tdtRes;
    }
  }

  // 2. Live OpenStreetMap Nominatim (free, zero API key, global, real administrative bboxes, rate-limited 1 req/s)
  try {
    await throttleNominatim();
    const nominatimUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=${limit}&q=${encodeURIComponent(
      trimmed
    )}`;
    const res = await fetch(nominatimUrl, {
      headers: {
        "User-Agent": "chat2geo-georetina-clone/2.0 (https://github.com/hhwjsw711/chat2geo)",
        Accept: "application/json",
        ...(hasCjk ? { "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.5" } : {}),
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
    // Fall through to secondary / curated fallback
  }

  // 2b. Secondary Tianditu fallback for non-CJK queries if Nominatim returned empty
  if (tiandituKey && !hasCjk) {
    const tdtFallback = await queryTianditu();
    if (tdtFallback && tdtFallback.length > 0) {
      setGeocodeCache(cacheKey, tdtFallback);
      return tdtFallback;
    }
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
    const result = matched.slice(0, limit).map((p) => {
      const box = p.bounds
        ? clampBoundingBox(p.bounds[0][0], p.bounds[0][1], p.bounds[1][0], p.bounds[1][1])
        : squarePolygonFromCenter(p.lng, p.lat);
      return {
        name: p.name,
        displayName: p.displayName,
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
