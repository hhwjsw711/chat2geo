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
import { useButtonsStore } from "@/stores/use-buttons-store";
import useROIStore from "@/features/maps/stores/use-roi-store";
import useMapLayersStore from "@/features/maps/stores/use-map-layer-store";
import StudioWorkbench from "@/components/studio/studio-workbench";

interface InsightsViewerProps {
  onClose: () => void;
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

export default function InsightsViewer({ onClose }: InsightsViewerProps) {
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

  const [layersDrawerOpen, setLayersDrawerOpen] = useState(false);
  const [layerSearch, setLayerSearch] = useState("");
  const [basemapPickerOpen, setBasemapPickerOpen] = useState(false);
  const [attrTableOpen, setAttrTableOpen] = useState(false);
  const [addressSearchOpen, setAddressSearchOpen] = useState(false);
  const [addressQuery, setAddressQuery] = useState("");
  const [showRoiHelp, setShowRoiHelp] = useState(true);
  const [isMaximized, setIsMaximized] = useState(false);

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

  const filteredLayers = (mapLayers || []).filter((l: any) =>
    (l.name || "").toLowerCase().includes(layerSearch.toLowerCase())
  );

  return (
    <div
      className={`h-full w-full shadow-xl flex flex-col transition-colors ${
        isMaximized ? "fixed inset-0 z-[5000]" : ""
      }`}
      style={{ backgroundColor: "hsl(var(--muted))" }}
    >
      {/* Top Toolbar (verbatim from 02-workspace-insights-open.html) */}
      <div
        className="flex h-12 shrink-0 items-center gap-3 px-3"
        style={{
          backgroundColor: "hsl(var(--muted))",
          borderBottom: "1px solid hsl(var(--sidebar-border))",
        }}
      >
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
                  insightsTab === "map" ? "translateX(0%)" : "translateX(100%)",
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

      {/* Main Map / 3D / Embedded Studio Canvas Area */}
      <div className="flex-1 overflow-hidden relative">
        {isStudioLayout && (
          <div className="absolute inset-0 z-[2000] bg-background">
            <StudioWorkbench mode="embedded" />
          </div>
        )}
        <div
          className={`relative isolate h-full w-full ${
            isStudioLayout ? "invisible pointer-events-none" : ""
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

                    <div className="flex-1 overflow-y-auto custom-scrollbar">
                      {filteredLayers.length === 0 ? (
                        <div className="flex h-full items-center justify-center px-3 py-10 text-center text-sm text-muted-foreground">
                          {insightsTab === "3d"
                            ? "No raster or ROI layers available in 3D yet."
                            : "No layers yet."}
                        </div>
                      ) : (
                        <div className="p-2 space-y-1">
                          {filteredLayers.map((layer: any) => (
                            <div
                              key={layer.id}
                              className="flex items-center justify-between rounded-md px-2.5 py-2 text-xs hover:bg-[hsl(var(--hover))]"
                            >
                              <span className="truncate font-medium">
                                {layer.name}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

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

              {/* Address Search Overlay */}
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
