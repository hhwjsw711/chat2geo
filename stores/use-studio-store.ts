"use client";

import { create } from "zustand";

export type StudioRibbonTab = "map" | "data" | "view";
export type StudioDockTab = "geoprocessing" | "jobs";
export type StudioMapTool = "explore" | "identify";
export type StudioBasemapId = "satellite" | "roadmap" | "hybrid";
export type StudioLayerKind = "vector" | "table" | "raster";

export interface StudioRasterData {
  width: number;
  height: number;
  /** Geographic WGS84 bounding box [west, south, east, north] for MapLibre overlay */
  bbox: [number, number, number, number];
  /** Row-major band 0 numeric grid (length = width * height) */
  values: number[];
  noData?: number;
  min: number;
  max: number;
  /** Pre-rendered PNG data URL for instant MapLibre image overlay */
  dataUrl?: string;
  /** Optional remote raster tile template (e.g. GEE tileUrl) */
  tileUrl?: string;
  /** Optional palette legend entries */
  legend?: Array<{ label: string; color: string; share?: string }>;
}

export interface StudioLayer {
  id: string;
  name: string;
  kind: StudioLayerKind;
  visible: boolean;
  opacity?: number;
  color: string;
  featureCount: number;
  geometryType?: string;
  /** Always stored in EPSG:4326 for MapLibre display */
  geojson?: GeoJSON.FeatureCollection;
  /** Optional projected GeoJSON in target CRS for accurate coordinate export */
  projectedGeojson?: GeoJSON.FeatureCollection;
  raster?: StudioRasterData;
  rows?: Array<Record<string, unknown>>;
  fields: string[];
  bbox?: [number, number, number, number];
  crs: string;
  sourceName?: string;
  addedAt: string;
}

export type StudioJobStatus = "running" | "completed" | "failed";

export interface StudioJob {
  id: string;
  title: string;
  category: "data" | "tool";
  status: StudioJobStatus;
  detail: string;
  createdAt: string;
  durationMs?: number;
  outputLayerId?: string;
}

export interface StudioIdentifiedFeature {
  lngLat: [number, number];
  layerId: string;
  layerName: string;
  properties: Record<string, unknown>;
}

interface StudioState {
  // Ribbon & tools
  ribbonTab: StudioRibbonTab;
  ribbonCollapsed: boolean;
  mapTool: StudioMapTool;
  mapReady: boolean;

  // Panes & layout
  compactLayout: boolean;
  contentsOpen: boolean;
  dockOpen: boolean;
  dockTab: StudioDockTab;
  attributeTableOpen: boolean;
  contentsWidthPct: number;
  dockWidthPct: number;

  // Basemap & status bar
  basemap: StudioBasemapId;
  basemapVisible: boolean;
  pointerCoords: { lat: number; lng: number } | null;
  scaleText: string;
  crsText: string;

  // Layers
  layers: StudioLayer[];
  selectedLayerId: string | null;

  // Geoprocessing & Jobs
  activeToolId: string | null;
  jobs: StudioJob[];

  // Modals & Identify
  assetsLibraryOpen: boolean;
  identifiedFeature: StudioIdentifiedFeature | null;

  // Actions
  setRibbonTab: (tab: StudioRibbonTab) => void;
  setRibbonCollapsed: (collapsed: boolean) => void;
  setMapTool: (tool: StudioMapTool) => void;
  setMapReady: (ready: boolean) => void;
  setCompactLayout: (compact: boolean) => void;
  setContentsOpen: (open: boolean) => void;
  setDockOpen: (open: boolean) => void;
  setDockTab: (tab: StudioDockTab) => void;
  setAttributeTableOpen: (open: boolean) => void;
  setContentsWidthPct: (pct: number) => void;
  setDockWidthPct: (pct: number) => void;
  resetLayout: (mode?: "full" | "embedded") => void;

  setBasemap: (basemap: StudioBasemapId) => void;
  setBasemapVisible: (visible: boolean) => void;
  setPointerCoords: (coords: { lat: number; lng: number } | null) => void;
  setScaleText: (scale: string) => void;
  setCrsText: (crs: string) => void;

  addLayer: (layer: StudioLayer) => void;
  removeLayer: (id: string) => void;
  toggleLayerVisibility: (id: string) => void;
  setLayerOpacity: (id: string, opacity: number) => void;
  moveLayer: (id: string, direction: "up" | "down") => void;
  reorderLayers: (activeId: string, overId: string) => void;
  setSelectedLayerId: (id: string | null) => void;

  setActiveToolId: (id: string | null) => void;
  openToolInDock: (toolId: string) => void;
  addJob: (job: StudioJob) => void;
  updateJob: (id: string, patch: Partial<StudioJob>) => void;

  setAssetsLibraryOpen: (open: boolean) => void;
  setIdentifiedFeature: (feature: StudioIdentifiedFeature | null) => void;
}

const LAYER_COLORS = [
  "#2563eb",
  "#059669",
  "#ea580c",
  "#7c3aed",
  "#0891b2",
  "#db2777",
  "#d97706",
];

export function nextLayerColor(count: number): string {
  return LAYER_COLORS[count % LAYER_COLORS.length];
}

export function isStudioCompactViewport(
  mode: "full" | "embedded" = "full"
): boolean {
  if (typeof window === "undefined") return false;
  if (mode === "embedded") {
    try {
      if (window.top && window.top !== window) {
        return window.top.innerWidth < 768;
      }
    } catch {
      return false;
    }
    return window.innerWidth < 480;
  }
  return window.innerWidth < 768;
}

export const useStudioStore = create<StudioState>((set) => ({
  ribbonTab: "map",
  ribbonCollapsed: false,
  mapTool: "explore",
  mapReady: false,

  compactLayout: false,
  contentsOpen: true,
  dockOpen: true,
  dockTab: "geoprocessing",
  attributeTableOpen: false,
  contentsWidthPct: 18,
  dockWidthPct: 25,

  basemap: "satellite",
  basemapVisible: true,
  pointerCoords: null,
  scaleText: "1:91,700,000",
  crsText: "WGS84 / 伪墨卡托投影",

  layers: [],
  selectedLayerId: null,

  activeToolId: null,
  jobs: [],

  assetsLibraryOpen: false,
  identifiedFeature: null,

  setRibbonTab: (ribbonTab) => set({ ribbonTab }),
  setRibbonCollapsed: (ribbonCollapsed) => set({ ribbonCollapsed }),
  setMapTool: (mapTool) =>
    set((s) => ({
      mapTool,
      identifiedFeature: mapTool === "explore" ? null : s.identifiedFeature,
    })),
  setMapReady: (mapReady) => set({ mapReady }),

  setCompactLayout: (compactLayout) =>
    set((s) => {
      if (s.compactLayout === compactLayout) return s;
      if (compactLayout) {
        return {
          compactLayout: true,
          contentsOpen: false,
          dockOpen: false,
        };
      }
      return { compactLayout: false };
    }),
  setContentsOpen: (contentsOpen) =>
    set((s) => ({
      contentsOpen,
      dockOpen: contentsOpen && s.compactLayout ? false : s.dockOpen,
    })),
  setDockOpen: (dockOpen) =>
    set((s) => ({
      dockOpen,
      contentsOpen: dockOpen && s.compactLayout ? false : s.contentsOpen,
    })),
  setDockTab: (dockTab) => set({ dockTab }),
  setAttributeTableOpen: (attributeTableOpen) => set({ attributeTableOpen }),
  setContentsWidthPct: (pct) =>
    set({ contentsWidthPct: Math.max(12, Math.min(35, pct)) }),
  setDockWidthPct: (pct) =>
    set({ dockWidthPct: Math.max(16, Math.min(48, pct)) }),
  resetLayout: (mode = "full") =>
    set((s) => {
      const compactLayout = isStudioCompactViewport(mode);
      return {
        compactLayout,
        ribbonCollapsed: false,
        contentsOpen: compactLayout ? false : mode === "full" || s.layers.length > 0,
        dockOpen: !compactLayout,
        dockTab: "geoprocessing",
        attributeTableOpen: false,
        contentsWidthPct: mode === "embedded" ? 22 : 18,
        dockWidthPct: mode === "embedded" ? (s.layers.length > 0 ? 34 : 38) : 25,
      };
    }),

  setBasemap: (basemap) => set({ basemap }),
  setBasemapVisible: (basemapVisible) => set({ basemapVisible }),
  setPointerCoords: (pointerCoords) => set({ pointerCoords }),
  setScaleText: (scaleText) => set({ scaleText }),
  setCrsText: (crsText) => set({ crsText }),

  addLayer: (layer) =>
    set((s) => ({
      layers: [layer, ...s.layers.filter((l) => l.id !== layer.id)],
      selectedLayerId: layer.id,
    })),
  removeLayer: (id) =>
    set((s) => {
      const remaining = s.layers.filter((l) => l.id !== id);
      return {
        layers: remaining,
        selectedLayerId:
          s.selectedLayerId === id ? remaining[0]?.id ?? null : s.selectedLayerId,
      };
    }),
  toggleLayerVisibility: (id) =>
    set((s) => ({
      layers: s.layers.map((l) =>
        l.id === id ? { ...l, visible: !l.visible } : l
      ),
    })),
  setLayerOpacity: (id, opacity) =>
    set((s) => ({
      layers: s.layers.map((l) =>
        l.id === id ? { ...l, opacity: Math.max(0, Math.min(1, opacity)) } : l
      ),
    })),
  moveLayer: (id, direction) =>
    set((s) => {
      const idx = s.layers.findIndex((l) => l.id === id);
      if (idx === -1) return s;
      const target = direction === "up" ? idx - 1 : idx + 1;
      if (target < 0 || target >= s.layers.length) return s;
      const next = [...s.layers];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return { layers: next };
    }),
  reorderLayers: (activeId, overId) =>
    set((s) => {
      const oldIdx = s.layers.findIndex((l) => l.id === activeId);
      const newIdx = s.layers.findIndex((l) => l.id === overId);
      if (oldIdx === -1 || newIdx === -1 || oldIdx === newIdx) return s;
      const next = [...s.layers];
      const [item] = next.splice(oldIdx, 1);
      next.splice(newIdx, 0, item);
      return { layers: next };
    }),
  setSelectedLayerId: (selectedLayerId) => set({ selectedLayerId }),

  setActiveToolId: (activeToolId) => set({ activeToolId }),
  openToolInDock: (toolId) =>
    set((s) => ({
      dockOpen: true,
      dockTab: "geoprocessing",
      activeToolId: toolId,
      contentsOpen: s.compactLayout ? false : s.contentsOpen,
    })),
  addJob: (job) => set((s) => ({ jobs: [job, ...s.jobs] })),
  updateJob: (id, patch) =>
    set((s) => ({
      jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)),
    })),

  setAssetsLibraryOpen: (assetsLibraryOpen) => set({ assetsLibraryOpen }),
  setIdentifiedFeature: (identifiedFeature) => set({ identifiedFeature }),
}));
