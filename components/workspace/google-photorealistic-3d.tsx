"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

export interface Overlay3DLayer {
  id: string;
  name: string;
  color: string;
  opacity: number;
  visible: boolean;
  geojson?: GeoJSON.FeatureCollection;
  bounds?: [[number, number], [number, number]];
  center?: [number, number];
  isRaster?: boolean;
}

interface GooglePhotorealistic3DProps {
  center: { lat: number; lng: number };
  zoom: number;
  tilt?: number;
  heading?: number;
  cameraRevision?: number;
  mode?: "hybrid" | "satellite";
  layers?: Overlay3DLayer[];
  onCameraChange?: (camera: {
    lat: number;
    lng: number;
    zoom: number;
    tilt: number;
    heading: number;
  }) => void;
}

interface Maps3DLibrary {
  Map3DElement?: new (opts: Record<string, unknown>) => HTMLElement;
  Polygon3DElement?: new (opts?: Record<string, unknown>) => HTMLElement & {
    outerCoordinates?: Array<{ lat: number; lng: number; altitude?: number }>;
    innerCoordinates?: Array<Array<{ lat: number; lng: number; altitude?: number }>>;
    fillColor?: string;
    strokeColor?: string;
    strokeWidth?: number;
    altitudeMode?: string;
    extruded?: boolean;
    drawsOccludedSegments?: boolean;
  };
  Polyline3DElement?: new (opts?: Record<string, unknown>) => HTMLElement & {
    coordinates?: Array<{ lat: number; lng: number; altitude?: number }>;
    strokeColor?: string;
    strokeWidth?: number;
    altitudeMode?: string;
    drawsOccludedSegments?: boolean;
  };
  Marker3DElement?: new (opts?: Record<string, unknown>) => HTMLElement & {
    position?: { lat: number; lng: number; altitude?: number };
    label?: string;
    altitudeMode?: string;
  };
  AltitudeMode?: {
    CLAMP_TO_GROUND?: string;
    RELATIVE_TO_GROUND?: string;
    RELATIVE_TO_MESH?: string;
    ABSOLUTE?: string;
  };
  MapMode?: {
    HYBRID?: string;
    SATELLITE?: string;
  };
}

declare global {
  interface Window {
    __chat2geoGmaps3dInit?: () => void;
    google?: {
      maps?: {
        importLibrary?: (lib: string) => Promise<Record<string, unknown>>;
      };
    };
  }
}

const LOADING_STEPS: Array<{ step: number; label: string; pct: number }> = [
  { step: 1, label: "Loading 3D map library", pct: 25 },
  { step: 2, label: "Starting the 3D engine", pct: 50 },
  { step: 3, label: "Syncing camera & terrain", pct: 75 },
  { step: 4, label: "Applying analysis layers", pct: 100 },
];

let mapsJsPromise: Promise<void> | null = null;

function loadGoogleMapsJs(apiKey: string): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("SSR"));
  if (typeof window.google?.maps?.importLibrary === "function") {
    return Promise.resolve();
  }
  if (mapsJsPromise) return mapsJsPromise;

  mapsJsPromise = new Promise<void>((resolve, reject) => {
    let settled = false;
    let pollTimer: number | null = null;
    let timeoutTimer: number | null = null;

    const cleanup = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      if (timeoutTimer !== null) {
        window.clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
      if (window.__chat2geoGmaps3dInit) {
        window.__chat2geoGmaps3dInit = () => {};
      }
    };

    const finishOk = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const finishErr = (msg: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      mapsJsPromise = null;
      reject(new Error(msg));
    };

    // Wait until Google Maps' async loader finishes attaching google.maps.importLibrary
    const waitForImportLibrary = () => {
      if (typeof window.google?.maps?.importLibrary === "function") {
        finishOk();
        return;
      }
      if (pollTimer === null) {
        pollTimer = window.setInterval(() => {
          if (typeof window.google?.maps?.importLibrary === "function") {
            finishOk();
          }
        }, 25);
      }
    };

    timeoutTimer = window.setTimeout(() => {
      finishErr("Timed out loading Google Maps 3D library.");
    }, 15000);

    window.__chat2geoGmaps3dInit = () => {
      waitForImportLibrary();
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-chat2geo-gmaps-3d="1"]'
    );
    if (existing) {
      waitForImportLibrary();
      existing.addEventListener("load", () => waitForImportLibrary(), {
        once: true,
      });
      existing.addEventListener(
        "error",
        () => finishErr("Failed to load Google Maps JS API"),
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.setAttribute("data-chat2geo-gmaps-3d", "1");
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&v=beta&libraries=maps3d&loading=async&callback=__chat2geoGmaps3dInit`;
    script.onload = () => waitForImportLibrary();
    script.onerror = () => finishErr("Failed to load Google Maps 3D script");
    document.head.appendChild(script);
  });

  return mapsJsPromise;
}

function zoomToRangeMeters(zoom: number, lat: number): number {
  const safeZoom = Math.max(2, Math.min(20, zoom));
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  return Math.max(
    250,
    Math.min(20_000_000, (156543.03392 * cosLat * 650) / Math.pow(2, safeZoom))
  );
}

function rangeMetersToZoom(range: number, lat: number): number {
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const z = Math.log2((156543.03392 * cosLat * 650) / Math.max(250, range));
  return Math.max(2, Math.min(20, z));
}

function hexToRgba(hex: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  const clean = hex.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${clamped.toFixed(3)})`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${clamped.toFixed(3)})`;
  }
  return `rgba(34, 197, 94, ${clamped.toFixed(3)})`;
}

function ringToLatLng(
  ring: GeoJSON.Position[]
): Array<{ lat: number; lng: number; altitude: number }> {
  return ring
    .filter(
      (pt) =>
        Array.isArray(pt) &&
        pt.length >= 2 &&
        Number.isFinite(pt[0]) &&
        Number.isFinite(pt[1])
    )
    .map((pt) => ({ lng: pt[0], lat: pt[1], altitude: 0 }));
}

function buildOverlayElements(
  maps3d: Maps3DLibrary,
  layers: Overlay3DLayer[]
): HTMLElement[] {
  const nodes: HTMLElement[] = [];
  const Polygon3D = maps3d.Polygon3DElement;
  const Polyline3D = maps3d.Polyline3DElement;
  const Marker3D = maps3d.Marker3DElement;
  const clampMode = maps3d.AltitudeMode?.CLAMP_TO_GROUND ?? "CLAMP_TO_GROUND";

  const appendPolygon = (
    rings: GeoJSON.Position[][],
    color: string,
    opacity: number,
    isRaster: boolean
  ) => {
    if (!Polygon3D || rings.length === 0) return;
    const outer = ringToLatLng(rings[0]);
    if (outer.length < 3) return;
    try {
      const poly = new Polygon3D({
        altitudeMode: clampMode,
        fillColor: hexToRgba(color, isRaster ? Math.min(0.28, opacity * 0.35) : Math.min(0.55, opacity * 0.45)),
        strokeColor: hexToRgba(color, Math.min(1, Math.max(0.65, opacity))),
        strokeWidth: isRaster ? 3 : 2.5,
        drawsOccludedSegments: true,
      });
      poly.outerCoordinates = outer;
      if (rings.length > 1) {
        const holes = rings
          .slice(1)
          .map(ringToLatLng)
          .filter((r) => r.length >= 3);
        if (holes.length > 0) {
          poly.innerCoordinates = holes;
        }
      }
      nodes.push(poly);
    } catch {
      // Ignore unsupported geometry in 3D beta SDK
    }
  };

  const appendPolyline = (
    coords: GeoJSON.Position[],
    color: string,
    opacity: number
  ) => {
    if (!Polyline3D) return;
    const line = ringToLatLng(coords);
    if (line.length < 2) return;
    try {
      const pl = new Polyline3D({
        altitudeMode: clampMode,
        strokeColor: hexToRgba(color, Math.min(1, Math.max(0.7, opacity))),
        strokeWidth: 3,
        drawsOccludedSegments: true,
      });
      pl.coordinates = line;
      nodes.push(pl);
    } catch {
      // Ignore
    }
  };

  for (const layer of layers) {
    if (!layer.visible || layer.opacity <= 0) continue;
    const color = layer.color || "#22c55e";
    const opacity = Math.max(0.05, Math.min(1, layer.opacity));
    let renderedAnyGeometry = false;

    if (layer.geojson?.features?.length) {
      for (const feat of layer.geojson.features) {
        const geom = feat?.geometry;
        if (!geom) continue;
        const featColor =
          typeof feat.properties?.color === "string" && feat.properties.color
            ? feat.properties.color
            : color;

        if (geom.type === "Polygon") {
          appendPolygon(geom.coordinates, featColor, opacity, Boolean(layer.isRaster));
          renderedAnyGeometry = true;
        } else if (geom.type === "MultiPolygon") {
          for (const polyCoords of geom.coordinates) {
            appendPolygon(polyCoords, featColor, opacity, Boolean(layer.isRaster));
            renderedAnyGeometry = true;
          }
        } else if (geom.type === "LineString") {
          appendPolyline(geom.coordinates, featColor, opacity);
          renderedAnyGeometry = true;
        } else if (geom.type === "MultiLineString") {
          for (const lineCoords of geom.coordinates) {
            appendPolyline(lineCoords, featColor, opacity);
            renderedAnyGeometry = true;
          }
        } else if (geom.type === "Point" && Marker3D) {
          const [lng, lat] = geom.coordinates;
          if (Number.isFinite(lng) && Number.isFinite(lat)) {
            try {
              const marker = new Marker3D({
                position: { lat, lng, altitude: 0 },
                label:
                  typeof feat.properties?.name === "string"
                    ? feat.properties.name
                    : layer.name,
                altitudeMode: clampMode,
              });
              nodes.push(marker);
              renderedAnyGeometry = true;
            } catch {
              // Ignore
            }
          }
        }
      }
    }

    // If a raster analysis layer has bounds without vector features, render its footprint in 3D
    if (!renderedAnyGeometry && layer.bounds) {
      const [[west, south], [east, north]] = layer.bounds;
      if (
        Number.isFinite(west) &&
        Number.isFinite(south) &&
        Number.isFinite(east) &&
        Number.isFinite(north)
      ) {
        appendPolygon(
          [
            [
              [west, south],
              [east, south],
              [east, north],
              [west, north],
              [west, south],
            ],
          ],
          color,
          opacity,
          true
        );
      }
    }
  }

  return nodes;
}

export default function GooglePhotorealistic3D({
  center,
  zoom,
  tilt = 60,
  heading = -17.6,
  cameraRevision = 0,
  mode = "hybrid",
  layers = [],
  onCameraChange,
}: GooglePhotorealistic3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapElRef = useRef<HTMLElement | null>(null);
  const maps3dLibRef = useRef<Maps3DLibrary | null>(null);
  const overlayNodesRef = useRef<HTMLElement[]>([]);
  const engineSteadyRef = useRef<boolean>(false);
  const pendingFlyCameraRef = useRef<{
    center: { lat: number; lng: number; altitude: number };
    range: number;
    tilt: number;
    heading: number;
  } | null>(null);
  const lastCameraRevisionRef = useRef<number>(cameraRevision);
  const cameraRevisionRef = useRef<number>(cameraRevision);
  cameraRevisionRef.current = cameraRevision;
  const latestCameraRef = useRef({
    lat: center.lat,
    lng: center.lng,
    zoom,
    tilt,
    heading,
  });
  latestCameraRef.current = {
    lat: center.lat,
    lng: center.lng,
    zoom,
    tilt,
    heading,
  };
  const latestModeRef = useRef(mode);
  latestModeRef.current = mode;

  const [loadingStep, setLoadingStep] = useState<number>(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const onCameraChangeRef = useRef(onCameraChange);
  onCameraChangeRef.current = onCameraChange;
  const layersRef = useRef<Overlay3DLayer[]>(layers);
  layersRef.current = layers;

  const apiKey = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "").trim();

  const syncOverlays = (el: HTMLElement | null, lib: Maps3DLibrary | null, nextLayers: Overlay3DLayer[]) => {
    if (!el || !lib) return;
    for (const prev of overlayNodesRef.current) {
      try {
        prev.remove();
      } catch {
        // ignore
      }
    }
    const created = buildOverlayElements(lib, nextLayers);
    for (const node of created) {
      try {
        el.appendChild(node);
      } catch {
        // ignore
      }
    }
    overlayNodesRef.current = created;
  };

  useEffect(() => {
    if (!apiKey) {
      setError("NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is not configured.");
      setLoading(false);
      return;
    }

    const hostEl = hostRef.current;
    let cancelled = false;
    let cleanupListener: (() => void) | null = null;
    let finishTimer: number | null = null;
    engineSteadyRef.current = false;
    pendingFlyCameraRef.current = null;
    setLoading(true);
    setLoadingStep(1);
    setError(null);

    (async () => {
      try {
        setLoadingStep(1);
        await loadGoogleMapsJs(apiKey);
        if (cancelled || !hostEl) return;

        setLoadingStep(2);
        const maps3d = (await window.google?.maps?.importLibrary?.("maps3d")) as
          | Maps3DLibrary
          | undefined;

        if (cancelled || !hostEl) return;

        const Map3DElementCtor = maps3d?.Map3DElement;
        if (!Map3DElementCtor) {
          throw new Error("Google Maps 3D library unavailable on this API key.");
        }

        maps3dLibRef.current = maps3d;
        setLoadingStep(3);

        // Read the latest camera & mode refs (handles any flyTo/mode updates that arrived while loading)
        const cam = latestCameraRef.current;
        const activeMode = latestModeRef.current;
        const normalizedHeading = ((cam.heading % 360) + 360) % 360;
        const el = new Map3DElementCtor({
          center: { lat: cam.lat, lng: cam.lng, altitude: 0 },
          range: zoomToRangeMeters(cam.zoom, cam.lat),
          tilt: Math.max(0, Math.min(67.5, cam.tilt)),
          heading: normalizedHeading,
          mode:
            activeMode === "satellite"
              ? (maps3d.MapMode?.SATELLITE ?? "SATELLITE")
              : (maps3d.MapMode?.HYBRID ?? "HYBRID"),
        });

        el.style.width = "100%";
        el.style.height = "100%";
        el.style.display = "block";

        const handleSteady = () => {
          const anyEl = el as unknown as {
            flyCameraTo?: (opts: Record<string, unknown>) => void;
            center?: { lat: number; lng: number };
            range?: number;
            tilt?: number;
            heading?: number;
          };
          if (!engineSteadyRef.current) {
            engineSteadyRef.current = true;
            const pending = pendingFlyCameraRef.current;
            pendingFlyCameraRef.current = null;
            if (pending) {
              const distLat = anyEl.center
                ? Math.abs(anyEl.center.lat - pending.center.lat)
                : Infinity;
              const distLng = anyEl.center
                ? Math.abs(anyEl.center.lng - pending.center.lng)
                : Infinity;
              if (
                (distLat > 0.01 || distLng > 0.01) &&
                typeof anyEl.flyCameraTo === "function"
              ) {
                try {
                  anyEl.flyCameraTo({
                    endCamera: pending,
                    durationMillis: 900,
                  });
                } catch {
                  // ignore
                }
                return;
              }
            }
          }
          if (anyEl.center && typeof anyEl.range === "number") {
            onCameraChangeRef.current?.({
              lat: anyEl.center.lat,
              lng: anyEl.center.lng,
              zoom: rangeMetersToZoom(anyEl.range, anyEl.center.lat),
              tilt: anyEl.tilt ?? 60,
              heading: anyEl.heading ?? 0,
            });
          }
        };

        el.addEventListener("gmp-steadychange", handleSteady);
        cleanupListener = () => el.removeEventListener("gmp-steadychange", handleSteady);

        hostEl.innerHTML = "";
        hostEl.appendChild(el);
        mapElRef.current = el;
        lastCameraRevisionRef.current = cameraRevisionRef.current;

        setLoadingStep(4);
        syncOverlays(el, maps3d, layersRef.current);

        finishTimer = window.setTimeout(() => {
          if (!cancelled) {
            setLoading(false);
          }
        }, 260);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to initialize Google Photorealistic 3D view."
          );
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      engineSteadyRef.current = false;
      pendingFlyCameraRef.current = null;
      if (finishTimer) window.clearTimeout(finishTimer);
      cleanupListener?.();
      for (const prev of overlayNodesRef.current) {
        try {
          prev.remove();
        } catch {
          // ignore
        }
      }
      overlayNodesRef.current = [];
      if (hostEl) {
        hostEl.innerHTML = "";
      }
      mapElRef.current = null;
    };
    // Mount once with initial camera; external flyTo updates via cameraRevision effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey]);

  // Sync mode changes (hybrid vs satellite)
  useEffect(() => {
    const el = mapElRef.current as unknown as { mode?: string } | null;
    if (!el) return;
    const lib = maps3dLibRef.current;
    try {
      el.mode =
        mode === "satellite"
          ? (lib?.MapMode?.SATELLITE ?? "SATELLITE")
          : (lib?.MapMode?.HYBRID ?? "HYBRID");
    } catch {
      // ignore
    }
  }, [mode]);

  // Sync external camera updates (e.g., address search flyTo, zoom-to-layer, zoom-to-ROI)
  useEffect(() => {
    if (cameraRevision === lastCameraRevisionRef.current) return;
    const el = mapElRef.current as unknown as {
      flyCameraTo?: (opts: Record<string, unknown>) => void;
      center?: { lat: number; lng: number; altitude: number };
      range?: number;
      tilt?: number;
      heading?: number;
    } | null;
    // If Map3DElement is still initializing, leave lastCameraRevisionRef untouched;
    // mount will read latestCameraRef directly once importLibrary("maps3d") resolves.
    if (!el) return;
    lastCameraRevisionRef.current = cameraRevision;

    const endCamera = {
      center: { lat: center.lat, lng: center.lng, altitude: 0 },
      range: zoomToRangeMeters(zoom, center.lat),
      tilt: Math.max(0, Math.min(67.5, tilt)),
      heading: ((heading % 360) + 360) % 360,
    };
    if (!engineSteadyRef.current) {
      pendingFlyCameraRef.current = endCamera;
    }
    try {
      if (typeof el.flyCameraTo === "function") {
        el.flyCameraTo({ endCamera, durationMillis: 900 });
      } else {
        el.center = endCamera.center;
        el.range = endCamera.range;
        el.tilt = endCamera.tilt;
        el.heading = endCamera.heading;
      }
    } catch {
      try {
        el.center = endCamera.center;
        el.range = endCamera.range;
        el.tilt = endCamera.tilt;
        el.heading = endCamera.heading;
      } catch {
        // ignore
      }
    }
  }, [cameraRevision, center.lat, center.lng, zoom, tilt, heading]);

  // Sync 3D analysis layers & ROIs whenever visibility, color, opacity, or features change
  useEffect(() => {
    syncOverlays(mapElRef.current, maps3dLibRef.current, layers);
  }, [layers]);

  const activeStepMeta =
    LOADING_STEPS.find((s) => s.step === loadingStep) ?? LOADING_STEPS[0];

  return (
    <div
      className="relative h-full w-full bg-background"
      data-testid="google-photorealistic-3d"
    >
      <div ref={hostRef} className="h-full w-full" />
      {loading && !error && (
        <div
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-background/95 transition-opacity duration-200"
          data-testid="3d-loading-progress-card"
        >
          <div className="w-[296px] rounded-xl border border-border/80 bg-background px-5 py-4 shadow-[0_12px_36px_rgba(0,0,0,0.12)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.45)]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
                <span className="truncate text-sm font-medium text-foreground">
                  Opening the 3D view
                </span>
              </div>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {activeStepMeta.step} of 4
              </span>
            </div>
            <p className="mt-1.5 pl-6 text-xs text-muted-foreground">
              {activeStepMeta.label}
            </p>
            <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-foreground/10">
              <div
                className="h-full rounded-full bg-foreground transition-all duration-300 ease-out"
                style={{ width: `${activeStepMeta.pct}%` }}
              />
            </div>
          </div>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/85 p-6 text-center">
          <div className="max-w-sm rounded-xl border border-border bg-background p-4 shadow-md">
            <p className="text-sm font-semibold text-foreground">
              Google Photorealistic 3D Unavailable
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{error}</p>
          </div>
        </div>
      )}
    </div>
  );
}
