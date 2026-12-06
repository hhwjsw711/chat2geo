export type GoogleBasemapType = "satellite" | "roadmap" | "hybrid";

interface CachedSession {
  session: string;
  expiryMs: number;
  tileWidth: number;
  tileHeight: number;
  imageFormat: string;
}

export interface ViewportMaxZoomRect {
  maxZoom: number;
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface BasemapViewportResult {
  copyright: string;
  maxZoomRects: ViewportMaxZoomRect[];
  provider: "google" | "fallback";
  googleEnabled: boolean;
  photorealistic3dEnabled: boolean;
}

export interface BasemapTileResult {
  body: ArrayBuffer;
  contentType: string;
  provider: "google" | "fallback";
  status: number;
}

export type BasemapLocale = "zh-CN" | "en-US";
export const DEFAULT_BASEMAP_LOCALE: BasemapLocale = "zh-CN";

const SESSION_REFRESH_BUFFER_MS = 5 * 60 * 1000;
const FALLBACK_COOLDOWN_MS = 60 * 1000;

const sessionCache = new Map<string, CachedSession>();
const inflightSessions = new Map<string, Promise<CachedSession | null>>();
let googleTemporarilyDisabledUntil = 0;

export function isValidBasemapType(value: string): value is GoogleBasemapType {
  return value === "satellite" || value === "roadmap" || value === "hybrid";
}

export function resolveBasemapLocale(value?: string | null): BasemapLocale {
  const normalized = value?.trim().toLowerCase();
  if (normalized && normalized.startsWith("en")) {
    return "en-US";
  }
  return DEFAULT_BASEMAP_LOCALE;
}

export function getGoogleMapsServerKey(): string | null {
  const key = (
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    ""
  ).trim();
  return key.length > 0 ? key : null;
}

export function isPhotorealistic3dEnabled(): boolean {
  return (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "").trim().length > 0;
}

export function buildBasemapSessionPayload(
  type: GoogleBasemapType,
  locale: BasemapLocale = DEFAULT_BASEMAP_LOCALE
): Record<string, unknown> {
  const region = locale === "en-US" ? "US" : "CN";
  if (type === "roadmap") {
    return {
      mapType: "roadmap",
      language: locale,
      region,
      scale: "scaleFactor1x",
    };
  }
  if (type === "hybrid") {
    return {
      mapType: "satellite",
      language: locale,
      region,
      layerTypes: ["layerRoadmap"],
      overlay: false,
      scale: "scaleFactor1x",
    };
  }
  return {
    mapType: "satellite",
    language: locale,
    region,
    scale: "scaleFactor1x",
  };
}

async function getOrCreateGoogleSession(
  type: GoogleBasemapType,
  apiKey: string,
  locale: BasemapLocale = DEFAULT_BASEMAP_LOCALE,
  forceRefresh = false
): Promise<CachedSession | null> {
  if (Date.now() < googleTemporarilyDisabledUntil) {
    return null;
  }

  const cacheKey = `${type}:${locale}`;
  const now = Date.now();
  if (!forceRefresh) {
    const cached = sessionCache.get(cacheKey);
    if (cached && cached.expiryMs - SESSION_REFRESH_BUFFER_MS > now) {
      return cached;
    }
  } else {
    sessionCache.delete(cacheKey);
  }

  const existing = inflightSessions.get(cacheKey);
  if (existing) {
    return existing;
  }

  const task = (async (): Promise<CachedSession | null> => {
    try {
      const res = await fetch(
        `https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildBasemapSessionPayload(type, locale)),
          cache: "no-store",
        }
      );

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          // Key missing Map Tiles API permission or billing; cool down briefly before retry
          googleTemporarilyDisabledUntil = Date.now() + FALLBACK_COOLDOWN_MS;
        }
        return null;
      }

      const data = (await res.json()) as {
        session?: string;
        expiry?: string | number;
        tileWidth?: number;
        tileHeight?: number;
        imageFormat?: string;
      };

      if (!data.session) return null;

      const expirySec = Number(data.expiry);
      const expiryMs =
        Number.isFinite(expirySec) && expirySec > 0
          ? expirySec * 1000
          : Date.now() + 12 * 60 * 60 * 1000;

      const created: CachedSession = {
        session: data.session,
        expiryMs,
        tileWidth: data.tileWidth ?? 256,
        tileHeight: data.tileHeight ?? 256,
        imageFormat: data.imageFormat ?? "jpeg",
      };
      sessionCache.set(cacheKey, created);
      return created;
    } catch {
      return null;
    } finally {
      inflightSessions.delete(cacheKey);
    }
  })();

  inflightSessions.set(cacheKey, task);
  return task;
}

async function fetchFallbackTile(
  type: GoogleBasemapType,
  z: number,
  x: number,
  y: number
): Promise<BasemapTileResult> {
  // Clamp fallback satellite zoom at z=17 so Esri never returns grey "Map data not yet available" tiles
  if (type === "roadmap") {
    const res = await fetch(`https://tile.openstreetmap.org/${z}/${x}/${y}.png`, {
      headers: { "User-Agent": "chat2geo/1.0 (+https://app.chat2geo.com)" },
      next: { revalidate: 86400 },
    });
    if (!res.ok) {
      return {
        body: new ArrayBuffer(0),
        contentType: "image/png",
        provider: "fallback",
        status: res.status,
      };
    }
    return {
      body: await res.arrayBuffer(),
      contentType: res.headers.get("content-type") || "image/png",
      provider: "fallback",
      status: 200,
    };
  }

  // Esri World Imagery for satellite & hybrid fallback.
  // Coverage in many regions (including China) stops at z=17; above z=17 Esri returns
  // grey "Map data not yet available" watermark PNGs. Returning 404 lets MapLibre overzoom z=17 cleanly.
  if (z > 17) {
    return {
      body: new ArrayBuffer(0),
      contentType: "image/jpeg",
      provider: "fallback",
      status: 404,
    };
  }
  const esriUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
  const res = await fetch(esriUrl, {
    headers: { "User-Agent": "chat2geo/1.0 (+https://app.chat2geo.com)" },
    next: { revalidate: 86400 },
  });
  if (!res.ok) {
    return {
      body: new ArrayBuffer(0),
      contentType: "image/jpeg",
      provider: "fallback",
      status: res.status,
    };
  }
  return {
    body: await res.arrayBuffer(),
    contentType: res.headers.get("content-type") || "image/jpeg",
    provider: "fallback",
    status: 200,
  };
}

export async function fetchBasemapTile(
  type: GoogleBasemapType,
  z: number,
  x: number,
  y: number,
  options?: { language?: string | null }
): Promise<BasemapTileResult> {
  const locale = resolveBasemapLocale(options?.language);
  const apiKey = getGoogleMapsServerKey();
  if (apiKey) {
    let sess = await getOrCreateGoogleSession(type, apiKey, locale);
    if (sess) {
      const fetchWithSession = async (s: CachedSession) =>
        fetch(
          `https://tile.googleapis.com/v1/2dtiles/${z}/${x}/${y}?session=${encodeURIComponent(
            s.session
          )}&key=${encodeURIComponent(apiKey)}`,
          { cache: "no-store" }
        );

      try {
        let res = await fetchWithSession(sess);
        // If session expired early on Google's side, refresh once
        if (res.status === 400 || res.status === 403) {
          sess = await getOrCreateGoogleSession(type, apiKey, locale, true);
          if (sess) {
            res = await fetchWithSession(sess);
          }
        }

        if (res.ok) {
          return {
            body: await res.arrayBuffer(),
            contentType:
              res.headers.get("content-type") ||
              (sess?.imageFormat === "png" ? "image/png" : "image/jpeg"),
            provider: "google",
            status: 200,
          };
        }

        if (res.status === 404) {
          // Tile does not exist at this zoom level; let MapLibre overzoom the parent tile cleanly
          return {
            body: new ArrayBuffer(0),
            contentType: "image/png",
            provider: "google",
            status: 404,
          };
        }
      } catch {
        // Fall through to fallback tile provider
      }
    }
  }

  return fetchFallbackTile(type, z, x, y);
}

export async function fetchBasemapViewport(
  type: GoogleBasemapType,
  params: {
    zoom: number;
    north: number;
    south: number;
    east: number;
    west: number;
    language?: string | null;
  }
): Promise<BasemapViewportResult> {
  const locale = resolveBasemapLocale(params.language);
  const apiKey = getGoogleMapsServerKey();
  const photorealistic3dEnabled = isPhotorealistic3dEnabled();

  if (apiKey) {
    let sess = await getOrCreateGoogleSession(type, apiKey, locale);
    if (sess) {
      const clampedZoom = Math.max(0, Math.min(22, Math.round(params.zoom)));
      const north = Math.max(-85, Math.min(85, params.north));
      const south = Math.max(-85, Math.min(85, params.south));
      const east = Math.max(-180, Math.min(180, params.east));
      const west = Math.max(-180, Math.min(180, params.west));

      const buildUrl = (s: CachedSession) =>
        `https://tile.googleapis.com/tile/v1/viewport?session=${encodeURIComponent(
          s.session
        )}&key=${encodeURIComponent(apiKey)}&zoom=${clampedZoom}&north=${north.toFixed(
          3
        )}&south=${south.toFixed(3)}&east=${east.toFixed(3)}&west=${west.toFixed(3)}`;

      try {
        let res = await fetch(buildUrl(sess), { cache: "no-store" });
        if (res.status === 400 || res.status === 403) {
          sess = await getOrCreateGoogleSession(type, apiKey, locale, true);
          if (sess) {
            res = await fetch(buildUrl(sess), { cache: "no-store" });
          }
        }
        if (res.ok) {
          const data = (await res.json()) as {
            copyright?: string;
            maxZoomRects?: ViewportMaxZoomRect[];
          };
          return {
            copyright:
              data.copyright ||
              (locale === "en-US" ? "Map data ©2026 Google" : "地图数据 ©2026 Google"),
            maxZoomRects: Array.isArray(data.maxZoomRects) ? data.maxZoomRects : [],
            provider: "google",
            googleEnabled: true,
            photorealistic3dEnabled,
          };
        }
      } catch {
        // Fall through to fallback metadata
      }
    }
  }

  return {
    copyright:
      type === "roadmap"
        ? "OpenStreetMap contributors"
        : "Esri World Imagery / OpenStreetMap",
    maxZoomRects: [
      {
        maxZoom: type === "roadmap" ? 19 : 17,
        north: 85,
        south: -85,
        east: 180,
        west: -180,
      },
    ],
    provider: "fallback",
    googleEnabled: false,
    photorealistic3dEnabled,
  };
}
