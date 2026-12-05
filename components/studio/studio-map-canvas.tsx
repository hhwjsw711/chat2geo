"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { useStudioStore } from "@/stores/use-studio-store";
import {
  fetchViewportAttribution,
  formatAttributionHtml,
  getBasemapTileUrlTemplate,
  updateMapAttributionElement,
} from "@/lib/geospatial/basemap-attribution";
import type { StudioMapActions } from "./studio-ribbon";

interface StudioMapCanvasProps {
  mapActionsRef: React.MutableRefObject<StudioMapActions | null>;
}

const DEFAULT_CENTER: [number, number] = [0, 20];
const DEFAULT_ZOOM = 1.6;

function formatMapScale(lat: number, zoom: number): string {
  // 512px tile scale formula at 96 DPI (matches 1:91,700,000 at lat=20, z=1.6)
  const metersPerPixel =
    (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom + 1);
  const rawScale = metersPerPixel / (0.0254 / 96);
  if (!Number.isFinite(rawScale) || rawScale <= 0) return "1:91,700,000";
  const rounded = Number(rawScale.toPrecision(3));
  return `1:${Math.round(rounded).toLocaleString("en-US")}`;
}

export default function StudioMapCanvas({
  mapActionsRef,
}: StudioMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const syncedLayerIdsRef = useRef<string[]>([]);
  const [googleBasemapActive, setGoogleBasemapActive] = useState(false);
  const [mapInitError, setMapInitError] = useState<string | null>(null);

  const basemap = useStudioStore((s) => s.basemap);
  const basemapVisible = useStudioStore((s) => s.basemapVisible);
  const mapTool = useStudioStore((s) => s.mapTool);
  const layers = useStudioStore((s) => s.layers);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const attributeTableOpen = useStudioStore((s) => s.attributeTableOpen);
  const identifiedFeature = useStudioStore((s) => s.identifiedFeature);
  const mapReady = useStudioStore((s) => s.mapReady);

  const setMapReady = useStudioStore((s) => s.setMapReady);
  const setPointerCoords = useStudioStore((s) => s.setPointerCoords);
  const setScaleText = useStudioStore((s) => s.setScaleText);
  const setIdentifiedFeature = useStudioStore((s) => s.setIdentifiedFeature);
  const setAttributeTableOpen = useStudioStore((s) => s.setAttributeTableOpen);

  const selectedLayer = layers.find((l) => l.id === selectedLayerId) ?? null;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const probeCanvas = document.createElement("canvas");
    const gl = probeCanvas.getContext("webgl2");
    if (!gl) {
      setMapInitError(
        "WebGL2 is required to display the interactive map canvas. Enable hardware acceleration or open in a WebGL2-capable browser."
      );
      return;
    }

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        attributionControl: false,
        style: {
          version: 8,
          sources: {
            "studio-satellite": {
              type: "raster",
              tiles: [getBasemapTileUrlTemplate("satellite")],
              tileSize: 256,
              maxzoom: 20,
            },
            "studio-streets": {
              type: "raster",
              tiles: [getBasemapTileUrlTemplate("roadmap")],
              tileSize: 256,
              maxzoom: 20,
            },
            "studio-hybrid": {
              type: "raster",
              tiles: [getBasemapTileUrlTemplate("hybrid")],
              tileSize: 256,
              maxzoom: 20,
            },
            "studio-hybrid-labels-fallback": {
              type: "raster",
              tiles: [
                "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
              ],
              tileSize: 256,
              maxzoom: 17,
            },
          },
          layers: [
            {
              id: "studio-satellite-layer",
              type: "raster",
              source: "studio-satellite",
              layout: { visibility: "visible" },
            },
            {
              id: "studio-streets-layer",
              type: "raster",
              source: "studio-streets",
              layout: { visibility: "none" },
            },
            {
              id: "studio-hybrid-layer",
              type: "raster",
              source: "studio-hybrid",
              layout: { visibility: "none" },
            },
            {
              id: "studio-hybrid-labels-layer",
              type: "raster",
              source: "studio-hybrid-labels-fallback",
              layout: { visibility: "none" },
            },
          ],
        },
        center: DEFAULT_CENTER,
        zoom: DEFAULT_ZOOM,
        pitch: 0,
        bearing: 0,
      });
    } catch (err) {
      setMapInitError(
        err instanceof Error
          ? err.message
          : "WebGL2 is required to display the interactive map canvas."
      );
      return;
    }

    map.addControl(
      new maplibregl.AttributionControl({
        compact: false,
        customAttribution:
          '<span style="font-weight: 500;">Esri World Imagery / OpenStreetMap</span>',
      }),
      "bottom-right"
    );

    const updateScale = () => {
      const c = map.getCenter();
      setScaleText(formatMapScale(c.lat, map.getZoom()));
    };

    map.on("load", () => {
      setMapReady(true);
      map.resize();
      updateScale();
    });

    map.on("move", updateScale);
    map.on("zoom", updateScale);

    map.on("mousemove", (e) => {
      setPointerCoords({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    });

    map.on("mouseout", () => {
      setPointerCoords(null);
    });

    map.on("click", (e) => {
      const state = useStudioStore.getState();
      if (state.mapTool !== "identify") return;
      const queryLayerIds = syncedLayerIdsRef.current.filter(
        (lid) => !lid.endsWith("-raster") && Boolean(map.getLayer(lid))
      );
      if (queryLayerIds.length > 0) {
        const hits = map.queryRenderedFeatures(e.point, {
          layers: queryLayerIds,
        });
        if (hits.length > 0) {
          const hit = hits[0];
          const parentId = (hit.layer.id || "").replace(/-(fill|line|circle)$/, "");
          const matchedLayer = state.layers.find((l) => l.id === parentId);
          setIdentifiedFeature({
            lngLat: [e.lngLat.lng, e.lngLat.lat],
            layerId: parentId,
            layerName: matchedLayer?.name ?? parentId,
            properties: (hit.properties as Record<string, unknown>) ?? {},
          });
          return;
        }
      }

      // Check visible raster layers for pixel value at clicked lngLat
      for (const layer of state.layers) {
        if (!layer.visible || layer.kind !== "raster" || !layer.raster) continue;
        const { bbox, width, height, values, min, max, noData, tileUrl } =
          layer.raster;
        const [west, south, east, north] = bbox;
        if (
          e.lngLat.lng >= west &&
          e.lngLat.lng <= east &&
          e.lngLat.lat >= south &&
          e.lngLat.lat <= north
        ) {
          if (width <= 0 || height <= 0 || values.length === 0) {
            setIdentifiedFeature({
              lngLat: [e.lngLat.lng, e.lngLat.lat],
              layerId: layer.id,
              layerName: layer.name,
              properties: {
                Source: tileUrl
                  ? "Remote tile layer (pixel values live on GEE server)"
                  : "Raster metadata only",
                Latitude: Number(e.lngLat.lat.toFixed(5)),
                Longitude: Number(e.lngLat.lng.toFixed(5)),
                CRS: layer.crs,
              },
            });
            return;
          }
          const col = Math.min(
            width - 1,
            Math.max(0, Math.floor(((e.lngLat.lng - west) / Math.max(1e-9, east - west)) * width))
          );
          const row = Math.min(
            height - 1,
            Math.max(0, Math.floor(((north - e.lngLat.lat) / Math.max(1e-9, north - south)) * height))
          );
          const pixelVal = values[row * width + col];
          setIdentifiedFeature({
            lngLat: [e.lngLat.lng, e.lngLat.lat],
            layerId: layer.id,
            layerName: layer.name,
            properties: {
              Value:
                !Number.isFinite(pixelVal) || (noData !== undefined && pixelVal === noData)
                  ? "NoData"
                  : Number(pixelVal.toFixed(4)),
              "Pixel (row, col)": `${row}, ${col}`,
              "Layer Range": `${min.toFixed(2)} – ${max.toFixed(2)}`,
              CRS: layer.crs,
            },
          });
          return;
        }
      }

      setIdentifiedFeature({
        lngLat: [e.lngLat.lng, e.lngLat.lat],
        layerId: "basemap",
        layerName: "Basemap",
        properties: {
          Latitude: Number(e.lngLat.lat.toFixed(5)),
          Longitude: Number(e.lngLat.lng.toFixed(5)),
        },
      });
    });

    mapRef.current = map;

    mapActionsRef.current = {
      zoomIn: () => map.zoomIn({ duration: 250 }),
      zoomOut: () => map.zoomOut({ duration: 250 }),
      fullExtent: () =>
        map.flyTo({
          center: DEFAULT_CENTER,
          zoom: DEFAULT_ZOOM,
          duration: 450,
        }),
      zoomToLayer: (bbox) => {
        if (!bbox) return;
        map.fitBounds(
          [
            [bbox[0], bbox[1]],
            [bbox[2], bbox[3]],
          ],
          { padding: 48, duration: 450 }
        );
      },
    };

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      mapActionsRef.current = null;
      try {
        map.remove();
      } catch {
        // Ignore MapLibre teardown error when WebGL context was already lost
      }
      mapRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync basemap & basemap visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    try {
      if (map.getLayer("studio-satellite-layer")) {
        map.setLayoutProperty(
          "studio-satellite-layer",
          "visibility",
          basemapVisible && basemap === "satellite" ? "visible" : "none"
        );
      }
      if (map.getLayer("studio-streets-layer")) {
        map.setLayoutProperty(
          "studio-streets-layer",
          "visibility",
          basemapVisible && basemap === "roadmap" ? "visible" : "none"
        );
      }
      if (map.getLayer("studio-hybrid-layer")) {
        map.setLayoutProperty(
          "studio-hybrid-layer",
          "visibility",
          basemapVisible && basemap === "hybrid" ? "visible" : "none"
        );
      }
      if (map.getLayer("studio-hybrid-labels-layer")) {
        map.setLayoutProperty(
          "studio-hybrid-labels-layer",
          "visibility",
          basemapVisible && basemap === "hybrid" && !googleBasemapActive
            ? "visible"
            : "none"
        );
      }
    } catch {
      // style hydrating
    }
  }, [basemap, basemapVisible, mapReady, googleBasemapActive]);

  // Sync live viewport attribution (Google Maps copyright or fallback)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let controller: AbortController | null = null;

    const refreshAttribution = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        controller?.abort();
        controller = new AbortController();
        const resp = await fetchViewportAttribution(map, basemap, controller.signal);
        if (!resp) return;
        setGoogleBasemapActive(resp.provider === "google");
        updateMapAttributionElement(containerRef.current, formatAttributionHtml(resp));
      }, 250);
    };

    refreshAttribution();
    map.on("moveend", refreshAttribution);
    return () => {
      if (timer) clearTimeout(timer);
      controller?.abort();
      map.off("moveend", refreshAttribution);
    };
  }, [basemap, mapReady]);

  // Sync cursor style for Identify tool
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = mapTool === "identify" ? "crosshair" : "";
  }, [mapTool]);

  const layersRef = useRef(layers);
  layersRef.current = layers;

  const structuralLayerKey = useMemo(
    () =>
      layers
        .map((l) =>
          [
            l.id,
            l.kind,
            l.color,
            l.raster?.tileUrl ?? "",
            l.raster?.dataUrl ? `${l.raster.dataUrl.length}:${l.raster.dataUrl.slice(-16)}` : "",
            l.raster?.bbox?.join(",") ?? "",
            l.geojson ? `${l.geojson.features.length}` : "",
            l.bbox?.join(",") ?? "",
          ].join("|")
        )
        .join("::"),
    [layers]
  );

  // 1) Structural sync: rebuild MapLibre sources & layers ONLY when layer topology, order, color, or data changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    try {
      // Remove previously synced layers/sources
      for (const lid of syncedLayerIdsRef.current) {
        if (map.getLayer(lid)) map.removeLayer(lid);
      }
      const existingSources = new Set(
        syncedLayerIdsRef.current.map((lid) =>
          lid.replace(/-(fill|line|circle|raster)$/, "")
        )
      );
      existingSources.forEach((sid) => {
        if (map.getSource(sid)) map.removeSource(sid);
      });

      const nextLayerIds: string[] = [];
      // Draw bottom-to-top so layers[0] renders on top
      const ordered = [...layersRef.current].reverse();
      for (const layer of ordered) {
        const visibility = layer.visible ? "visible" : "none";
        const opacity = layer.opacity ?? 0.85;

        if (layer.kind === "raster" && layer.raster) {
          const rasterLayerId = `${layer.id}-raster`;
          const [west, south, east, north] = layer.raster.bbox;
          if (layer.raster.tileUrl) {
            map.addSource(layer.id, {
              type: "raster",
              tiles: [layer.raster.tileUrl],
              tileSize: 256,
            });
            map.addLayer({
              id: rasterLayerId,
              type: "raster",
              source: layer.id,
              layout: { visibility },
              paint: { "raster-opacity": opacity },
            });
            nextLayerIds.push(rasterLayerId);
          } else if (layer.raster.dataUrl) {
            map.addSource(layer.id, {
              type: "image",
              url: layer.raster.dataUrl,
              coordinates: [
                [west, north],
                [east, north],
                [east, south],
                [west, south],
              ],
            });
            map.addLayer({
              id: rasterLayerId,
              type: "raster",
              source: layer.id,
              layout: { visibility },
              paint: {
                "raster-opacity": opacity,
                "raster-resampling": "nearest",
              },
            });
            nextLayerIds.push(rasterLayerId);
          }
          continue;
        }

        if (layer.kind !== "vector" || !layer.geojson) continue;
        map.addSource(layer.id, {
          type: "geojson",
          data: layer.geojson,
        });

        const fillId = `${layer.id}-fill`;
        const lineId = `${layer.id}-line`;
        const circleId = `${layer.id}-circle`;

        map.addLayer({
          id: fillId,
          type: "fill",
          source: layer.id,
          filter: ["==", ["geometry-type"], "Polygon"],
          layout: { visibility },
          paint: {
            "fill-color": ["coalesce", ["get", "color"], layer.color],
            "fill-opacity": Math.min(0.65, opacity * 0.55),
          },
        });
        map.addLayer({
          id: lineId,
          type: "line",
          source: layer.id,
          filter: [
            "any",
            ["==", ["geometry-type"], "Polygon"],
            ["==", ["geometry-type"], "LineString"],
          ],
          layout: { visibility },
          paint: {
            "line-color": layer.color,
            "line-width": 2,
            "line-opacity": opacity,
          },
        });
        map.addLayer({
          id: circleId,
          type: "circle",
          source: layer.id,
          filter: ["==", ["geometry-type"], "Point"],
          layout: { visibility },
          paint: {
            "circle-radius": 5,
            "circle-color": layer.color,
            "circle-stroke-width": 1.5,
            "circle-stroke-color": "#ffffff",
            "circle-opacity": opacity,
          },
        });

        nextLayerIds.push(fillId, lineId, circleId);
      }

      syncedLayerIdsRef.current = nextLayerIds;
    } catch {
      // style hydrating
    }
  }, [mapReady, structuralLayerKey]);

  // 2) In-place visibility & opacity updates without tearing down sources or refetching tiles
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    try {
      for (const layer of layers) {
        const visibility = layer.visible ? "visible" : "none";
        const opacity = layer.opacity ?? 0.85;

        const rasterId = `${layer.id}-raster`;
        if (map.getLayer(rasterId)) {
          map.setLayoutProperty(rasterId, "visibility", visibility);
          map.setPaintProperty(rasterId, "raster-opacity", opacity);
        }
        const fillId = `${layer.id}-fill`;
        if (map.getLayer(fillId)) {
          map.setLayoutProperty(fillId, "visibility", visibility);
          map.setPaintProperty(fillId, "fill-opacity", Math.min(0.65, opacity * 0.55));
        }
        const lineId = `${layer.id}-line`;
        if (map.getLayer(lineId)) {
          map.setLayoutProperty(lineId, "visibility", visibility);
          map.setPaintProperty(lineId, "line-opacity", opacity);
        }
        const circleId = `${layer.id}-circle`;
        if (map.getLayer(circleId)) {
          map.setLayoutProperty(circleId, "visibility", visibility);
          map.setPaintProperty(circleId, "circle-opacity", opacity);
        }
      }
    } catch {
      // style transitioning
    }
  }, [layers, mapReady]);

  const tableRows =
    selectedLayer?.rows ??
    selectedLayer?.geojson?.features.map((f) => f.properties ?? {}) ??
    [];

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      {/* Map Viewport */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div className="relative h-full w-full bg-muted">
          <div id="studio-map" ref={containerRef} className="h-full w-full" />
          {mapInitError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-muted/95 p-6 text-center">
              <p className="text-sm font-medium text-foreground">
                Interactive 3D/WebGL2 map canvas is unavailable in this browser context
              </p>
              <p className="max-w-md text-xs text-muted-foreground">
                {mapInitError}
              </p>
            </div>
          )}
        </div>

        {/* Live status toast region */}
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute top-3 left-1/2 z-10 max-w-[calc(100%-2rem)] -translate-x-1/2"
        />

        {/* Identify Feature Card */}
        {identifiedFeature && (
          <div className="absolute top-3 left-3 z-20 w-72 max-w-[calc(100%-1.5rem)] rounded-md border border-border bg-background/95 shadow-lg backdrop-blur-sm">
            <div className="flex items-center justify-between border-b border-border px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">
                  {identifiedFeature.layerName}
                </p>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {identifiedFeature.lngLat[1].toFixed(4)}°,{" "}
                  {identifiedFeature.lngLat[0].toFixed(4)}°
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIdentifiedFeature(null)}
                aria-label="Close identify"
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-hover hover:text-foreground"
              >
                ×
              </button>
            </div>
            <div className="max-h-56 overflow-y-auto p-2 text-xs">
              {Object.keys(identifiedFeature.properties).length === 0 ? (
                <p className="py-2 text-center text-muted-foreground">
                  No attributes
                </p>
              ) : (
                <dl className="divide-y divide-border/60">
                  {Object.entries(identifiedFeature.properties).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3 py-1">
                      <dt className="truncate font-medium text-muted-foreground">
                        {k}
                      </dt>
                      <dd className="truncate text-right text-foreground">
                        {String(v ?? "")}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Bottom Attribute Table Split Pane */}
      {attributeTableOpen && selectedLayer && (
        <div className="flex h-52 shrink-0 flex-col border-t border-border bg-background">
          <div className="flex h-8 shrink-0 items-center justify-between border-b border-border bg-muted/50 px-3">
            <span className="text-xs font-semibold">
              Attribute Table — {selectedLayer.name} ({tableRows.length})
            </span>
            <button
              type="button"
              onClick={() => setAttributeTableOpen(false)}
              aria-label="Close attribute table"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-hover hover:text-foreground"
            >
              ×
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {selectedLayer.fields.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                No attributes available for this layer.
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-muted/80 backdrop-blur-sm">
                  <tr className="border-b border-border">
                    <th className="w-10 px-2 py-1.5 font-medium text-muted-foreground">
                      #
                    </th>
                    {selectedLayer.fields.map((f) => (
                      <th
                        key={f}
                        className="whitespace-nowrap px-2.5 py-1.5 font-medium text-muted-foreground"
                      >
                        {f}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {tableRows.slice(0, 200).map((row, idx) => (
                    <tr key={idx} className="hover:bg-hover/60">
                      <td className="px-2 py-1 text-muted-foreground tabular-nums">
                        {idx + 1}
                      </td>
                      {selectedLayer.fields.map((f) => (
                        <td
                          key={f}
                          className="max-w-[200px] truncate px-2.5 py-1 text-foreground"
                        >
                          {String(row[f] ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
