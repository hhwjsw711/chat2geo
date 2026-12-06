import type * as maplibregl from "maplibre-gl";

export type BasemapType = "satellite" | "roadmap" | "hybrid";

export interface ViewportAttributionResponse {
  copyright: string;
  maxZoomRects?: Array<{
    maxZoom: number;
    north: number;
    south: number;
    east: number;
    west: number;
  }>;
  provider: "google" | "fallback";
  googleEnabled: boolean;
  photorealistic3dEnabled: boolean;
}

export function getBasemapTileUrlTemplate(type: BasemapType): string {
  return `/api/services/google-maps/basemaps/${type}?z={z}&x={x}&y={y}&lang=zh-CN`;
}

export function getBasemapPreviewUrl(type: BasemapType): string {
  return `/api/services/google-maps/basemaps/${type}?z=6&x=18&y=24&lang=zh-CN`;
}

export async function fetchViewportAttribution(
  map: maplibregl.Map,
  type: BasemapType,
  signal?: AbortSignal
): Promise<ViewportAttributionResponse | null> {
  try {
    const bounds = map.getBounds();
    const zoom = Math.max(0, Math.min(22, Math.round(map.getZoom())));
    const qs = new URLSearchParams({
      zoom: String(zoom),
      north: bounds.getNorth().toFixed(3),
      south: bounds.getSouth().toFixed(3),
      east: bounds.getEast().toFixed(3),
      west: bounds.getWest().toFixed(3),
      lang: "zh-CN",
    });
    const res = await fetch(
      `/api/services/google-maps/basemaps/${type}/viewport?${qs.toString()}`,
      { signal }
    );
    if (!res.ok) return null;
    return (await res.json()) as ViewportAttributionResponse;
  } catch {
    return null;
  }
}

export function formatAttributionHtml(
  resp: ViewportAttributionResponse | null
): string {
  if (resp?.provider === "google") {
    const safeCopy = (resp.copyright || "地图数据 ©2026 Google")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    return `<span style="font-weight: 600;">Google Maps</span><span style="opacity: 0.45; margin: 0 5px;">|</span><span>${safeCopy}</span>`;
  }
  return '<span style="font-weight: 500;">Esri World Imagery / OpenStreetMap</span>';
}

export function updateMapAttributionElement(
  container: HTMLElement | null,
  html: string
): void {
  if (!container) return;
  const inner = container.querySelector<HTMLElement>(".maplibregl-ctrl-attrib-inner");
  if (inner) {
    inner.innerHTML = html;
  }
}
