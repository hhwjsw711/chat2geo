"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

interface GooglePhotorealistic3DProps {
  center: { lat: number; lng: number };
  zoom: number;
  tilt?: number;
  heading?: number;
  mode?: "hybrid" | "satellite";
  onCameraChange?: (camera: {
    lat: number;
    lng: number;
    zoom: number;
    tilt: number;
    heading: number;
  }) => void;
}

declare global {
  interface Window {
    google?: {
      maps?: {
        importLibrary?: (lib: string) => Promise<Record<string, unknown>>;
      };
    };
  }
}

let mapsJsPromise: Promise<void> | null = null;

function loadGoogleMapsJs(apiKey: string): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("SSR"));
  if (window.google?.maps?.importLibrary) return Promise.resolve();
  if (mapsJsPromise) return mapsJsPromise;

  mapsJsPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-chat2geo-gmaps-3d="1"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("Failed to load Google Maps JS API")),
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.dataset.chat2geoGmaps3d = "1";
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&v=beta&libraries=maps3d&loading=async`;
    script.onload = () => resolve();
    script.onerror = () => {
      mapsJsPromise = null;
      reject(new Error("Failed to load Google Maps 3D script"));
    };
    document.head.appendChild(script);
  });

  return mapsJsPromise;
}

function zoomToRangeMeters(zoom: number, lat: number): number {
  const safeZoom = Math.max(2, Math.min(20, zoom));
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  // Empirically matches MapLibre viewport span to Google Map3DElement range
  return Math.max(250, Math.min(20_000_000, (156543.03392 * cosLat * 650) / Math.pow(2, safeZoom)));
}

function rangeMetersToZoom(range: number, lat: number): number {
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const z = Math.log2((156543.03392 * cosLat * 650) / Math.max(250, range));
  return Math.max(2, Math.min(20, z));
}

export default function GooglePhotorealistic3D({
  center,
  zoom,
  tilt = 60,
  heading = -17.6,
  mode = "hybrid",
  onCameraChange,
}: GooglePhotorealistic3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapElRef = useRef<HTMLElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const onCameraChangeRef = useRef(onCameraChange);
  onCameraChangeRef.current = onCameraChange;

  const apiKey = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "").trim();

  useEffect(() => {
    if (!apiKey) {
      setError("NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is not configured.");
      setLoading(false);
      return;
    }

    const hostEl = hostRef.current;
    let cancelled = false;
    let cleanupListener: (() => void) | null = null;
    setLoading(true);
    setError(null);

    (async () => {
      try {
        await loadGoogleMapsJs(apiKey);
        if (cancelled || !hostEl) return;

        const maps3d = (await window.google?.maps?.importLibrary?.("maps3d")) as
          | { Map3DElement?: new (opts: Record<string, unknown>) => HTMLElement }
          | undefined;

        if (cancelled || !hostEl) return;

        const Map3DElementCtor = maps3d?.Map3DElement;
        if (!Map3DElementCtor) {
          throw new Error("Google Maps 3D library unavailable on this API key.");
        }

        const el = new Map3DElementCtor({
          center: { lat: center.lat, lng: center.lng, altitude: 0 },
          range: zoomToRangeMeters(zoom, center.lat),
          tilt: Math.max(0, Math.min(67.5, tilt)),
          heading,
          mode: mode === "satellite" ? "SATELLITE" : "HYBRID",
        });

        el.style.width = "100%";
        el.style.height = "100%";
        el.style.display = "block";

        const handleSteady = () => {
          const anyEl = el as unknown as {
            center?: { lat: number; lng: number };
            range?: number;
            tilt?: number;
            heading?: number;
          };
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
        setLoading(false);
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
      cleanupListener?.();
      if (hostEl) {
        hostEl.innerHTML = "";
      }
      mapElRef.current = null;
    };
    // Mount once with initial camera; external flyTo updates via effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey]);

  // Sync mode changes (hybrid vs satellite)
  useEffect(() => {
    const el = mapElRef.current as unknown as { mode?: string } | null;
    if (!el) return;
    try {
      el.mode = mode === "satellite" ? "SATELLITE" : "HYBRID";
    } catch {
      // ignore
    }
  }, [mode]);

  return (
    <div className="relative h-full w-full bg-background">
      <div ref={hostRef} className="h-full w-full" />
      {loading && !error && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-background/70 backdrop-blur-sm">
          <div className="flex items-center gap-2.5 rounded-xl border border-border bg-background/95 px-4 py-2.5 text-xs font-medium text-foreground shadow-lg">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
            <span>Loading Google Photorealistic 3D…</span>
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
