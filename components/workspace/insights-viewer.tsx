"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import * as turf from "@turf/turf";
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Download,
  Globe,
  Layers,
  Ruler,
  Square,
  Pentagon,
  Check,
  Trash2,
  Mountain,
  RotateCcw,
  X,
} from "lucide-react";
import {
  AttributeTableIcon,
  CheckCircleIcon,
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
} from "@/components/icons/georetina-icons";
import { BasemapOption, useWorkspaceStore } from "@/stores/use-workspace-store";
import { useButtonsStore } from "@/stores/use-buttons-store";
import useROIStore from "@/features/maps/stores/use-roi-store";
import useMapLayersStore from "@/features/maps/stores/use-map-layer-store";
import { useStudioStore } from "@/stores/use-studio-store";
import EmbeddedStudioFrame from "@/components/studio/embedded-studio-frame";
import ReportViewer from "@/components/workspace/report-viewer";
import GooglePhotorealistic3D, {
  type Overlay3DLayer,
} from "@/components/workspace/google-photorealistic-3d";
import {
  AnalysisMapLayer,
  CENTRAL_PARK_LAYER,
  useChatAnalysisStore,
} from "@/stores/use-chat-analysis-store";
import { convertAnalysisLayerToStudioLayer } from "@/lib/studio-geoprocessing";
import {
  fetchViewportAttribution,
  formatAttributionHtml,
  getBasemapTileUrlTemplate,
  updateMapAttributionElement,
} from "@/lib/geospatial/basemap-attribution";

interface InsightsViewerProps {
  onClose: () => void;
  chatId?: string;
  initialLayersDrawerOpen?: boolean;
}

interface LegacyMapLayerLike {
  id?: string;
  name?: string;
  visible?: boolean;
  opacity?: number;
  type?: string;
  geojson?: GeoJSON.FeatureCollection;
  tileUrl?: string;
}

/** Central Park preset sample mosaic (ONLY used for the official Central Park preset layer id) */
function buildCentralParkPresetGeoJson(): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { className: "建设用地", sharePct: 68.62, color: "#C4281B", height: 42 },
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
      {
        type: "Feature",
        properties: { className: "水体", sharePct: 18.24, color: "#419BDF", height: 2 },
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
      {
        type: "Feature",
        properties: { className: "林地/乔木", sharePct: 12.92, color: "#397D49", height: 16 },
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
      {
        type: "Feature",
        properties: { className: "水体（水库）", sharePct: 2.1, color: "#419BDF", height: 2 },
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
      {
        type: "Feature",
        properties: { className: "草地", sharePct: 0.19, color: "#88B053", height: 4 },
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
    label: "卫星影像",
    title: "航空与卫星影像",
    previewUrl: "/api/services/google-maps/basemaps/satellite?z=6&x=18&y=24",
  },
  {
    id: "roadmap",
    label: "街道地图",
    title: "道路与地名标注",
    previewUrl: "/api/services/google-maps/basemaps/roadmap?z=6&x=18&y=24",
  },
  {
    id: "hybrid",
    label: "混合视图",
    title: "带标注的卫星影像",
    previewUrl: "/api/services/google-maps/basemaps/hybrid?z=6&x=18&y=24",
  },
];

const ATTRIBUTE_FIELD_LABELS: Record<string, string> = {
  id: "编号",
  name: "名称",
  source: "来源",
  geometry_type: "几何类型",
  area_km2: "面积 (km²)",
  className: "地类名称",
  sharePct: "占比 (%)",
  color: "颜色",
  height: "高度 (m)",
};

const ROI_SOURCE_DISPLAY_LABELS: Record<string, string> = {
  drawn: "手动绘制",
  generated: "系统生成",
  geocoded: "地名解析",
  uploaded: "本地上传",
  api: "API 导入",
  arcgis: "ArcGIS",
  attached: "已附加",
  google_drive: "Google Drive",
  onedrive: "Microsoft OneDrive",
  saved: "已保存",
};

const GEOMETRY_TYPE_DISPLAY_LABELS: Record<string, string> = {
  Polygon: "多边形",
  MultiPolygon: "多多边形",
  LineString: "折线",
  MultiLineString: "多折线",
  Point: "点",
  MultiPoint: "多点",
  GeometryCollection: "几何集合",
};

const LAND_COVER_CLASS_DISPLAY_LABELS: Record<string, string> = {
  "Built Area": "建设用地",
  Built: "建设用地",
  Water: "水体",
  "Water (Reservoir)": "水体（水库）",
  Trees: "林地/乔木",
  Grass: "草地",
  Crops: "耕地",
  "Flooded Vegetation": "淹没植被",
  "Shrub & Scrub": "灌丛",
  "Shrub and scrub": "灌丛",
  "Bare Ground": "裸地",
  Bare: "裸地",
  "Snow & Ice": "冰雪",
  "Snow and ice": "冰雪",
};

function formatAttributeDisplayValue(key: string, value: unknown): string {
  const raw = String(value ?? "");
  if (!raw) return "";
  if (key === "source") {
    return ROI_SOURCE_DISPLAY_LABELS[raw.trim().toLowerCase()] ?? raw;
  }
  if (key === "geometry_type") {
    return GEOMETRY_TYPE_DISPLAY_LABELS[raw] ?? raw;
  }
  if (key === "className") {
    return LAND_COVER_CLASS_DISPLAY_LABELS[raw] ?? raw;
  }
  return raw;
}

function sanitizeExportFilename(name: string, fallback: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, "_")
    .replace(/[^\w\u4e00-\u9fff.-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[_.-]+|[_.-]+$/g, "");
  return cleaned || fallback;
}

function buildRectangleRing(
  a: [number, number],
  b: [number, number]
): [number, number][] {
  const minLng = Math.min(a[0], b[0]);
  const maxLng = Math.max(a[0], b[0]);
  const minLat = Math.min(a[1], b[1]);
  const maxLat = Math.max(a[1], b[1]);
  return [
    [minLng, minLat],
    [maxLng, minLat],
    [maxLng, maxLat],
    [minLng, maxLat],
    [minLng, minLat],
  ];
}

function formatAreaMetric(areaM2: number, unitSystem: "metric" | "imperial"): string {
  if (unitSystem === "imperial") {
    const sqMi = areaM2 / 2_589_988.11;
    if (sqMi >= 0.1) return `${sqMi.toFixed(2)} 平方英里`;
    const acres = areaM2 / 4046.856;
    return `${acres.toFixed(1)} 英亩`;
  }
  const km2 = areaM2 / 1_000_000;
  if (km2 >= 0.1) return `${km2.toFixed(2)} km²`;
  const ha = areaM2 / 10_000;
  return `${ha.toFixed(2)} 公顷`;
}

function formatDistanceMetric(meters: number, unitSystem: "metric" | "imperial"): string {
  if (unitSystem === "imperial") {
    const miles = meters / 1609.344;
    if (miles >= 0.1) return `${miles.toFixed(2)} 英里`;
    return `${Math.round(meters * 3.28084).toLocaleString("zh-CN")} 英尺`;
  }
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters).toLocaleString("zh-CN")} m`;
}

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function InsightsViewer({
  onClose,
  chatId,
  initialLayersDrawerOpen = false,
}: InsightsViewerProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<maplibregl.Map | null>(null);
  const scaleControlRef = useRef<maplibregl.ScaleControl | null>(null);
  const syncedDynamicLayerIdsRef = useRef<string[]>([]);
  const syncedDynamicSourceIdsRef = useRef<string[]>([]);

  const insightsTab = useWorkspaceStore((s) => s.insightsTab);
  const setInsightsTab = useWorkspaceStore((s) => s.setInsightsTab);
  const isStudioLayout = useWorkspaceStore((s) => s.isStudioLayout);
  const setIsStudioLayout = useWorkspaceStore((s) => s.setIsStudioLayout);
  const basemapOption = useWorkspaceStore((s) => s.basemapOption);
  const setBasemapOption = useWorkspaceStore((s) => s.setBasemapOption);
  const unitSystem = useWorkspaceStore((s) => s.unitSystem);

  const isROIDrawingActive = useROIStore((s) => s.isROIDrawingActive);
  const setIsROIDrawingActive = useROIStore((s) => s.setIsROIDrawingActive);
  const roiGeometries = useROIStore((s) => s.roiGeometries);
  const addRoiGeometry = useROIStore((s) => s.addRoiGeometry);
  const removeRoiGeometry = useROIStore((s) => s.removeRoiGeometry);
  const setSelectedGeometryByName = useROIStore(
    (s) => s.setSelectedGeometryByName
  );
  const setIsRoiFinalized = useROIStore((s) => s.setIsRoiFinalized);

  // Hydrate persisted ROIs from backend on mount
  useEffect(() => {
    let active = true;
    fetch("/api/v1/roi-geometries")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const list = (data.roi_geometries ?? data.rois ?? data.data ?? []) as Array<{
          id?: string;
          name?: string;
          geometry?: GeoJSON.Geometry;
          source?: string;
        }>;
        for (const item of list) {
          if (item?.id && item?.name && item?.geometry) {
            const validSource =
              item.source === "drawn" ||
              item.source === "generated" ||
              item.source === "arcgis" ||
              item.source === "attached"
                ? item.source
                : "drawn";
            addRoiGeometry({
              id: item.id,
              name: item.name,
              geometry: item.geometry,
              source: validSource,
            });
          }
        }
      })
      .catch(() => {
        // Offline or unauthenticated
      });
    return () => {
      active = false;
    };
  }, [addRoiGeometry]);

  const mapLayers = useMapLayersStore((s) => s.mapLayers);
  const setMapCurrent = useMapLayersStore((s) => s.setMapCurrent);
  const setMapLoaded = useMapLayersStore((s) => s.setMapLoaded);

  const addStudioLayer = useStudioStore((s) => s.addLayer);
  const studioLayers = useStudioStore((s) => s.layers);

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
  const reorderLayerInSession = useChatAnalysisStore(
    (s) => s.reorderLayerInSession
  );
  const removeSessionLayer = useChatAnalysisStore(
    (s) => s.removeLayerFromSession
  );

  const activeSession = chatId ? sessions[chatId] : undefined;
  const sessionLayers = useMemo<AnalysisMapLayer[]>(
    () => activeSession?.layers ?? [],
    [activeSession]
  );
  const activeReport =
    activeSession?.reports.find((r) => r.id === activeReportId) ??
    activeSession?.reports[0] ??
    null;

  const [layersDrawerOpen, setLayersDrawerOpen] = useState(
    initialLayersDrawerOpen
  );
  useEffect(() => {
    if (initialLayersDrawerOpen) setLayersDrawerOpen(true);
  }, [initialLayersDrawerOpen]);

  const [layerSearch, setLayerSearch] = useState("");
  const [layersDrawerWidth, setLayersDrawerWidth] = useState<number>(288);
  const [mapPaneWidth, setMapPaneWidth] = useState<number>(0);
  const [activeLayerInfoOpen, setActiveLayerInfoOpen] = useState(false);
  const activeLayerInfoRef = useRef<HTMLDivElement | null>(null);
  const [expandedLegendIds, setExpandedLegendIds] = useState<
    Record<string, boolean>
  >({});
  const [opacityOpenLayerId, setOpacityOpenLayerId] = useState<string | null>(
    null
  );
  const [dragLayerIdx, setDragLayerIdx] = useState<number | null>(null);
  const [mapLegendOpen, setMapLegendOpen] = useState(false);
  const [basemapPickerOpen, setBasemapPickerOpen] = useState(false);

  const handleStartResizeLayersDrawer = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startX = e.clientX;
      const containerWidth = mapContainerRef.current?.clientWidth ?? 0;
      const maxWidth =
        containerWidth > 0 ? Math.min(460, containerWidth) : 460;
      const startWidth = Math.min(layersDrawerWidth, maxWidth);
      const onMouseMove = (moveEvt: MouseEvent) => {
        const currentContainerWidth = mapContainerRef.current?.clientWidth ?? 0;
        const currentMax =
          currentContainerWidth > 0
            ? Math.min(460, currentContainerWidth)
            : 460;
        const currentMin = Math.min(240, currentMax);
        const nextWidth = Math.max(
          currentMin,
          Math.min(currentMax, startWidth + (moveEvt.clientX - startX))
        );
        setLayersDrawerWidth(nextWidth);
      };
      const onMouseUp = () => {
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
      };
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    },
    [layersDrawerWidth]
  );
  const [attrTableOpen, setAttrTableOpen] = useState(false);
  const [attrLayerId, setAttrLayerId] = useState<string>("");
  const [attrSearch, setAttrSearch] = useState("");
  const [attrSortCol, setAttrSortCol] = useState<string | null>(null);
  const [attrSortAsc, setAttrSortAsc] = useState(true);
  const [addressSearchOpen, setAddressSearchOpen] = useState(false);
  const [addressQuery, setAddressQuery] = useState("");
  const [addressActiveIndex, setAddressActiveIndex] = useState(0);
  const [addressResolving, setAddressResolving] = useState(false);
  const addressSearchContainerRef = useRef<HTMLDivElement>(null);
  const [showRoiHelp, setShowRoiHelp] = useState(true);
  const [isMaximized, setIsMaximized] = useState(false);
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const [mapReady, setMapReady] = useState(false);

  // 3D Terrain, Global 3D Buildings & optional Google Photorealistic 3D state
  const [terrainExaggeration, setTerrainExaggeration] = useState<number>(1.5);
  const [show3DBuildings, setShow3DBuildings] = useState<boolean>(true);
  const [googleBasemapActive, setGoogleBasemapActive] = useState<boolean>(false);
  const [photorealistic3dAvailable, setPhotorealistic3dAvailable] =
    useState<boolean>(() =>
      (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "").trim().length > 0
    );
  const [threeDEngineMode, setThreeDEngineMode] = useState<
    "buildings" | "photorealistic"
  >("buildings");
  const [photo3DCamera, setPhoto3DCamera] = useState<{
    lat: number;
    lng: number;
    zoom: number;
    tilt: number;
    heading: number;
  }>({ lat: 42, lng: -92, zoom: 15, tilt: 60, heading: -17.6 });
  const [threeDCameraRevision, setThreeDCameraRevision] = useState<number>(0);
  const [buildings3DLoadingStep, setBuildings3DLoadingStep] = useState<number | null>(
    null
  );
  const mapReadyRef = useRef(mapReady);
  mapReadyRef.current = mapReady;
  const is3DModeRef = useRef(insightsTab === "3d");
  is3DModeRef.current = insightsTab === "3d";
  const appliedTabForMapRef = useRef<"map" | "3d" | "report" | null>(null);
  const hasExplicit3DCameraRef = useRef(false);
  const pendingMapFlyRef = useRef<{
    center: [number, number];
    zoom: number;
    bounds?: [[number, number], [number, number]];
  } | null>(null);
  const activeFlyTargetRef = useRef<{
    center: [number, number];
    zoom: number;
    bounds?: [[number, number], [number, number]];
  } | null>(null);
  const activeFlyTokenRef = useRef(0);

  // Map click Identify state
  const [identifiedMapFeature, setIdentifiedMapFeature] = useState<{
    lngLat: [number, number];
    layerName: string;
    properties: Record<string, unknown>;
  } | null>(null);

  // Real Draw ROI State
  const [roiDrawShape, setRoiDrawShape] = useState<"rectangle" | "polygon">(
    "rectangle"
  );
  const [roiVertices, setRoiVertices] = useState<[number, number][]>([]);
  const roiVerticesRef = useRef<[number, number][]>([]);
  roiVerticesRef.current = roiVertices;
  const [roiHoverPoint, setRoiHoverPoint] = useState<[number, number] | null>(
    null
  );
  const [pendingRoiPolygon, setPendingRoiPolygon] =
    useState<GeoJSON.Polygon | null>(null);
  const [pendingRoiName, setPendingRoiName] = useState<string>("");
  const [savingRoi, setSavingRoi] = useState(false);

  // Real Turf.js Measure Tool State
  const [measureMode, setMeasureMode] = useState<"off" | "distance" | "area">(
    "off"
  );
  const [measurePoints, setMeasurePoints] = useState<[number, number][]>([]);
  const [measureHoverPoint, setMeasureHoverPoint] = useState<
    [number, number] | null
  >(null);

  // Combine session layers + legacy mapLayers cleanly (no `any`)
  const combinedLayers = useMemo<AnalysisMapLayer[]>(() => {
    const extras: AnalysisMapLayer[] = (
      (mapLayers as unknown as LegacyMapLayerLike[]) || []
    )
      .filter((ml) => !sessionLayers.some((sl) => sl.id === ml.id))
      .map((ml) => {
        let bounds: [[number, number], [number, number]] = [
          [-180, -85],
          [180, 85],
        ];
        let center: [number, number] = [0, 20];
        if (ml.geojson && ml.geojson.features.length > 0) {
          try {
            const b = turf.bbox(ml.geojson);
            bounds = [
              [b[0], b[1]],
              [b[2], b[3]],
            ];
            center = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
          } catch {
            // keep default
          }
        }
        return {
          id: String(ml.id || ml.name || "layer"),
          name: String(ml.name || "地图图层"),
          createdAt: "会话图层",
          visible: ml.visible !== false,
          opacity: typeof ml.opacity === "number" ? ml.opacity : 0.85,
          kind: ml.type === "roi" || ml.geojson ? "vector" : "raster",
          center,
          zoom: 12,
          bounds,
          legend: [],
          geojson: ml.geojson,
          tileUrl: ml.tileUrl,
        };
      });
    return [...sessionLayers, ...extras];
  }, [sessionLayers, mapLayers]);

  // Initialize MapLibre map (unmounted while embedded Studio is active to prevent dual WebGL contexts)
  useEffect(() => {
    if (isStudioLayout || !mapContainerRef.current || mapInstanceRef.current) return;

    const probeCanvas = document.createElement("canvas");
    if (!probeCanvas.getContext("webgl2")) return;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: mapContainerRef.current,
        attributionControl: false,
        style: {
          version: 8,
          light: {
            anchor: "viewport",
            color: "#ffffff",
            intensity: 0.45,
            position: [1.15, 210, 30],
          },
          sources: {
            "google-satellite": {
              type: "raster",
              tiles: [getBasemapTileUrlTemplate("satellite")],
              tileSize: 256,
              maxzoom: 20,
            },
            "google-streets": {
              type: "raster",
              tiles: [getBasemapTileUrlTemplate("roadmap")],
              tileSize: 256,
              maxzoom: 20,
            },
            "google-hybrid": {
              type: "raster",
              tiles: [getBasemapTileUrlTemplate("hybrid")],
              tileSize: 256,
              maxzoom: 20,
            },
            "esri-labels": {
              type: "raster",
              tiles: [
                "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
              ],
              tileSize: 256,
              maxzoom: 17,
            },
            "georetina-dem": {
              type: "raster-dem",
              tiles: [
                "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
              ],
              encoding: "terrarium",
              tileSize: 256,
              maxzoom: 14,
            },
          },
          layers: [
            {
              id: "satellite-layer",
              type: "raster",
              source: "google-satellite",
              layout: { visibility: "visible" },
            },
            {
              id: "streets-layer",
              type: "raster",
              source: "google-streets",
              layout: { visibility: "none" },
            },
            {
              id: "hybrid-layer",
              type: "raster",
              source: "google-hybrid",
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
        maxPitch: 75,
      });
    } catch {
      return;
    }

    const scaleCtrl = new maplibregl.ScaleControl({
      maxWidth: 96,
      unit: unitSystem === "imperial" ? "imperial" : "metric",
    });
    scaleControlRef.current = scaleCtrl;
    map.addControl(scaleCtrl, "bottom-left");

    map.addControl(
      new maplibregl.AttributionControl({
        compact: false,
        customAttribution:
          '<span style="font-weight: 500;">Esri World Imagery / OpenStreetMap</span>',
      }),
      "bottom-right"
    );
    map.addControl(
      new maplibregl.NavigationControl({
        showCompass: true,
        showZoom: true,
        visualizePitch: true,
      }),
      "bottom-right"
    );

    map.on("load", () => {
      // Dedicated overlay sources for interactive ROI drawing, saved ROIs, and Turf Measure tool
      map.addSource("georetina-saved-rois", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "georetina-saved-rois-fill",
        type: "fill",
        source: "georetina-saved-rois",
        paint: { "fill-color": "#f59e0b", "fill-opacity": 0.12 },
      });
      map.addLayer({
        id: "georetina-saved-rois-outline",
        type: "line",
        source: "georetina-saved-rois",
        paint: {
          "line-color": "#f59e0b",
          "line-width": 2.2,
          "line-dasharray": [3, 2],
        },
      });

      map.addSource("georetina-draw-preview", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "georetina-draw-preview-fill",
        type: "fill",
        source: "georetina-draw-preview",
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": "#10b981", "fill-opacity": 0.2 },
      });
      map.addLayer({
        id: "georetina-draw-preview-line",
        type: "line",
        source: "georetina-draw-preview",
        paint: {
          "line-color": "#10b981",
          "line-width": 2.5,
          "line-dasharray": [2, 2],
        },
      });
      map.addLayer({
        id: "georetina-draw-preview-pts",
        type: "circle",
        source: "georetina-draw-preview",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": 5,
          "circle-color": "#ffffff",
          "circle-stroke-color": "#10b981",
          "circle-stroke-width": 2,
        },
      });

      map.addSource("georetina-measure", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "georetina-measure-fill",
        type: "fill",
        source: "georetina-measure",
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": "#3b82f6", "fill-opacity": 0.18 },
      });
      map.addLayer({
        id: "georetina-measure-line",
        type: "line",
        source: "georetina-measure",
        paint: {
          "line-color": "#3b82f6",
          "line-width": 2.5,
          "line-dasharray": [3, 2],
        },
      });
      map.addLayer({
        id: "georetina-measure-pts",
        type: "circle",
        source: "georetina-measure",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": 4.5,
          "circle-color": "#3b82f6",
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
        },
      });

      setMapLoaded(true);
      setMapReady(true);
    });

    mapInstanceRef.current = map;
    setMapCurrent(map);

    const syncMapPaneWidth = () => {
      const width = mapContainerRef.current?.clientWidth ?? 0;
      if (width > 0) {
        setMapPaneWidth((prev) => (prev === width ? prev : width));
      }
    };
    syncMapPaneWidth();

    const resizeObserver = new ResizeObserver(() => {
      syncMapPaneWidth();
      map.resize();
    });
    resizeObserver.observe(mapContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      scaleControlRef.current = null;
      syncedDynamicLayerIdsRef.current = [];
      syncedDynamicSourceIdsRef.current = [];
      setMapCurrent(null);
      setMapLoaded(false);
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStudioLayout]);

  // Dynamically update ScaleControl unit when unitSystem changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;
    try {
      if (scaleControlRef.current) {
        map.removeControl(scaleControlRef.current);
      }
      const nextScale = new maplibregl.ScaleControl({
        maxWidth: 96,
        unit: unitSystem === "imperial" ? "imperial" : "metric",
      });
      scaleControlRef.current = nextScale;
      map.addControl(nextScale, "bottom-left");
    } catch {
      // ignore
    }
  }, [unitSystem, mapReady]);

  // Sync basemap visibility (native Google satellite/roadmap/hybrid + fallback labels)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;
    try {
      if (map.getLayer("satellite-layer")) {
        map.setLayoutProperty(
          "satellite-layer",
          "visibility",
          basemapOption === "satellite" ? "visible" : "none"
        );
      }
      if (map.getLayer("streets-layer")) {
        map.setLayoutProperty(
          "streets-layer",
          "visibility",
          basemapOption === "roadmap" ? "visible" : "none"
        );
      }
      if (map.getLayer("hybrid-layer")) {
        map.setLayoutProperty(
          "hybrid-layer",
          "visibility",
          basemapOption === "hybrid" ? "visible" : "none"
        );
      }
      if (map.getLayer("hybrid-labels-layer")) {
        map.setLayoutProperty(
          "hybrid-labels-layer",
          "visibility",
          basemapOption === "hybrid" && !googleBasemapActive ? "visible" : "none"
        );
      }
    } catch {
      // style hydrating
    }
  }, [basemapOption, mapReady, googleBasemapActive]);

  // Sync live viewport attribution (Google Maps copyright or fallback) + detect 3D capability
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let controller: AbortController | null = null;

    const refreshAttribution = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        controller?.abort();
        controller = new AbortController();
        const resp = await fetchViewportAttribution(
          map,
          basemapOption,
          controller.signal
        );
        if (!resp) return;
        setGoogleBasemapActive(resp.provider === "google");
        setPhotorealistic3dAvailable(Boolean(resp.photorealistic3dEnabled));
        updateMapAttributionElement(
          mapContainerRef.current,
          formatAttributionHtml(resp)
        );
      }, 250);
    };

    refreshAttribution();
    map.on("moveend", refreshAttribution);
    return () => {
      if (timer) clearTimeout(timer);
      controller?.abort();
      map.off("moveend", refreshAttribution);
    };
  }, [basemapOption, mapReady]);

  const runMapFlyTarget = useCallback(
    (
      map: maplibregl.Map,
      target: {
        center: [number, number];
        zoom: number;
        bounds?: [[number, number], [number, number]];
      },
      pitchOpt: { pitch?: number; bearing?: number }
    ) => {
      const token = ++activeFlyTokenRef.current;
      try {
        map.stop();
        activeFlyTargetRef.current = target;
        map.once("moveend", () => {
          if (activeFlyTokenRef.current === token) {
            activeFlyTargetRef.current = null;
          }
        });
        if (
          target.bounds &&
          Number.isFinite(target.bounds[0][0]) &&
          Number.isFinite(target.bounds[0][1]) &&
          Number.isFinite(target.bounds[1][0]) &&
          Number.isFinite(target.bounds[1][1]) &&
          (target.bounds[0][0] !== target.bounds[1][0] ||
            target.bounds[0][1] !== target.bounds[1][1])
        ) {
          map.fitBounds(target.bounds, {
            padding: 64,
            duration: 900,
            maxZoom: 16,
            ...pitchOpt,
          });
        } else {
          map.flyTo({
            center: target.center,
            zoom: target.zoom,
            duration: 900,
            ...pitchOpt,
          });
        }
      } catch {
        if (activeFlyTokenRef.current === token) {
          activeFlyTargetRef.current = null;
        }
      }
    },
    []
  );

  // Real 3D Terrain + Global 3D Buildings (OpenFreeMap fill-extrusion) + Camera Pitch toggle
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;
    const prevAppliedTab = appliedTabForMapRef.current;
    appliedTabForMapRef.current = insightsTab;
    const entered3D = insightsTab === "3d" && prevAppliedTab !== "3d";
    const enteredMap = insightsTab === "map" && prevAppliedTab !== "map";

    try {
      if (insightsTab === "3d") {
        // Lazily register OpenFreeMap global vector source + 3D buildings layer on first 3D activation
        if (!map.getSource("openfreemap-buildings")) {
          map.addSource("openfreemap-buildings", {
            type: "vector",
            url: "https://tiles.openfreemap.org/planet",
          });
        }
        if (!map.getLayer("3d-buildings-extrusion")) {
          const beforeId = map.getLayer("georetina-saved-rois-fill")
            ? "georetina-saved-rois-fill"
            : undefined;
          map.addLayer(
            {
              id: "3d-buildings-extrusion",
              source: "openfreemap-buildings",
              "source-layer": "building",
              type: "fill-extrusion",
              minzoom: 13,
              filter: ["!=", ["get", "hide_3d"], true],
              layout: {
                visibility: show3DBuildings ? "visible" : "none",
              },
              paint: {
                "fill-extrusion-color": [
                  "interpolate",
                  ["linear"],
                  ["coalesce", ["get", "render_height"], 10],
                  0,
                  "#d6dce5",
                  40,
                  "#b7c4d6",
                  120,
                  "#8da4c4",
                  260,
                  "#6788b5",
                ],
                "fill-extrusion-height": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  13,
                  0,
                  14.5,
                  ["coalesce", ["get", "render_height"], 12],
                ],
                "fill-extrusion-base": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  13,
                  0,
                  14.5,
                  ["coalesce", ["get", "render_min_height"], 0],
                ],
                "fill-extrusion-opacity": 0.86,
              },
            },
            beforeId
          );
        } else {
          map.setLayoutProperty(
            "3d-buildings-extrusion",
            "visibility",
            show3DBuildings ? "visible" : "none"
          );
        }

        if (map.getSource("georetina-dem")) {
          map.setTerrain({
            source: "georetina-dem",
            exaggeration: terrainExaggeration,
          });
        }

        const pendingFly = pendingMapFlyRef.current;
        if (pendingFly) {
          pendingMapFlyRef.current = null;
          runMapFlyTarget(map, pendingFly, { pitch: 60, bearing: -17.6 });
        } else if (entered3D && activeFlyTargetRef.current) {
          // Continue in-flight flyTo destination while smoothly tilting into 3D
          runMapFlyTarget(map, activeFlyTargetRef.current, {
            pitch: 60,
            bearing: -17.6,
          });
        } else {
          if (
            entered3D &&
            !hasExplicit3DCameraRef.current &&
            !activeFlyTargetRef.current
          ) {
            const c = map.getCenter();
            setPhoto3DCamera({
              lat: c.lat,
              lng: c.lng,
              zoom: map.getZoom(),
              tilt: 60,
              heading: -17.6,
            });
          }

          if (entered3D && (map.getPitch() < 20 || map.isMoving())) {
            map.easeTo({
              pitch: 60,
              bearing: -17.6,
              duration: 700,
            });
          }
        }
      } else if (insightsTab === "map") {
        hasExplicit3DCameraRef.current = false;
        if (map.getLayer("3d-buildings-extrusion")) {
          map.setLayoutProperty("3d-buildings-extrusion", "visibility", "none");
        }
        map.setTerrain(null);
        setThreeDEngineMode("buildings");
        const pendingFly = pendingMapFlyRef.current;
        if (pendingFly) {
          pendingMapFlyRef.current = null;
          runMapFlyTarget(map, pendingFly, { pitch: 0, bearing: 0 });
        } else if (
          (enteredMap || prevAppliedTab === "3d") &&
          activeFlyTargetRef.current
        ) {
          // Continue in-flight flyTo destination while returning flat to 2D
          runMapFlyTarget(map, activeFlyTargetRef.current, {
            pitch: 0,
            bearing: 0,
          });
        } else if (
          (enteredMap && prevAppliedTab === "3d") ||
          map.getPitch() > 0 ||
          Math.abs(map.getBearing()) > 0.1
        ) {
          map.easeTo({
            pitch: 0,
            bearing: 0,
            duration: 500,
          });
        }
      }
    } catch {
      // terrain / 3d buildings transition safe guard
    }
  }, [
    insightsTab,
    terrainExaggeration,
    show3DBuildings,
    mapReady,
    runMapFlyTarget,
  ]);

  // Structural key excludes opacity & visibility so slider drag / eye toggle updates in-place without tearing down raster tiles
  const is3DMode = insightsTab === "3d";
  const combinedLayersRef = useRef(combinedLayers);
  combinedLayersRef.current = combinedLayers;
  const structuralLayerKey = useMemo(
    () =>
      combinedLayers
        .map(
          (l) =>
            `${l.id}|${l.tileUrl ?? ""}|${l.geojson?.features?.length ?? 0}|${
              l.bounds ? l.bounds.flat().join(",") : ""
            }`
        )
        .join("::"),
    [combinedLayers]
  );

  // 1) Structural sync: add/remove/reorder sources & layers ONLY when layer topology changes (never on 2D/3D switch or opacity/eye edits)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;

    try {
      // Remove previously rendered dynamic layers & sources
      for (const lid of syncedDynamicLayerIdsRef.current) {
        if (map.getLayer(lid)) map.removeLayer(lid);
      }
      for (const sid of syncedDynamicSourceIdsRef.current) {
        if (map.getSource(sid)) map.removeSource(sid);
      }

      const nextLayerIds: string[] = [];
      const nextSourceIds: string[] = [];
      const anchorLayerId = map.getLayer("georetina-saved-rois-fill")
        ? "georetina-saved-rois-fill"
        : undefined;

      // Render bottom-to-top so combinedLayers[0] appears on top
      const ordered = [...combinedLayersRef.current].reverse();
      const currently3D = is3DModeRef.current;

      for (const layer of ordered) {
        const vis = layer.visible ? "visible" : "none";
        const safeId = layer.id.replace(/[^a-zA-Z0-9_-]/g, "_");

        if (layer.tileUrl) {
          const rSrc = `dyn-raster-src-${safeId}`;
          const rLayer = `dyn-raster-lyr-${safeId}`;
          map.addSource(rSrc, {
            type: "raster",
            tiles: [layer.tileUrl],
            tileSize: 256,
          });
          map.addLayer(
            {
              id: rLayer,
              type: "raster",
              source: rSrc,
              layout: { visibility: vis },
              paint: { "raster-opacity": layer.opacity },
            },
            anchorLayerId
          );
          nextSourceIds.push(rSrc);
          nextLayerIds.push(rLayer);
        } else {
          const layerGeoJson =
            layer.geojson && layer.geojson.features.length > 0
              ? layer.geojson
              : layer.id === CENTRAL_PARK_LAYER.id
              ? buildCentralParkPresetGeoJson()
              : null;

          if (layerGeoJson) {
            const vSrc = `dyn-vec-src-${safeId}`;
            const vFill = `dyn-vec-fill-${safeId}`;
            const vExt = `dyn-vec-ext-${safeId}`;
            const vLine = `dyn-vec-line-${safeId}`;
            const vCircle = `dyn-vec-circle-${safeId}`;

            map.addSource(vSrc, {
              type: "geojson",
              data: layerGeoJson,
            });
            nextSourceIds.push(vSrc);

            // Add BOTH 2D fill and 3D fill-extrusion once so toggling 2D <-> 3D only flips layout visibility in-place
            map.addLayer(
              {
                id: vFill,
                type: "fill",
                source: vSrc,
                filter: ["==", ["geometry-type"], "Polygon"],
                layout: {
                  visibility: layer.visible && !currently3D ? "visible" : "none",
                },
                paint: {
                  "fill-color": ["coalesce", ["get", "color"], "#397D49"],
                  "fill-opacity": layer.opacity,
                },
              },
              anchorLayerId
            );
            map.addLayer(
              {
                id: vExt,
                type: "fill-extrusion",
                source: vSrc,
                filter: ["==", ["geometry-type"], "Polygon"],
                layout: {
                  visibility: layer.visible && currently3D ? "visible" : "none",
                },
                paint: {
                  "fill-extrusion-color": [
                    "coalesce",
                    ["get", "color"],
                    "#397D49",
                  ],
                  "fill-extrusion-height": [
                    "coalesce",
                    ["get", "height"],
                    28,
                  ],
                  "fill-extrusion-base": 0,
                  "fill-extrusion-opacity": Math.min(0.88, layer.opacity),
                },
              },
              anchorLayerId
            );
            nextLayerIds.push(vFill, vExt);

            map.addLayer(
              {
                id: vLine,
                type: "line",
                source: vSrc,
                filter: ["==", ["geometry-type"], "LineString"],
                layout: { visibility: vis },
                paint: {
                  "line-color": ["coalesce", ["get", "color"], "#2563eb"],
                  "line-width": 2.5,
                  "line-opacity": layer.opacity,
                },
              },
              anchorLayerId
            );
            map.addLayer(
              {
                id: vCircle,
                type: "circle",
                source: vSrc,
                filter: ["==", ["geometry-type"], "Point"],
                layout: { visibility: vis },
                paint: {
                  "circle-radius": 5,
                  "circle-color": ["coalesce", ["get", "color"], "#2563eb"],
                  "circle-stroke-color": "#ffffff",
                  "circle-stroke-width": 1.5,
                  "circle-opacity": layer.opacity,
                },
              },
              anchorLayerId
            );
            nextLayerIds.push(vLine, vCircle);
          }
        }

        // ROI bounding box outline for each layer
        if (layer.bounds) {
          const [[w, s], [e, n]] = layer.bounds;
          if (w > -179 && e < 179 && s > -84 && n < 84) {
            const bSrc = `dyn-box-src-${safeId}`;
            const bLyr = `dyn-box-lyr-${safeId}`;
            map.addSource(bSrc, {
              type: "geojson",
              data: {
                type: "FeatureCollection",
                features: [
                  {
                    type: "Feature",
                    properties: { name: layer.name },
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
              },
            });
            map.addLayer(
              {
                id: bLyr,
                type: "line",
                source: bSrc,
                layout: { visibility: vis },
                paint: {
                  "line-color": "#ffffff",
                  "line-width": 1.75,
                  "line-opacity": 0.9,
                },
              },
              anchorLayerId
            );
            nextSourceIds.push(bSrc);
            nextLayerIds.push(bLyr);
          }
        }
      }

      syncedDynamicLayerIdsRef.current = nextLayerIds;
      syncedDynamicSourceIdsRef.current = nextSourceIds;
    } catch {
      // style transitioning
    }
  }, [mapReady, structuralLayerKey]);

  // 2) In-place opacity, visibility & 2D/3D polygon mode sync (never tears down raster tile sources)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;
    try {
      for (const layer of combinedLayers) {
        const vis = layer.visible ? "visible" : "none";
        const safeId = layer.id.replace(/[^a-zA-Z0-9_-]/g, "_");
        const rLayer = `dyn-raster-lyr-${safeId}`;
        if (map.getLayer(rLayer)) {
          map.setLayoutProperty(rLayer, "visibility", vis);
          map.setPaintProperty(rLayer, "raster-opacity", layer.opacity);
        }
        const vFill = `dyn-vec-fill-${safeId}`;
        if (map.getLayer(vFill)) {
          map.setLayoutProperty(
            vFill,
            "visibility",
            layer.visible && !is3DMode ? "visible" : "none"
          );
          map.setPaintProperty(vFill, "fill-opacity", layer.opacity);
        }
        const vExt = `dyn-vec-ext-${safeId}`;
        if (map.getLayer(vExt)) {
          map.setLayoutProperty(
            vExt,
            "visibility",
            layer.visible && is3DMode ? "visible" : "none"
          );
          map.setPaintProperty(
            vExt,
            "fill-extrusion-opacity",
            Math.min(0.88, layer.opacity)
          );
        }
        const vLine = `dyn-vec-line-${safeId}`;
        if (map.getLayer(vLine)) {
          map.setLayoutProperty(vLine, "visibility", vis);
          map.setPaintProperty(vLine, "line-opacity", layer.opacity);
        }
        const vCircle = `dyn-vec-circle-${safeId}`;
        if (map.getLayer(vCircle)) {
          map.setLayoutProperty(vCircle, "visibility", vis);
          map.setPaintProperty(vCircle, "circle-opacity", layer.opacity);
        }
        const bLyr = `dyn-box-lyr-${safeId}`;
        if (map.getLayer(bLyr)) {
          map.setLayoutProperty(bLyr, "visibility", vis);
        }
      }
    } catch {
      // ignore mid-transition
    }
  }, [mapReady, combinedLayers, is3DMode]);

  // Sync saved ROIs to map overlay
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("georetina-saved-rois") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!src) return;
    const features: GeoJSON.Feature[] = roiGeometries
      .filter((r) => r.geometry)
      .map((r) => ({
        type: "Feature",
        properties: { id: r.id, name: r.name, source: r.source },
        geometry: r.geometry as GeoJSON.Geometry,
      }));
    src.setData({ type: "FeatureCollection", features });
  }, [roiGeometries, mapReady]);

  const flyMapAnd3DTo = useCallback(
    (
      center: [number, number],
      zoom: number,
      bounds?: [[number, number], [number, number]]
    ) => {
      if (is3DModeRef.current || !mapReadyRef.current) {
        hasExplicit3DCameraRef.current = true;
      }
      const map = mapInstanceRef.current;
      if (map && mapReadyRef.current) {
        pendingMapFlyRef.current = null;
        const pitchOpt =
          is3DModeRef.current && map.getPitch() < 20
            ? { pitch: 60, bearing: -17.6 }
            : {};
        runMapFlyTarget(map, { center, zoom, bounds }, pitchOpt);
      } else {
        pendingMapFlyRef.current = { center, zoom, bounds };
      }
      setPhoto3DCamera((prev) => ({
        ...prev,
        lng: center[0],
        lat: center[1],
        zoom: Math.max(4, Math.min(18, zoom)),
      }));
      setThreeDCameraRevision((r) => r + 1);
    },
    [runMapFlyTarget]
  );

  // Fly ONLY when focusedLayerId explicitly changes or a genuinely NEW analysis layer is added (never on reorder/delete/opacity)
  const sessionLayersRef = useRef(sessionLayers);
  sessionLayersRef.current = sessionLayers;
  const seenLayerIdsRef = useRef<Set<string>>(new Set());
  const prevFocusedLayerIdRef = useRef<string | null>(null);
  const layerIdsSignature = useMemo(
    () => sessionLayers.map((l) => l.id).join(","),
    [sessionLayers]
  );

  useEffect(() => {
    if (!mapReady && insightsTab !== "3d") return;
    const layersSnapshot = sessionLayersRef.current;
    const newlyAdded = layersSnapshot.find(
      (l) => !seenLayerIdsRef.current.has(l.id)
    );
    // Sync seen set with current IDs (keep history of existing IDs so reorder/delete doesn't re-trigger)
    for (const l of layersSnapshot) {
      seenLayerIdsRef.current.add(l.id);
    }

    const focusChanged =
      Boolean(focusedLayerId) && focusedLayerId !== prevFocusedLayerIdRef.current;
    prevFocusedLayerIdRef.current = focusedLayerId;

    const target = focusChanged
      ? layersSnapshot.find((l) => l.id === focusedLayerId)
      : newlyAdded;
    if (!target) return;
    flyMapAnd3DTo(target.center, target.zoom);
  }, [mapReady, insightsTab, focusedLayerId, layerIdsSignature, flyMapAnd3DTo]);

  // Real Interactive Draw ROI Map Event Handlers
  const cancelRoiDrawing = useCallback(() => {
    roiVerticesRef.current = [];
    setRoiVertices([]);
    setRoiHoverPoint(null);
    setPendingRoiPolygon(null);
    setPendingRoiName("");
    setIsROIDrawingActive(false);
  }, [setIsROIDrawingActive]);

  const finishPolygonRoi = useCallback(
    (pts: [number, number][]) => {
      // Remove consecutive duplicate / near-identical vertices (e.g. from double-click firing two click events)
      const deduped: [number, number][] = [];
      for (const p of pts) {
        const last = deduped[deduped.length - 1];
        if (
          !last ||
          Math.abs(last[0] - p[0]) > 1e-6 ||
          Math.abs(last[1] - p[1]) > 1e-6
        ) {
          deduped.push(p);
        }
      }
      if (deduped.length < 3) return;
      const closed: [number, number][] = [...deduped, deduped[0]];
      const poly: GeoJSON.Polygon = {
        type: "Polygon",
        coordinates: [closed],
      };
      setPendingRoiPolygon(poly);
      setPendingRoiName(`研究区 ${roiGeometries.length + 1}`);
      setRoiHoverPoint(null);
    },
    [roiGeometries.length]
  );

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;

    const canvas = map.getCanvas();
    if (isROIDrawingActive && !pendingRoiPolygon) {
      canvas.style.cursor = "crosshair";
      map.doubleClickZoom.disable();
    } else if (measureMode !== "off") {
      canvas.style.cursor = "crosshair";
      map.doubleClickZoom.disable();
    } else {
      canvas.style.cursor = "";
      map.doubleClickZoom.enable();
    }

    const onClick = (e: maplibregl.MapMouseEvent) => {
      const pt: [number, number] = [e.lngLat.lng, e.lngLat.lat];

      if (isROIDrawingActive && !pendingRoiPolygon) {
        if (roiDrawShape === "rectangle") {
          const prev = roiVerticesRef.current;
          if (prev.length === 0) {
            roiVerticesRef.current = [pt];
            setRoiVertices([pt]);
          } else {
            const ring = buildRectangleRing(prev[0], pt);
            const next = [prev[0], pt];
            roiVerticesRef.current = next;
            setRoiVertices(next);
            setPendingRoiPolygon({ type: "Polygon", coordinates: [ring] });
            setPendingRoiName(`研究区 ${roiGeometries.length + 1}`);
            setRoiHoverPoint(null);
          }
        } else {
          const prev = roiVerticesRef.current;
          const last = prev[prev.length - 1];
          if (
            !last ||
            Math.abs(last[0] - pt[0]) >= 1e-6 ||
            Math.abs(last[1] - pt[1]) >= 1e-6
          ) {
            const next = [...prev, pt];
            roiVerticesRef.current = next;
            setRoiVertices(next);
          }
        }
        return;
      }

      if (measureMode !== "off") {
        setMeasurePoints((prev) => [...prev, pt]);
        return;
      }

      // Normal Explore mode: Identify clicked vector feature, saved ROI, or active analysis raster layer
      const queryLayerIds = [
        ...syncedDynamicLayerIdsRef.current.filter(
          (lid) =>
            !lid.startsWith("dyn-raster-lyr-") &&
            !lid.startsWith("dyn-box-lyr-") &&
            Boolean(map.getLayer(lid))
        ),
        ...(map.getLayer("georetina-saved-rois-fill")
          ? ["georetina-saved-rois-fill"]
          : []),
      ];

      if (queryLayerIds.length > 0) {
        const hits = map.queryRenderedFeatures(e.point, {
          layers: queryLayerIds,
        });
        if (hits.length > 0) {
          const hit = hits[0];
          const hitLayerId = hit.layer.id || "";
          let layerName = "地图要素";
          if (hitLayerId === "georetina-saved-rois-fill") {
            layerName = `已保存研究区：${String(hit.properties?.name ?? "研究区")}`;
          } else {
            const safeSuffix = hitLayerId.replace(
              /^dyn-vec-(fill|ext|line|circle)-/,
              ""
            );
            const matched = combinedLayersRef.current.find(
              (l) => l.id.replace(/[^a-zA-Z0-9_-]/g, "_") === safeSuffix
            );
            layerName = matched?.name ?? layerName;
          }
          setIdentifiedMapFeature({
            lngLat: [e.lngLat.lng, e.lngLat.lat],
            layerName,
            properties: (hit.properties as Record<string, unknown>) ?? {},
          });
          return;
        }
      }

      // Check visible raster analysis layers whose bounding box contains clicked coordinates
      for (const layer of combinedLayersRef.current) {
        if (!layer.visible || !layer.bounds) continue;
        const [[w, s], [east, n]] = layer.bounds;
        if (
          e.lngLat.lng >= w &&
          e.lngLat.lng <= east &&
          e.lngLat.lat >= s &&
          e.lngLat.lat <= n
        ) {
          const props: Record<string, unknown> = {
            图层类型: layer.kind === "vector" ? "矢量图层" : "栅格图层",
            纬度: Number(e.lngLat.lat.toFixed(5)),
            经度: Number(e.lngLat.lng.toFixed(5)),
            不透明度: `${Math.round(layer.opacity * 100)}%`,
          };
          if (layer.tileUrl) {
            props["数据来源"] = "Google Earth Engine 瓦片图层";
          }
          if (layer.legend && layer.legend.length > 0) {
            props["图例分类"] = layer.legend
              .slice(0, 4)
              .map((l) => (l.share ? `${l.label} (${l.share})` : l.label))
              .join("、");
          }
          setIdentifiedMapFeature({
            lngLat: [e.lngLat.lng, e.lngLat.lat],
            layerName: layer.name,
            properties: props,
          });
          return;
        }
      }

      setIdentifiedMapFeature(null);
    };

    const onMouseMove = (e: maplibregl.MapMouseEvent) => {
      const pt: [number, number] = [e.lngLat.lng, e.lngLat.lat];
      if (
        isROIDrawingActive &&
        !pendingRoiPolygon &&
        roiVerticesRef.current.length > 0
      ) {
        setRoiHoverPoint(pt);
      } else if (measureMode !== "off" && measurePoints.length > 0) {
        setMeasureHoverPoint(pt);
      }
    };

    const onDblClick = (e: maplibregl.MapMouseEvent) => {
      const currentVertices = roiVerticesRef.current;
      if (
        isROIDrawingActive &&
        !pendingRoiPolygon &&
        roiDrawShape === "polygon" &&
        currentVertices.length >= 3
      ) {
        e.preventDefault();
        finishPolygonRoi(currentVertices);
      }
    };

    map.on("click", onClick);
    map.on("mousemove", onMouseMove);
    map.on("dblclick", onDblClick);
    return () => {
      map.off("click", onClick);
      map.off("mousemove", onMouseMove);
      map.off("dblclick", onDblClick);
      try {
        map.getCanvas().style.cursor = "";
        map.doubleClickZoom.enable();
      } catch {
        // map already disposed on unmount
      }
    };
  }, [
    mapReady,
    isROIDrawingActive,
    pendingRoiPolygon,
    roiDrawShape,
    roiGeometries.length,
    measureMode,
    measurePoints.length,
    finishPolygonRoi,
  ]);

  // Render live Draw ROI preview geometry on MapLibre
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("georetina-draw-preview") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!src) return;

    const features: GeoJSON.Feature[] = [];
    if (pendingRoiPolygon) {
      features.push({
        type: "Feature",
        properties: {},
        geometry: pendingRoiPolygon,
      });
    } else if (isROIDrawingActive && roiVertices.length > 0) {
      roiVertices.forEach((v) => {
        features.push({
          type: "Feature",
          properties: {},
          geometry: { type: "Point", coordinates: v },
        });
      });

      if (roiDrawShape === "rectangle" && roiVertices.length === 1 && roiHoverPoint) {
        features.push({
          type: "Feature",
          properties: {},
          geometry: {
            type: "Polygon",
            coordinates: [buildRectangleRing(roiVertices[0], roiHoverPoint)],
          },
        });
      } else if (roiDrawShape === "polygon") {
        const ringPts = roiHoverPoint
          ? [...roiVertices, roiHoverPoint]
          : [...roiVertices];
        if (ringPts.length >= 3) {
          features.push({
            type: "Feature",
            properties: {},
            geometry: {
              type: "Polygon",
              coordinates: [[...ringPts, ringPts[0]]],
            },
          });
        } else if (ringPts.length === 2) {
          features.push({
            type: "Feature",
            properties: {},
            geometry: { type: "LineString", coordinates: ringPts },
          });
        }
      }
    }

    src.setData({ type: "FeatureCollection", features });
  }, [mapReady, isROIDrawingActive, roiDrawShape, roiVertices, roiHoverPoint, pendingRoiPolygon]);

  // Render live Turf Measure overlay on MapLibre
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("georetina-measure") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!src) return;

    const features: GeoJSON.Feature[] = [];
    if (measureMode !== "off" && measurePoints.length > 0) {
      measurePoints.forEach((pt) => {
        features.push({
          type: "Feature",
          properties: {},
          geometry: { type: "Point", coordinates: pt },
        });
      });
      const activePts = measureHoverPoint
        ? [...measurePoints, measureHoverPoint]
        : [...measurePoints];

      if (measureMode === "distance" && activePts.length >= 2) {
        features.push({
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: activePts },
        });
      } else if (measureMode === "area") {
        if (activePts.length >= 3) {
          features.push({
            type: "Feature",
            properties: {},
            geometry: {
              type: "Polygon",
              coordinates: [[...activePts, activePts[0]]],
            },
          });
        } else if (activePts.length === 2) {
          features.push({
            type: "Feature",
            properties: {},
            geometry: { type: "LineString", coordinates: activePts },
          });
        }
      }
    }
    src.setData({ type: "FeatureCollection", features });
  }, [mapReady, measureMode, measurePoints, measureHoverPoint]);

  // Compute live ROI preview area
  const liveRoiAreaM2 = useMemo(() => {
    try {
      if (pendingRoiPolygon) {
        return turf.area({
          type: "Feature",
          properties: {},
          geometry: pendingRoiPolygon,
        });
      }
      if (roiDrawShape === "rectangle" && roiVertices.length === 1 && roiHoverPoint) {
        return turf.area({
          type: "Feature",
          properties: {},
          geometry: {
            type: "Polygon",
            coordinates: [buildRectangleRing(roiVertices[0], roiHoverPoint)],
          },
        });
      }
      if (roiDrawShape === "polygon" && roiVertices.length >= 3) {
        return turf.area({
          type: "Feature",
          properties: {},
          geometry: {
            type: "Polygon",
            coordinates: [[...roiVertices, roiVertices[0]]],
          },
        });
      }
    } catch {
      return 0;
    }
    return 0;
  }, [pendingRoiPolygon, roiDrawShape, roiVertices, roiHoverPoint]);

  // Compute live Measure distance / area
  const measureReadout = useMemo(() => {
    if (measureMode === "off" || measurePoints.length === 0) return null;
    const pts = measureHoverPoint
      ? [...measurePoints, measureHoverPoint]
      : [...measurePoints];
    try {
      if (measureMode === "distance" && pts.length >= 2) {
        const distM = turf.length(turf.lineString(pts), { units: "meters" });
        return formatDistanceMetric(distM, unitSystem);
      }
      if (measureMode === "area" && pts.length >= 3) {
        const poly = turf.polygon([[...pts, pts[0]]]);
        const areaM2 = turf.area(poly);
        const perimM = turf.length(turf.polygonToLine(poly), { units: "meters" });
        return `面积 ${formatAreaMetric(areaM2, unitSystem)} · 周长 ${formatDistanceMetric(perimM, unitSystem)}`;
      }
    } catch {
      return null;
    }
    return null;
  }, [measureMode, measurePoints, measureHoverPoint, unitSystem]);

  // Save drawn ROI to Zustand + Backend `/api/v1/roi-geometries`
  const handleSavePendingRoi = async () => {
    if (!pendingRoiPolygon || savingRoi) return;
    setSavingRoi(true);
    const name = pendingRoiName.trim() || `研究区 ${roiGeometries.length + 1}`;
    const localId = `roi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let persistedId = localId;

    try {
      const res = await fetch("/api/v1/roi-geometries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          source: "drawn",
          geometry: pendingRoiPolygon,
          chatId,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          roi_geometry?: { id?: string };
          roi?: { id?: string };
          data?: { id?: string };
        };
        persistedId =
          data.roi_geometry?.id ?? data.roi?.id ?? data.data?.id ?? localId;
      }
    } catch {
      // Keep local ROI if offline
    } finally {
      addRoiGeometry({
        id: persistedId,
        name,
        geometry: pendingRoiPolygon,
        source: "drawn",
      });
      setSelectedGeometryByName(name);
      setIsRoiFinalized(true, name);
      setSavingRoi(false);
      setPendingRoiPolygon(null);
      setRoiVertices([]);
      setRoiHoverPoint(null);
      setPendingRoiName("");
      setIsROIDrawingActive(false);
    }
  };

  const handleDeleteRoi = useCallback(
    async (roiId: string) => {
      removeRoiGeometry(roiId);
      try {
        await fetch(`/api/v1/roi-geometries/${encodeURIComponent(roiId)}`, {
          method: "DELETE",
        });
      } catch {
        // ignore offline delete error
      }
    },
    [removeRoiGeometry]
  );

  const handleZoomToRoi = useCallback(
    (geometry: GeoJSON.Geometry) => {
      try {
        const [w, s, e, n] = turf.bbox({
          type: "Feature",
          properties: {},
          geometry,
        });
        if (Number.isFinite(w) && Number.isFinite(s) && Number.isFinite(e) && Number.isFinite(n)) {
          const span = Math.max(Math.abs(e - w), Math.abs(n - s), 0.002);
          const approxZoom = Math.max(5, Math.min(15, Math.round(Math.log2(360 / span))));
          flyMapAnd3DTo(
            [(w + e) / 2, (s + n) / 2],
            approxZoom,
            [
              [w, s],
              [e, n],
            ]
          );
        }
      } catch {
        // ignore invalid geometry
      }
    },
    [flyMapAnd3DTo]
  );

  // Live Google Places autocomplete lookup for global address search
  const [liveAddressResults, setLiveAddressResults] = useState<
    Array<{
      placeId?: string;
      title: string;
      subtitle: string;
      fullText?: string;
      center?: [number, number];
      bounds?: [[number, number], [number, number]];
      zoom?: number;
    }>
  >([]);
  const suppressPlacesQueryRef = useRef<string | null>(null);
  const addressGeocodeAbortRef = useRef<AbortController | null>(null);
  const addressGeocodeSeqRef = useRef(0);

  useEffect(() => {
    setAddressActiveIndex(0);
  }, [addressQuery, addressSearchOpen]);

  useEffect(() => {
    if (!addressSearchOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (addressSearchContainerRef.current?.contains(target)) return;
      if (target.closest("#tour-map-search-address")) return;
      setAddressSearchOpen(false);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [addressSearchOpen]);

  useEffect(() => {
    if (insightsTab !== "3d" || threeDEngineMode !== "buildings") {
      setBuildings3DLoadingStep(null);
      return;
    }
    setBuildings3DLoadingStep(1);
    const t1 = window.setTimeout(() => setBuildings3DLoadingStep(2), 140);
    const t2 = window.setTimeout(() => setBuildings3DLoadingStep(3), 300);
    const t3 = window.setTimeout(() => setBuildings3DLoadingStep(4), 460);
    const t4 = window.setTimeout(() => setBuildings3DLoadingStep(null), 660);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [insightsTab, threeDEngineMode]);

  const cancelInFlightAddressGeocode = useCallback(() => {
    addressGeocodeAbortRef.current?.abort();
    addressGeocodeAbortRef.current = null;
    addressGeocodeSeqRef.current += 1;
    setAddressResolving(false);
  }, []);

  useEffect(() => {
    if (!addressSearchOpen) {
      setLiveAddressResults([]);
      suppressPlacesQueryRef.current = null;
      cancelInFlightAddressGeocode();
      return;
    }
    const q = addressQuery.trim();
    if (suppressPlacesQueryRef.current !== null && q === suppressPlacesQueryRef.current) {
      return;
    }
    // User edited the query: abort any in-flight /geocode, unlock submit, and clear stale suggestions immediately
    cancelInFlightAddressGeocode();
    setLiveAddressResults([]);
    if (q.length < 2) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch("/api/services/google-maps/places", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ input: q, limit: 6, language: "zh-CN" }),
          signal: controller.signal,
        });
        if (!res.ok) {
          setLiveAddressResults([]);
          return;
        }
        const data = (await res.json()) as {
          suggestions?: Array<{
            placeId?: string;
            title?: string;
            subtitle?: string;
            fullText?: string;
            center?: [number, number];
            bounds?: [[number, number], [number, number]];
            zoom?: number;
          }>;
        };
        if (Array.isArray(data.suggestions)) {
          setLiveAddressResults(
            data.suggestions
              .filter((r) => Boolean(r.title))
              .map((r) => ({
                placeId: r.placeId,
                title: r.title!,
                subtitle: r.subtitle || r.fullText || q,
                fullText: r.fullText || `${r.title}${r.subtitle ? `, ${r.subtitle}` : ""}`,
                center: r.center,
                bounds: r.bounds,
                zoom: r.zoom ?? 12.2,
              }))
          );
        } else {
          setLiveAddressResults([]);
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== "AbortError") {
          setLiveAddressResults([]);
        }
      }
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [addressQuery, addressSearchOpen, cancelInFlightAddressGeocode]);

  // Escape key exits ROI mode, Measure mode, or popovers
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isROIDrawingActive) cancelRoiDrawing();
        if (measureMode !== "off") {
          setMeasureMode("off");
          setMeasurePoints([]);
          setMeasureHoverPoint(null);
        }
        if (addressSearchOpen) setAddressSearchOpen(false);
        if (basemapPickerOpen) setBasemapPickerOpen(false);
        setIdentifiedMapFeature(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isROIDrawingActive,
    measureMode,
    addressSearchOpen,
    basemapPickerOpen,
    cancelRoiDrawing,
  ]);

  // Build real Attribute Table datasets (all vector session layers + saved ROIs)
  const attrDatasets = useMemo(() => {
    const sets: Array<{
      id: string;
      name: string;
      features: GeoJSON.Feature[];
      fields: string[];
    }> = [];

    for (const layer of combinedLayers) {
      const fc =
        layer.geojson && layer.geojson.features.length > 0
          ? layer.geojson
          : layer.id === CENTRAL_PARK_LAYER.id
          ? buildCentralParkPresetGeoJson()
          : null;
      if (!fc || fc.features.length === 0) continue;
      const keys = new Set<string>();
      fc.features.slice(0, 200).forEach((f) => {
        if (f.properties) {
          Object.keys(f.properties).forEach((k) => keys.add(k));
        }
      });
      sets.push({
        id: layer.id,
        name: layer.name,
        features: fc.features,
        fields: Array.from(keys),
      });
    }

    if (roiGeometries.length > 0) {
      const roiFeatures: GeoJSON.Feature[] = roiGeometries
        .filter((r) => r.geometry)
        .map((r) => {
          let areaKm2 = 0;
          try {
            areaKm2 = Number(
              (
                turf.area({
                  type: "Feature",
                  properties: {},
                  geometry: r.geometry as GeoJSON.Geometry,
                }) / 1_000_000
              ).toFixed(3)
            );
          } catch {
            areaKm2 = 0;
          }
          return {
            type: "Feature",
            geometry: r.geometry as GeoJSON.Geometry,
            properties: {
              name: r.name,
              source: r.source,
              geometry_type: (r.geometry as GeoJSON.Geometry).type,
              area_km2: areaKm2,
            },
          };
        });
      sets.push({
        id: "__saved_rois__",
        name: "已保存研究区",
        features: roiFeatures,
        fields: ["name", "source", "geometry_type", "area_km2"],
      });
    }

    return sets;
  }, [combinedLayers, roiGeometries]);

  const activeAttrDataset =
    attrDatasets.find((d) => d.id === attrLayerId) ?? attrDatasets[0] ?? null;

  const filteredAttrRows = useMemo(() => {
    if (!activeAttrDataset) return [];
    const q = attrSearch.trim().toLowerCase();
    const indexed = activeAttrDataset.features.map((feat, idx) => ({
      idx,
      feat,
      props: (feat.properties ?? {}) as Record<string, unknown>,
    }));
    const filtered = q
      ? indexed.filter((r) =>
          activeAttrDataset.fields.some((f) => {
            const rawVal = String(r.props[f] ?? "").toLowerCase();
            const displayVal = formatAttributeDisplayValue(
              f,
              r.props[f]
            ).toLowerCase();
            return rawVal.includes(q) || displayVal.includes(q);
          })
        )
      : indexed;

    if (!attrSortCol) return filtered;
    return [...filtered].sort((a, b) => {
      const av = a.props[attrSortCol];
      const bv = b.props[attrSortCol];
      const an = Number(av);
      const bn = Number(bv);
      let cmp = 0;
      if (
        av !== "" &&
        bv !== "" &&
        Number.isFinite(an) &&
        Number.isFinite(bn)
      ) {
        cmp = an - bn;
      } else {
        cmp = String(av ?? "").localeCompare(String(bv ?? ""));
      }
      return attrSortAsc ? cmp : -cmp;
    });
  }, [activeAttrDataset, attrSearch, attrSortCol, attrSortAsc]);

  const filteredLayers = combinedLayers.filter((l) =>
    l.name.toLowerCase().includes(layerSearch.toLowerCase())
  );
  const visibleLayersCount = combinedLayers.filter((l) => l.visible).length;
  const topVisibleLayer = combinedLayers.find((l) => l.visible);
  const topVisibleLayerId = topVisibleLayer?.id ?? null;
  const allVisible =
    combinedLayers.length > 0 && combinedLayers.every((l) => l.visible);

  useEffect(() => {
    if (!topVisibleLayerId || isROIDrawingActive || measureMode !== "off") {
      setActiveLayerInfoOpen(false);
    }
  }, [topVisibleLayerId, isROIDrawingActive, measureMode]);

  useEffect(() => {
    setActiveLayerInfoOpen(false);
  }, [topVisibleLayerId]);

  useEffect(() => {
    if (!activeLayerInfoOpen) return;
    const handlePointerDown = (evt: PointerEvent) => {
      if (
        activeLayerInfoRef.current &&
        !activeLayerInfoRef.current.contains(evt.target as Node)
      ) {
        setActiveLayerInfoOpen(false);
      }
    };
    const handleKeyDown = (evt: KeyboardEvent) => {
      if (evt.key === "Escape") {
        setActiveLayerInfoOpen(false);
      }
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeLayerInfoOpen]);

  const addressSuggestions = liveAddressResults;

  const resolveAddressViaGeocode = useCallback(
    async (payload: { placeId?: string; address: string }) => {
      addressGeocodeAbortRef.current?.abort();
      const controller = new AbortController();
      addressGeocodeAbortRef.current = controller;
      const reqSeq = ++addressGeocodeSeqRef.current;

      setAddressResolving(true);
      try {
        const res = await fetch("/api/services/google-maps/geocode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            placeId: payload.placeId,
            address: payload.address,
            limit: 1,
            language: "zh-CN",
          }),
          signal: controller.signal,
        });
        if (reqSeq !== addressGeocodeSeqRef.current) return;
        if (res.ok) {
          const data = (await res.json()) as {
            results?: Array<{
              bounds?: [[number, number], [number, number]];
              geometry?: { location?: { lat: number; lng: number } };
            }>;
          };
          if (reqSeq !== addressGeocodeSeqRef.current) return;
          const first = data.results?.[0];
          const loc = first?.geometry?.location;
          if (loc && Number.isFinite(loc.lng) && Number.isFinite(loc.lat)) {
            setAddressSearchOpen(false);
            flyMapAnd3DTo([loc.lng, loc.lat], 13.5, first?.bounds);
          }
        }
      } catch {
        // Ignore abort / transient error; keep overlay open for user retry
      } finally {
        if (reqSeq === addressGeocodeSeqRef.current) {
          setAddressResolving(false);
        }
      }
    },
    [flyMapAnd3DTo]
  );

  const handleSelectAddressSuggestion = useCallback(
    async (item: {
      placeId?: string;
      title: string;
      subtitle: string;
      fullText?: string;
      center?: [number, number];
      bounds?: [[number, number], [number, number]];
      zoom?: number;
    }) => {
      suppressPlacesQueryRef.current = item.title.trim();
      setAddressQuery(item.title);
      if (item.center) {
        addressGeocodeAbortRef.current?.abort();
        addressGeocodeSeqRef.current += 1;
        setAddressResolving(false);
        setAddressSearchOpen(false);
        flyMapAnd3DTo(item.center, item.zoom ?? 13, item.bounds);
        return;
      }

      await resolveAddressViaGeocode({
        placeId: item.placeId,
        address: item.fullText || `${item.title}, ${item.subtitle}`,
      });
    },
    [flyMapAnd3DTo, resolveAddressViaGeocode]
  );

  const handleSubmitRawAddress = useCallback(
    async (rawInput: string) => {
      const trimmed = rawInput.trim();
      if (!trimmed) return;

      // Support direct "lat, lng" coordinate entry without round-tripping
      const coordMatch = trimmed.match(
        /^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/
      );
      if (coordMatch) {
        const lat = Number(coordMatch[1]);
        const lng = Number(coordMatch[2]);
        if (
          Number.isFinite(lat) &&
          Number.isFinite(lng) &&
          lat >= -90 &&
          lat <= 90 &&
          lng >= -180 &&
          lng <= 180
        ) {
          addressGeocodeAbortRef.current?.abort();
          addressGeocodeSeqRef.current += 1;
          setAddressResolving(false);
          setAddressSearchOpen(false);
          flyMapAnd3DTo([lng, lat], 14);
          return;
        }
      }

      suppressPlacesQueryRef.current = trimmed;
      await resolveAddressViaGeocode({ address: trimmed });
    },
    [flyMapAnd3DTo, resolveAddressViaGeocode]
  );

  const handleSubmitAddressSearch = useCallback(() => {
    const trimmed = addressQuery.trim();
    if (!trimmed) return;
    const picked =
      addressSuggestions[addressActiveIndex] ?? addressSuggestions[0];
    if (picked) {
      void handleSelectAddressSuggestion(picked);
    } else {
      void handleSubmitRawAddress(trimmed);
    }
  }, [
    addressQuery,
    addressSuggestions,
    addressActiveIndex,
    handleSelectAddressSuggestion,
    handleSubmitRawAddress,
  ]);

  const threeDOverlayLayers = useMemo<Overlay3DLayer[]>(() => {
    const out: Overlay3DLayer[] = [];
    for (const layer of combinedLayers) {
      if (!layer.visible) continue;
      const primaryColor = layer.legend?.[0]?.color || "#397D49";
      const resolvedGeoJson =
        layer.geojson && layer.geojson.features.length > 0
          ? layer.geojson
          : layer.id === CENTRAL_PARK_LAYER.id
          ? buildCentralParkPresetGeoJson()
          : undefined;
      out.push({
        id: layer.id,
        name: layer.name,
        color: primaryColor,
        opacity: layer.opacity,
        visible: layer.visible,
        geojson: resolvedGeoJson,
        bounds: layer.bounds,
        center: layer.center,
        isRaster: layer.kind === "raster" && !resolvedGeoJson,
      });
    }
    for (const roi of roiGeometries) {
      if (!roi.geometry) continue;
      out.push({
        id: `roi-${roi.id}`,
        name: roi.name || "研究区",
        color: "#0ea5e9",
        opacity: 0.75,
        visible: true,
        geojson: {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: { name: roi.name || "研究区" },
              geometry: roi.geometry as GeoJSON.Geometry,
            },
          ],
        },
        isRaster: false,
      });
    }
    return out;
  }, [combinedLayers, roiGeometries]);

  const handleZoomToLayer = (layer: AnalysisMapLayer) => {
    flyMapAnd3DTo(layer.center, layer.zoom, layer.bounds);
  };

  const handleZoomToFeature = (feat: GeoJSON.Feature) => {
    const map = mapInstanceRef.current;
    if (!feat.geometry) return;
    try {
      const b = turf.bbox(feat);
      const centerLng = (b[0] + b[2]) / 2;
      const centerLat = (b[1] + b[3]) / 2;
      if (b[0] === b[2] && b[1] === b[3]) {
        flyMapAnd3DTo([b[0], b[1]], 14);
      } else {
        if (map) {
          map.fitBounds(
            [
              [b[0], b[1]],
              [b[2], b[3]],
            ],
            { padding: 64, duration: 700, maxZoom: 15 }
          );
        }
        setPhoto3DCamera((prev) => ({
          ...prev,
          lng: centerLng,
          lat: centerLat,
          zoom: 14,
        }));
        setThreeDCameraRevision((r) => r + 1);
      }
    } catch {
      // ignore invalid geometry
    }
  };

  const handleExportLayer = (layer: AnalysisMapLayer) => {
    const baseName = sanitizeExportFilename(layer.name, "layer");
    if (layer.geojson && layer.geojson.features.length > 0) {
      downloadBlob(
        JSON.stringify(layer.geojson, null, 2),
        `${baseName}.geojson`,
        "application/geo+json"
      );
      return;
    }
    if (layer.legend.length > 0) {
      const rows = [
        "class,color,share",
        ...layer.legend.map(
          (e) =>
            `${JSON.stringify(e.label)},${JSON.stringify(e.color)},${JSON.stringify(
              e.share ?? ""
            )}`
        ),
      ];
      downloadBlob(
        rows.join("\n"),
        `${baseName}_legend.csv`,
        "text/csv;charset=utf-8;"
      );
      return;
    }
    const [[w, s], [e, n]] = layer.bounds;
    const bboxFc: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { name: layer.name, kind: layer.kind },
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
    downloadBlob(
      JSON.stringify(bboxFc, null, 2),
      `${baseName}_bounds.geojson`,
      "application/geo+json"
    );
  };

  const handleExportAttrCsv = () => {
    if (!activeAttrDataset) return;
    const escapeCsv = (val: unknown) => {
      const s = String(val ?? "");
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      activeAttrDataset.fields.map(escapeCsv).join(","),
      ...filteredAttrRows.map((r) =>
        activeAttrDataset.fields.map((f) => escapeCsv(r.props[f])).join(",")
      ),
    ];
    downloadBlob(
      lines.join("\n"),
      `${sanitizeExportFilename(activeAttrDataset.name, "attributes")}.csv`,
      "text/csv;charset=utf-8;"
    );
  };

  const handleOpenInStudio = () => {
    let count = studioLayers.length;
    for (const layer of sessionLayers) {
      const converted = convertAnalysisLayerToStudioLayer(layer, count);
      count += 1;
      addStudioLayer(converted);
    }
    if (sessionLayers.length > 0 || count > 0) {
      useStudioStore.getState().setContentsOpen(true);
    }
    setIsStudioLayout(true);
  };

  return (
    <div
      data-tour="insights-panel"
      className={`h-full shadow-xl flex flex-col transition-colors ${
        isMaximized
          ? `fixed inset-y-0 right-0 z-[5000] ${
              isSidebarCollapsed
                ? "left-[var(--sidebar-collapsed-width)]"
                : "left-[var(--sidebar-expanded-width)]"
            } print:left-0`
          : "w-full"
      }`}
      style={{
        backgroundColor: "hsl(var(--muted))",
      }}
    >
      {/* Top Toolbar */}
      <div
        className="flex h-12 shrink-0 items-center gap-3 px-3"
        style={{
          backgroundColor: "hsl(var(--muted))",
          borderBottom: "1px solid hsl(var(--sidebar-border))",
        }}
      >
        {insightsTab === "report" && !isStudioLayout ? (
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="whitespace-nowrap text-sm font-medium text-foreground">
              洞察视图
            </span>
            <button
              type="button"
              onClick={() => setInsightsTab("map")}
              className="inline-flex h-7 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-border/70 bg-background/60 px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
            >
              <MapPinTabIcon size={13} strokeWidth={1.8} />
              地图
            </button>
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {/* Map | 3D Segmented Pill */}
            <div
              className="relative flex h-8 items-center rounded-full border border-border/70 bg-background/60 p-0.5 shadow-sm backdrop-blur"
              role="tablist"
              aria-label="洞察视图切换"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0.5 left-0.5 rounded-full bg-foreground shadow-sm transition-transform duration-300 ease-out"
                style={{
                  width: "calc(50% - 2px)",
                  transform:
                    insightsTab === "3d"
                      ? "translateX(100%)"
                      : "translateX(0%)",
                }}
              />
              <button
                type="button"
                role="tab"
                aria-selected={insightsTab === "map"}
                onClick={() => setInsightsTab("map")}
                className={`relative z-10 flex h-7 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors duration-200 ${
                  insightsTab === "map"
                    ? "text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <MapPinTabIcon size={14} strokeWidth={1.8} />
                地图
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={insightsTab === "3d"}
                onClick={() => setInsightsTab("3d")}
                className={`relative z-10 flex h-7 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors duration-200 ${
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

            {/* Studio Layout Switch (syncs session layers on enable) */}
            <label className="flex cursor-pointer items-center gap-2 whitespace-nowrap text-xs font-medium text-muted-foreground select-none hover:text-foreground">
              <button
                type="button"
                role="switch"
                aria-checked={isStudioLayout}
                data-state={isStudioLayout ? "checked" : "unchecked"}
                aria-label="切换空间工作室布局"
                onClick={() => {
                  if (!isStudioLayout) {
                    handleOpenInStudio();
                  } else {
                    setIsStudioLayout(false);
                  }
                }}
                className="peer inline-flex shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none data-[state=unchecked]:bg-input h-5 w-9 data-[state=checked]:bg-foreground/80"
              >
                <span
                  data-state={isStudioLayout ? "checked" : "unchecked"}
                  className="pointer-events-none block h-4 w-4 rounded-full bg-background shadow-lg ring-0 transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0"
                />
              </button>
              空间工作室
            </label>
          </div>
        )}

        {/* Right Actions */}
        <div className="flex shrink-0 items-center gap-1">
          {isStudioLayout && (
            <button
              type="button"
              onClick={() => setIsMaximized(!isMaximized)}
              aria-label={isMaximized ? "还原空间工作室" : "最大化空间工作室"}
              title={isMaximized ? "还原空间工作室" : "最大化空间工作室"}
              className="inline-flex cursor-pointer items-center justify-center rounded-sm text-sm font-medium transition-colors h-8 w-8 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
            >
              <MaximizeMapIcon size={16} strokeWidth={1.6} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="收起洞察面板"
            title="收起洞察面板"
            className="inline-flex cursor-pointer items-center justify-center rounded-sm text-sm font-medium transition-colors h-8 w-8 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
          >
            <ChevronRightIcon size={18} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Main Map / 3D / Report / Embedded Studio Canvas Area */}
      <div className="flex-1 overflow-hidden relative flex flex-col">
        {isStudioLayout && (
          <div className="absolute inset-0 z-[2000] bg-background">
            <EmbeddedStudioFrame />
          </div>
        )}
        {!isStudioLayout && insightsTab === "report" && (
          <div className="absolute inset-0 z-[1500]">
            {activeReport ? (
              <ReportViewer
                report={activeReport}
                isMaximized={isMaximized}
                onToggleMaximize={() => setIsMaximized((prev) => !prev)}
              />
            ) : (
              <div
                className="flex h-full w-full flex-col items-center justify-center px-6 text-center"
                style={{ backgroundColor: "hsl(var(--report-canvas))" }}
              >
                <div
                  className="w-full max-w-sm rounded-xl border p-6 shadow-sm"
                  style={{
                    backgroundColor: "hsl(var(--report-card))",
                    borderColor: "hsl(var(--report-border))",
                  }}
                >
                  <p className="text-sm font-semibold text-foreground">
                    当前对话尚未生成报告
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    在对话中发起空间分析，即可生成包含图表、数据表与可导出洞察的交互式报告。
                  </p>
                  <button
                    type="button"
                    onClick={() => setInsightsTab("map")}
                    className="mt-4 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border px-3 text-xs font-medium text-foreground transition-colors hover:bg-[hsl(var(--hover))]"
                  >
                    <MapPinTabIcon size={13} strokeWidth={1.8} />
                    返回地图
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {!isStudioLayout && (
        <div
          className={`relative isolate flex-1 min-h-0 w-full flex flex-col ${
            insightsTab === "report" ? "invisible pointer-events-none" : ""
          }`}
        >
          <div className="relative flex-1 min-h-0 w-full overflow-hidden">
            {/* Actual MapLibre container */}
            <div
              ref={mapContainerRef}
              id="map"
              className="relative w-full h-full overflow-hidden"
            />

            {/* Top-left Maximize Map button */}
            <button
              type="button"
              onClick={() => setIsMaximized(!isMaximized)}
              aria-label={isMaximized ? "还原地图" : "最大化地图"}
              title={isMaximized ? "还原地图" : "最大化地图"}
              className="absolute top-2 left-2 z-20 bg-background/80 p-1 text-foreground hover:bg-muted cursor-pointer transition-colors backdrop-blur-sm border border-border/50"
              style={{ borderRadius: "8px" }}
            >
              <MaximizeMapIcon size={21} strokeWidth={1.5} />
            </button>

            {/* Identify Feature / Layer Popup Card */}
            {identifiedMapFeature && !isROIDrawingActive && measureMode === "off" && (
              <div className="absolute top-12 left-2 z-30 w-72 max-w-[calc(100%-1rem)] rounded-lg border border-border bg-background/95 shadow-lg backdrop-blur-md">
                <div className="flex items-center justify-between border-b border-border px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-foreground">
                      {identifiedMapFeature.layerName}
                    </p>
                    <p className="text-[11px] text-muted-foreground tabular-nums">
                      {identifiedMapFeature.lngLat[1].toFixed(4)}°,{" "}
                      {identifiedMapFeature.lngLat[0].toFixed(4)}°
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIdentifiedMapFeature(null)}
                    aria-label="关闭要素识别"
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="max-h-52 overflow-y-auto p-2 text-xs">
                  {Object.keys(identifiedMapFeature.properties).length === 0 ? (
                    <p className="py-2 text-center text-muted-foreground">
                      暂无要素属性
                    </p>
                  ) : (
                    <dl className="divide-y divide-border/60">
                      {Object.entries(identifiedMapFeature.properties).map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-3 py-1">
                          <dt className="truncate font-medium text-muted-foreground">
                            {ATTRIBUTE_FIELD_LABELS[k] ?? k}
                          </dt>
                          <dd className="max-w-[60%] truncate text-right text-foreground">
                            {formatAttributeDisplayValue(k, v)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              </div>
            )}

            {/* Top-center Active Layer Status Pill */}
            {!isROIDrawingActive &&
              measureMode === "off" &&
              topVisibleLayer && (
                <div
                  ref={activeLayerInfoRef}
                  className="absolute top-2 left-1/2 -translate-x-1/2 z-[5000] max-w-[80%]"
                >
                  <div className="border border-border/70 bg-background/80 font-semibold text-foreground shadow-lg shadow-black/5 backdrop-blur-md text-center text-sm w-full h-full p-2 rounded-lg text-nowrap flex items-center gap-2 relative overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setLayersDrawerOpen((v) => !v)}
                      title={topVisibleLayer.name}
                      className="flex-1 min-w-0 overflow-hidden text-left cursor-pointer"
                    >
                      <div className="truncate transition-opacity duration-300">
                        {topVisibleLayer.name}
                      </div>
                    </button>
                    {visibleLayersCount > 1 && (
                      <span className="shrink-0 rounded-full bg-foreground/10 px-1.5 py-0.5 text-[10px] font-medium tabular-nums">
                        +{visibleLayersCount - 1}
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label="当前图层详情与操作"
                      aria-haspopup="menu"
                      aria-expanded={activeLayerInfoOpen}
                      onClick={() => setActiveLayerInfoOpen((v) => !v)}
                      className="inline-flex items-center justify-center whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none cursor-pointer p-1 h-auto text-muted-foreground hover:text-foreground hover:bg-accent shrink-0"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        color="currentColor"
                      >
                        <circle
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="1.5"
                        />
                        <path
                          d="M12 16V12"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="1.5"
                        />
                        <path
                          d="M12 8H12.01"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                        />
                      </svg>
                    </button>
                  </div>

                  {activeLayerInfoOpen && (
                    <div
                      role="menu"
                      aria-label="当前图层操作"
                      style={{
                        width:
                          mapPaneWidth > 0
                            ? `${Math.min(288, Math.max(180, mapPaneWidth - 16))}px`
                            : "288px",
                      }}
                      className="absolute top-full left-1/2 -translate-x-1/2 mt-1.5 rounded-lg border border-border bg-background/95 p-2.5 text-left text-xs shadow-xl backdrop-blur-xl"
                    >
                      <div className="mb-2 border-b border-border/60 pb-2">
                        <p className="truncate font-semibold text-foreground">
                          {topVisibleLayer.name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {topVisibleLayer.kind === "vector"
                            ? "矢量图层"
                            : "栅格 / 土地覆盖图层"}{" "}
                          · 不透明度 {Math.round(topVisibleLayer.opacity * 100)}%
                          {topVisibleLayer.createdAt
                            ? ` · ${topVisibleLayer.createdAt}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex flex-col gap-1">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            handleZoomToLayer(topVisibleLayer);
                            setActiveLayerInfoOpen(false);
                          }}
                          className="flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-foreground hover:bg-[hsl(var(--hover))]"
                        >
                          <span>缩放到图层范围</span>
                          <SearchIcon size={13} className="text-muted-foreground" />
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setLayerSearch("");
                            setLayersDrawerOpen(true);
                            setOpacityOpenLayerId(topVisibleLayer.id);
                            setActiveLayerInfoOpen(false);
                          }}
                          className="flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-foreground hover:bg-[hsl(var(--hover))]"
                        >
                          <span>样式与不透明度</span>
                          <Layers className="h-3.5 w-3.5 text-muted-foreground" />
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            handleExportLayer(topVisibleLayer);
                            setActiveLayerInfoOpen(false);
                          }}
                          className="flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-foreground hover:bg-[hsl(var(--hover))]"
                        >
                          <span>导出 GeoJSON / CSV</span>
                          <Download className="h-3.5 w-3.5 text-muted-foreground" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

            {/* Optional Google Photorealistic 3D Earth Overlay (when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is configured) */}
            {insightsTab === "3d" &&
              threeDEngineMode === "photorealistic" &&
              photorealistic3dAvailable && (
                <div className="absolute inset-0 z-10">
                  <GooglePhotorealistic3D
                    center={{ lat: photo3DCamera.lat, lng: photo3DCamera.lng }}
                    zoom={photo3DCamera.zoom}
                    tilt={photo3DCamera.tilt}
                    heading={photo3DCamera.heading}
                    cameraRevision={threeDCameraRevision}
                    mode={basemapOption === "satellite" ? "satellite" : "hybrid"}
                    layers={threeDOverlayLayers}
                    onCameraChange={(cam) => {
                      setPhoto3DCamera(cam);
                      mapInstanceRef.current?.jumpTo({
                        center: [cam.lng, cam.lat],
                        zoom: cam.zoom,
                        pitch: cam.tilt,
                        bearing: cam.heading,
                      });
                    }}
                  />
                </div>
              )}

            {/* GeoRetina 1:1 4-Step 3D Opening Progress Card (for 3D City engine transition) */}
            {insightsTab === "3d" &&
              threeDEngineMode === "buildings" &&
              buildings3DLoadingStep !== null && (
                <div
                  className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-background/80 backdrop-blur-[2px] transition-opacity duration-200"
                  data-testid="3d-loading-progress-card"
                >
                  <div className="w-[296px] rounded-xl border border-border/80 bg-background px-5 py-4 shadow-[0_12px_36px_rgba(0,0,0,0.12)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.45)]">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" />
                        <span className="truncate text-sm font-medium text-foreground">
                          正在开启 3D 视图
                        </span>
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {buildings3DLoadingStep} / 4
                      </span>
                    </div>
                    <p className="mt-1.5 pl-6 text-xs text-muted-foreground">
                      {buildings3DLoadingStep === 1
                        ? "正在加载 3D 地形网格"
                        : buildings3DLoadingStep === 2
                          ? "正在启动 3D 引擎"
                          : buildings3DLoadingStep === 3
                            ? "正在生成 3D 建筑模型"
                            : "正在加载分析图层"}
                    </p>
                    <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-foreground/10">
                      <div
                        className="h-full rounded-full bg-foreground transition-all duration-200 ease-out"
                        style={{ width: `${buildings3DLoadingStep * 25}%` }}
                      />
                    </div>
                  </div>
                </div>
              )}

            {/* Real 3D Terrain & Global 3D Buildings Controls Chip */}
            {insightsTab === "3d" && (
              <div
                className={`absolute right-2.5 z-30 flex flex-wrap items-center gap-1.5 rounded-full border border-border/60 bg-background/90 px-2.5 py-1 text-xs shadow-md backdrop-blur-md ${
                  isROIDrawingActive ||
                  measureMode !== "off" ||
                  Boolean(topVisibleLayer)
                    ? "top-12"
                    : "top-2.5"
                }`}
              >
                {photorealistic3dAvailable && (
                  <>
                    <div className="flex items-center rounded-full bg-foreground/5 p-0.5">
                      <button
                        type="button"
                        onClick={() => setThreeDEngineMode("buildings")}
                        className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                          threeDEngineMode === "buildings"
                            ? "bg-foreground text-background"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <Building2 className="h-3 w-3 shrink-0" />
                        <span>3D 城市</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const map = mapInstanceRef.current;
                          if (
                            map &&
                            mapReadyRef.current &&
                            !pendingMapFlyRef.current &&
                            !activeFlyTargetRef.current
                          ) {
                            const c = map.getCenter();
                            setPhoto3DCamera({
                              lat: c.lat,
                              lng: c.lng,
                              zoom: map.getZoom(),
                              tilt: Math.max(45, map.getPitch()),
                              heading: map.getBearing(),
                            });
                          }
                          setThreeDEngineMode("photorealistic");
                        }}
                        className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                          threeDEngineMode === "photorealistic"
                            ? "bg-foreground text-background"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <Globe className="h-3 w-3 shrink-0" />
                        <span>Google 3D</span>
                      </button>
                    </div>
                    <span className="h-3.5 w-px bg-border/80" />
                  </>
                )}

                {threeDEngineMode === "buildings" && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShow3DBuildings((v) => !v)}
                      title="切换 3D 建筑显示（城市缩放级别可见）"
                      className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                        show3DBuildings
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                      }`}
                    >
                      <Building2 className="h-3 w-3 shrink-0" />
                      <span>3D 建筑</span>
                    </button>
                    <span className="h-3.5 w-px bg-border/80" />
                    <Mountain className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span className="whitespace-nowrap text-muted-foreground font-medium">
                      地形
                    </span>
                    {([1, 1.5, 2.5] as const).map((ex) => (
                      <button
                        key={ex}
                        type="button"
                        onClick={() => setTerrainExaggeration(ex)}
                        className={`cursor-pointer whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
                          terrainExaggeration === ex
                            ? "bg-foreground text-background"
                            : "text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                        }`}
                      >
                        {ex}×
                      </button>
                    ))}
                    <button
                      type="button"
                      title="重置 3D 视角"
                      aria-label="重置 3D 视角"
                      onClick={() =>
                        mapInstanceRef.current?.easeTo({
                          pitch: 60,
                          bearing: -17.6,
                          duration: 500,
                        })
                      }
                      className="ml-0.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Real Interactive ROI Drawing Mode Banner + Save Card */}
            {isROIDrawingActive && (
              <>
                <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-[5000] max-w-[85%]">
                  <div className="flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-gray-950 shadow-lg">
                    <span className="whitespace-nowrap">
                      研究区（ROI）绘制模式：
                      {roiDrawShape === "rectangle" ? "矩形" : "多边形"}
                    </span>
                    {liveRoiAreaM2 > 0 && (
                      <span className="whitespace-nowrap rounded-full bg-black/15 px-2 py-0.5 text-[11px] tabular-nums">
                        {formatAreaMetric(liveRoiAreaM2, unitSystem)}
                      </span>
                    )}
                  </div>
                </div>

                {pendingRoiPolygon ? (
                  <div className="absolute top-14 left-1/2 -translate-x-1/2 z-[5001] w-80 max-w-[92vw] rounded-xl border border-border bg-background/95 p-4 shadow-xl backdrop-blur-md">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-sm font-semibold text-foreground">
                        保存研究区（ROI）
                      </p>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {formatAreaMetric(liveRoiAreaM2, unitSystem)}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={pendingRoiName}
                      onChange={(e) => setPendingRoiName(e.target.value)}
                      placeholder="输入研究区名称（如：研究区 1）"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSavePendingRoi();
                      }}
                      className="flex h-9 w-full rounded-md border border-input bg-input-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      保存后的研究区（ROI）将同步至{" "}
                      <code className="rounded bg-muted px-1">@</code> 引用菜单与空间工作室资产库。
                    </p>
                    <div className="mt-3 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPendingRoiPolygon(null);
                          setRoiVertices([]);
                        }}
                        className="inline-flex h-8 cursor-pointer items-center rounded-md border border-border px-3 text-xs font-medium text-foreground hover:bg-[hsl(var(--hover))]"
                      >
                        重新绘制
                      </button>
                      <button
                        type="button"
                        disabled={savingRoi}
                        onClick={handleSavePendingRoi}
                        className="btn-gradient inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3.5 text-xs font-medium text-background disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {savingRoi ? "保存中..." : "保存研究区"}
                      </button>
                    </div>
                  </div>
                ) : (
                  showRoiHelp && (
                    <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
                      <div className="bg-background/95 text-foreground border border-border px-5 py-3 rounded-xl shadow-lg w-[24rem] max-w-[90vw] pointer-events-auto relative backdrop-blur-sm">
                        <button
                          type="button"
                          onClick={() => setShowRoiHelp(false)}
                          aria-label="关闭提示"
                          className="absolute top-2 right-2 rounded-sm p-1 text-muted-foreground hover:text-foreground hover:bg-foreground/10 cursor-pointer"
                        >
                          <CloseIcon size={15} />
                        </button>
                        <p className="text-sm font-medium text-center">
                          绘制研究区（ROI）
                        </p>
                        <p className="mt-1.5 text-xs text-center text-muted-foreground">
                          {roiDrawShape === "rectangle"
                            ? "点击地图确定第一个角点，再次点击即可完成矩形范围绘制。"
                            : "在地图上依次点击添加顶点，双击或点击“完成绘制”即可闭合多边形。"}
                        </p>
                        <p className="mt-1.5 text-[11px] text-center text-muted-foreground border-t border-border pt-1.5">
                          按 <span className="font-semibold">Esc</span> 键取消绘制。
                        </p>
                      </div>
                    </div>
                  )
                )}
              </>
            )}

            {/* Real Turf.js Measure Tool Floating Banner */}
            {measureMode !== "off" && !isROIDrawingActive && (
              <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-[5000] flex max-w-[92%] items-center gap-2 rounded-full border border-blue-500/40 bg-background/95 px-3.5 py-1.5 text-xs shadow-lg backdrop-blur-md">
                <Ruler className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                <div className="inline-flex shrink-0 rounded-full bg-muted p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMeasureMode("distance");
                      setMeasurePoints([]);
                      setMeasureHoverPoint(null);
                    }}
                    className={`cursor-pointer whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      measureMode === "distance"
                        ? "bg-foreground text-background"
                        : "text-muted-foreground"
                    }`}
                  >
                    测距
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMeasureMode("area");
                      setMeasurePoints([]);
                      setMeasureHoverPoint(null);
                    }}
                    className={`cursor-pointer whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      measureMode === "area"
                        ? "bg-foreground text-background"
                        : "text-muted-foreground"
                    }`}
                  >
                    测面
                  </button>
                </div>
                <span className="truncate whitespace-nowrap font-semibold text-foreground tabular-nums">
                  {measureReadout ?? "点击地图开始测量"}
                </span>
                {measurePoints.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMeasurePoints([]);
                      setMeasureHoverPoint(null);
                    }}
                    className="shrink-0 cursor-pointer whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                  >
                    清除
                  </button>
                )}
                <button
                  type="button"
                  aria-label="关闭测量工具"
                  onClick={() => {
                    setMeasureMode("off");
                    setMeasurePoints([]);
                    setMeasureHoverPoint(null);
                  }}
                  className="shrink-0 cursor-pointer rounded-full p-0.5 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                >
                  <CloseIcon size={13} />
                </button>
              </div>
            )}

            {/* Map Layers Slide-in Drawer (left) */}
            <div
              className={`absolute top-20 bottom-20 left-0 z-50 max-w-full transition-transform duration-300 ${
                layersDrawerOpen ? "translate-x-0" : "-translate-x-full"
              }`}
            >
              <div
                className="relative h-full max-w-full shadow-lg rounded-r-xl overflow-hidden bg-[hsl(var(--background-chat-area))] border-r border-[hsl(var(--sidebar-border))]"
                style={{ width: `${layersDrawerWidth}px` }}
              >
                {/* Right-edge resize handle */}
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="调整图层面板宽度"
                  onMouseDown={handleStartResizeLayersDrawer}
                  className="absolute top-0 right-0 z-30 h-full w-2 cursor-ew-resize group rounded-r-xl"
                >
                  <div className="absolute inset-y-0 right-0 w-1 bg-blue-400 dark:bg-blue-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>

                <div className="flex flex-col w-full h-full">
                  <div
                    className="flex items-center justify-end gap-2 p-3 relative"
                    style={{
                      backgroundColor: "hsl(var(--background-sidebar))",
                    }}
                  >
                    <h2 className="text-sm font-medium text-foreground">
                      地图图层
                    </h2>
                    <button
                      type="button"
                      aria-label="关闭图层面板"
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
                        placeholder="搜索图层..."
                        aria-label="搜索图层"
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
                        {allVisible ? "全部隐藏" : "全部显示"}
                      </button>
                      <span className="text-xs text-muted-foreground">
                        共 {filteredLayers.length} 个图层
                      </span>
                    </div>
                  )}

                  <div className="flex-1 overflow-y-auto custom-scrollbar">
                    {filteredLayers.length === 0 ? (
                      <div className="flex h-full items-center justify-center px-3 py-10 text-center text-sm text-muted-foreground">
                        {layerSearch.trim()
                          ? "未找到匹配的图层。"
                          : "暂无图层。请在对话中发起空间分析或绘制研究区（ROI）。"}
                      </div>
                    ) : (
                      <ul aria-label="地图图层列表（顶层优先）">
                        {filteredLayers.map((layer) => {
                          const legendExpanded = Boolean(
                            expandedLegendIds[layer.id]
                          );
                          const opacityOpen = opacityOpenLayerId === layer.id;
                          const sessionIdx = sessionLayers.findIndex(
                            (sl) => sl.id === layer.id
                          );
                          const canReorder =
                            Boolean(chatId) &&
                            sessionIdx >= 0 &&
                            sessionLayers.length > 1;

                          return (
                            <li
                              key={layer.id}
                              onDragOver={(e) => {
                                if (canReorder && dragLayerIdx !== null) {
                                  e.preventDefault();
                                }
                              }}
                              onDrop={() => {
                                if (
                                  canReorder &&
                                  chatId &&
                                  dragLayerIdx !== null &&
                                  dragLayerIdx !== sessionIdx
                                ) {
                                  reorderLayerInSession(
                                    chatId,
                                    dragLayerIdx,
                                    sessionIdx
                                  );
                                }
                                setDragLayerIdx(null);
                              }}
                            >
                              <div className="relative group select-none transition-all hover:bg-foreground/5">
                                <div className="px-3 py-3 flex flex-col gap-1.5">
                                  {/* Row 1: Reorder handle + Eye toggle + Title & timestamp */}
                                  <div className="flex items-center gap-2 min-w-0">
                                    <button
                                      type="button"
                                      disabled={!canReorder}
                                      aria-disabled={!canReorder}
                                      draggable={canReorder}
                                      onDragStart={(e) => {
                                        if (!canReorder) {
                                          e.preventDefault();
                                          return;
                                        }
                                        e.dataTransfer.effectAllowed = "move";
                                        e.dataTransfer.setData("text/plain", layer.id);
                                        setDragLayerIdx(sessionIdx);
                                      }}
                                      onDragEnd={() => setDragLayerIdx(null)}
                                      aria-label={`调整 ${layer.name} 顺序`}
                                      title={
                                        canReorder
                                          ? "拖拽调整图层顺序"
                                          : "添加更多图层后可调整顺序"
                                      }
                                      className={`flex shrink-0 items-center rounded-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                                        canReorder
                                          ? "cursor-grab opacity-75 hover:opacity-100"
                                          : "cursor-not-allowed opacity-40"
                                      }`}
                                      style={{ touchAction: "none" }}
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
                                          ? `隐藏 ${layer.name}`
                                          : `显示 ${layer.name}`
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
                                          className="text-current"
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
                                      <div className="flex items-start gap-4">
                                        <div className="flex-1 min-w-0">
                                          <span className="text-sm font-medium text-foreground block overflow-x-auto whitespace-nowrap custom-scrollbar pb-1">
                                            {layer.name}
                                          </span>
                                          <p className="truncate text-xs text-muted-foreground">
                                            {layer.createdAt}
                                          </p>
                                        </div>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Row 2: Exact 4 GeoRetina action buttons (Zoom, Style/Opacity Palette, Delete, Legend) */}
                                  <div className="flex items-center gap-2 ml-11 transition-opacity relative">
                                    <button
                                      type="button"
                                      title="缩放到图层"
                                      aria-label={`缩放到 ${layer.name}`}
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
                                        className="text-current"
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
                                      title="样式、不透明度与导出"
                                      aria-label={`设置 ${layer.name} 样式与不透明度`}
                                      aria-expanded={opacityOpen}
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
                                        className="text-current"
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
                                      aria-label={`删除 ${layer.name}`}
                                      title={`删除 ${layer.name}`}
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
                                        className="text-current"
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

                                    {layer.legend.length > 0 && (
                                      <button
                                        type="button"
                                        aria-label={`展开或收起 ${layer.name} 图例`}
                                        title={`展开或收起 ${layer.name} 图例`}
                                        aria-expanded={legendExpanded}
                                        onClick={() =>
                                          setExpandedLegendIds((prev) => ({
                                            ...prev,
                                            [layer.id]: !prev[layer.id],
                                          }))
                                        }
                                        className="justify-center whitespace-nowrap text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none hover:bg-[hsl(var(--hover))] cursor-pointer flex items-center gap-1 h-7 w-7 rounded-sm p-0 text-muted-foreground hover:text-foreground/80"
                                      >
                                        <svg
                                          xmlns="http://www.w3.org/2000/svg"
                                          width="16"
                                          height="16"
                                          viewBox="0 0 24 24"
                                          fill="none"
                                          color="currentColor"
                                          stroke="currentColor"
                                          strokeWidth="2"
                                          className={`text-current transition-transform duration-200 ${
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
                                    )}
                                  </div>

                                  {opacityOpen && (
                                    <div className="ml-11 mt-1 space-y-2 rounded-md border border-border/70 bg-background/85 p-2.5 shadow-sm">
                                      <div>
                                        <div className="flex items-center justify-between text-[11px] text-muted-foreground mb-1">
                                          <span>不透明度</span>
                                          <span className="tabular-nums font-medium text-foreground">
                                            {Math.round(layer.opacity * 100)}%
                                          </span>
                                        </div>
                                        <input
                                          type="range"
                                          min={0}
                                          max={100}
                                          aria-label={`调整 ${layer.name} 不透明度`}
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
                                        <div className="mt-1.5 flex items-center gap-1">
                                          {[25, 50, 85, 100].map((pct) => (
                                            <button
                                              key={pct}
                                              type="button"
                                              onClick={() =>
                                                chatId &&
                                                setSessionLayerOpacity(
                                                  chatId,
                                                  layer.id,
                                                  pct / 100
                                                )
                                              }
                                              className={`flex-1 cursor-pointer rounded px-1 py-0.5 text-[10px] font-medium tabular-nums transition-colors ${
                                                Math.round(layer.opacity * 100) === pct
                                                  ? "bg-foreground text-background"
                                                  : "bg-muted/70 text-muted-foreground hover:text-foreground"
                                              }`}
                                            >
                                              {pct}%
                                            </button>
                                          ))}
                                        </div>
                                      </div>
                                      <div className="flex items-center justify-between gap-1 border-t border-border/60 pt-2">
                                        <button
                                          type="button"
                                          onClick={() => handleExportLayer(layer)}
                                          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded border border-border/70 bg-background px-2 py-1 text-[11px] font-medium text-foreground hover:bg-[hsl(var(--hover))]"
                                        >
                                          <Download className="h-3 w-3" />
                                          导出
                                        </button>
                                        {canReorder && (
                                          <div className="flex items-center gap-1">
                                            <button
                                              type="button"
                                              title="上移图层"
                                              aria-label="上移图层"
                                              disabled={sessionIdx === 0}
                                              onClick={() =>
                                                chatId &&
                                                reorderLayerInSession(
                                                  chatId,
                                                  sessionIdx,
                                                  sessionIdx - 1
                                                )
                                              }
                                              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-border/70 text-muted-foreground hover:bg-[hsl(var(--hover))] hover:text-foreground disabled:opacity-30"
                                            >
                                              <ArrowUp className="h-3 w-3" />
                                            </button>
                                            <button
                                              type="button"
                                              title="下移图层"
                                              aria-label="下移图层"
                                              disabled={
                                                sessionIdx ===
                                                sessionLayers.length - 1
                                              }
                                              onClick={() =>
                                                chatId &&
                                                reorderLayerInSession(
                                                  chatId,
                                                  sessionIdx,
                                                  sessionIdx + 1
                                                )
                                              }
                                              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-border/70 text-muted-foreground hover:bg-[hsl(var(--hover))] hover:text-foreground disabled:opacity-30"
                                            >
                                              <ArrowDown className="h-3 w-3" />
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  )}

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

                    {roiGeometries.length > 0 && (
                      <div className="border-t border-sidebar-border/80 px-3 py-2.5">
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            已保存研究区（ROI）
                          </span>
                          <span className="text-[11px] tabular-nums text-muted-foreground">
                            {roiGeometries.length}
                          </span>
                        </div>
                        <ul className="space-y-1">
                          {roiGeometries.map((roi) => (
                            <li
                              key={roi.id}
                              className="flex items-center justify-between gap-1.5 rounded-md px-2 py-1.5 text-xs hover:bg-foreground/5"
                            >
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-amber-500 bg-amber-500/25" />
                                <span className="truncate font-medium text-foreground">
                                  {roi.name}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-0.5">
                                {roi.geometry && (
                                  <button
                                    type="button"
                                    title={`缩放到 ${roi.name}`}
                                    aria-label={`缩放到 ${roi.name}`}
                                    onClick={() =>
                                      handleZoomToRoi(
                                        roi.geometry as GeoJSON.Geometry
                                      )
                                    }
                                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-[hsl(var(--hover))] hover:text-foreground"
                                  >
                                    <SearchIcon size={13} />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  title={`删除 ${roi.name}`}
                                  aria-label={`删除 ${roi.name}`}
                                  onClick={() => handleDeleteRoi(roi.id)}
                                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-[hsl(var(--hover))] hover:text-red-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom-left Floating Legend Button & Legend Card */}
            {combinedLayers.some((l) => l.visible && l.legend.length > 0) && (
              <div className="absolute bottom-10 left-2.5 z-[60] flex flex-col items-start gap-2">
                {mapLegendOpen && (
                  <div
                    role="region"
                    aria-label="地图图例详情"
                    className="w-60 max-h-72 overflow-y-auto custom-scrollbar rounded-xl border border-border/60 bg-background/90 p-3 text-xs shadow-xl backdrop-blur-xl"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-semibold text-foreground">
                        图例
                      </span>
                      <button
                        type="button"
                        aria-label="关闭图例"
                        onClick={() => setMapLegendOpen(false)}
                        className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-[hsl(var(--hover))] hover:text-foreground"
                      >
                        <CloseIcon size={12} />
                      </button>
                    </div>
                    <div className="space-y-3">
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
                  </div>
                )}

                <button
                  type="button"
                  aria-label="地图图例"
                  aria-expanded={mapLegendOpen}
                  onClick={() => setMapLegendOpen((prev) => !prev)}
                  className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-border/50 bg-background/80 px-3 py-1.5 text-xs font-medium text-foreground shadow-[0_8px_30px_rgb(0,0,0,0.12)] ring-1 ring-black/5 backdrop-blur-xl transition-colors hover:bg-background dark:bg-background/70 dark:ring-white/5"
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
                  图例
                </button>
              </div>
            )}

            {/* Address Search Overlay (1:1 GeoRetina DOM & floating dropdown layout) */}
            {addressSearchOpen && (
              <div
                data-testid="map-address-search-overlay"
                className="absolute inset-0 flex items-center justify-center pointer-events-none z-[10001] -mt-12 sm:-mt-16 md:-mt-20"
              >
                <div
                  ref={addressSearchContainerRef}
                  className="pointer-events-auto w-full max-w-[70%] sm:max-w-[60%] md:max-w-[50%] lg:max-w-[45%] xl:max-w-sm px-3 sm:px-4"
                >
                  <div
                    data-testid="map-address-search-card"
                    className="bg-background/95 backdrop-blur-xs rounded-lg shadow-xl border border-border p-4 w-full min-h-16"
                  >
                    <div className="relative">
                      <input
                        autoFocus
                        type="text"
                        role="combobox"
                        aria-expanded={
                          addressQuery.trim().length > 0 &&
                          addressSuggestions.length > 0
                        }
                        aria-autocomplete="list"
                        aria-controls="map-address-search-listbox"
                        aria-label="搜索地点或输入坐标"
                        value={addressQuery}
                        onChange={(e) => {
                          suppressPlacesQueryRef.current = null;
                          cancelInFlightAddressGeocode();
                          setAddressQuery(e.target.value);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "ArrowDown" && addressSuggestions.length > 0) {
                            e.preventDefault();
                            setAddressActiveIndex((prev) =>
                              (prev + 1) % addressSuggestions.length
                            );
                          } else if (
                            e.key === "ArrowUp" &&
                            addressSuggestions.length > 0
                          ) {
                            e.preventDefault();
                            setAddressActiveIndex((prev) =>
                              (prev - 1 + addressSuggestions.length) %
                              addressSuggestions.length
                            );
                          } else if (e.key === "Enter") {
                            e.preventDefault();
                            if (!addressResolving) {
                              handleSubmitAddressSearch();
                            }
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            setAddressSearchOpen(false);
                          }
                        }}
                        placeholder="搜索地点或输入经纬度坐标"
                        className="flex h-10 rounded-md border border-input bg-input-background px-3 py-2 text-base text-foreground ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm w-full pl-10 pr-10"
                      />
                      <button
                        type="button"
                        aria-label="搜索地点"
                        disabled={addressResolving || addressQuery.trim().length === 0}
                        onClick={handleSubmitAddressSearch}
                        className="cursor-pointer justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none disabled:pointer-events-none disabled:opacity-30 hover:bg-hover hover:text-accent-foreground h-10 py-2 absolute inset-y-0 left-0 flex items-center px-2"
                      >
                        <SearchIcon
                          size={16}
                          className="w-4 h-4 text-foreground"
                        />
                      </button>
                      <button
                        type="button"
                        aria-label="关闭地点搜索"
                        onClick={() => setAddressSearchOpen(false)}
                        className="cursor-pointer justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none disabled:pointer-events-none disabled:opacity-30 hover:bg-hover hover:text-accent-foreground h-10 py-2 absolute inset-y-0 right-0 flex items-center px-2"
                      >
                        <CloseIcon
                          size={16}
                          className="w-4 h-4 text-foreground"
                        />
                      </button>
                    </div>

                    {addressQuery.trim().length > 0 &&
                      addressSuggestions.length > 0 && (
                        <div className="relative">
                          <div
                            data-testid="map-address-search-dropdown"
                            className="absolute top-2 left-0 right-0 border border-border rounded-md bg-background z-10 shadow-lg overflow-hidden"
                          >
                            <div className="h-60 w-full overflow-y-auto custom-scrollbar">
                              <ul
                                id="map-address-search-listbox"
                                role="listbox"
                              >
                                {addressSuggestions.map((item, idx) => (
                                  <li
                                    key={`${item.placeId ?? item.title}-${item.subtitle}-${idx}`}
                                    role="option"
                                    aria-selected={idx === addressActiveIndex}
                                    onMouseEnter={() =>
                                      setAddressActiveIndex(idx)
                                    }
                                    onClick={() => {
                                      void handleSelectAddressSuggestion(item);
                                    }}
                                    className={`cursor-pointer p-2 hover:bg-muted text-sm transition-colors ${
                                      idx === addressActiveIndex
                                        ? "bg-muted"
                                        : ""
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
                        </div>
                      )}
                  </div>
                </div>
              </div>
            )}

            {/* Bottom Center Floating Map Dock */}
            <div className="pointer-events-none absolute inset-x-12 bottom-6 z-[10000] flex justify-center text-foreground">
              {isROIDrawingActive ? (
                <div className="pointer-events-auto relative flex h-fit w-fit items-center justify-center gap-1 rounded-full border border-foreground/15 bg-background/85 px-2 py-1 shadow-lg backdrop-blur-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setRoiDrawShape("rectangle");
                      setRoiVertices([]);
                      setPendingRoiPolygon(null);
                    }}
                    className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-medium transition-colors ${
                      roiDrawShape === "rectangle"
                        ? "bg-foreground text-background"
                        : "text-foreground hover:bg-foreground/10"
                    }`}
                  >
                    <Square className="h-3.5 w-3.5 shrink-0" />
                    矩形
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRoiDrawShape("polygon");
                      setRoiVertices([]);
                      setPendingRoiPolygon(null);
                    }}
                    className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-medium transition-colors ${
                      roiDrawShape === "polygon"
                        ? "bg-foreground text-background"
                        : "text-foreground hover:bg-foreground/10"
                    }`}
                  >
                    <Pentagon className="h-3.5 w-3.5 shrink-0" />
                    多边形
                  </button>
                  {roiDrawShape === "polygon" &&
                    roiVertices.length >= 3 &&
                    !pendingRoiPolygon && (
                      <button
                        type="button"
                        onClick={() => finishPolygonRoi(roiVertices)}
                        className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        完成绘制（{roiVertices.length} 点）
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={cancelRoiDrawing}
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-full bg-destructive px-3 text-xs font-medium text-destructive-foreground hover:bg-destructive/90"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <div
                  id="tour-map-toolbar"
                  className="pointer-events-auto relative flex h-fit w-fit items-center justify-center gap-1 rounded-full border border-border/50 bg-background/85 px-3 py-1 shadow-[0_8px_30px_rgb(0,0,0,0.12)] ring-1 ring-black/5 backdrop-blur-xl dark:bg-background/75 dark:ring-white/5"
                >
                  {/* Basemap Picker Popover */}
                  {basemapPickerOpen && (
                    <div
                      role="dialog"
                      aria-modal="false"
                      aria-label="底图选项"
                      className="pointer-events-auto absolute bottom-full left-1/2 z-[13000] mb-3 w-60 -translate-x-1/2 rounded-2xl border border-foreground/10 bg-background/95 p-2.5 shadow-xl backdrop-blur-xl"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2 pl-1">
                        <span className="text-[11px] font-medium uppercase tracking-wide text-foreground/55">
                          底图
                        </span>
                        <button
                          type="button"
                          aria-label="关闭底图选择"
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
                              className={`group flex flex-col items-center gap-1.5 rounded-lg p-1 text-left transition-colors duration-150 cursor-pointer ${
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
                    aria-label="地图图层"
                    title="地图图层"
                    onClick={() => setLayersDrawerOpen(!layersDrawerOpen)}
                    className={`inline-flex cursor-pointer items-center justify-center h-10 w-10 rounded-sm transition-colors ${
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
                    aria-label="绘制研究区（ROI）"
                    title="绘制研究区（ROI）"
                    onClick={() => {
                      setMeasureMode("off");
                      setMeasurePoints([]);
                      setShowRoiHelp(true);
                      setIsROIDrawingActive(true);
                    }}
                    className="inline-flex cursor-pointer items-center justify-center h-10 w-10 rounded-sm transition-colors text-foreground hover:bg-foreground/10"
                  >
                    <SelectRoiIcon size={18} />
                  </button>

                  <button
                    type="button"
                    aria-label="测距或测面"
                    title="测量（测距 / 测面）"
                    onClick={() => {
                      if (measureMode === "off") {
                        setMeasureMode("distance");
                      } else {
                        setMeasureMode("off");
                        setMeasurePoints([]);
                        setMeasureHoverPoint(null);
                      }
                    }}
                    className={`inline-flex cursor-pointer items-center justify-center h-10 w-10 rounded-sm transition-colors ${
                      measureMode !== "off"
                        ? "bg-foreground/15 text-foreground"
                        : "text-foreground hover:bg-foreground/10"
                    }`}
                  >
                    <Ruler className="h-[18px] w-[18px]" />
                  </button>

                  <button
                    id="tour-map-toggle-basemap"
                    type="button"
                    aria-label="切换底图"
                    title="切换底图"
                    onClick={() => setBasemapPickerOpen(!basemapPickerOpen)}
                    className={`inline-flex cursor-pointer items-center justify-center h-10 w-10 rounded-sm transition-colors ${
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
                    aria-label="属性表"
                    title="属性表"
                    onClick={() => setAttrTableOpen(!attrTableOpen)}
                    className={`inline-flex cursor-pointer items-center justify-center h-10 w-10 rounded-sm transition-colors ${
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
                    aria-label="搜索地点"
                    title="搜索地点"
                    onClick={() => setAddressSearchOpen(!addressSearchOpen)}
                    className={`inline-flex cursor-pointer items-center justify-center h-10 w-10 rounded-sm transition-colors ${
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
          </div>

          {/* Real Interactive Bottom Attribute Table Split Pane */}
          {attrTableOpen && (
            <div className="flex h-60 shrink-0 flex-col border-t border-border bg-background z-[10002]">
              <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-muted/50 px-3">
                <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-foreground">
                  属性表
                </span>
                {attrDatasets.length > 0 && (
                  <>
                    <select
                      aria-label="选择属性表矢量图层"
                      value={activeAttrDataset?.id ?? ""}
                      onChange={(e) => {
                        setAttrLayerId(e.target.value);
                        setAttrSortCol(null);
                      }}
                      className="h-7 max-w-[220px] rounded border border-input bg-background px-2 text-xs text-foreground"
                    >
                      {attrDatasets.map((ds) => (
                        <option key={ds.id} value={ds.id}>
                          {ds.name} ({ds.features.length})
                        </option>
                      ))}
                    </select>
                    <input
                      type="search"
                      value={attrSearch}
                      onChange={(e) => setAttrSearch(e.target.value)}
                      placeholder="筛选属性记录..."
                      className="h-7 w-40 rounded border border-input bg-background px-2 text-xs text-foreground placeholder:text-muted-foreground"
                    />
                    <span className="shrink-0 whitespace-nowrap text-[11px] text-muted-foreground tabular-nums">
                      共 {filteredAttrRows.length} 条记录
                    </span>
                    <button
                      type="button"
                      onClick={handleExportAttrCsv}
                      className="ml-auto inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded border border-border bg-background px-2 text-[11px] font-medium text-foreground hover:bg-hover"
                    >
                      <Download className="h-3 w-3 shrink-0" />
                      导出 CSV
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setAttrTableOpen(false)}
                  aria-label="关闭属性表"
                  className={`${
                    attrDatasets.length === 0 ? "ml-auto" : ""
                  } inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-hover hover:text-foreground`}
                >
                  <CloseIcon size={14} />
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-auto">
                {!activeAttrDataset || activeAttrDataset.fields.length === 0 ? (
                  <div className="flex h-full items-center justify-center px-4 text-xs text-muted-foreground">
                    当前会话暂无矢量要素或已保存的研究区（ROI）。请先绘制研究区或运行矢量分析以查看属性表。
                  </div>
                ) : (
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 bg-muted/90 backdrop-blur-sm">
                      <tr className="border-b border-border">
                        <th className="w-10 px-2 py-1.5 font-medium text-muted-foreground">
                          #
                        </th>
                        {activeAttrDataset.fields.map((col) => (
                          <th
                            key={col}
                            onClick={() => {
                              if (attrSortCol === col) {
                                setAttrSortAsc(!attrSortAsc);
                              } else {
                                setAttrSortCol(col);
                                setAttrSortAsc(true);
                              }
                            }}
                            className="cursor-pointer whitespace-nowrap px-2.5 py-1.5 font-medium text-muted-foreground hover:text-foreground select-none"
                          >
                            {ATTRIBUTE_FIELD_LABELS[col] ?? col}
                            {attrSortCol === col
                              ? attrSortAsc
                                ? " ↑"
                                : " ↓"
                              : ""}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredAttrRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={activeAttrDataset.fields.length + 1}
                            className="px-4 py-6 text-center text-xs text-muted-foreground"
                          >
                            未找到匹配的属性记录
                          </td>
                        </tr>
                      ) : (
                        filteredAttrRows.slice(0, 200).map((row) => (
                          <tr
                            key={row.idx}
                            onClick={() => handleZoomToFeature(row.feat)}
                            title="点击行缩放到对应要素"
                            className="cursor-pointer hover:bg-hover/70"
                          >
                            <td className="px-2 py-1.5 text-muted-foreground tabular-nums">
                              {row.idx + 1}
                            </td>
                            {activeAttrDataset.fields.map((col) => (
                              <td
                                key={col}
                                className="max-w-[220px] truncate px-2.5 py-1.5 text-foreground"
                              >
                                {formatAttributeDisplayValue(col, row.props[col])}
                              </td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
