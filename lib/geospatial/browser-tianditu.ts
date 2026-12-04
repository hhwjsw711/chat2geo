"use client";

export interface BrowserGeocodeResult {
  title: string;
  subtitle: string;
  center: [number, number]; // [lng, lat]
  zoom: number;
  source: "tianditu";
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
  };
}

const CJK_PATTERN = /[\u4e00-\u9fff]/;
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX_ENTRIES = 80;
const COOLDOWN_MS = 3 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 2500;

const browserGeocodeCache = new Map<
  string,
  { expiresAt: number; results: BrowserGeocodeResult[] }
>();

let tiandituCooldownUntil = 0;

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

/**
 * Calls Tianditu's geocoder directly from the user's browser for CJK queries
 * when `NEXT_PUBLIC_TIANDITU_KEY` is configured.
 *
 * Why browser-direct: Tianditu's CloudWAF blocks datacenter IPs (such as
 * Vercel's overseas serverless nodes) with HTTP 418, whereas mainland user
 * browsers pass both the WAF and browser-type key Referer validation.
 *
 * Returns `null` whenever browser-direct lookup is unavailable, skipped,
 * blocked, timed out, or yields no coordinates — allowing the caller to
 * seamlessly fall back to `/api/services/google-maps/geocode`.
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

  if (Date.now() < tiandituCooldownUntil) {
    return null;
  }

  const cacheKey = trimmed.toLowerCase();
  const cached = browserGeocodeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.results;
  }

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) return null;
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const ds = encodeURIComponent(JSON.stringify({ keyWord: trimmed }));
    const url = `https://api.tianditu.gov.cn/geocoder?ds=${ds}&tk=${encodeURIComponent(
      tiandituKey
    )}`;

    // Deliberately omit custom headers so this stays a CORS simple POST request
    // (no OPTIONS preflight) and uses the browser's genuine Origin/Referer.
    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
    });

    if (res.status === 418 || res.status === 403) {
      tiandituCooldownUntil = Date.now() + COOLDOWN_MS;
      return null;
    }
    if (!res.ok) {
      return null;
    }

    const raw = await res.text();
    let data: TiandituGeocodeApiResponse;
    try {
      data = JSON.parse(raw) as TiandituGeocodeApiResponse;
    } catch {
      // CloudWAF or gateway HTML block page
      tiandituCooldownUntil = Date.now() + COOLDOWN_MS;
      return null;
    }

    if (data.msg === "权限类型错误") {
      tiandituCooldownUntil = Date.now() + COOLDOWN_MS;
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

    const title = data.location?.keyWord?.trim() || trimmed;
    const subtitle =
      data.location?.address?.trim() ||
      (data.location?.level
        ? `${title} (${data.location.level}) · Tianditu`
        : `${title} · Tianditu`);

    const results: BrowserGeocodeResult[] = [
      {
        title,
        subtitle,
        center: [lon, lat],
        zoom: inferZoomFromLevel(data.location?.level),
        source: "tianditu",
      },
    ];
    setCachedResults(cacheKey, results);
    return results;
  } catch {
    if (externalSignal?.aborted) {
      return null;
    }
    if (timedOut) {
      tiandituCooldownUntil = Date.now() + COOLDOWN_MS;
    }
    return null;
  } finally {
    window.clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}
