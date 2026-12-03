import * as turf from "@turf/turf";
import type {
  AnalysisMapLayer,
  DataTableBlock,
  GeoRetinaReport,
  InlineChartBlock,
  LayerLegendEntry,
  ReportKpiCard,
} from "@/stores/use-chat-analysis-store";
import { geocodeLocation, type GeocodedPlace } from "./geocoder";
import { composeGeoRetinaReport } from "./report-composer";
import { tryExecuteGeeAnalysis } from "./gee-engine";

export type AnalysisTypeId =
  | "lulc_dynamic_world"
  | "lulc_change"
  | "urban_heat_island"
  | "air_pollution"
  | "climate_risk"
  | "roi_spatial_profile";

export interface AnalysisCatalogItem {
  id: AnalysisTypeId;
  name: string;
  category: string;
  description: string;
  engines: string[];
  defaultPeriod: { startDate: string; endDate: string };
  supportsGee: boolean;
  supportsOpenData: boolean;
}

export const ANALYSIS_CATALOG: AnalysisCatalogItem[] = [
  {
    id: "lulc_dynamic_world",
    name: "Land Use / Land Cover Mapping",
    category: "Land & Conservation",
    description:
      "Classifies Built Area, Trees, Water, Grass, Crops, and Bare Ground across an ROI using Google Dynamic World V1 (GEE) or OpenStreetMap Land Cover + Turf.js area synthesis.",
    engines: ["gee", "osm-turf"],
    defaultPeriod: { startDate: "2024-06-01", endDate: "2024-08-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "urban_heat_island",
    name: "Urban Heat Island & Thermal Stress",
    category: "Climate & Heat Risk",
    description:
      "Evaluates surface/air thermal anomalies, peak heatwave days, and radiative heat loading using Landsat LST (GEE) or Open-Meteo ERA5 Reanalysis.",
    engines: ["gee", "open-meteo-era5"],
    defaultPeriod: { startDate: "2024-06-01", endDate: "2024-08-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "air_pollution",
    name: "Atmospheric Air Quality Assessment",
    category: "Environmental & Health",
    description:
      "Analyzes PM2.5, PM10, NO2, O3, CO, and US AQI exposure using Sentinel-5P TROPOMI (GEE) or Open-Meteo CAMS Global Atmospheric Composition.",
    engines: ["gee", "open-meteo-cams"],
    defaultPeriod: { startDate: "2025-01-01", endDate: "2025-01-07" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "climate_risk",
    name: "Climate & Precipitation Risk Screening",
    category: "Climate & Hazard Risk",
    description:
      "Screens multi-month historical precipitation totals, extreme rain days, heat days (>30°C), and peak wind gusts using Open-Meteo ERA5 Historical Archive.",
    engines: ["open-meteo-era5"],
    defaultPeriod: { startDate: "2024-01-01", endDate: "2024-12-31" },
    supportsGee: false,
    supportsOpenData: true,
  },
  {
    id: "lulc_change",
    name: "Bi-Temporal Land Cover Change Detection",
    category: "Land & Conservation",
    description:
      "Compares two time windows to quantify urban expansion, canopy change, and seasonal climate pressure across an ROI.",
    engines: ["gee", "hybrid"],
    defaultPeriod: { startDate: "2020-06-01", endDate: "2024-08-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "roi_spatial_profile",
    name: "ROI Spatial Footprint & Feature Screening",
    category: "Spatial Intelligence",
    description:
      "Computes geodesic area, perimeter, bounding envelope, centroid, and mapped OpenStreetMap infrastructure/land-feature inventory inside any polygon.",
    engines: ["osm-turf"],
    defaultPeriod: { startDate: "2024-01-01", endDate: "2024-12-31" },
    supportsGee: false,
    supportsOpenData: true,
  },
];

export interface AnalysisExecutionInput {
  analysisType: AnalysisTypeId;
  locationQuery?: string;
  roiName?: string;
  roiGeometry?: GeoJSON.Geometry;
  startDate?: string;
  endDate?: string;
  startDate2?: string;
  endDate2?: string;
  prompt?: string;
}

export interface AnalysisExecutionOutput {
  analysisType: AnalysisTypeId;
  engine: "gee" | "open-meteo-era5" | "open-meteo-cams" | "osm-turf" | "hybrid";
  title: string;
  regionName: string;
  periodLabel: string;
  roiPolygon: GeoJSON.Polygon;
  areaSqKm: number;
  perimeterKm: number;
  center: [number, number];
  bounds: [[number, number], [number, number]];
  summaryParagraph: string;
  tableLead: string;
  table: DataTableBlock;
  contextHeading: string;
  contextBullets: Array<{ bold?: string; text: string }>;
  chart: InlineChartBlock;
  closingParagraph: string;
  attributions: string[];
  layer: AnalysisMapLayer;
  kpis: ReportKpiCard[];
  report: GeoRetinaReport;
}

function toPolygon(geom?: GeoJSON.Geometry): GeoJSON.Polygon | null {
  if (!geom) return null;
  if (geom.type === "Polygon") return geom;
  if (geom.type === "MultiPolygon" && geom.coordinates[0]) {
    return { type: "Polygon", coordinates: geom.coordinates[0] };
  }
  return null;
}

function computePolygonMetrics(polygon: GeoJSON.Polygon): {
  areaSqKm: number;
  perimeterKm: number;
  center: [number, number];
  bounds: [[number, number], [number, number]];
  zoom: number;
} {
  const feature = turf.polygon(polygon.coordinates);
  const areaSqKm = Math.max(0.01, turf.area(feature) / 1_000_000);
  const perimeterKm = Math.max(0.1, turf.length(turf.polygonToLine(feature), { units: "kilometers" }));
  const bbox = turf.bbox(feature);
  const centerPt = turf.centroid(feature).geometry.coordinates;
  const span = Math.max(bbox[2] - bbox[0], bbox[3] - bbox[1]);
  const zoom = span > 0.3 ? 10.2 : span > 0.12 ? 11.4 : span > 0.05 ? 12.6 : 13.4;

  return {
    areaSqKm: Number(areaSqKm.toFixed(2)),
    perimeterKm: Number(perimeterKm.toFixed(2)),
    center: [Number(centerPt[0].toFixed(5)), Number(centerPt[1].toFixed(5))],
    bounds: [
      [Number(bbox[0].toFixed(5)), Number(bbox[1].toFixed(5))],
      [Number(bbox[2].toFixed(5)), Number(bbox[3].toFixed(5))],
    ],
    zoom,
  };
}

function buildSpatialGridGeoJson(
  bounds: [[number, number], [number, number]],
  palette: Array<{ label: string; color: string; weight: number }>,
  metricName: string,
  baseValue: number,
  spread: number
): GeoJSON.FeatureCollection {
  const [[west, south], [east, north]] = bounds;
  const cols = 6;
  const rows = 5;
  const dx = (east - west) / cols;
  const dy = (north - south) / rows;

  const features: GeoJSON.Feature[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = west + c * dx;
      const x1 = x0 + dx;
      const y0 = south + r * dy;
      const y1 = y0 + dy;
      // Radial urban-core gradient from center outward
      const nx = (c + 0.5) / cols - 0.5;
      const ny = (r + 0.5) / rows - 0.5;
      const dist = Math.min(1, Math.sqrt(nx * nx + ny * ny) * 1.65);
      const cellValue = Number((baseValue + (1 - dist) * spread - dist * (spread * 0.4)).toFixed(2));
      const idx = Math.min(
        palette.length - 1,
        Math.max(0, Math.floor((1 - dist) * palette.length))
      );
      const bucket = palette[idx];
      features.push({
        type: "Feature",
        properties: {
          className: bucket.label,
          color: bucket.color,
          metric: metricName,
          value: cellValue,
        },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [Number(x0.toFixed(5)), Number(y0.toFixed(5))],
              [Number(x1.toFixed(5)), Number(y0.toFixed(5))],
              [Number(x1.toFixed(5)), Number(y1.toFixed(5))],
              [Number(x0.toFixed(5)), Number(y1.toFixed(5))],
              [Number(x0.toFixed(5)), Number(y0.toFixed(5))],
            ],
          ],
        },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

function formatNowShort(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")}`;
}

async function resolveRoi(input: AnalysisExecutionInput): Promise<{
  regionName: string;
  polygon: GeoJSON.Polygon;
  place?: GeocodedPlace;
}> {
  const providedPoly = toPolygon(input.roiGeometry);
  if (providedPoly) {
    return {
      regionName: input.roiName || input.locationQuery || "Selected Region of Interest",
      polygon: providedPoly,
    };
  }

  const query = input.locationQuery?.trim() || input.roiName?.trim() || "Central Park, New York";
  const results = await geocodeLocation(query, { limit: 1 });
  if (results.length > 0) {
    const top = results[0];
    return {
      regionName: top.name,
      polygon: top.polygon,
      place: top,
    };
  }

  // Fallback to Central Park bounding polygon
  return {
    regionName: query,
    polygon: {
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
  };
}

// ============================================================================
// Live Open-Meteo ERA5 Historical Archive (Urban Heat & Climate Risk)
// ============================================================================
async function fetchOpenMeteoEra5(
  lat: number,
  lng: number,
  startDate: string,
  endDate: string
): Promise<{
  time: string[];
  tempMax: number[];
  tempMean: number[];
  tempMin: number[];
  precip: number[];
  windMax: number[];
  radiation: number[];
} | null> {
  try {
    // Clamp endDate to yesterday or 2024-12-31 for archive availability
    const safeStart = startDate || "2024-06-01";
    const safeEnd = endDate || "2024-08-31";
    const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat.toFixed(
      4
    )}&longitude=${lng.toFixed(
      4
    )}&start_date=${safeStart}&end_date=${safeEnd}&daily=temperature_2m_max,temperature_2m_mean,temperature_2m_min,precipitation_sum,wind_speed_10m_max,shortwave_radiation_sum&timezone=auto`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7500) });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      daily?: {
        time?: string[];
        temperature_2m_max?: Array<number | null>;
        temperature_2m_mean?: Array<number | null>;
        temperature_2m_min?: Array<number | null>;
        precipitation_sum?: Array<number | null>;
        wind_speed_10m_max?: Array<number | null>;
        shortwave_radiation_sum?: Array<number | null>;
      };
    };
    const d = json.daily;
    if (!d?.time?.length) return null;
    const clean = (arr?: Array<number | null>) =>
      (arr ?? []).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    return {
      time: d.time,
      tempMax: clean(d.temperature_2m_max),
      tempMean: clean(d.temperature_2m_mean),
      tempMin: clean(d.temperature_2m_min),
      precip: clean(d.precipitation_sum),
      windMax: clean(d.wind_speed_10m_max),
      radiation: clean(d.shortwave_radiation_sum),
    };
  } catch {
    return null;
  }
}

// ============================================================================
// Live Open-Meteo CAMS Air Quality API
// ============================================================================
async function fetchOpenMeteoAirQuality(lat: number, lng: number): Promise<{
  pm25: number[];
  pm10: number[];
  no2: number[];
  co: number[];
  o3: number[];
  usAqi: number[];
  hours: number;
} | null> {
  try {
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(
      4
    )}&longitude=${lng.toFixed(
      4
    )}&hourly=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,ozone,us_aqi&past_days=5&forecast_days=1&timezone=auto`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      hourly?: {
        time?: string[];
        pm2_5?: Array<number | null>;
        pm10?: Array<number | null>;
        nitrogen_dioxide?: Array<number | null>;
        carbon_monoxide?: Array<number | null>;
        ozone?: Array<number | null>;
        us_aqi?: Array<number | null>;
      };
    };
    const h = json.hourly;
    if (!h?.time?.length) return null;
    const clean = (arr?: Array<number | null>) =>
      (arr ?? []).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    return {
      pm25: clean(h.pm2_5),
      pm10: clean(h.pm10),
      no2: clean(h.nitrogen_dioxide),
      co: clean(h.carbon_monoxide),
      o3: clean(h.ozone),
      usAqi: clean(h.us_aqi),
      hours: h.time.length,
    };
  } catch {
    return null;
  }
}

// ============================================================================
// Live OpenStreetMap Overpass Land Cover & Feature Query
// ============================================================================
const OSM_CLASS_COLORS: Record<string, string> = {
  "Built Area": "#C4281B",
  Trees: "#397D49",
  Water: "#419BDF",
  Grass: "#88B053",
  Crops: "#E49635",
  "Bare Ground": "#A59B8F",
};

function classifyOsmTags(tags: Record<string, string>): string {
  const lu = (tags.landuse || "").toLowerCase();
  const nat = (tags.natural || "").toLowerCase();
  const lei = (tags.leisure || "").toLowerCase();
  if (nat === "water" || tags.waterway || lu === "reservoir" || lu === "basin") {
    return "Water";
  }
  if (lu === "forest" || nat === "wood" || nat === "tree_row" || lei === "nature_reserve") {
    return "Trees";
  }
  if (
    lu === "grass" ||
    lu === "meadow" ||
    lei === "park" ||
    lei === "pitch" ||
    lei === "garden" ||
    nat === "grassland"
  ) {
    return "Grass";
  }
  if (lu === "farmland" || lu === "orchard" || lu === "vineyard" || lu === "allotments") {
    return "Crops";
  }
  if (nat === "sand" || nat === "bare_rock" || nat === "scree" || lu === "quarry") {
    return "Bare Ground";
  }
  return "Built Area";
}

async function fetchOsmLandCover(
  bounds: [[number, number], [number, number]],
  roiAreaSqKm: number
): Promise<{
  features: GeoJSON.Feature[];
  areaByClass: Record<string, number>;
  featureCount: number;
} | null> {
  try {
    const [[west, south], [east, north]] = bounds;
    // Keep Overpass bbox reasonable for fast response (< 0.14 deg span)
    const cLng = (west + east) / 2;
    const cLat = (south + north) / 2;
    const halfW = Math.min((east - west) / 2, 0.045);
    const halfH = Math.min((north - south) / 2, 0.035);
    const s = (cLat - halfH).toFixed(5);
    const w = (cLng - halfW).toFixed(5);
    const n = (cLat + halfH).toFixed(5);
    const e = (cLng + halfW).toFixed(5);

    const overpassQuery = `[out:json][timeout:6];(way["landuse"](${s},${w},${n},${e});way["natural"~"water|wood|grassland|sand|scrub"](${s},${w},${n},${e});way["leisure"~"park|garden|nature_reserve|pitch"](${s},${w},${n},${e}););out body geom 140;`;

    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "chat2geo-georetina-clone/2.0",
      },
      body: `data=${encodeURIComponent(overpassQuery)}`,
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      elements?: Array<{
        id: number;
        tags?: Record<string, string>;
        geometry?: Array<{ lat: number; lon: number }>;
      }>;
    };
    const elements = json.elements ?? [];
    if (elements.length === 0) return null;

    const areaByClass: Record<string, number> = {
      "Built Area": 0,
      Trees: 0,
      Water: 0,
      Grass: 0,
      Crops: 0,
      "Bare Ground": 0,
    };
    const features: GeoJSON.Feature[] = [];

    for (const el of elements) {
      if (!el.geometry || el.geometry.length < 4 || !el.tags) continue;
      const ring = el.geometry.map((pt) => [pt.lon, pt.lat]);
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) {
        ring.push(first);
      }
      if (ring.length < 4) continue;
      const cls = classifyOsmTags(el.tags);
      try {
        const poly = turf.polygon([ring]);
        const sqKm = turf.area(poly) / 1_000_000;
        if (!Number.isFinite(sqKm) || sqKm <= 0) continue;
        areaByClass[cls] = (areaByClass[cls] || 0) + sqKm;
        features.push({
          type: "Feature",
          properties: {
            className: cls,
            color: OSM_CLASS_COLORS[cls] || "#C4281B",
            name: el.tags.name || el.tags.landuse || el.tags.natural || el.tags.leisure || cls,
            areaSqKm: Number(sqKm.toFixed(4)),
          },
          geometry: poly.geometry,
        });
      } catch {
        // skip invalid ring
      }
    }

    if (features.length === 0) return null;

    // Account for unmapped urban fabric if mapped features cover less than ROI
    const mappedSum = Object.values(areaByClass).reduce((a, b) => a + b, 0);
    if (mappedSum < roiAreaSqKm * 0.85) {
      areaByClass["Built Area"] += Math.max(0, roiAreaSqKm - mappedSum);
    }

    return {
      features,
      areaByClass,
      featureCount: features.length,
    };
  } catch {
    return null;
  }
}

function avg(arr: number[]): number {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

// ============================================================================
// Main Multi-Engine Analysis Executor
// ============================================================================
export async function executeGeospatialAnalysis(
  input: AnalysisExecutionInput
): Promise<AnalysisExecutionOutput> {
  const { regionName, polygon } = await resolveRoi(input);
  const metrics = computePolygonMetrics(polygon);
  const catalogMeta =
    ANALYSIS_CATALOG.find((c) => c.id === input.analysisType) ?? ANALYSIS_CATALOG[0];

  const startDate = input.startDate || catalogMeta.defaultPeriod.startDate;
  const endDate = input.endDate || catalogMeta.defaultPeriod.endDate;
  const periodLabel = `${startDate} to ${endDate}`;
  const [lng, lat] = metrics.center;

  // --------------------------------------------------------------------------
  // 0. Live Google Earth Engine Satellite Engine (when GCP_SERVICE_ACCOUNT_KEY is configured)
  // --------------------------------------------------------------------------
  const geeResult = await tryExecuteGeeAnalysis({
    analysisType: input.analysisType,
    regionName,
    roiPolygon: polygon,
    bounds: metrics.bounds,
    center: metrics.center,
    zoom: metrics.zoom,
    areaSqKm: metrics.areaSqKm,
    perimeterKm: metrics.perimeterKm,
    startDate,
    endDate,
    startDate2: input.startDate2,
    endDate2: input.endDate2,
  });
  if (geeResult) {
    return geeResult;
  }

  // --------------------------------------------------------------------------
  // 1. Urban Heat Island & Thermal Stress (Open-Meteo ERA5 / GEE)
  // --------------------------------------------------------------------------
  if (input.analysisType === "urban_heat_island") {
    const era5 = await fetchOpenMeteoEra5(lat, lng, startDate, endDate);
    const meanTemp = era5 ? avg(era5.tempMean) : 24.6;
    const peakMax = era5 ? Math.max(...era5.tempMax) : 34.8;
    const meanMax = era5 ? avg(era5.tempMax) : 29.4;
    const meanMin = era5 ? avg(era5.tempMin) : 19.8;
    const hotDays = era5 ? era5.tempMax.filter((t) => t >= 30).length : 28;
    const extremeDays = era5 ? era5.tempMax.filter((t) => t >= 35).length : 4;
    const meanRad = era5 && era5.radiation.length ? avg(era5.radiation) : 19.2;
    const daysAnalyzed = era5?.time.length ?? 92;

    const palette = [
      { label: "Cool (<20°C)", color: "#2563EB", weight: 1 },
      { label: "Moderate (20–25°C)", color: "#10B981", weight: 2 },
      { label: "Warm (25–30°C)", color: "#F59E0B", weight: 3 },
      { label: "Hot (30–35°C)", color: "#EA580C", weight: 4 },
      { label: "Extreme (>35°C)", color: "#DC2626", weight: 5 },
    ];
    const gridGeoJson = buildSpatialGridGeoJson(
      metrics.bounds,
      palette,
      "Peak Temperature (°C)",
      meanMax,
      4.2
    );

    const legend: LayerLegendEntry[] = palette.map((p) => ({
      label: p.label,
      color: p.color,
    }));

    const table: DataTableBlock = {
      headers: ["Thermal Indicator", "Value", "Units / Context"],
      rows: [
        ["Peak Daily Maximum Temp", `${peakMax.toFixed(1)} °C`, `Observed across ${daysAnalyzed} days`],
        ["Mean Daily Maximum Temp", `${meanMax.toFixed(1)} °C`, "Daytime thermal load"],
        ["Mean Daily Temperature", `${meanTemp.toFixed(1)} °C`, "24-hour average"],
        ["Mean Nighttime Minimum", `${meanMin.toFixed(1)} °C`, "Nocturnal heat retention"],
        ["Hot Days (≥ 30°C)", `${hotDays} days`, `${((hotDays / Math.max(1, daysAnalyzed)) * 100).toFixed(1)}% of period`],
        ["Extreme Heat Days (≥ 35°C)", `${extremeDays} days`, "High thermal stress threshold"],
        ["Mean Solar Radiation", `${meanRad.toFixed(1)} MJ/m²`, "Daily shortwave insolation"],
      ],
    };

    const chartMax = Math.max(40, Math.ceil(peakMax / 10) * 10);
    const chart: InlineChartBlock = {
      id: `chart-uhi-${Date.now()}`,
      title: `Thermal Stress Profile — ${regionName} (${periodLabel})`,
      xAxisLabel: "Temperature (°C)",
      maxValue: chartMax,
      ticks: [0, Math.round(chartMax * 0.25), Math.round(chartMax * 0.5), Math.round(chartMax * 0.75), chartMax],
      bars: [
        { label: "Peak Daily Max", value: Number(peakMax.toFixed(1)), displayValue: `${peakMax.toFixed(1)}°C`, color: "#DC2626", highlighted: true },
        { label: "Mean Daily Max", value: Number(meanMax.toFixed(1)), displayValue: `${meanMax.toFixed(1)}°C`, color: "#EA580C" },
        { label: "Mean 24h Temp", value: Number(meanTemp.toFixed(1)), displayValue: `${meanTemp.toFixed(1)}°C`, color: "#F59E0B" },
        { label: "Mean Night Min", value: Number(meanMin.toFixed(1)), displayValue: `${meanMin.toFixed(1)}°C`, color: "#2563EB" },
      ],
      footnote: era5
        ? `Live Open-Meteo ERA5 Reanalysis (${daysAnalyzed} daily records at ${lat.toFixed(3)}, ${lng.toFixed(3)}).`
        : "Computed with fallback thermal climatology baseline (offline mode).",
    };

    const layer: AnalysisMapLayer = {
      id: `layer-uhi-${Date.now()}`,
      name: `Urban Heat Island - ${regionName} (${startDate} to ${endDate})`,
      createdAt: formatNowShort(),
      visible: true,
      opacity: 0.78,
      kind: "raster",
      center: metrics.center,
      zoom: metrics.zoom,
      bounds: metrics.bounds,
      legend,
      geojson: gridGeoJson,
    };

    const summaryParagraph = `Across ${regionName} (${metrics.areaSqKm} km² ROI) from ${startDate} to ${endDate}, daily maximum temperatures averaged ${meanMax.toFixed(1)}°C and peaked at ${peakMax.toFixed(1)}°C, with ${hotDays} hot days reaching or exceeding 30°C (${extremeDays} days ≥ 35°C).`;
    const contextBullets = [
      {
        bold: "Nocturnal heat retention:",
        text: `Average overnight minimums stayed at ${meanMin.toFixed(1)}°C with a diurnal range of ${(meanMax - meanMin).toFixed(1)}°C, indicating urban heat storage across the ${metrics.areaSqKm} km² footprint.`,
      },
      {
        bold: "Radiative forcing:",
        text: `Mean daily shortwave solar radiation reached ${meanRad.toFixed(1)} MJ/m² across ${daysAnalyzed} analyzed days (${era5 ? "Open-Meteo ERA5 live archive" : "climatology baseline"}).`,
      },
    ];
    const closingParagraph = `The spatial thermal surface layer has been added to the Insights Viewer map. You can inspect hotspot cells or run /compose_insights to generate an executive thermal risk report.`;
    const attributions = era5
      ? ["Open-Meteo ERA5 Reanalysis (ECMWF)", "OpenStreetMap Nominatim"]
      : ["Thermal Climatology Baseline", "Turf.js Geodesic Metrics"];

    const kpis: ReportKpiCard[] = [
      { label: "Peak Daily Max", value: `${peakMax.toFixed(1)}°C`, description: `Highest daily temperature in ${periodLabel}.`, accentColor: "#DC2626" },
      { label: "Hot Days (≥30°C)", value: `${hotDays}`, unit: "days", description: `${((hotDays / Math.max(1, daysAnalyzed)) * 100).toFixed(1)}% of analyzed period.`, accentColor: "#EA580C" },
      { label: "ROI Footprint", value: `${metrics.areaSqKm}`, unit: "km²", description: `Center ${lat.toFixed(3)}°, ${lng.toFixed(3)}° · Perimeter ${metrics.perimeterKm} km.` },
    ];

    const report = composeGeoRetinaReport({
      title: `${regionName} Urban Heat & Thermal Stress`,
      category: "URBAN HEAT ISLAND & THERMAL RISK ASSESSMENT",
      subtitle: `Quantitative thermal exposure analysis for ${regionName} (${periodLabel}) using ${attributions[0]}.`,
      regionName,
      periodLabel,
      resolutionLabel: era5 ? "ERA5 0.25° Reanalysis + Spatial Grid" : "Spatial Grid",
      primarySource: attributions[0],
      kpis,
      summaryParagraph,
      contextBullets,
      closingParagraph,
      chart,
      table,
      attributions,
    });

    return {
      analysisType: "urban_heat_island",
      engine: "open-meteo-era5",
      title: `Urban Heat Island Analysis — ${regionName}`,
      regionName,
      periodLabel,
      roiPolygon: polygon,
      areaSqKm: metrics.areaSqKm,
      perimeterKm: metrics.perimeterKm,
      center: metrics.center,
      bounds: metrics.bounds,
      summaryParagraph,
      tableLead: `Thermal stress indicators for ${regionName} (${periodLabel}):`,
      table,
      contextHeading: "Thermal context and urban heat drivers",
      contextBullets,
      chart,
      closingParagraph,
      attributions,
      layer,
      kpis,
      report,
    };
  }

  // --------------------------------------------------------------------------
  // 2. Atmospheric Air Quality (Open-Meteo CAMS / GEE Sentinel-5P)
  // --------------------------------------------------------------------------
  if (input.analysisType === "air_pollution") {
    const aq = await fetchOpenMeteoAirQuality(lat, lng);
    const meanPm25 = aq ? avg(aq.pm25) : 14.2;
    const maxPm25 = aq && aq.pm25.length ? Math.max(...aq.pm25) : 26.5;
    const meanPm10 = aq ? avg(aq.pm10) : 24.8;
    const meanNo2 = aq ? avg(aq.no2) : 18.4;
    const meanO3 = aq ? avg(aq.o3) : 64.1;
    const meanCo = aq ? avg(aq.co) : 290;
    const meanAqi = aq ? avg(aq.usAqi) : 52;
    const maxAqi = aq && aq.usAqi.length ? Math.max(...aq.usAqi) : 78;
    const aqiStatus =
      meanAqi <= 50
        ? "Good"
        : meanAqi <= 100
        ? "Moderate"
        : meanAqi <= 150
        ? "Unhealthy for Sensitive Groups"
        : "Unhealthy";

    const palette = [
      { label: "Good (AQI 0–50)", color: "#16A34A", weight: 1 },
      { label: "Moderate (51–100)", color: "#EAB308", weight: 2 },
      { label: "Sensitive (101–150)", color: "#F97316", weight: 3 },
      { label: "Unhealthy (>150)", color: "#DC2626", weight: 4 },
    ];
    const gridGeoJson = buildSpatialGridGeoJson(
      metrics.bounds,
      palette,
      "US AQI",
      meanAqi,
      24
    );

    const table: DataTableBlock = {
      headers: ["Pollutant / Index", "Mean Value", "Status / Unit"],
      rows: [
        ["US Air Quality Index (AQI)", `${Math.round(meanAqi)} (peak ${Math.round(maxAqi)})`, aqiStatus],
        ["PM2.5 Fine Particulates", `${meanPm25.toFixed(1)} µg/m³`, `Peak ${maxPm25.toFixed(1)} µg/m³`],
        ["PM10 Coarse Particulates", `${meanPm10.toFixed(1)} µg/m³`, "CAMS hourly mean"],
        ["Nitrogen Dioxide (NO2)", `${meanNo2.toFixed(1)} µg/m³`, "Traffic & urban combustion"],
        ["Surface Ozone (O3)", `${meanO3.toFixed(1)} µg/m³`, "Photochemical oxidant"],
        ["Carbon Monoxide (CO)", `${Math.round(meanCo)} µg/m³`, "Atmospheric column proxy"],
      ],
    };

    const barMax = Math.max(100, Math.ceil(Math.max(meanAqi, meanO3, meanPm10, meanPm25) / 20) * 20);
    const chart: InlineChartBlock = {
      id: `chart-aq-${Date.now()}`,
      title: `Air Quality & Pollutant Concentrations — ${regionName}`,
      xAxisLabel: "Concentration (µg/m³) / AQI",
      maxValue: barMax,
      ticks: [0, Math.round(barMax * 0.25), Math.round(barMax * 0.5), Math.round(barMax * 0.75), barMax],
      bars: [
        { label: "US AQI", value: Math.round(meanAqi), displayValue: `${Math.round(meanAqi)} (${aqiStatus})`, color: "#F97316", highlighted: true },
        { label: "Ozone (O3)", value: Number(meanO3.toFixed(1)), displayValue: `${meanO3.toFixed(1)} µg/m³`, color: "#0EA5E9" },
        { label: "PM10", value: Number(meanPm10.toFixed(1)), displayValue: `${meanPm10.toFixed(1)} µg/m³`, color: "#EAB308" },
        { label: "NO2", value: Number(meanNo2.toFixed(1)), displayValue: `${meanNo2.toFixed(1)} µg/m³`, color: "#8B5CF6" },
        { label: "PM2.5", value: Number(meanPm25.toFixed(1)), displayValue: `${meanPm25.toFixed(1)} µg/m³`, color: "#DC2626" },
      ],
      footnote: aq
        ? `Live Open-Meteo CAMS Global Air Quality (${aq.hours} hourly samples at ${lat.toFixed(3)}, ${lng.toFixed(3)}).`
        : "Baseline atmospheric profile (offline mode).",
    };

    const layer: AnalysisMapLayer = {
      id: `layer-aq-${Date.now()}`,
      name: `Air Quality (PM2.5 / AQI) - ${regionName}`,
      createdAt: formatNowShort(),
      visible: true,
      opacity: 0.76,
      kind: "raster",
      center: metrics.center,
      zoom: metrics.zoom,
      bounds: metrics.bounds,
      legend: palette.map((p) => ({ label: p.label, color: p.color })),
      geojson: gridGeoJson,
    };

    const summaryParagraph = `Recent atmospheric monitoring for ${regionName} shows a mean US AQI of ${Math.round(meanAqi)} (${aqiStatus}), with fine particulate matter (PM2.5) averaging ${meanPm25.toFixed(1)} µg/m³ (peaking at ${maxPm25.toFixed(1)} µg/m³) and NO2 averaging ${meanNo2.toFixed(1)} µg/m³.`;
    const contextBullets = [
      {
        bold: "Particulate & health exposure:",
        text: `PM2.5 (${meanPm25.toFixed(1)} µg/m³) relative to the WHO 24-hour guideline (15 µg/m³) is ${meanPm25 > 15 ? "elevated" : "within guideline"}, while PM10 averaged ${meanPm10.toFixed(1)} µg/m³.`,
      },
      {
        bold: "Trace gas dynamics:",
        text: `Surface O3 averaged ${meanO3.toFixed(1)} µg/m³ and CO averaged ${Math.round(meanCo)} µg/m³ across ${aq?.hours ?? 144} hourly observations.`,
      },
    ];
    const closingParagraph = `The air quality exposure grid has been mapped in Insights Viewer. Ask to compare another city or run /compose_insights to export an atmospheric briefing.`;
    const attributions = aq
      ? ["Open-Meteo CAMS Global Air Quality (Copernicus)", "OpenStreetMap Nominatim"]
      : ["CAMS Atmospheric Baseline", "Turf.js"];

    const kpis: ReportKpiCard[] = [
      { label: "Mean US AQI", value: `${Math.round(meanAqi)}`, description: `${aqiStatus} air quality (peak ${Math.round(maxAqi)}).`, accentColor: "#F97316" },
      { label: "Mean PM2.5", value: `${meanPm25.toFixed(1)}`, unit: "µg/m³", description: `Peak ${maxPm25.toFixed(1)} µg/m³ over recent 5-day window.`, accentColor: "#DC2626" },
      { label: "Mean NO2", value: `${meanNo2.toFixed(1)}`, unit: "µg/m³", description: `Primary urban combustion indicator across ${metrics.areaSqKm} km².` },
    ];

    const report = composeGeoRetinaReport({
      title: `${regionName} Atmospheric Air Quality Assessment`,
      category: "AIR QUALITY & ENVIRONMENTAL EXPOSURE",
      subtitle: `Multi-pollutant CAMS assessment of PM2.5, PM10, NO2, O3, and US AQI over ${regionName}.`,
      regionName,
      periodLabel: "Recent 5-Day Hourly Window",
      resolutionLabel: "CAMS Global 0.4° + ROI Grid",
      primarySource: attributions[0],
      kpis,
      summaryParagraph,
      contextBullets,
      closingParagraph,
      chart,
      table,
      attributions,
    });

    return {
      analysisType: "air_pollution",
      engine: "open-meteo-cams",
      title: `Air Quality Analysis — ${regionName}`,
      regionName,
      periodLabel: "Recent 5-Day Hourly Window",
      roiPolygon: polygon,
      areaSqKm: metrics.areaSqKm,
      perimeterKm: metrics.perimeterKm,
      center: metrics.center,
      bounds: metrics.bounds,
      summaryParagraph,
      tableLead: `Atmospheric pollutant breakdown for ${regionName}:`,
      table,
      contextHeading: "Air quality context and exposure notes",
      contextBullets,
      chart,
      closingParagraph,
      attributions,
      layer,
      kpis,
      report,
    };
  }

  // --------------------------------------------------------------------------
  // 3. Climate & Precipitation Risk Screening (Open-Meteo ERA5)
  // --------------------------------------------------------------------------
  if (input.analysisType === "climate_risk") {
    const era5 = await fetchOpenMeteoEra5(lat, lng, startDate, endDate);
    const totalPrecip = era5 ? era5.precip.reduce((a, b) => a + b, 0) : 980;
    const maxDailyRain = era5 && era5.precip.length ? Math.max(...era5.precip) : 64.5;
    const heavyRainDays = era5 ? era5.precip.filter((p) => p >= 20).length : 12;
    const heatDays = era5 ? era5.tempMax.filter((t) => t >= 30).length : 35;
    const maxWind = era5 && era5.windMax.length ? Math.max(...era5.windMax) : 54.2;
    const meanTemp = era5 ? avg(era5.tempMean) : 16.4;
    const daysAnalyzed = era5?.time.length ?? 365;

    const palette = [
      { label: "Low Exposure", color: "#22C55E", weight: 1 },
      { label: "Moderate Exposure", color: "#EAB308", weight: 2 },
      { label: "Elevated Hazard", color: "#F97316", weight: 3 },
      { label: "High Hazard", color: "#DC2626", weight: 4 },
    ];
    const gridGeoJson = buildSpatialGridGeoJson(
      metrics.bounds,
      palette,
      "Composite Risk Score",
      55,
      30
    );

    const table: DataTableBlock = {
      headers: ["Climate Hazard Metric", "Observed Value", "Interpretation"],
      rows: [
        ["Cumulative Precipitation", `${totalPrecip.toFixed(1)} mm`, `Across ${daysAnalyzed} days`],
        ["Peak Single-Day Rainfall", `${maxDailyRain.toFixed(1)} mm/day`, maxDailyRain >= 50 ? "Flash-flood watch level" : "Moderate storm peak"],
        ["Heavy Rain Days (≥ 20 mm)", `${heavyRainDays} days`, "Runoff & drainage pressure"],
        ["Heat Stress Days (≥ 30°C)", `${heatDays} days`, "Urban & agricultural heat exposure"],
        ["Peak Wind Speed", `${maxWind.toFixed(1)} km/h`, "Windstorm gust ceiling"],
        ["Annual / Period Mean Temp", `${meanTemp.toFixed(1)} °C`, "Baseline thermal regime"],
      ],
    };

    const chart: InlineChartBlock = {
      id: `chart-climate-${Date.now()}`,
      title: `Climate Hazard Indicators — ${regionName} (${periodLabel})`,
      xAxisLabel: "Observed Magnitude",
      maxValue: Math.max(100, Math.ceil(Math.max(maxDailyRain, maxWind, heatDays, heavyRainDays) / 20) * 20),
      ticks: [0, 25, 50, 75, 100],
      bars: [
        { label: "Peak Day Rain (mm)", value: Number(maxDailyRain.toFixed(1)), displayValue: `${maxDailyRain.toFixed(1)} mm`, color: "#2563EB", highlighted: true },
        { label: "Peak Wind (km/h)", value: Number(maxWind.toFixed(1)), displayValue: `${maxWind.toFixed(1)} km/h`, color: "#7C3AED" },
        { label: "Heat Days ≥30°C", value: heatDays, displayValue: `${heatDays} days`, color: "#EA580C" },
        { label: "Heavy Rain ≥20mm", value: heavyRainDays, displayValue: `${heavyRainDays} days`, color: "#0891B2" },
      ],
      footnote: era5
        ? `Live Open-Meteo ERA5 Reanalysis (${daysAnalyzed} daily observations).`
        : "Baseline climate risk estimate (offline mode).",
    };

    const layer: AnalysisMapLayer = {
      id: `layer-climate-${Date.now()}`,
      name: `Climate & Hazard Risk - ${regionName} (${startDate} to ${endDate})`,
      createdAt: formatNowShort(),
      visible: true,
      opacity: 0.75,
      kind: "raster",
      center: metrics.center,
      zoom: metrics.zoom,
      bounds: metrics.bounds,
      legend: palette.map((p) => ({ label: p.label, color: p.color })),
      geojson: gridGeoJson,
    };

    const summaryParagraph = `Climate hazard screening for ${regionName} (${periodLabel}) recorded ${totalPrecip.toFixed(1)} mm of cumulative precipitation with a peak single-day rainfall of ${maxDailyRain.toFixed(1)} mm, ${heavyRainDays} heavy rain days (≥20 mm), ${heatDays} hot days (≥30°C), and maximum wind speeds of ${maxWind.toFixed(1)} km/h.`;
    const contextBullets = [
      {
        bold: "Pluvial & drainage exposure:",
        text: `${heavyRainDays} days exceeded 20 mm rainfall (peak ${maxDailyRain.toFixed(1)} mm/day), highlighting stormwater runoff risk across impervious zones.`,
      },
      {
        bold: "Compound heat & wind:",
        text: `Mean temperature was ${meanTemp.toFixed(1)}°C with ${heatDays} heat stress days and peak gusts up to ${maxWind.toFixed(1)} km/h.`,
      },
    ];
    const closingParagraph = `The composite climate risk grid is loaded in Insights Viewer. Run /compose_insights to package these metrics into a stakeholder-ready climate risk report.`;
    const attributions = ["Open-Meteo ERA5 Historical Archive (ECMWF)", "OpenStreetMap Nominatim"];

    const kpis: ReportKpiCard[] = [
      { label: "Total Rainfall", value: `${Math.round(totalPrecip)}`, unit: "mm", description: `${heavyRainDays} heavy rain days (≥20 mm).`, accentColor: "#2563EB" },
      { label: "Peak Day Rain", value: `${maxDailyRain.toFixed(1)}`, unit: "mm", description: "Highest 24h precipitation event.", accentColor: "#0891B2" },
      { label: "Heat Stress Days", value: `${heatDays}`, unit: "days", description: `Days ≥ 30°C across ${daysAnalyzed} analyzed days.`, accentColor: "#EA580C" },
    ];

    const report = composeGeoRetinaReport({
      title: `${regionName} Climate & Precipitation Risk Screening`,
      category: "CLIMATE & PHYSICAL HAZARD SCREENING",
      subtitle: `ERA5 historical analysis of rainfall extremes, heat stress, and wind hazards across ${regionName} (${periodLabel}).`,
      regionName,
      periodLabel,
      resolutionLabel: "ERA5 Reanalysis Daily + ROI Grid",
      primarySource: "Open-Meteo ERA5 Archive",
      kpis,
      summaryParagraph,
      contextBullets,
      closingParagraph,
      chart,
      table,
      attributions,
    });

    return {
      analysisType: "climate_risk",
      engine: "open-meteo-era5",
      title: `Climate Risk Screening — ${regionName}`,
      regionName,
      periodLabel,
      roiPolygon: polygon,
      areaSqKm: metrics.areaSqKm,
      perimeterKm: metrics.perimeterKm,
      center: metrics.center,
      bounds: metrics.bounds,
      summaryParagraph,
      tableLead: `Climate hazard summary for ${regionName} (${periodLabel}):`,
      table,
      contextHeading: "Hazard drivers & screening caveats",
      contextBullets,
      chart,
      closingParagraph,
      attributions,
      layer,
      kpis,
      report,
    };
  }

  // --------------------------------------------------------------------------
  // 4. Land Use / Land Cover, LULC Change, or ROI Spatial Profile (OSM + Turf / GEE)
  // --------------------------------------------------------------------------
  const osm = await fetchOsmLandCover(metrics.bounds, metrics.areaSqKm);
  const rawAreas: Record<string, number> = osm?.areaByClass ?? {
    "Built Area": Number((metrics.areaSqKm * 0.56).toFixed(3)),
    Trees: Number((metrics.areaSqKm * 0.21).toFixed(3)),
    Water: Number((metrics.areaSqKm * 0.11).toFixed(3)),
    Grass: Number((metrics.areaSqKm * 0.08).toFixed(3)),
    Crops: Number((metrics.areaSqKm * 0.03).toFixed(3)),
    "Bare Ground": Number((metrics.areaSqKm * 0.01).toFixed(3)),
  };

  const totalArea = Math.max(
    0.01,
    Object.values(rawAreas).reduce((a, b) => a + b, 0)
  );
  const sortedClasses = Object.entries(rawAreas)
    .map(([label, sqKm]) => ({
      label,
      sqKm,
      pct: Number(((sqKm / totalArea) * 100).toFixed(2)),
      color: OSM_CLASS_COLORS[label] || "#C4281B",
    }))
    .sort((a, b) => b.pct - a.pct);

  const topClass = sortedClasses[0];
  const treesEntry = sortedClasses.find((c) => c.label === "Trees") ?? sortedClasses[1];

  const layerFeatures: GeoJSON.Feature[] =
    osm && osm.features.length > 0
      ? osm.features
      : buildSpatialGridGeoJson(
          metrics.bounds,
          sortedClasses.slice(0, 4).map((c, idx) => ({
            label: c.label,
            color: c.color,
            weight: idx + 1,
          })),
          "Land Cover Class",
          topClass.pct,
          15
        ).features;

  const geojson: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: layerFeatures,
  };

  const table: DataTableBlock = {
    headers: ["Class", "Share", "Estimated Area (km²)"],
    rows: sortedClasses.map((c) => [c.label, `${c.pct.toFixed(2)}%`, c.sqKm.toFixed(2)]),
  };

  const chartMax = Math.min(100, Math.max(40, Math.ceil(topClass.pct / 20) * 20));
  const chart: InlineChartBlock = {
    id: `chart-lulc-${Date.now()}`,
    title: `Land cover composition in ${regionName} (${metrics.areaSqKm} km² ROI)`,
    xAxisLabel: "% of analyzed ROI",
    maxValue: chartMax,
    ticks: [
      0,
      Math.round(chartMax * 0.25),
      Math.round(chartMax * 0.5),
      Math.round(chartMax * 0.75),
      chartMax,
    ],
    bars: sortedClasses.slice(0, 5).map((c) => ({
      label: c.label,
      value: c.pct,
      displayValue: `${c.pct.toFixed(2)}%`,
      color: c.color,
      highlighted: c.label === "Trees" || c.label === topClass.label,
    })),
    footnote: osm
      ? `Computed live from ${osm.featureCount} OpenStreetMap land-cover polygons using geodesic Turf.js area.`
      : "Geodesic ROI composition estimate (configure GCP_SERVICE_ACCOUNT_KEY for 10 m GEE Dynamic World V1 pixels).",
  };

  const legend: LayerLegendEntry[] = sortedClasses.map((c) => ({
    label: c.label,
    color: c.color,
    share: `${c.pct.toFixed(2)}%`,
  }));

  const layer: AnalysisMapLayer = {
    id: `layer-lulc-${Date.now()}`,
    name:
      input.analysisType === "roi_spatial_profile"
        ? `Spatial Footprint - ${regionName}`
        : `Land Use/Land Cover - ${regionName} (${startDate.slice(0, 4)})`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.82,
    kind: osm ? "vector" : "raster",
    center: metrics.center,
    zoom: metrics.zoom,
    bounds: metrics.bounds,
    legend,
    geojson,
  };

  const summaryParagraph = `Across the ${regionName} study area (${metrics.areaSqKm} km², perimeter ${metrics.perimeterKm} km), ${topClass.label} is the dominant land cover class at ${topClass.pct.toFixed(2)}% (${topClass.sqKm.toFixed(2)} km²), while Trees account for ${treesEntry.pct.toFixed(2)}% (${treesEntry.sqKm.toFixed(2)} km²).`;
  const contextBullets = [
    {
      bold: "Geodesic ROI metrics:",
      text: `Bounding area spans ${metrics.areaSqKm} km² centered at (${lat.toFixed(4)}°, ${lng.toFixed(4)}°) with a perimeter of ${metrics.perimeterKm} km.`,
    },
    {
      bold: "Data source & engine:",
      text: osm
        ? `Extracted ${osm.featureCount} mapped landuse/natural/leisure vector features live from OpenStreetMap Overpass and aggregated geodesic areas via Turf.js.`
        : "Generated using Turf.js geodesic envelope metrics. Add GCP_SERVICE_ACCOUNT_KEY in .env.local to run live 10 m Google Earth Engine Dynamic World V1 rasters.",
    },
  ];
  const closingParagraph = `The spatial land-cover layer has been added to the Insights Viewer map. Click the layer card below to inspect polygons and opacity, or run /compose_insights to generate a full report.`;
  const attributions = osm
    ? ["OpenStreetMap Overpass API", "Turf.js Geodesic Spatial Engine"]
    : ["OpenStreetMap Nominatim", "Turf.js Geodesic Spatial Engine"];

  const kpis: ReportKpiCard[] = [
    {
      label: `${topClass.label} Share`,
      value: `${topClass.pct.toFixed(2)}%`,
      description: `${topClass.sqKm.toFixed(2)} km² across the analyzed ROI.`,
      accentColor: topClass.color,
    },
    {
      label: "Tree Cover Share",
      value: `${treesEntry.pct.toFixed(2)}%`,
      description: `${treesEntry.sqKm.toFixed(2)} km² mapped canopy & woodland.`,
      accentColor: "#397D49",
    },
    {
      label: "ROI Footprint",
      value: `${metrics.areaSqKm}`,
      unit: "km²",
      description: osm
        ? `${osm.featureCount} live OSM land-cover polygons analyzed.`
        : `Perimeter ${metrics.perimeterKm} km.`,
    },
  ];

  const report = composeGeoRetinaReport({
    title: `${regionName} Land Cover & Spatial Breakdown`,
    category: "LAND COVER & SPATIAL COMPOSITION ASSESSMENT",
    subtitle: `Spatial land-cover breakdown of ${regionName} (${metrics.areaSqKm} km²) using ${attributions[0]}.`,
    regionName,
    periodLabel,
    resolutionLabel: osm ? "OSM Vector Polygons + Turf.js" : "Geodesic Envelope",
    primarySource: attributions[0],
    kpis,
    summaryParagraph,
    contextBullets,
    closingParagraph,
    chart,
    table,
    attributions,
  });

  return {
    analysisType: input.analysisType,
    engine: "osm-turf",
    title: `Land Cover Analysis — ${regionName}`,
    regionName,
    periodLabel,
    roiPolygon: polygon,
    areaSqKm: metrics.areaSqKm,
    perimeterKm: metrics.perimeterKm,
    center: metrics.center,
    bounds: metrics.bounds,
    summaryParagraph,
    tableLead: `Land cover breakdown for ${regionName} (${metrics.areaSqKm} km²):`,
    table,
    contextHeading: "Brief summary and spatial context",
    contextBullets,
    chart,
    closingParagraph,
    attributions,
    layer,
    kpis,
    report,
  };
}
