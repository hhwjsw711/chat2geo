"use client";

import React, { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import {
  AttributeTableIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  Cube3DIcon,
  HamburgerLinesIcon,
  LayersStackIcon,
  MapPinTabIcon,
  MaximizeMapIcon,
  SearchIcon,
  SelectRoiIcon,
  ZoomToFeatureIcon,
} from "@/components/icons/georetina-icons";
import { BasemapOption, useWorkspaceStore } from "@/stores/use-workspace-store";
import useROIStore from "@/features/maps/stores/use-roi-store";
import useMapLayersStore from "@/features/maps/stores/use-map-layer-store";
import StudioWorkbench from "@/components/studio/studio-workbench";
import ReportViewer from "@/components/workspace/report-viewer";
import {
  AnalysisMapLayer,
  CENTRAL_PARK_REPORT,
  FOREST_LOSS_DOC_REPORT,
  useChatAnalysisStore,
} from "@/stores/use-chat-analysis-store";

interface InsightsViewerProps {
  onClose: () => void;
  chatId?: string;
  initialLayersDrawerOpen?: boolean;
}

const CURATED_ADDRESSES: Array<{
  title: string;
  subtitle: string;
  center: [number, number];
  zoom: number;
}> = [
  {
    title: "Central Park North",
    subtitle: "New York, NY, USA",
    center: [-73.958, 40.7995],
    zoom: 14,
  },
  {
    title: "Central Park South",
    subtitle: "New York, NY, USA",
    center: [-73.976, 40.7662],
    zoom: 14,
  },
  {
    title: "Central Park",
    subtitle: "Buffalo, New York, USA",
    center: [-78.842, 42.936],
    zoom: 13.5,
  },
  {
    title: "Querência",
    subtitle: "Mato Grosso, Brazil",
    center: [-52.19, -12.61],
    zoom: 10.5,
  },
  {
    title: "Ottawa",
    subtitle: "Ontario, Canada",
    center: [-75.6972, 45.4215],
    zoom: 12,
  },
];

/** Realistic Central Park Dynamic World Land Cover GeoJSON mosaic (Built, Water, Trees, Grass) */
function buildCentralParkLulcGeoJson(): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: [
      // Outer Square ROI — Built Area base (Manhattan grid)
      {
        type: "Feature",
        properties: { className: "Built Area", color: "#C4281B" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-73.9895, 40.7615],
              [-73.9425, 40.7615],
              [-73.9425, 40.8035],
              [-73.9895, 40.8035],
              [-73.9895, 40.7615],
            ],
          ],
        },
      },
      // Hudson River (west water edge)
      {
        type: "Feature",
        properties: { className: "Water", color: "#419BDF" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-73.9895, 40.779],
              [-73.9815, 40.793],
              [-73.974, 40.8035],
              [-73.9895, 40.8035],
              [-73.9895, 40.779],
            ],
          ],
        },
      },
      // East River (east water edge)
      {
        type: "Feature",
        properties: { className: "Water", color: "#419BDF" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-73.951, 40.7615],
              [-73.9425, 40.778],
              [-73.9425, 40.7615],
              [-73.951, 40.7615],
            ],
          ],
        },
      },
      // Central Park Trees Canopy (diagonal rectangle)
      {
        type: "Feature",
        properties: { className: "Trees", color: "#397D49" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-73.9812, 40.7681],
              [-73.973, 40.7644],
              [-73.9495, 40.7969],
              [-73.9581, 40.8006],
              [-73.9812, 40.7681],
            ],
          ],
        },
      },
      // Jacqueline Kennedy Onassis Reservoir (Water)
      {
        type: "Feature",
        properties: { className: "Water", color: "#419BDF" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-73.966, 40.783],
              [-73.9595, 40.7815],
              [-73.9575, 40.7875],
              [-73.9635, 40.7895],
              [-73.966, 40.783],
            ],
          ],
        },
      },
      // The Lake & Pond (Water)
      {
        type: "Feature",
        properties: { className: "Water", color: "#419BDF" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-73.974, 40.7745],
              [-73.9695, 40.7735],
              [-73.9685, 40.777],
              [-73.973, 40.7782],
              [-73.974, 40.7745],
            ],
          ],
        },
      },
      // Great Lawn & Sheep Meadow (Grass)
      {
        type: "Feature",
        properties: { className: "Grass", color: "#88B053" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-73.9775, 40.7705],
              [-73.9735, 40.7695],
              [-73.972, 40.7725],
              [-73.976, 40.7735],
              [-73.9775, 40.7705],
            ],
          ],
        },
      },
    ],
  };
}

const BASEMAP_CARDS: Array<{
  id: BasemapOption;
  label: string;
  title: string;
  previewUrl: string;
}> = [
  {
    id: "satellite",
    label: "Satellite",
    title: "Aerial imagery",
    previewUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/6/24/18",
  },
  {
    id: "roadmap",
    label: "Streets",
    title: "Roads and place labels",
    previewUrl: "https://tile.openstreetmap.org/6/18/24.png",
  },
  {
    id: "hybrid",
    label: "Hybrid",
    title: "Satellite with labels",
    previewUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/6/24/18",
  },
];

export default function InsightsViewer({
  onClose,
  chatId,
  initialLayersDrawerOpen = false,
}: InsightsViewerProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<maplibregl.Map | null>(null);

  const insightsTab = useWorkspaceStore((s) => s.insightsTab);
  const setInsightsTab = useWorkspaceStore((s) => s.setInsightsTab);
  const isStudioLayout = useWorkspaceStore((s) => s.isStudioLayout);
  const setIsStudioLayout = useWorkspaceStore((s) => s.setIsStudioLayout);
  const basemapOption = useWorkspaceStore((s) => s.basemapOption);
  const setBasemapOption = useWorkspaceStore((s) => s.setBasemapOption);
  const unitSystem = useWorkspaceStore((s) => s.unitSystem);

  const isROIDrawingActive = useROIStore((s) => s.isROIDrawingActive);
  const setIsROIDrawingActive = useROIStore((s) => s.setIsROIDrawingActive);
  const mapLayers = useMapLayersStore((s) => s.mapLayers);
  const setMapCurrent = useMapLayersStore((s) => s.setMapCurrent);
  const setMapLoaded = useMapLayersStore((s) => s.setMapLoaded);

  const sessions = useChatAnalysisStore((s) => s.sessions);
  const activeReportId = useChatAnalysisStore((s) => s.activeReportId);
  const focusedLayerId = useChatAnalysisStore((s) => s.focusedLayerId);
  const toggleSessionLayerVisibility = useChatAnalysisStore(
    (s) => s.toggleLayerVisibility
  );
  const setAllSessionLayersVisibility = useChatAnalysisStore(
    (s) => s.setAllLayersVisibility
  );
  const setSessionLayerOpacity = useChatAnalysisStore((s) => s.setLayerOpacity);
  const removeSessionLayer = useChatAnalysisStore(
    (s) => s.removeLayerFromSession
  );

  const activeSession = chatId ? sessions[chatId] : undefined;
  const sessionLayers: AnalysisMapLayer[] = activeSession?.layers ?? [];
  const activeReport =
    activeSession?.reports.find((r) => r.id === activeReportId) ??
    (activeReportId === FOREST_LOSS_DOC_REPORT.id
      ? FOREST_LOSS_DOC_REPORT
      : activeSession?.reports[0] ?? CENTRAL_PARK_REPORT);

  const [layersDrawerOpen, setLayersDrawerOpen] = useState(initialLayersDrawerOpen);
  useEffect(() => {
    if (initialLayersDrawerOpen) {
      setLayersDrawerOpen(true);
    }
  }, [initialLayersDrawerOpen]);
  const [layerSearch, setLayerSearch] = useState("");
  const [expandedLegendIds, setExpandedLegendIds] = useState<
    Record<string, boolean>
  >({});
  const [opacityOpenLayerId, setOpacityOpenLayerId] = useState<string | null>(
    null
  );
  const [mapLegendOpen, setMapLegendOpen] = useState(false);
  const [basemapPickerOpen, setBasemapPickerOpen] = useState(false);
  const [attrTableOpen, setAttrTableOpen] = useState(false);
  const [addressSearchOpen, setAddressSearchOpen] = useState(false);
  const [addressQuery, setAddressQuery] = useState("");
  const [showRoiHelp, setShowRoiHelp] = useState(true);
  const [isMaximized, setIsMaximized] = useState(false);
  const [mapReady, setMapReady] = useState(false);

  // Initialize MapLibre map
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      attributionControl: false,
      style: {
        version: 8,
        sources: {
          "esri-satellite": {
            type: "raster",
            tiles: [
              "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
            ],
            tileSize: 256,
          },
          "osm-streets": {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
          },
          "esri-labels": {
            type: "raster",
            tiles: [
              "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
            ],
            tileSize: 256,
          },
        },
        layers: [
          {
            id: "satellite-layer",
            type: "raster",
            source: "esri-satellite",
            layout: { visibility: "visible" },
          },
          {
            id: "streets-layer",
            type: "raster",
            source: "osm-streets",
            layout: { visibility: "none" },
          },
          {
            id: "hybrid-labels-layer",
            type: "raster",
            source: "esri-labels",
            layout: { visibility: "none" },
          },
        ],
      },
      center: [-92, 42],
      zoom: 2.2,
      pitch: 0,
      bearing: 0,
    });

    map.addControl(
      new maplibregl.ScaleControl({
        maxWidth: 80,
        unit: unitSystem === "imperial" ? "imperial" : "metric",
      }),
      "bottom-left"
    );
    map.addControl(
      new maplibregl.AttributionControl({
        compact: false,
        customAttribution: '<span style="font-weight: 500;">Google Maps</span>',
      }),
      "bottom-right"
    );
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: true, showZoom: true }),
      "bottom-right"
    );

    map.on("load", () => {
      setMapLoaded(true);
      setMapReady(true);
    });

    mapInstanceRef.current = map;
    setMapCurrent(map);

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(mapContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      setMapCurrent(null);
      setMapLoaded(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync basemap visibility
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !map.isStyleLoaded()) return;
    try {
      map.setLayoutProperty(
        "satellite-layer",
        "visibility",
        basemapOption === "roadmap" ? "none" : "visible"
      );
      map.setLayoutProperty(
        "streets-layer",
        "visibility",
        basemapOption === "roadmap" ? "visible" : "none"
      );
      map.setLayoutProperty(
        "hybrid-labels-layer",
        "visibility",
        basemapOption === "hybrid" ? "visible" : "none"
      );
    } catch {
      // style still hydrating
    }
  }, [basemapOption]);

  const activeTileUrlRef = useRef<string | null>(null);

  // Sync live analysis overlay (real GEE raster tileUrl, dynamic GeoJSON, or Central Park fallback) & ROI outline to MapLibre
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady || !map.isStyleLoaded()) return;

    const primaryLayer =
      sessionLayers.find((l) => l.id === focusedLayerId) ?? sessionLayers[0];
    const sourceId = "georetina-analysis-lulc";
    const fillLayerId = "georetina-analysis-lulc-fill";
    const rasterSourceId = "georetina-analysis-gee-raster-src";
    const rasterLayerId = "georetina-analysis-gee-raster-layer";
    const borderSourceId = "georetina-analysis-roi-box";
    const borderLayerId = "georetina-analysis-roi-outline";

    try {
      if (!primaryLayer) {
        if (map.getLayer(borderLayerId)) map.removeLayer(borderLayerId);
        if (map.getLayer(rasterLayerId)) map.removeLayer(rasterLayerId);
        if (map.getLayer(fillLayerId)) map.removeLayer(fillLayerId);
        if (map.getSource(borderSourceId)) map.removeSource(borderSourceId);
        if (map.getSource(rasterSourceId)) map.removeSource(rasterSourceId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
        activeTileUrlRef.current = null;
        return;
      }

      const [[w, s], [e, n]] = primaryLayer.bounds;
      const roiBoxGeoJson: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: {},
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [w, s],
                  [e, s],
                  [e, n],
                  [w, n],
                  [w, s],
                ],
              ],
            },
          },
        ],
      };

      const existingBorderSrc = map.getSource(borderSourceId) as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!existingBorderSrc) {
        map.addSource(borderSourceId, {
          type: "geojson",
          data: roiBoxGeoJson,
        });
      } else {
        existingBorderSrc.setData(roiBoxGeoJson);
      }

      const vis = primaryLayer.visible ? "visible" : "none";

      if (primaryLayer.tileUrl) {
        // Real Google Earth Engine live raster tile mosaic
        if (map.getLayer(fillLayerId)) map.removeLayer(fillLayerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);

        if (activeTileUrlRef.current !== primaryLayer.tileUrl) {
          if (map.getLayer(rasterLayerId)) map.removeLayer(rasterLayerId);
          if (map.getSource(rasterSourceId)) map.removeSource(rasterSourceId);
          map.addSource(rasterSourceId, {
            type: "raster",
            tiles: [primaryLayer.tileUrl],
            tileSize: 256,
          });
          activeTileUrlRef.current = primaryLayer.tileUrl;
        }

        if (!map.getLayer(rasterLayerId)) {
          map.addLayer(
            {
              id: rasterLayerId,
              type: "raster",
              source: rasterSourceId,
              paint: {
                "raster-opacity": primaryLayer.opacity,
              },
            },
            map.getLayer(borderLayerId) ? borderLayerId : undefined
          );
        } else {
          map.setPaintProperty(rasterLayerId, "raster-opacity", primaryLayer.opacity);
        }
        map.setLayoutProperty(rasterLayerId, "visibility", vis);
      } else {
        // Vector/grid GeoJSON overlay (Open-Meteo ERA5/CAMS, OSM Overpass, or preset)
        if (map.getLayer(rasterLayerId)) map.removeLayer(rasterLayerId);
        if (map.getSource(rasterSourceId)) map.removeSource(rasterSourceId);
        activeTileUrlRef.current = null;

        const layerGeoJson =
          primaryLayer.geojson && primaryLayer.geojson.features.length > 0
            ? primaryLayer.geojson
            : buildCentralParkLulcGeoJson();

        const existingSrc = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
        if (!existingSrc) {
          map.addSource(sourceId, {
            type: "geojson",
            data: layerGeoJson,
          });
        } else {
          existingSrc.setData(layerGeoJson);
        }

        if (!map.getLayer(fillLayerId)) {
          map.addLayer(
            {
              id: fillLayerId,
              type: "fill",
              source: sourceId,
              paint: {
                "fill-color": ["coalesce", ["get", "color"], "#397D49"],
                "fill-opacity": primaryLayer.opacity,
              },
            },
            map.getLayer(borderLayerId) ? borderLayerId : undefined
          );
        } else {
          map.setPaintProperty(fillLayerId, "fill-opacity", primaryLayer.opacity);
        }
        map.setLayoutProperty(fillLayerId, "visibility", vis);
      }

      if (!map.getLayer(borderLayerId)) {
        map.addLayer({
          id: borderLayerId,
          type: "line",
          source: borderSourceId,
          paint: {
            "line-color": "#ffffff",
            "line-width": 2,
          },
        });
      }
      map.setLayoutProperty(borderLayerId, "visibility", vis);
    } catch {
      // style still transitioning
    }
  }, [mapReady, sessionLayers, focusedLayerId]);

  // Fly to focused or initial analysis layer
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;
    const target =
      sessionLayers.find((l) => l.id === focusedLayerId) ?? sessionLayers[0];
    if (!target) return;
    try {
      map.flyTo({
        center: target.center,
        zoom: target.zoom,
        duration: 900,
      });
    } catch {
      // ignore
    }
  }, [mapReady, focusedLayerId, sessionLayers.length]);

  // Live geocoding lookup for global address search
  const [liveAddressResults, setLiveAddressResults] = useState<
    Array<{ title: string; subtitle: string; center: [number, number]; zoom: number }>
  >([]);

  useEffect(() => {
    const q = addressQuery.trim();
    if (q.length < 2) {
      setLiveAddressResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch("/api/services/google-maps/geocode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address: q, limit: 5 }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          results?: Array<{
            name?: string;
            formatted_address?: string;
            geometry?: { location?: { lat: number; lng: number } };
          }>;
        };
        if (Array.isArray(data.results)) {
          setLiveAddressResults(
            data.results
              .filter((r) => r.geometry?.location)
              .map((r) => ({
                title: r.name || r.formatted_address?.split(",")[0] || q,
                subtitle: r.formatted_address || q,
                center: [r.geometry!.location!.lng, r.geometry!.location!.lat],
                zoom: 12.2,
              }))
          );
        }
      } catch {
        // Keep curated suggestions on network error
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [addressQuery]);

  // Escape key exits ROI mode or closes address search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isROIDrawingActive) setIsROIDrawingActive(false);
        if (addressSearchOpen) setAddressSearchOpen(false);
        if (basemapPickerOpen) setBasemapPickerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isROIDrawingActive, addressSearchOpen, basemapPickerOpen, setIsROIDrawingActive]);

  const combinedLayers: AnalysisMapLayer[] = [
    ...sessionLayers,
    ...(mapLayers || [])
      .filter((ml: any) => !sessionLayers.some((sl) => sl.id === ml.id))
      .map((ml: any) => ({
        id: String(ml.id || ml.name),
        name: String(ml.name || "Map Layer"),
        createdAt: "Just now",
        visible: ml.visible !== false,
        opacity: typeof ml.opacity === "number" ? ml.opacity : 0.9,
        kind: (ml.type === "roi" ? "vector" : "raster") as "raster" | "vector",
        center: [-73.966, 40.7825] as [number, number],
        zoom: 12,
        bounds: [
          [-73.9895, 40.7615],
          [-73.9425, 40.8035],
        ] as [[number, number], [number, number]],
        legend: [],
      })),
  ];

  const filteredLayers = combinedLayers.filter((l) =>
    l.name.toLowerCase().includes(layerSearch.toLowerCase())
  );
  const allVisible =
    combinedLayers.length > 0 && combinedLayers.every((l) => l.visible);

  const curatedMatches = CURATED_ADDRESSES.filter((a) => {
    const q = addressQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      a.title.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q)
    );
  });

  const addressSuggestions =
    liveAddressResults.length > 0 ? liveAddressResults : curatedMatches;

  const handleZoomToLayer = (layer: AnalysisMapLayer) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.flyTo({ center: layer.center, zoom: layer.zoom, duration: 850 });
  };

  return (
    <div
      className={`h-full w-full shadow-xl flex flex-col transition-colors ${
        isMaximized ? "fixed inset-0 z-[5000]" : ""
      }`}
      style={{ backgroundColor: "hsl(var(--muted))" }}
    >
      {/* Top Toolbar (Report Mode header matching report-workflow.webp, or Map/3D/Studio toolbar) */}
      <div
        className="flex h-12 shrink-0 items-center gap-3 px-3"
        style={{
          backgroundColor: "hsl(var(--muted))",
          borderBottom: "1px solid hsl(var(--sidebar-border))",
        }}
      >
        {insightsTab === "report" && !isStudioLayout ? (
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="text-sm font-medium text-foreground">
              Insights Viewer
            </span>
            <button
              type="button"
              onClick={() => setInsightsTab("map")}
              className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-border/70 bg-background/60 px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
            >
              <MapPinTabIcon size={13} strokeWidth={1.8} />
              Map
            </button>
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {/* Map | 3D Segmented Pill */}
            <div
              className="relative flex h-8 items-center rounded-full border border-border/70 bg-background/60 p-0.5 shadow-sm backdrop-blur"
              role="tablist"
              aria-label="Insights view"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0.5 left-0.5 rounded-full bg-foreground shadow-sm transition-transform duration-300 ease-out"
                style={{
                  width: "calc(50% - 2px)",
                  transform:
                    insightsTab === "3d" ? "translateX(100%)" : "translateX(0%)",
                }}
              />
              <button
                type="button"
                role="tab"
                aria-selected={insightsTab === "map"}
                onClick={() => setInsightsTab("map")}
                className={`relative z-10 flex h-7 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors duration-200 ${
                  insightsTab === "map"
                    ? "text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <MapPinTabIcon size={14} strokeWidth={1.8} />
                Map
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={insightsTab === "3d"}
                onClick={() => setInsightsTab("3d")}
                className={`relative z-10 flex h-7 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors duration-200 ${
                  insightsTab === "3d"
                    ? "text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Cube3DIcon size={14} strokeWidth={1.8} />
                3D
              </button>
            </div>

            <span aria-hidden="true" className="h-5 w-px shrink-0 bg-border" />

            {/* Studio Layout Switch */}
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground select-none hover:text-foreground">
              <button
                type="button"
                role="switch"
                aria-checked={isStudioLayout}
                data-state={isStudioLayout ? "checked" : "unchecked"}
                aria-label="Studio layout"
                onClick={() => setIsStudioLayout(!isStudioLayout)}
                className="peer inline-flex shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none data-[state=unchecked]:bg-input h-5 w-9 data-[state=checked]:bg-foreground/80"
              >
                <span
                  data-state={isStudioLayout ? "checked" : "unchecked"}
                  className="pointer-events-none block h-4 w-4 rounded-full bg-background shadow-lg ring-0 transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0"
                />
              </button>
              Studio
            </label>
          </div>
        )}

        {/* Right Actions: Maximize Studio (when in Studio layout) + Collapse Insights Viewer */}
        <div className="flex shrink-0 items-center gap-1">
          {isStudioLayout && (
            <button
              type="button"
              onClick={() => setIsMaximized(!isMaximized)}
              aria-label="Maximize Studio"
              className="inline-flex cursor-pointer items-center justify-center rounded-sm text-sm font-medium transition-colors h-8 w-8 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
            >
              <MaximizeMapIcon size={16} strokeWidth={1.6} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar"
            className="inline-flex cursor-pointer items-center justify-center rounded-sm text-sm font-medium transition-colors h-8 w-8 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
          >
            <ChevronRightIcon size={18} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Main Map / 3D / Report / Embedded Studio Canvas Area */}
      <div className="flex-1 overflow-hidden relative">
        {isStudioLayout && (
          <div className="absolute inset-0 z-[2000] bg-background">
            <StudioWorkbench mode="embedded" />
          </div>
        )}
        {!isStudioLayout && insightsTab === "report" && (
          <div className="absolute inset-0 z-[1500]">
            <ReportViewer
              report={activeReport}
              isMaximized={isMaximized}
              onToggleMaximize={() => setIsMaximized((prev) => !prev)}
            />
          </div>
        )}
        <div
          className={`relative isolate h-full w-full ${
            isStudioLayout || insightsTab === "report"
              ? "invisible pointer-events-none"
              : ""
          }`}
        >
          <div className="flex w-full h-full justify-center items-center z-[1000]">
            <div className="relative w-full h-full overflow-hidden">
              {/* Actual MapLibre container */}
              <div
                ref={mapContainerRef}
                id="map"
                className="relative w-full h-full overflow-hidden"
              />

              {/* 3D View Loading Overlay (verbatim from pass2/dom/insights-3d-view.html) */}
              {insightsTab === "3d" && (
                <div
                  aria-hidden="false"
                  className="pointer-events-none absolute inset-0 z-10 transition-[opacity,visibility] duration-500 visible opacity-100"
                >
                  <div className="absolute inset-0 bg-background/95 bg-cover bg-center" />
                  <div className="absolute inset-x-0 flex justify-center px-4 inset-y-0 items-center">
                    <div
                      role="status"
                      aria-live="polite"
                      className="w-72 max-w-full rounded-lg border border-border bg-popover/95 px-3.5 py-3 text-popover-foreground shadow-lg backdrop-blur-sm"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="animate-spin rounded-full h-4 w-4 shrink-0 border-2 border-muted-foreground/30 border-t-muted-foreground"
                        />
                        <p className="min-w-0 flex-1 truncate text-sm font-medium">
                          Opening the 3D view
                        </p>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          2 of 4
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Starting the 3D engine
                      </p>
                      <div
                        role="progressbar"
                        aria-valuemax={100}
                        aria-valuemin={0}
                        aria-valuenow={13}
                        aria-label="3D view loading"
                        className="relative w-full overflow-hidden rounded-full mt-2.5 h-1.5 bg-muted"
                      >
                        <div
                          className="h-full w-full flex-1 bg-primary transition-all"
                          style={{ transform: "translateX(-87%)" }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Top-left Maximize Map button */}
              <button
                type="button"
                onClick={() => setIsMaximized(!isMaximized)}
                aria-label="Maximize map"
                className="absolute top-2 left-2 z-20 bg-background/80 p-1 text-foreground hover:bg-muted cursor-pointer transition-colors"
                style={{ borderRadius: "8px" }}
              >
                <MaximizeMapIcon size={21} strokeWidth={1.5} />
              </button>

              {/* ROI Drawing Mode Banner + Help Card */}
              {isROIDrawingActive && insightsTab === "map" && (
                <>
                  <div className="absolute top-2 left-1/2 -translate-x-1/2 z-[5000] max-w-[80%]">
                    <div className="bg-warning font-bold text-gray-900 text-center text-sm px-3 py-1.5 rounded-lg whitespace-nowrap flex items-center gap-2 shadow">
                      <div className="truncate">ROI Drawing Mode</div>
                    </div>
                  </div>

                  {showRoiHelp && (
                    <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
                      <div className="bg-background text-foreground border border-border px-6 py-3 rounded-xl shadow-lg animate-fade-in-down w-[25rem] max-w-[90vw] pointer-events-auto relative">
                        <button
                          type="button"
                          onClick={() => setShowRoiHelp(false)}
                          aria-label="Close help"
                          className="absolute top-2 right-2 rounded-sm p-1 text-muted-foreground hover:text-foreground hover:bg-foreground/10 transition-colors cursor-pointer"
                        >
                          <CloseIcon size={16} />
                        </button>
                        <p className="text-sm font-medium text-center mt-1">
                          Draw a Region of Interest (ROI)
                        </p>
                        <div className="mt-2 text-xs text-center text-muted-foreground">
                          <p>
                            Click and drag on the map to define your area of interest
                          </p>
                        </div>
                        <div className="mt-2 text-xs text-center text-muted-foreground border-t border-border pt-2">
                          <p>
                            Press <span className="font-semibold">Escape</span> key or
                            use the <span className="font-semibold">Cancel</span>{" "}
                            button to cancel the drawing
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Map Layers Slide-in Drawer (left) */}
              <div
                className={`absolute top-20 bottom-20 left-0 z-50 transition-transform duration-300 ${
                  layersDrawerOpen ? "translate-x-0" : "-translate-x-full"
                }`}
              >
                <div
                  className="relative h-full shadow-lg rounded-r-xl overflow-hidden bg-[hsl(var(--background-chat-area))] border-r border-[hsl(var(--sidebar-border))]"
                  style={{ width: "288px" }}
                >
                  <div className="flex flex-col w-full h-full">
                    <div
                      className="flex items-center justify-end gap-2 p-3 relative"
                      style={{
                        backgroundColor: "hsl(var(--background-sidebar))",
                      }}
                    >
                      <h2 className="text-sm font-medium text-foreground">
                        Map Layers
                      </h2>
                      <button
                        type="button"
                        onClick={() => setLayersDrawerOpen(false)}
                        className="inline-flex cursor-pointer items-center justify-center hover:bg-hover h-7 w-7 rounded-sm p-0 text-foreground hover:text-foreground/80"
                      >
                        <ChevronLeftIcon size={16} strokeWidth={2} />
                      </button>
                      <div
                        className="absolute bottom-0 left-0 right-0 h-px"
                        style={{
                          background:
                            "linear-gradient(to right, hsl(var(--sidebar-border)), hsl(var(--foreground) / 0.2), hsl(var(--sidebar-border)))",
                        }}
                      />
                    </div>

                    <div className="px-3 py-2">
                      <div className="relative">
                        <SearchIcon
                          size={14}
                          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                        />
                        <input
                          type="search"
                          placeholder="Search layers..."
                          aria-label="Search layers"
                          value={layerSearch}
                          onChange={(e) => setLayerSearch(e.target.value)}
                          className="flex w-full rounded-md border border-input bg-input-background px-3 py-2 text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring h-8 pl-8 text-sm"
                        />
                      </div>
                    </div>

                    {filteredLayers.length > 0 && (
                      <div className="flex items-center justify-between px-3 pb-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (chatId) {
                              setAllSessionLayersVisibility(chatId, !allVisible);
                            }
                          }}
                          className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap font-medium transition-colors hover:bg-[hsl(var(--hover))] h-7 rounded-sm px-2 text-xs text-muted-foreground hover:text-foreground"
                        >
                          {allVisible ? "Hide all" : "Show all"}
                        </button>
                        <span className="text-xs text-muted-foreground">
                          {filteredLayers.length}{" "}
                          {filteredLayers.length === 1 ? "layer" : "layers"}
                        </span>
                      </div>
                    )}

                    <div className="flex-1 overflow-y-auto custom-scrollbar">
                      {filteredLayers.length === 0 ? (
                        <div className="flex h-full items-center justify-center px-3 py-10 text-center text-sm text-muted-foreground">
                          {insightsTab === "3d"
                            ? "No raster or ROI layers available in 3D yet."
                            : "No layers yet."}
                        </div>
                      ) : (
                        <ul aria-label="Map layers, top layer first">
                          {filteredLayers.map((layer) => {
                            const legendExpanded = Boolean(
                              expandedLegendIds[layer.id]
                            );
                            const opacityOpen = opacityOpenLayerId === layer.id;
                            return (
                              <li key={layer.id}>
                                <div className="relative group select-none transition-all hover:bg-foreground/5">
                                  <div className="px-3 py-3 flex flex-col gap-1.5">
                                    {/* Row 1: 6-dot handle + Eye toggle + Scrollable title & timestamp */}
                                    <div className="flex items-center gap-2 min-w-0">
                                      <button
                                        type="button"
                                        aria-disabled={filteredLayers.length <= 1}
                                        aria-label={`Reorder ${layer.name}`}
                                        title={
                                          filteredLayers.length <= 1
                                            ? "Add another layer to reorder"
                                            : "Drag to reorder"
                                        }
                                        className={`flex shrink-0 items-center rounded-sm text-muted-foreground ${
                                          filteredLayers.length <= 1
                                            ? "cursor-not-allowed opacity-40"
                                            : "cursor-grab opacity-70 hover:opacity-100"
                                        }`}
                                      >
                                        <svg
                                          xmlns="http://www.w3.org/2000/svg"
                                          width="20"
                                          height="20"
                                          viewBox="0 0 24 24"
                                          fill="none"
                                          color="currentColor"
                                          strokeWidth="2.5"
                                          stroke="currentColor"
                                        >
                                          <path
                                            d="M16 6C16 6.55228 15.5523 7 15 7C14.4477 7 14 6.55228 14 6C14 5.44772 14.4477 5 15 5C15.5523 5 16 5.44772 16 6Z"
                                            stroke="currentColor"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeWidth="2.5"
                                          />
                                          <path
                                            d="M10 6C10 6.55228 9.55228 7 9 7C8.44772 7 8 6.55228 8 6C8 5.44772 8.44772 5 9 5C9.55228 5 10 5.44772 10 6Z"
                                            stroke="currentColor"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeWidth="2.5"
                                          />
                                          <path
                                            d="M16 18C16 18.5523 15.5523 19 15 19C14.4477 19 14 18.5523 14 18C14 17.4477 14.4477 17 15 17C15.5523 17 16 17.4477 16 18Z"
                                            stroke="currentColor"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeWidth="2.5"
                                          />
                                          <path
                                            d="M16 12C16 12.5523 15.5523 13 15 13C14.4477 13 14 12.5523 14 12C14 11.4477 14.4477 11 15 11C15.5523 11 16 11.4477 16 12Z"
                                            stroke="currentColor"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeWidth="2.5"
                                          />
                                          <path
                                            d="M10 18C10 18.5523 9.55228 19 9 19C8.44772 19 8 18.5523 8 18C8 17.4477 8.44772 17 9 17C9.55228 17 10 17.4477 10 18Z"
                                            stroke="currentColor"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeWidth="2.5"
                                          />
                                          <path
                                            d="M10 12C10 12.5523 9.55228 13 9 13C8.44772 13 8 12.5523 8 12C8 11.4477 8.44772 11 9 11C9.55228 11 10 11.4477 10 12Z"
                                            stroke="currentColor"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeWidth="2.5"
                                          />
                                        </svg>
                                      </button>

                                      <button
                                        type="button"
                                        aria-label={
                                          layer.visible
                                            ? `Hide ${layer.name}`
                                            : `Show ${layer.name}`
                                        }
                                        onClick={() => {
                                          if (chatId) {
                                            toggleSessionLayerVisibility(
                                              chatId,
                                              layer.id
                                            );
                                          }
                                        }}
                                        className={`inline-flex cursor-pointer items-center justify-center transition-colors hover:bg-[hsl(var(--hover))] h-7 w-7 rounded-sm p-0 shrink-0 ${
                                          layer.visible
                                            ? "text-muted-foreground hover:text-foreground/80"
                                            : "text-muted-foreground/40 hover:text-foreground/70"
                                        }`}
                                      >
                                        {layer.visible ? (
                                          <svg
                                            xmlns="http://www.w3.org/2000/svg"
                                            width="16"
                                            height="16"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            color="currentColor"
                                            strokeWidth="2"
                                            stroke="currentColor"
                                          >
                                            <path
                                              d="M21.544 11.045C21.848 11.4713 22 11.6845 22 12C22 12.3155 21.848 12.5287 21.544 12.955C20.1779 14.8706 16.6892 19 12 19C7.31078 19 3.8221 14.8706 2.45604 12.955C2.15201 12.5287 2 12.3155 2 12C2 11.6845 2.15201 11.4713 2.45604 11.045C3.8221 9.12944 7.31078 5 12 5C16.6892 5 20.1779 9.12944 21.544 11.045Z"
                                              stroke="currentColor"
                                              strokeWidth="2"
                                            />
                                            <path
                                              d="M15 12C15 10.3431 13.6569 9 12 9C10.3431 9 9 10.3431 9 12C9 13.6569 10.3431 15 12 15C13.6569 15 15 13.6569 15 12Z"
                                              stroke="currentColor"
                                              strokeWidth="2"
                                            />
                                          </svg>
                                        ) : (
                                          <svg
                                            xmlns="http://www.w3.org/2000/svg"
                                            width="16"
                                            height="16"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="2"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                          >
                                            <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                                            <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                                            <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                                            <line x1="2" x2="22" y1="2" y2="22" />
                                          </svg>
                                        )}
                                      </button>

                                      <div className="flex-1 min-w-0">
                                        <span className="text-sm font-medium text-foreground block overflow-x-auto whitespace-nowrap custom-scrollbar pb-1">
                                          {layer.name}
                                        </span>
                                        <p className="truncate text-xs text-muted-foreground">
                                          {layer.createdAt}
                                        </p>
                                      </div>
                                    </div>

                                    {/* Row 2: 4 Action Buttons (Zoom, Style/Opacity, Delete, Toggle legend) */}
                                    <div className="flex items-center gap-2 ml-11 transition-opacity relative">
                                      <button
                                        type="button"
                                        title="Zoom to layer"
                                        aria-label={`Zoom to ${layer.name}`}
                                        onClick={() => handleZoomToLayer(layer)}
                                        className="inline-flex cursor-pointer items-center justify-center transition-colors hover:bg-[hsl(var(--hover))] h-7 w-7 rounded-sm p-0 text-muted-foreground hover:text-foreground/80"
                                      >
                                        <svg
                                          xmlns="http://www.w3.org/2000/svg"
                                          width="16"
                                          height="16"
                                          viewBox="0 0 24 24"
                                          fill="none"
                                          color="currentColor"
                                          strokeWidth="2"
                                          stroke="currentColor"
                                        >
                                          <path
                                            d="M18.5016 19.1217L21 21.6217M20 15.1217C20 12.0842 17.5376 9.62173 14.5 9.62173C11.4624 9.62173 9 12.0842 9 15.1217C9 18.1593 11.4624 20.6217 14.5 20.6217C17.5376 20.6217 20 18.1593 20 15.1217Z"
                                            stroke="currentColor"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeWidth="2"
                                          />
                                          <path
                                            d="M14.5 13.1217V17.1217M16.5 15.1217H12.5"
                                            stroke="currentColor"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeWidth="2"
                                          />
                                          <path
                                            d="M10 3.62173H14M3 10.6217V14.6217M6.5 21.6217C4.567 21.6217 3 20.0547 3 18.1217M17.5 3.62173C19.433 3.62173 21 5.18873 21 7.12173M3 7.12173C3 5.18873 4.567 3.62173 6.5 3.62173"
                                            stroke="currentColor"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeWidth="2"
                                          />
                                        </svg>
                                      </button>

                                      <button
                                        type="button"
                                        title="Layer opacity & style"
                                        aria-label={`Style ${layer.name}`}
                                        onClick={() =>
                                          setOpacityOpenLayerId(
                                            opacityOpen ? null : layer.id
                                          )
                                        }
                                        className={`inline-flex cursor-pointer items-center justify-center transition-colors hover:bg-[hsl(var(--hover))] h-7 w-7 rounded-sm p-0 ${
                                          opacityOpen
                                            ? "bg-foreground/10 text-foreground"
                                            : "text-muted-foreground hover:text-foreground/80"
                                        }`}
                                      >
                                        <svg
                                          xmlns="http://www.w3.org/2000/svg"
                                          width="16"
                                          height="16"
                                          viewBox="0 0 24 24"
                                          fill="none"
                                          color="currentColor"
                                          strokeWidth="2"
                                          stroke="currentColor"
                                        >
                                          <path
                                            d="M22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22C12.8417 22 14 22.1163 14 21C14 20.391 13.6832 19.9212 13.3686 19.4544C12.9082 18.7715 12.4523 18.0953 13 17C13.6667 15.6667 14.7778 15.6667 16.4815 15.6667C17.3334 15.6667 18.3334 15.6667 19.5 15.5C21.601 15.1999 22 13.9084 22 12Z"
                                            stroke="currentColor"
                                            strokeWidth="2"
                                          />
                                          <circle
                                            cx="9.5"
                                            cy="8.5"
                                            r="1.5"
                                            stroke="currentColor"
                                            strokeWidth="2"
                                          />
                                          <circle
                                            cx="16.5"
                                            cy="9.5"
                                            r="1.5"
                                            stroke="currentColor"
                                            strokeWidth="2"
                                          />
                                          <path
                                            d="M7.125 15H7M7.25 15C7.25 15.1381 7.13807 15.25 7 15.25C6.86193 15.25 6.75 15.1381 6.75 15C6.75 14.8619 6.86193 14.75 7 14.75C7.13807 14.75 7.25 14.8619 7.25 15Z"
                                            stroke="currentColor"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeWidth="2"
                                          />
                                        </svg>
                                      </button>

                                      <button
                                        type="button"
                                        aria-label={`Delete ${layer.name}`}
                                        title={`Delete ${layer.name}`}
                                        onClick={() => {
                                          if (chatId) {
                                            removeSessionLayer(chatId, layer.id);
                                          }
                                        }}
                                        className="inline-flex cursor-pointer items-center justify-center transition-colors hover:bg-[hsl(var(--hover))] h-7 w-7 rounded-sm p-0 text-muted-foreground hover:text-red-600"
                                      >
                                        <svg
                                          xmlns="http://www.w3.org/2000/svg"
                                          width="16"
                                          height="16"
                                          viewBox="0 0 24 24"
                                          fill="none"
                                          color="currentColor"
                                          strokeWidth="2"
                                          stroke="currentColor"
                                        >
                                          <path
                                            d="M19.5 5.5L18.8803 15.5251C18.7219 18.0864 18.6428 19.3671 18.0008 20.2879C17.6833 20.7431 17.2747 21.1273 16.8007 21.416C15.8421 22 14.559 22 11.9927 22C9.42312 22 8.1383 22 7.17905 21.4149C6.7048 21.1257 6.296 20.7408 5.97868 20.2848C5.33688 19.3626 5.25945 18.0801 5.10461 15.5152L4.5 5.5"
                                            stroke="currentColor"
                                            strokeLinecap="round"
                                            strokeWidth="2"
                                          />
                                          <path
                                            d="M3 5.5H21M16.0557 5.5L15.3731 4.09173C14.9196 3.15626 14.6928 2.68852 14.3017 2.39681C14.215 2.3321 14.1231 2.27454 14.027 2.2247C13.5939 2 13.0741 2 12.0345 2C10.9688 2 10.436 2 9.99568 2.23412C9.8981 2.28601 9.80498 2.3459 9.71729 2.41317C9.32164 2.7167 9.10063 3.20155 8.65861 4.17126L8.05292 5.5"
                                            stroke="currentColor"
                                            strokeLinecap="round"
                                            strokeWidth="2"
                                          />
                                          <path
                                            d="M9.5 16.5L9.5 10.5"
                                            stroke="currentColor"
                                            strokeLinecap="round"
                                            strokeWidth="2"
                                          />
                                          <path
                                            d="M14.5 16.5L14.5 10.5"
                                            stroke="currentColor"
                                            strokeLinecap="round"
                                            strokeWidth="2"
                                          />
                                        </svg>
                                      </button>

                                      <button
                                        type="button"
                                        aria-label={`Toggle legend for ${layer.name}`}
                                        title={`Toggle legend for ${layer.name}`}
                                        onClick={() =>
                                          setExpandedLegendIds((prev) => ({
                                            ...prev,
                                            [layer.id]: !prev[layer.id],
                                          }))
                                        }
                                        className="justify-center whitespace-nowrap text-sm font-medium transition-colors hover:bg-[hsl(var(--hover))] cursor-pointer flex items-center gap-1 h-7 w-7 rounded-sm p-0 text-muted-foreground hover:text-foreground/80"
                                      >
                                        <svg
                                          xmlns="http://www.w3.org/2000/svg"
                                          width="16"
                                          height="16"
                                          viewBox="0 0 24 24"
                                          fill="none"
                                          color="currentColor"
                                          strokeWidth="2"
                                          stroke="currentColor"
                                          className={`transition-transform duration-200 ${
                                            legendExpanded ? "rotate-180" : ""
                                          }`}
                                        >
                                          <path
                                            d="M18 9.00005C18 9.00005 13.5811 15 12 15C10.4188 15 6 9 6 9"
                                            stroke="currentColor"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeWidth="2"
                                          />
                                        </svg>
                                      </button>
                                    </div>

                                    {/* Inline Opacity Slider (when palette button active) */}
                                    {opacityOpen && (
                                      <div className="ml-11 mt-1 rounded-md border border-border/70 bg-background/80 p-2">
                                        <div className="flex items-center justify-between text-[11px] text-muted-foreground mb-1">
                                          <span>Opacity</span>
                                          <span className="tabular-nums font-medium text-foreground">
                                            {Math.round(layer.opacity * 100)}%
                                          </span>
                                        </div>
                                        <input
                                          type="range"
                                          min={0}
                                          max={100}
                                          value={Math.round(layer.opacity * 100)}
                                          onChange={(e) => {
                                            if (chatId) {
                                              setSessionLayerOpacity(
                                                chatId,
                                                layer.id,
                                                Number(e.target.value) / 100
                                              );
                                            }
                                          }}
                                          className="w-full accent-foreground h-1.5 cursor-pointer"
                                        />
                                      </div>
                                    )}

                                    {/* Inline Expanded Class Legend */}
                                    {legendExpanded && layer.legend.length > 0 && (
                                      <div className="ml-11 mt-1.5 space-y-1 rounded-md border border-border/60 bg-background/60 p-2">
                                        {layer.legend.map((entry) => (
                                          <div
                                            key={entry.label}
                                            className="flex items-center justify-between gap-2 text-xs"
                                          >
                                            <div className="flex items-center gap-2 min-w-0">
                                              <span
                                                className="h-2.5 w-2.5 shrink-0 rounded-[2px] border border-black/15"
                                                style={{
                                                  backgroundColor: entry.color,
                                                }}
                                              />
                                              <span className="truncate text-foreground/85">
                                                {entry.label}
                                              </span>
                                            </div>
                                            {entry.share && (
                                              <span className="text-[11px] tabular-nums text-muted-foreground">
                                                {entry.share}
                                              </span>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>

                                  <div
                                    className="absolute bottom-0 left-0 right-0 h-px"
                                    style={{
                                      background:
                                        "linear-gradient(to right, transparent, hsl(var(--sidebar-border)), transparent)",
                                    }}
                                  />
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom-left Floating Legend Button & Legend Card (verbatim from pass4/dom/21-map-layers-populated-with-legend.html) */}
              {combinedLayers.length > 0 && insightsTab === "map" && (
                <div className="absolute bottom-10 left-2.5 z-[60] flex flex-col items-start gap-2">
                  {mapLegendOpen && (
                    <div
                      role="region"
                      aria-label="Map legend details"
                      className="w-60 max-h-72 overflow-y-auto custom-scrollbar rounded-xl border border-border/60 bg-background/90 p-3 text-xs shadow-xl backdrop-blur-xl"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-semibold text-foreground">
                          Legend
                        </span>
                        <button
                          type="button"
                          onClick={() => setMapLegendOpen(false)}
                          className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-[hsl(var(--hover))] hover:text-foreground"
                        >
                          <CloseIcon size={12} />
                        </button>
                      </div>
                      {combinedLayers
                        .filter((l) => l.visible && l.legend.length > 0)
                        .map((layer) => (
                          <div key={layer.id} className="space-y-1.5">
                            <p className="text-[11px] font-medium text-muted-foreground truncate">
                              {layer.name}
                            </p>
                            <div className="space-y-1">
                              {layer.legend.map((entry) => (
                                <div
                                  key={entry.label}
                                  className="flex items-center justify-between gap-2"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className="h-3 w-3 shrink-0 rounded-[3px] border border-black/15"
                                      style={{ backgroundColor: entry.color }}
                                    />
                                    <span className="truncate text-foreground/90">
                                      {entry.label}
                                    </span>
                                  </div>
                                  {entry.share && (
                                    <span className="tabular-nums text-muted-foreground">
                                      {entry.share}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                    </div>
                  )}

                  <button
                    type="button"
                    aria-label="Map legend"
                    aria-expanded={mapLegendOpen}
                    onClick={() => setMapLegendOpen((prev) => !prev)}
                    className="flex cursor-pointer items-center gap-1.5 rounded-full border border-border/50 bg-background/80 px-3 py-1.5 text-xs font-medium text-foreground shadow-[0_8px_30px_rgb(0,0,0,0.12)] ring-1 ring-black/5 backdrop-blur-xl transition-colors hover:bg-background dark:bg-background/70 dark:ring-white/5"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      color="currentColor"
                      strokeWidth="2"
                      stroke="currentColor"
                    >
                      <path
                        d="M8 5.5L20 5.5"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeWidth="2"
                      />
                      <path
                        d="M8 12.5L20 12.5"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeWidth="2"
                      />
                      <path
                        d="M8 19.5L20 19.5"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeWidth="2"
                      />
                      <path
                        d="M4.375 5.5H4.25M4.5 5.5C4.5 5.63807 4.38807 5.75 4.25 5.75C4.11193 5.75 4 5.63807 4 5.5C4 5.36193 4.11193 5.25 4.25 5.25C4.38807 5.25 4.5 5.36193 4.5 5.5Z"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                      />
                      <path
                        d="M4.375 12.5H4.25M4.5 12.5C4.5 12.6381 4.38807 12.75 4.25 12.75C4.11193 12.75 4 12.6381 4 12.5C4 12.3619 4.11193 12.25 4.25 12.25C4.38807 12.25 4.5 12.3619 4.5 12.5Z"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                      />
                      <path
                        d="M4.375 19.5H4.25M4.5 19.5C4.5 19.6381 4.38807 19.75 4.25 19.75C4.11193 19.75 4 19.6381 4 19.5C4 19.3619 4.11193 19.25 4.25 19.25C4.38807 19.25 4.5 19.3619 4.5 19.5Z"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                      />
                    </svg>
                    Legend
                  </button>
                </div>
              )}

              {/* Attribute Table Floating Panel */}
              {attrTableOpen && (
                <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-[1000] w-[520px] max-w-[92%] h-[200px]">
                  <section className="h-full w-full flex flex-col bg-background rounded-lg overflow-hidden shadow-md border border-border">
                    <div className="flex justify-between items-center bg-muted/50 px-3 py-2">
                      <span className="text-sm font-medium">Attribute Table</span>
                      <button
                        type="button"
                        onClick={() => setAttrTableOpen(false)}
                        className="inline-flex cursor-pointer items-center justify-center rounded-sm hover:bg-hover h-7 w-7 p-0"
                      >
                        <CloseIcon size={16} />
                      </button>
                    </div>
                    <div className="w-full px-2 pt-1">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled
                          className="flex items-center justify-between rounded-md border border-input bg-input-background px-3 py-2 disabled:cursor-not-allowed disabled:opacity-50 h-8 w-64 text-xs"
                        >
                          <span>No vector layers</span>
                          <ChevronDownIcon size={14} className="opacity-50" />
                        </button>
                        <button
                          type="button"
                          disabled
                          className="inline-flex items-center justify-center rounded-sm disabled:opacity-30 h-8 w-8 p-0 text-muted-foreground"
                        >
                          <ZoomToFeatureIcon size={16} strokeWidth={2} />
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-col grow overflow-hidden mt-1">
                      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
                        No vector layers on the map.
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {/* Address Search Overlay with Verbatim Suggestions Dropdown (01-map-address-search-suggestions.html) */}
              {addressSearchOpen && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-[10001] -mt-12 sm:-mt-16 md:-mt-20">
                  <div className="pointer-events-auto w-full max-w-[70%] sm:max-w-[60%] md:max-w-[50%] lg:max-w-[45%] xl:max-w-sm px-3 sm:px-4">
                    <div className="bg-background/95 backdrop-blur-sm rounded-lg shadow-xl border border-border p-4 w-full min-h-16">
                      <div className="relative">
                        <input
                          autoFocus
                          value={addressQuery}
                          onChange={(e) => setAddressQuery(e.target.value)}
                          placeholder="Enter an address"
                          className="flex h-10 rounded-md border border-input bg-input-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring w-full pl-10 pr-10"
                        />
                        <button
                          type="button"
                          className="cursor-pointer rounded-sm hover:bg-hover h-10 py-2 absolute inset-y-0 left-0 flex items-center px-2.5"
                        >
                          <SearchIcon size={16} className="text-foreground" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setAddressSearchOpen(false)}
                          className="cursor-pointer rounded-sm hover:bg-hover h-10 py-2 absolute inset-y-0 right-0 flex items-center px-2.5"
                        >
                          <CloseIcon size={16} className="text-foreground" />
                        </button>
                      </div>

                      {addressQuery.trim().length > 0 &&
                        addressSuggestions.length > 0 && (
                          <div className="relative">
                            <div className="absolute top-2 left-0 right-0 border border-border rounded-md bg-background z-10 max-h-60 overflow-y-auto shadow-md">
                              <ul>
                                {addressSuggestions.map((item, idx) => (
                                  <li
                                    key={`${item.title}-${item.subtitle}`}
                                    onClick={() => {
                                      setAddressQuery(
                                        `${item.title}, ${item.subtitle}`
                                      );
                                      setAddressSearchOpen(false);
                                      mapInstanceRef.current?.flyTo({
                                        center: item.center,
                                        zoom: item.zoom,
                                        duration: 900,
                                      });
                                    }}
                                    className={`cursor-pointer p-2 hover:bg-muted text-sm ${
                                      idx === 0 ? "bg-muted" : ""
                                    }`}
                                  >
                                    <div className="font-medium text-foreground">
                                      {item.title}
                                    </div>
                                    <div className="text-xs text-muted-foreground">
                                      {item.subtitle}
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        )}
                    </div>
                  </div>
                </div>
              )}

              {/* Bottom Center Floating 5-Button Map Dock */}
              {insightsTab === "map" && (
                <div className="pointer-events-none absolute inset-x-12 bottom-6 z-[10000] flex justify-center text-foreground">
                  {isROIDrawingActive ? (
                    <div className="pointer-events-auto relative flex h-fit w-fit -translate-y-px items-center justify-center gap-0.5 rounded-[20px] border border-foreground/10 bg-background/70 p-1 shadow-lg backdrop-blur-xl">
                      <button
                        type="button"
                        onClick={() => setIsROIDrawingActive(false)}
                        className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm transition-colors bg-destructive text-destructive-foreground h-9 px-3 font-medium rounded-sm hover:bg-red-600 dark:hover:bg-red-700"
                      >
                        Exit ROI Mode
                      </button>
                      <button
                        type="button"
                        onClick={() => setBasemapPickerOpen(!basemapPickerOpen)}
                        className="inline-flex cursor-pointer items-center justify-center h-10 w-10 rounded-sm transition-colors duration-150 text-foreground hover:bg-foreground/10"
                      >
                        <LayersStackIcon size={18} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddressSearchOpen(!addressSearchOpen)}
                        className="inline-flex cursor-pointer items-center justify-center h-10 w-10 rounded-sm transition-colors duration-150 text-foreground hover:bg-foreground/10"
                      >
                        <SearchIcon size={18} />
                      </button>
                    </div>
                  ) : (
                    <div
                      id="tour-map-toolbar"
                      className="pointer-events-auto relative flex h-fit w-fit -translate-y-px items-center justify-center gap-1 rounded-full border border-border/50 bg-background/80 px-3 py-1 shadow-[0_8px_30px_rgb(0,0,0,0.12)] ring-1 ring-black/5 backdrop-blur-xl dark:bg-background/70 dark:ring-white/5"
                    >
                      {/* Basemap Picker Popover */}
                      {basemapPickerOpen && (
                        <div
                          role="dialog"
                          aria-modal="false"
                          aria-label="Basemap options"
                          className="pointer-events-auto absolute bottom-full left-1/2 z-[13000] mb-3 w-60 -translate-x-1/2 rounded-2xl border border-foreground/10 bg-background/95 p-2.5 shadow-xl backdrop-blur-xl"
                        >
                          <div className="mb-2 flex items-center justify-between gap-2 pl-1">
                            <span className="text-[11px] font-medium uppercase tracking-wide text-foreground/55">
                              Basemap
                            </span>
                            <button
                              type="button"
                              aria-label="Close basemap picker"
                              onClick={() => setBasemapPickerOpen(false)}
                              className="inline-flex cursor-pointer items-center justify-center h-6 w-6 rounded-full text-foreground/60 hover:bg-foreground/10 hover:text-foreground"
                            >
                              <CloseIcon size={14} />
                            </button>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {BASEMAP_CARDS.map((bm) => {
                              const selected = basemapOption === bm.id;
                              return (
                                <button
                                  key={bm.id}
                                  type="button"
                                  aria-pressed={selected}
                                  title={bm.title}
                                  onClick={() => setBasemapOption(bm.id)}
                                  className={`group flex flex-col items-center gap-1.5 rounded-lg p-1 text-left transition-colors duration-150 ${
                                    selected
                                      ? "bg-foreground/10"
                                      : "hover:bg-foreground/5"
                                  }`}
                                >
                                  <span
                                    className={`relative block aspect-square w-full overflow-hidden rounded-md transition-all duration-150 ${
                                      selected
                                        ? "ring-2 ring-foreground/80"
                                        : "ring-1 ring-foreground/15 group-hover:ring-foreground/30"
                                    }`}
                                  >
                                    <span
                                      className="absolute inset-0 bg-cover bg-center bg-muted"
                                      style={{
                                        backgroundImage: `url("${bm.previewUrl}")`,
                                      }}
                                    />
                                    {selected && (
                                      <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-background/95 text-foreground shadow-sm">
                                        <CheckCircleIcon size={12} />
                                      </span>
                                    )}
                                  </span>
                                  <span
                                    className={`block w-full truncate text-center text-[11px] font-medium ${
                                      selected
                                        ? "text-foreground"
                                        : "text-foreground/75"
                                    }`}
                                  >
                                    {bm.label}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <button
                        id="tour-map-layers"
                        type="button"
                        aria-label="Map Layers"
                        onClick={() => setLayersDrawerOpen(!layersDrawerOpen)}
                        className={`inline-flex cursor-pointer items-center justify-center h-10 w-10 rounded-sm transition-colors duration-150 ${
                          layersDrawerOpen
                            ? "bg-foreground/15 text-foreground"
                            : "text-foreground hover:bg-foreground/10"
                        }`}
                      >
                        <HamburgerLinesIcon size={18} />
                      </button>

                      <button
                        id="tour-map-draw-roi"
                        type="button"
                        aria-label="Draw ROI"
                        onClick={() => {
                          setShowRoiHelp(true);
                          setIsROIDrawingActive(true);
                        }}
                        className="inline-flex cursor-pointer items-center justify-center h-10 w-10 rounded-sm transition-colors duration-150 text-foreground hover:bg-foreground/10"
                      >
                        <SelectRoiIcon size={18} />
                      </button>

                      <button
                        id="tour-map-toggle-basemap"
                        type="button"
                        aria-label="Basemap"
                        onClick={() => setBasemapPickerOpen(!basemapPickerOpen)}
                        className={`inline-flex cursor-pointer items-center justify-center h-10 w-10 rounded-sm transition-colors duration-150 ${
                          basemapPickerOpen
                            ? "bg-foreground/15 text-foreground"
                            : "text-foreground hover:bg-foreground/10"
                        }`}
                      >
                        <LayersStackIcon size={18} />
                      </button>

                      <button
                        id="tour-map-attribute-table"
                        type="button"
                        aria-label="Attribute Table"
                        onClick={() => setAttrTableOpen(!attrTableOpen)}
                        className={`inline-flex cursor-pointer items-center justify-center h-10 w-10 rounded-sm transition-colors duration-150 ${
                          attrTableOpen
                            ? "bg-foreground/15 text-foreground"
                            : "text-foreground hover:bg-foreground/10"
                        }`}
                      >
                        <AttributeTableIcon size={18} />
                      </button>

                      <button
                        id="tour-map-search-address"
                        type="button"
                        aria-label="Search address"
                        onClick={() => setAddressSearchOpen(!addressSearchOpen)}
                        className={`inline-flex cursor-pointer items-center justify-center h-10 w-10 rounded-sm transition-colors duration-150 ${
                          addressSearchOpen
                            ? "bg-foreground/15 text-foreground"
                            : "text-foreground hover:bg-foreground/10"
                        }`}
                      >
                        <SearchIcon size={18} />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
