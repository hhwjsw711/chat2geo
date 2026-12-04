"use client";

export interface BrowserGeocodeResult {
  title: string;
  subtitle: string;
  center: [number, number]; // [lng, lat] (WGS84 / CGCS2000)
  zoom: number;
  source: "tianditu";
}

interface TiandituV2Poi {
  name?: string;
  address?: string;
  lonlat?: string;
  province?: string;
  city?: string;
  county?: string;
  typeName?: string;
}

interface TiandituV2Area {
  name?: string;
  lonlat?: string;
  bound?: string;
  level?: number | string;
}

interface TiandituV2AdminStat {
  adminName?: string;
  adminCode?: number | string;
  lonlat?: string;
  count?: number;
}

interface TiandituV2SearchResponse {
  resultType?: number | string;
  count?: number | string;
  status?: {
    infocode?: number | string;
    cndesc?: string;
  };
  pois?: TiandituV2Poi[];
  area?: TiandituV2Area;
  statistics?: {
    allAdmins?: TiandituV2AdminStat[];
    priorityCitys?: Array<{ name?: string; lon?: number; lat?: number }>;
  };
}

interface TiandituGeocodeApiResponse {
  status?: string | number;
  msg?: string;
  location?: {
    lon?: string | number;
    lat?: string | number;
    keyWord?: string;
    address?: string;
    level?: string;
    score?: number;
  };
}

const CJK_PATTERN = /[\u4e00-\u9fff]/;
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX_ENTRIES = 80;
const COOLDOWN_MS = 3 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 2800;
const CHINA_MAP_BOUND = "73.5,3.5,135.5,53.6";

const browserGeocodeCache = new Map<
  string,
  { expiresAt: number; results: BrowserGeocodeResult[] }
>();

let tiandituWafCooldownUntil = 0;
let tiandituV2DisabledUntil = 0;

function parseLonLat(raw?: string): [number, number] | null {
  if (!raw || typeof raw !== "string") return null;
  const parts = raw
    .trim()
    .split(/[\s,]+/)
    .map((s) => Number(s));
  if (parts.length < 2) return null;
  const [lon, lat] = parts;
  if (
    !Number.isFinite(lon) ||
    !Number.isFinite(lat) ||
    lon < -180 ||
    lon > 180 ||
    lat < -90 ||
    lat > 90
  ) {
    return null;
  }
  return [lon, lat];
}

function inferZoomFromBound(bound?: string, fallbackZoom = 12.2): number {
  if (!bound) return fallbackZoom;
  const nums = bound
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (nums.length !== 4 || nums.some((n) => !Number.isFinite(n))) {
    return fallbackZoom;
  }
  const span = Math.max(Math.abs(nums[2] - nums[0]), Math.abs(nums[3] - nums[1]));
  if (span > 15) return 5.0;
  if (span > 5) return 7.2;
  if (span > 1.5) return 9.2;
  if (span > 0.5) return 10.8;
  if (span > 0.15) return 12.0;
  if (span > 0.04) return 13.2;
  return 14.2;
}

function inferZoomFromLevel(level?: string): number {
  if (!level) return 12.2;
  if (level.includes("省") || level.includes("自治区")) return 7.2;
  if (level.includes("市")) return 10.5;
  if (level.includes("区") || level.includes("县")) return 11.6;
  if (level.includes("镇") || level.includes("乡") || level.includes("街道")) {
    return 13.0;
  }
  return 13.6;
}

function setCachedResults(key: string, results: BrowserGeocodeResult[]): void {
  if (browserGeocodeCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = browserGeocodeCache.keys().next().value;
    if (oldest) browserGeocodeCache.delete(oldest);
  }
  browserGeocodeCache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    results,
  });
}

async function fetchWithMergedTimeout(
  url: string,
  method: "GET" | "POST",
  externalSignal?: AbortSignal
): Promise<{ res: Response | null; timedOut: boolean; abortedExternally: boolean }> {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      return { res: null, timedOut: false, abortedExternally: true };
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    // Deliberately omit custom headers so requests stay CORS-simple (no OPTIONS preflight)
    // and carry the browser's genuine Origin/Referer for Tianditu browser-key checks.
    const res = await fetch(url, { method, signal: controller.signal });
    return { res, timedOut: false, abortedExternally: false };
  } catch {
    return {
      res: null,
      timedOut,
      abortedExternally: Boolean(externalSignal?.aborted),
    };
  } finally {
    window.clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

function formatPoiSubtitle(poi: TiandituV2Poi): string {
  const region = [poi.province, poi.city, poi.county]
    .filter((v): v is string => Boolean(v && v.trim()))
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .join("");
  const addr = poi.address?.trim() || "";
  if (region && addr && !addr.startsWith(region)) {
    return `${region} ${addr}`;
  }
  return addr || region || poi.typeName?.trim() || "中国 · Tianditu";
}

function parseV2SearchResults(
  data: TiandituV2SearchResponse,
  query: string
): BrowserGeocodeResult[] {
  const results: BrowserGeocodeResult[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: BrowserGeocodeResult) => {
    const key = `${item.title}::${item.center[0].toFixed(4)},${item.center[1].toFixed(4)}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push(item);
  };

  // 1. Direct administrative region match (resultType === 3)
  if (data.area?.lonlat) {
    const center = parseLonLat(data.area.lonlat);
    if (center) {
      const title = data.area.name?.trim() || query;
      pushUnique({
        title,
        subtitle: `${title} · 行政区划 (Tianditu)`,
        center,
        zoom: inferZoomFromBound(data.area.bound, 11.2),
        source: "tianditu",
      });
    }
  }

  // 2. Real POI / place search results (resultType === 1) — accurate scenic spots,
  // landmarks, universities, addresses, etc., with full province/city/address labels.
  if (Array.isArray(data.pois)) {
    for (const poi of data.pois) {
      const center = parseLonLat(poi.lonlat);
      if (!center) continue;
      const title = poi.name?.trim() || query;
      pushUnique({
        title,
        subtitle: formatPoiSubtitle(poi),
        center,
        zoom: 13.6,
        source: "tianditu",
      });
      if (results.length >= 6) break;
    }
  }

  // 3. Multi-region statistics fallback (resultType === 2)
  if (results.length === 0 && data.statistics) {
    if (Array.isArray(data.statistics.priorityCitys)) {
      for (const city of data.statistics.priorityCitys) {
        if (
          typeof city.lon === "number" &&
          typeof city.lat === "number" &&
          Number.isFinite(city.lon) &&
          Number.isFinite(city.lat)
        ) {
          const title = city.name?.trim() || query;
          pushUnique({
            title,
            subtitle: `${title} · 相关城市 (Tianditu)`,
            center: [city.lon, city.lat],
            zoom: 10.8,
            source: "tianditu",
          });
        }
        if (results.length >= 5) break;
      }
    }
    if (results.length === 0 && Array.isArray(data.statistics.allAdmins)) {
      for (const adm of data.statistics.allAdmins) {
        const center = parseLonLat(adm.lonlat);
        if (!center) continue;
        const title = adm.adminName?.trim() || query;
        pushUnique({
          title,
          subtitle: `${title}${adm.count ? ` (${adm.count} 处匹配)` : ""} · Tianditu`,
          center,
          zoom: 10.5,
          source: "tianditu",
        });
        if (results.length >= 5) break;
      }
    }
  }

  return results;
}

async function queryTiandituV2Search(
  query: string,
  tiandituKey: string,
  externalSignal?: AbortSignal
): Promise<BrowserGeocodeResult[] | null> {
  if (Date.now() < tiandituV2DisabledUntil) return null;

  const postStr = JSON.stringify({
    keyWord: query,
    level: 12,
    mapBound: CHINA_MAP_BOUND,
    queryType: 7, // Pure place/POI search (excludes bus/transit routes)
    start: 0,
    count: 6,
  });
  const url = `https://api.tianditu.gov.cn/v2/search?postStr=${encodeURIComponent(
    postStr
  )}&type=query&tk=${encodeURIComponent(tiandituKey)}`;

  const { res, timedOut, abortedExternally } = await fetchWithMergedTimeout(
    url,
    "GET",
    externalSignal
  );
  if (abortedExternally) return null;
  if (!res) {
    if (timedOut) tiandituWafCooldownUntil = Date.now() + COOLDOWN_MS;
    return null;
  }

  if (res.status === 418) {
    tiandituWafCooldownUntil = Date.now() + COOLDOWN_MS;
    return null;
  }
  if (res.status === 403) {
    // Some Tianditu key types disallow /v2/search while allowing /geocoder
    tiandituV2DisabledUntil = Date.now() + COOLDOWN_MS;
    return null;
  }
  if (!res.ok) return null;

  const raw = await res.text();
  let data: TiandituV2SearchResponse;
  try {
    data = JSON.parse(raw) as TiandituV2SearchResponse;
  } catch {
    tiandituWafCooldownUntil = Date.now() + COOLDOWN_MS;
    return null;
  }

  const infoCode = String(data.status?.infocode ?? "");
  if (infoCode === "301018" || infoCode === "403") {
    tiandituV2DisabledUntil = Date.now() + COOLDOWN_MS;
    return null;
  }

  const parsed = parseV2SearchResults(data, query);
  return parsed.length > 0 ? parsed : null;
}

async function queryTiandituGeocoder(
  query: string,
  tiandituKey: string,
  externalSignal?: AbortSignal
): Promise<BrowserGeocodeResult[] | null> {
  const ds = encodeURIComponent(JSON.stringify({ keyWord: query }));
  const url = `https://api.tianditu.gov.cn/geocoder?ds=${ds}&tk=${encodeURIComponent(
    tiandituKey
  )}`;

  const { res, timedOut, abortedExternally } = await fetchWithMergedTimeout(
    url,
    "POST",
    externalSignal
  );
  if (abortedExternally) return null;
  if (!res) {
    if (timedOut) tiandituWafCooldownUntil = Date.now() + COOLDOWN_MS;
    return null;
  }

  if (res.status === 418 || res.status === 403) {
    tiandituWafCooldownUntil = Date.now() + COOLDOWN_MS;
    return null;
  }
  if (!res.ok) return null;

  const raw = await res.text();
  let data: TiandituGeocodeApiResponse;
  try {
    data = JSON.parse(raw) as TiandituGeocodeApiResponse;
  } catch {
    tiandituWafCooldownUntil = Date.now() + COOLDOWN_MS;
    return null;
  }

  if (data.msg === "权限类型错误") {
    tiandituWafCooldownUntil = Date.now() + COOLDOWN_MS;
    return null;
  }

  const statusStr = String(data.status ?? "");
  const ok = statusStr === "0" || statusStr === "200";
  const lon = parseFloat(String(data.location?.lon ?? ""));
  const lat = parseFloat(String(data.location?.lat ?? ""));

  if (
    !ok ||
    !Number.isFinite(lon) ||
    !Number.isFinite(lat) ||
    lon < -180 ||
    lon > 180 ||
    lat < -90 ||
    lat > 90
  ) {
    return null;
  }

  const title = data.location?.keyWord?.trim() || query;
  const coordsLabel = `${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E`;
  const subtitle =
    data.location?.address?.trim() ||
    (data.location?.level
      ? `${data.location.level} · ${coordsLabel} (Tianditu)`
      : `${coordsLabel} (Tianditu)`);

  return [
    {
      title,
      subtitle,
      center: [lon, lat],
      zoom: inferZoomFromLevel(data.location?.level),
      source: "tianditu",
    },
  ];
}

/**
 * Calls Tianditu directly from the user's browser for CJK place searches when
 * `NEXT_PUBLIC_TIANDITU_KEY` is configured:
 * 1. Primary: `/v2/search` (Place & POI Search V2) — returns accurate multi-POI
 *    and administrative region candidates with full province/city/address labels.
 * 2. Secondary: `/geocoder` — structured postal address parser fallback when
 *    `/v2/search` returns no hits or is unavailable for the key.
 * 3. Returns `null` if blocked/timed-out/empty so the caller falls back to
 *    `/api/services/google-maps/geocode` seamlessly.
 */
export async function geocodeWithBrowserTianditu(
  query: string,
  externalSignal?: AbortSignal
): Promise<BrowserGeocodeResult[] | null> {
  const tiandituKey = process.env.NEXT_PUBLIC_TIANDITU_KEY?.trim();
  if (!tiandituKey) return null;

  const trimmed = query.trim();
  if (trimmed.length < 2 || !CJK_PATTERN.test(trimmed)) {
    return null;
  }

  if (Date.now() < tiandituWafCooldownUntil) {
    return null;
  }

  const cacheKey = trimmed.toLowerCase();
  const cached = browserGeocodeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.results;
  }

  // 1. Place/POI Search V2 first (far more accurate than /geocoder for landmarks & scenic spots)
  const v2Results = await queryTiandituV2Search(trimmed, tiandituKey, externalSignal);
  if (externalSignal?.aborted) return null;
  if (v2Results && v2Results.length > 0) {
    setCachedResults(cacheKey, v2Results);
    return v2Results;
  }

  // Abort fallback if WAF already tripped
  if (Date.now() < tiandituWafCooldownUntil) {
    return null;
  }

  // 2. Structured address /geocoder fallback
  const geocoderResults = await queryTiandituGeocoder(
    trimmed,
    tiandituKey,
    externalSignal
  );
  if (externalSignal?.aborted) return null;
  if (geocoderResults && geocoderResults.length > 0) {
    setCachedResults(cacheKey, geocoderResults);
    return geocoderResults;
  }

  return null;
}
