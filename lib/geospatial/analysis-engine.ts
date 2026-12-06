import * as turf from "@turf/turf";
import type {
  AnalysisMapLayer,
  DataTableBlock,
  GeoRetinaReport,
  InlineChartBlock,
  LayerLegendEntry,
  ReportKpiCard,
} from "@/stores/use-chat-analysis-store";
import { formatNowShort } from "@/lib/utils/date-format";
import { geocodeLocation, type GeocodedPlace } from "./geocoder";
import { composeGeoRetinaReport } from "./report-composer";
import { tryExecuteGeeAnalysis } from "./gee-engine";

export type AnalysisTypeId =
  | "lulc_dynamic_world"
  | "lulc_change"
  | "urban_heat_island"
  | "air_pollution"
  | "climate_risk"
  | "weather_forecast"
  | "forest_loss"
  | "remote_sensing_flood"
  | "physics_flood_exposure"
  | "restoration_trajectory"
  | "vegetation_monitoring"
  | "wildfire_susceptibility"
  | "physical_risk_screening"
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
      "Classifies Built Area, Trees, Water, Grass, Crops, and Bare Ground across an ROI using Google Dynamic World V1 (10 m GEE) or OpenStreetMap Land Cover + Turf.js geodesic synthesis.",
    engines: ["gee", "osm-turf"],
    defaultPeriod: { startDate: "2024-06-01", endDate: "2024-08-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "lulc_change",
    name: "Bi-Temporal Land Cover Change Detection",
    category: "Land & Conservation",
    description:
      "Compares two satellite epochs in Google Dynamic World V1 to quantify urban expansion, forest canopy shifts, and land conversion hotspots.",
    engines: ["gee", "osm-turf"],
    defaultPeriod: { startDate: "2020-06-01", endDate: "2024-08-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "forest_loss",
    name: "Forest Cover Loss & Deforestation",
    category: "Land & Conservation",
    description:
      "Quantifies 2001–2024 annual tree-cover loss and 2000 baseline canopy using UMD Hansen Global Forest Change v1.12 (30 m GEE) with annual time-series trajectory.",
    engines: ["gee", "osm-turf"],
    defaultPeriod: { startDate: "2001-01-01", endDate: "2024-12-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "restoration_trajectory",
    name: "Ecosystem Restoration Trajectory",
    category: "Land & Conservation",
    description:
      "Tracks multi-year 2018–2024 MODIS MOD13Q1 NDVI greening/browning trends and OLS recovery slopes across restoration or conservation plots.",
    engines: ["gee", "open-meteo-era5"],
    defaultPeriod: { startDate: "2018-01-01", endDate: "2024-12-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "vegetation_monitoring",
    name: "Vegetation Health & Canopy Monitoring",
    category: "Vegetation & Agriculture",
    description:
      "Monitors foliar vigor and drought stress via cloud-masked Copernicus Sentinel-2 SR NDVI & NDMI (10–20 m GEE) with vigor class histogram.",
    engines: ["gee", "open-meteo-era5"],
    defaultPeriod: { startDate: "2024-06-01", endDate: "2024-08-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "urban_heat_island",
    name: "Urban Heat Island & Thermal Stress",
    category: "Climate & Heat Risk",
    description:
      "Evaluates 30 m Landsat 8/9 Land Surface Temperature & SUHII (GEE) or Open-Meteo ERA5 Reanalysis thermal stress metrics.",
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
      "Analyzes Sentinel-5P TROPOMI tropospheric NO2 & CO (GEE) or Open-Meteo CAMS Global Atmospheric Composition (PM2.5, PM10, NO2, O3, US AQI).",
    engines: ["gee", "open-meteo-cams"],
    defaultPeriod: { startDate: "2024-11-01", endDate: "2024-12-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "climate_risk",
    name: "Climate & Precipitation Risk Screening",
    category: "Climate & Hazard Risk",
    description:
      "Screens multi-month historical precipitation totals, extreme rain days, heat days (≥30°C), and peak wind gusts using Open-Meteo ERA5 Historical Archive.",
    engines: ["open-meteo-era5"],
    defaultPeriod: { startDate: "2024-01-01", endDate: "2024-12-31" },
    supportsGee: false,
    supportsOpenData: true,
  },
  {
    id: "weather_forecast",
    name: "7-Day Weather & Atmospheric Forecast",
    category: "Meteorology & Operations",
    description:
      "Provides live 7-day operational weather forecast (daily highs/lows, rainfall totals, precipitation probability, wind gusts, and UV index) via Open-Meteo.",
    engines: ["open-meteo-forecast"],
    defaultPeriod: { startDate: "next-7d", endDate: "next-7d" },
    supportsGee: false,
    supportsOpenData: true,
  },
  {
    id: "remote_sensing_flood",
    name: "Remote Sensing Flood Extent & Surface Water",
    category: "Flood & Hydrology",
    description:
      "Maps permanent water, seasonal floodplains, and historic extreme inundation using JRC Global Surface Water v1.4 (30 m) + Copernicus GLO-30 DEM.",
    engines: ["gee", "open-meteo-era5"],
    defaultPeriod: { startDate: "2024-01-01", endDate: "2024-12-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "physics_flood_exposure",
    name: "Hydrological Flood Depth & Asset Exposure",
    category: "Flood & Hydrology",
    description:
      "Models Height Above Nearest Drainage (MERIT Hydro HAND 90 m) flood depth proxy zones and built-up infrastructure exposure (Dynamic World / OSM).",
    engines: ["gee", "osm-turf"],
    defaultPeriod: { startDate: "2024-01-01", endDate: "2024-12-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "wildfire_susceptibility",
    name: "Wildfire Susceptibility & Fuel Dryness",
    category: "Wildfire & Hazard Risk",
    description:
      "Combines Sentinel-2 fuel load & NDMI dryness, Copernicus GLO-30 terrain slope, and NASA FIRMS detections (or Open-Meteo fire-weather dryness) to score wildfire risk.",
    engines: ["gee", "open-meteo-era5"],
    defaultPeriod: { startDate: "2024-06-01", endDate: "2024-09-30" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "physical_risk_screening",
    name: "Multi-Hazard Physical Risk Screening",
    category: "Climate & Hazard Risk",
    description:
      "Fuses flood susceptibility (MERIT HAND + JRC), surface heat stress (MODIS LST / ERA5), and topographic/wind risk into a 0–100 TCFD physical risk scorecard.",
    engines: ["gee", "open-meteo-era5"],
    defaultPeriod: { startDate: "2024-01-01", endDate: "2024-12-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "roi_spatial_profile",
    name: "ROI Spatial Footprint & Feature Screening",
    category: "Spatial Intelligence",
    description:
      "Computes geodesic area, perimeter, bounding envelope, centroid, and live OpenStreetMap land-cover & infrastructure inventory inside any polygon.",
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
  unitSystem?: "metric" | "imperial";
}

export interface AnalysisExecutionOutput {
  analysisType: AnalysisTypeId;
  engine:
    | "gee"
    | "open-meteo-era5"
    | "open-meteo-cams"
    | "open-meteo-forecast"
    | "osm-turf"
    | "hybrid";
  title: string;
  regionName: string;
  periodLabel: string;
  roiPolygon: GeoJSON.Polygon | GeoJSON.MultiPolygon;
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

function toAreaGeometry(geom?: GeoJSON.Geometry): GeoJSON.Polygon | GeoJSON.MultiPolygon | null {
  if (!geom) return null;
  if (geom.type === "Polygon" || geom.type === "MultiPolygon") return geom;
  return null;
}

function computePolygonMetrics(polygon: GeoJSON.Polygon | GeoJSON.MultiPolygon): {
  areaSqKm: number;
  perimeterKm: number;
  center: [number, number];
  bounds: [[number, number], [number, number]];
  zoom: number;
} {
  const feature = turf.feature(polygon);
  const areaSqKm = Math.max(0.01, turf.area(feature) / 1_000_000);
  const perimeterKm = Math.max(
    0.1,
    turf.length(turf.polygonToLine(feature), { units: "kilometers" })
  );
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

function avg(arr: number[]): number {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function safeMax(arr: number[], fallback = 0): number {
  if (!arr.length) return fallback;
  return arr.reduce((m, v) => (v > m ? v : m), arr[0]);
}

function safeMin(arr: number[], fallback = 0): number {
  if (!arr.length) return fallback;
  return arr.reduce((m, v) => (v < m ? v : m), arr[0]);
}

function buildTicks(maxVal: number, steps = 4): number[] {
  const safe = Math.max(1, maxVal);
  const ticks: number[] = [];
  for (let i = 0; i <= steps; i++) {
    ticks.push(Math.round((safe * i) / steps));
  }
  return Array.from(new Set(ticks));
}

function formatAreaLabel(sqKm: number, unitSystem?: "metric" | "imperial"): string {
  if (unitSystem === "imperial") {
    return `${(sqKm * 0.386102).toFixed(2)} sq mi`;
  }
  return `${sqKm.toFixed(2)} km²`;
}

function formatTempLabel(tempC: number, unitSystem?: "metric" | "imperial"): string {
  if (unitSystem === "imperial") {
    return `${((tempC * 9) / 5 + 32).toFixed(1)} °F`;
  }
  return `${tempC.toFixed(1)} °C`;
}

function buildRoiFootprintGeoJson(
  polygon: GeoJSON.Polygon | GeoJSON.MultiPolygon,
  properties: Record<string, string | number>
): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties,
        geometry: polygon,
      },
    ],
  };
}

async function resolveRoi(input: AnalysisExecutionInput): Promise<{
  regionName: string;
  polygon: GeoJSON.Polygon | GeoJSON.MultiPolygon;
  place?: GeocodedPlace;
}> {
  const providedPoly = toAreaGeometry(input.roiGeometry);
  if (providedPoly) {
    return {
      regionName: input.roiName || input.locationQuery || "Selected Region of Interest",
      polygon: providedPoly,
    };
  }

  const explicitQuery = input.locationQuery?.trim() || input.roiName?.trim();
  if (explicitQuery) {
    const results = await geocodeLocation(explicitQuery, { limit: 1 });
    if (results.length > 0) {
      const top = results[0];
      return {
        regionName: top.name,
        polygon: top.polygon,
        place: top,
      };
    }
    // Honest fail: NEVER silently substitute Central Park for an unrecognized user-specified location!
    throw new Error(
      `Could not geocode location "${explicitQuery}". Please specify a recognizable city/region name, coordinates (e.g. "40.78, -73.96"), or draw an ROI polygon on the map.`
    );
  }

  // Honest fail: NEVER silently substitute Central Park when no location or geometry was provided
  throw new Error(
    "No study location or ROI polygon was specified. Please provide a city/region name, coordinates (e.g. \"40.78, -73.96\"), or draw an ROI on the map."
  );
}

// ============================================================================
// Live Open-Meteo ERA5 Historical Archive
// ============================================================================
interface Era5DailySeries {
  time: string[];
  tempMax: number[];
  tempMean: number[];
  tempMin: number[];
  precip: number[];
  windMax: number[];
  radiation: number[];
  et0: number[];
}

async function fetchOpenMeteoEra5(
  lat: number,
  lng: number,
  startDate: string,
  endDate: string
): Promise<Era5DailySeries | null> {
  try {
    const yesterdayIso = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    const safeStart =
      startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? startDate : "2024-06-01";
    const rawEnd =
      endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? endDate : "2024-08-31";
    const safeEnd = rawEnd > yesterdayIso ? yesterdayIso : rawEnd;
    const clampedStart = safeStart > safeEnd ? `${safeEnd.slice(0, 4)}-01-01` : safeStart;

    const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat.toFixed(
      4
    )}&longitude=${lng.toFixed(
      4
    )}&start_date=${clampedStart}&end_date=${safeEnd}&daily=temperature_2m_max,temperature_2m_mean,temperature_2m_min,precipitation_sum,wind_speed_10m_max,shortwave_radiation_sum,et0_fao_evapotranspiration&timezone=auto`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8500) });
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
        et0_fao_evapotranspiration?: Array<number | null>;
      };
    };
    const d = json.daily;
    if (!d?.time?.length) return null;

    // Filter synchronously by day index so all daily series stay strictly aligned
    const time: string[] = [];
    const tempMax: number[] = [];
    const tempMean: number[] = [];
    const tempMin: number[] = [];
    const precip: number[] = [];
    const windMax: number[] = [];
    const radiation: number[] = [];
    const et0: number[] = [];

    const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

    for (let i = 0; i < d.time.length; i++) {
      const tMax = d.temperature_2m_max?.[i];
      const tMean = d.temperature_2m_mean?.[i];
      const tMin = d.temperature_2m_min?.[i];
      const pr = d.precipitation_sum?.[i];
      const wn = d.wind_speed_10m_max?.[i];
      if (!isNum(tMax) || !isNum(tMean) || !isNum(tMin)) continue;
      time.push(d.time[i]);
      tempMax.push(tMax);
      tempMean.push(tMean);
      tempMin.push(tMin);
      precip.push(isNum(pr) ? pr : 0);
      windMax.push(isNum(wn) ? wn : 0);
      const rad = d.shortwave_radiation_sum?.[i];
      const evap = d.et0_fao_evapotranspiration?.[i];
      radiation.push(isNum(rad) ? rad : 0);
      et0.push(isNum(evap) ? evap : 0);
    }

    if (time.length === 0) return null;
    return { time, tempMax, tempMean, tempMin, precip, windMax, radiation, et0 };
  } catch {
    return null;
  }
}

// ============================================================================
// Live Open-Meteo 7-Day Weather Forecast API (Zero API Key)
// ============================================================================
const WMO_WEATHER_LABELS: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  71: "Slight snow",
  73: "Moderate snow",
  75: "Heavy snow",
  80: "Rain showers",
  81: "Heavy showers",
  82: "Violent showers",
  95: "Thunderstorm",
  96: "Thunderstorm + hail",
  99: "Severe thunderstorm",
};

interface OpenMeteoForecastResult {
  timezone: string;
  dates: string[];
  tempMax: number[];
  tempMin: number[];
  precipSum: number[];
  precipProb: number[];
  windMax: number[];
  uvMax: number[];
  weatherCode: number[];
}

async function fetchOpenMeteoForecast(
  lat: number,
  lng: number,
  days = 7
): Promise<OpenMeteoForecastResult | null> {
  try {
    const forecastDays = Math.min(14, Math.max(3, days));
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(
      4
    )}&longitude=${lng.toFixed(
      4
    )}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,uv_index_max&forecast_days=${forecastDays}&timezone=auto`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      timezone?: string;
      daily?: {
        time?: string[];
        weather_code?: Array<number | null>;
        temperature_2m_max?: Array<number | null>;
        temperature_2m_min?: Array<number | null>;
        precipitation_sum?: Array<number | null>;
        precipitation_probability_max?: Array<number | null>;
        wind_speed_10m_max?: Array<number | null>;
        uv_index_max?: Array<number | null>;
      };
    };
    const d = json.daily;
    if (!d?.time?.length) return null;
    const dates: string[] = [];
    const tempMax: number[] = [];
    const tempMin: number[] = [];
    const precipSum: number[] = [];
    const precipProb: number[] = [];
    const windMax: number[] = [];
    const uvMax: number[] = [];
    const weatherCode: number[] = [];

    for (let idx = 0; idx < d.time.length; idx++) {
      const tMax = d.temperature_2m_max?.[idx];
      const tMin = d.temperature_2m_min?.[idx];
      if (
        typeof tMax !== "number" ||
        !Number.isFinite(tMax) ||
        typeof tMin !== "number" ||
        !Number.isFinite(tMin)
      ) {
        continue;
      }
      dates.push(d.time[idx]);
      tempMax.push(tMax);
      tempMin.push(tMin);
      const pr = d.precipitation_sum?.[idx];
      precipSum.push(typeof pr === "number" && Number.isFinite(pr) ? pr : 0);
      const prob = d.precipitation_probability_max?.[idx];
      precipProb.push(typeof prob === "number" && Number.isFinite(prob) ? prob : 0);
      const w = d.wind_speed_10m_max?.[idx];
      windMax.push(typeof w === "number" && Number.isFinite(w) ? w : 0);
      const uv = d.uv_index_max?.[idx];
      uvMax.push(typeof uv === "number" && Number.isFinite(uv) ? uv : 0);
      const wc = d.weather_code?.[idx];
      weatherCode.push(typeof wc === "number" && Number.isFinite(wc) ? wc : 0);
    }

    if (dates.length === 0) return null;
    return {
      timezone: json.timezone || "UTC",
      dates,
      tempMax,
      tempMin,
      precipSum,
      precipProb,
      windMax,
      uvMax,
      weatherCode,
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
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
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
    const pm25 = clean(h.pm2_5);
    if (!pm25.length) return null;
    return {
      pm25,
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
// Live OpenStreetMap Overpass Land Cover & Infrastructure Query
// ============================================================================
const OSM_CLASS_COLORS: Record<string, string> = {
  "Built Area": "#C4281B",
  Trees: "#397D49",
  Water: "#419BDF",
  Grass: "#88B053",
  "Shrub & Scrub": "#DFC35A",
  Crops: "#E49635",
  "Bare Ground": "#A59B8F",
  "Unmapped / Other": "#64748B",
};

function classifyOsmTags(tags: Record<string, string>): string {
  const lu = (tags.landuse || "").toLowerCase();
  const nat = (tags.natural || "").toLowerCase();
  const lei = (tags.leisure || "").toLowerCase();
  if (
    nat === "water" ||
    nat === "wetland" ||
    nat === "marsh" ||
    tags.waterway ||
    lu === "reservoir" ||
    lu === "basin"
  ) {
    return "Water";
  }
  if (lu === "forest" || nat === "wood" || nat === "tree_row" || lei === "nature_reserve") {
    return "Trees";
  }
  if (nat === "scrub" || nat === "heath" || nat === "moor") {
    return "Shrub & Scrub";
  }
  if (
    lu === "grass" ||
    lu === "meadow" ||
    lu === "village_green" ||
    lu === "recreation_ground" ||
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
  if (
    tags.building ||
    lu === "residential" ||
    lu === "commercial" ||
    lu === "industrial" ||
    lu === "retail" ||
    lu === "construction" ||
    lu === "railway" ||
    lu === "garages" ||
    lu === "institutional" ||
    lu === "education" ||
    lu === "military"
  ) {
    return "Built Area";
  }
  return "Unmapped / Other";
}

async function fetchOsmLandCover(
  bounds: [[number, number], [number, number]],
  roiAreaSqKm: number,
  roiPolygon: GeoJSON.Polygon | GeoJSON.MultiPolygon
): Promise<{
  features: GeoJSON.Feature[];
  areaByClass: Record<string, number>;
  featureCount: number;
  mappedCoveragePct: number;
} | null> {
  try {
    const [[west, south], [east, north]] = bounds;
    const cLng = (west + east) / 2;
    const cLat = (south + north) / 2;
    const halfW = Math.min((east - west) / 2, 0.045);
    const halfH = Math.min((north - south) / 2, 0.035);
    const s = (cLat - halfH).toFixed(5);
    const w = (cLng - halfW).toFixed(5);
    const n = (cLat + halfH).toFixed(5);
    const e = (cLng + halfW).toFixed(5);

    const overpassQuery = `[out:json][timeout:6];(way["landuse"](${s},${w},${n},${e});way["natural"~"water|wood|grassland|sand|scrub|heath|wetland"](${s},${w},${n},${e});way["leisure"~"park|garden|nature_reserve|pitch"](${s},${w},${n},${e}););out body geom 140;`;

    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "chat2geo/2.0 (https://chat2geo.com)",
      },
      body: `data=${encodeURIComponent(overpassQuery)}`,
      signal: AbortSignal.timeout(7500),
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
      "Shrub & Scrub": 0,
      Crops: 0,
      "Bare Ground": 0,
    };
    const features: GeoJSON.Feature[] = [];
    const roiFeature = turf.feature(roiPolygon);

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
        let clipped: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon> | null = poly;
        try {
          const inter = turf.intersect(turf.featureCollection([poly, roiFeature]));
          if (!inter) continue;
          clipped = inter;
        } catch {
          // If topology intersection throws on self-intersecting OSM ring, clamp area below ROI
          clipped = poly;
        }
        const rawSqKm = turf.area(clipped) / 1_000_000;
        const sqKm = Math.min(rawSqKm, roiAreaSqKm);
        if (!Number.isFinite(sqKm) || sqKm <= 0) continue;
        areaByClass[cls] = (areaByClass[cls] || 0) + sqKm;
        features.push({
          type: "Feature",
          properties: {
            className: cls,
            color: OSM_CLASS_COLORS[cls] || "#64748B",
            name: el.tags.name || el.tags.landuse || el.tags.natural || el.tags.leisure || cls,
            areaSqKm: Number(sqKm.toFixed(4)),
          },
          geometry: clipped.geometry,
        });
      } catch {
        // skip invalid polygon ring
      }
    }

    if (features.length === 0) return null;

    const mappedSum = Object.values(areaByClass).reduce((a, b) => a + b, 0);
    const mappedCoveragePct = Math.min(100, Number(((mappedSum / Math.max(0.01, roiAreaSqKm)) * 100).toFixed(1)));
    // Honestly classify unmapped ROI remainder as "Unmapped / Other" instead of distorting Built Area
    if (mappedSum < roiAreaSqKm * 0.92) {
      areaByClass["Unmapped / Other"] =
        (areaByClass["Unmapped / Other"] || 0) + Math.max(0, roiAreaSqKm - mappedSum);
    }

    return {
      features,
      areaByClass,
      featureCount: features.length,
      mappedCoveragePct,
    };
  } catch {
    return null;
  }
}

// ============================================================================
// Main Multi-Engine Analysis Executor (14 Official Pipelines, 100% Real Data)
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
  const areaLabel = formatAreaLabel(metrics.areaSqKm, input.unitSystem);

  // --------------------------------------------------------------------------
  // 0. Live Google Earth Engine Satellite Engine (11 of 14 analysis types)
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
    unitSystem: input.unitSystem,
  });
  if (geeResult) {
    return geeResult;
  }

  // --------------------------------------------------------------------------
  // 1. Live 7-Day Weather Forecast (Open-Meteo Forecast API — Zero API Key)
  // --------------------------------------------------------------------------
  if (input.analysisType === "weather_forecast") {
    const fc = await fetchOpenMeteoForecast(lat, lng, 7);
    if (!fc) {
      throw new Error(
        `Live weather forecast service (Open-Meteo) is temporarily unreachable for ${regionName}. Please retry shortly.`
      );
    }

    const isImperial = input.unitSystem === "imperial";
    const tempUnit = isImperial ? "°F" : "°C";
    const toDispTemp = (c: number) => (isImperial ? c * 1.8 + 32 : c);
    const windUnit = isImperial ? "mph" : "km/h";
    const toDispWind = (kmh: number) => (isImperial ? kmh * 0.621371 : kmh);
    const rainUnit = isImperial ? "in" : "mm";
    const toDispRain = (mm: number) => (isImperial ? mm / 25.4 : mm);

    const peakHigh = safeMax(fc.tempMax, 0);
    const lowestMin = safeMin(fc.tempMin, 0);
    const totalRain = Number(fc.precipSum.reduce((a, b) => a + b, 0).toFixed(1));
    const maxWind = safeMax(fc.windMax, 0);
    const maxUv = safeMax(fc.uvMax, 0);
    const fcPeriod = `${fc.dates[0]} to ${fc.dates[fc.dates.length - 1]}`;

    const table: DataTableBlock = {
      headers: ["Date", "Condition", "High / Low", "Precip (Prob)", "Max Wind"],
      rows: fc.dates.map((dt, i) => [
        dt,
        WMO_WEATHER_LABELS[fc.weatherCode[i]] ?? `WMO ${fc.weatherCode[i]}`,
        `${formatTempLabel(fc.tempMax[i], input.unitSystem)} / ${formatTempLabel(fc.tempMin[i], input.unitSystem)}`,
        `${toDispRain(fc.precipSum[i]).toFixed(isImperial ? 2 : 1)} ${rainUnit} (${Math.round(fc.precipProb[i])}%)`,
        `${toDispWind(fc.windMax[i]).toFixed(1)} ${windUnit}`,
      ]),
    };

    const dispPeakHigh = toDispTemp(peakHigh);
    const dispLowestMin = toDispTemp(lowestMin);
    const yMin = Math.floor(Math.min(isImperial ? 32 : 0, dispLowestMin) / 5) * 5;
    const yMax = Math.max(yMin + 10, Math.ceil((dispPeakHigh + 3) / 5) * 5);
    const step = (yMax - yMin) / 4;
    const chart: InlineChartBlock = {
      id: `chart-weather-${Date.now()}`,
      title: `7-Day Temperature Forecast — ${regionName} (${fcPeriod})`,
      chartType: "line",
      xAxisLabel: `Forecast Date (${fc.timezone})`,
      yAxisLabel: `Temperature (${tempUnit})`,
      unitSuffix: tempUnit,
      minValue: yMin,
      maxValue: yMax,
      ticks: Array.from(new Set([0, 1, 2, 3, 4].map((k) => Number((yMin + k * step).toFixed(0))))),
      bars: fc.dates.map((dt, i) => {
        const val = Number(toDispTemp(fc.tempMax[i]).toFixed(1));
        return {
          label: dt.slice(5),
          value: val,
          displayValue: `${val.toFixed(1)}${tempUnit}`,
          color: "#EA580C",
        };
      }),
      series: [
        {
          label: `Daily High (${tempUnit})`,
          color: "#EA580C",
          points: fc.dates.map((dt, i) => {
            const val = Number(toDispTemp(fc.tempMax[i]).toFixed(1));
            return {
              x: dt.slice(5),
              y: val,
              displayValue: `High ${val.toFixed(1)}${tempUnit}`,
            };
          }),
        },
        {
          label: `Daily Low (${tempUnit})`,
          color: "#2563EB",
          points: fc.dates.map((dt, i) => {
            const val = Number(toDispTemp(fc.tempMin[i]).toFixed(1));
            return {
              x: dt.slice(5),
              y: val,
              displayValue: `Low ${val.toFixed(1)}${tempUnit}`,
            };
          }),
        },
      ],
      footnote: `Live Open-Meteo NWP Forecast (${fc.dates.length} daily steps at ${lat.toFixed(3)}°, ${lng.toFixed(3)}°).`,
    };

    const layer: AnalysisMapLayer = {
      id: `layer-weather-${Date.now()}`,
      name: `7-Day Weather Forecast ROI - ${regionName}`,
      createdAt: formatNowShort(),
      visible: true,
      opacity: 0.55,
      kind: "vector",
      center: metrics.center,
      zoom: metrics.zoom,
      bounds: metrics.bounds,
      legend: [
        { label: `Peak High: ${formatTempLabel(peakHigh, input.unitSystem)}`, color: "#EA580C" },
        { label: `Lowest Min: ${formatTempLabel(lowestMin, input.unitSystem)}`, color: "#2563EB" },
        { label: `7-Day Rain: ${toDispRain(totalRain).toFixed(isImperial ? 2 : 1)} ${rainUnit}`, color: "#0284C7" },
      ],
      geojson: buildRoiFootprintGeoJson(polygon, {
        className: WMO_WEATHER_LABELS[fc.weatherCode[0]] ?? "Forecast ROI",
        color: totalRain >= 25 ? "#0284C7" : peakHigh >= 30 ? "#EA580C" : "#10B981",
        region: regionName,
        peakHighC: Number(peakHigh.toFixed(1)),
        lowestMinC: Number(lowestMin.toFixed(1)),
        totalRainMm: totalRain,
      }),
    };

    const kpis: ReportKpiCard[] = [
      { label: "PEAK HIGH", value: formatTempLabel(peakHigh, input.unitSystem), description: `7-day daytime peak (${fcPeriod})`, accentColor: "#EA580C" },
      { label: "LOWEST MIN", value: formatTempLabel(lowestMin, input.unitSystem), description: "Overnight minimum", accentColor: "#2563EB" },
      { label: "7-DAY RAINFALL", value: `${toDispRain(totalRain).toFixed(isImperial ? 2 : 1)}`, unit: rainUnit, description: `Peak wind ${toDispWind(maxWind).toFixed(0)} ${windUnit}`, accentColor: "#0284C7" },
      { label: "PEAK UV INDEX", value: maxUv.toFixed(1), description: `Timezone: ${fc.timezone}`, accentColor: "#F59E0B" },
    ];

    const summaryParagraph = `Live 7-day operational weather forecast for ${regionName} (${fcPeriod}, ${fc.timezone}) projects daytime highs up to ${formatTempLabel(peakHigh, input.unitSystem)} and overnight lows down to ${formatTempLabel(lowestMin, input.unitSystem)}, with ${toDispRain(totalRain).toFixed(isImperial ? 2 : 1)} ${rainUnit} of cumulative precipitation and peak wind gusts reaching ${toDispWind(maxWind).toFixed(1)} ${windUnit}.`;
    const contextBullets = [
      {
        bold: "Near-Term Outlook:",
        text: `Today (${fc.dates[0]}): ${WMO_WEATHER_LABELS[fc.weatherCode[0]] ?? "Fair"}, ${formatTempLabel(fc.tempMax[0], input.unitSystem)} / ${formatTempLabel(fc.tempMin[0], input.unitSystem)}, ${toDispRain(fc.precipSum[0]).toFixed(isImperial ? 2 : 1)} ${rainUnit} rain (${Math.round(fc.precipProb[0])}% chance).`,
      },
      {
        bold: "Field Operations & Solar:",
        text: `Peak UV index reaches ${maxUv.toFixed(1)} with maximum gusts of ${toDispWind(maxWind).toFixed(1)} ${windUnit} across the ${areaLabel} ROI.`,
      },
    ];
    const closingParagraph = `Review the 7-day temperature trajectory chart above or schedule recurring forecast checks under Tasks.`;
    const attributions = ["Open-Meteo Weather Forecast API (ECMWF / GFS / ICON)", "OpenStreetMap Nominatim"];

    const report = composeGeoRetinaReport({
      title: `7-Day Weather Forecast — ${regionName}`,
      category: "OPERATIONAL WEATHER FORECAST",
      subtitle: `Live 7-Day Multi-Model Forecast for ${regionName} (${fcPeriod})`,
      regionName,
      periodLabel: fcPeriod,
      resolutionLabel: `Open-Meteo NWP (${fc.timezone})`,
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
      analysisType: "weather_forecast",
      engine: "open-meteo-forecast",
      title: `7-Day Weather Forecast — ${regionName}`,
      regionName,
      periodLabel: fcPeriod,
      roiPolygon: polygon,
      areaSqKm: metrics.areaSqKm,
      perimeterKm: metrics.perimeterKm,
      center: metrics.center,
      bounds: metrics.bounds,
      summaryParagraph,
      tableLead: `Daily Operational Weather Forecast for ${regionName} (${fcPeriod}):`,
      table,
      contextHeading: "Forecast advisories & field conditions",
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
  // 2. Urban Heat Island & Thermal Stress (Live Open-Meteo ERA5 Fallback)
  // --------------------------------------------------------------------------
  if (input.analysisType === "urban_heat_island") {
    const era5 = await fetchOpenMeteoEra5(lat, lng, startDate, endDate);
    if (!era5) {
      throw new Error(
        `Unable to retrieve live thermal data from Google Earth Engine or Open-Meteo ERA5 for ${regionName} (${periodLabel}). Please verify the date range or retry shortly.`
      );
    }
    const isImperial = input.unitSystem === "imperial";
    const tempUnit = isImperial ? "°F" : "°C";
    const toDispTemp = (c: number) => (isImperial ? c * 1.8 + 32 : c);
    const toDispDelta = (dC: number) => (isImperial ? dC * 1.8 : dC);
    const hotThreshLabel = isImperial ? "86°F" : "30°C";
    const extThreshLabel = isImperial ? "95°F" : "35°C";

    const meanTemp = avg(era5.tempMean);
    const peakMax = safeMax(era5.tempMax);
    const meanMax = avg(era5.tempMax);
    const meanMin = avg(era5.tempMin);
    const hotDays = era5.tempMax.filter((t) => t >= 30).length;
    const extremeDays = era5.tempMax.filter((t) => t >= 35).length;
    const meanRad = era5.radiation.length ? avg(era5.radiation) : 0;
    const daysAnalyzed = era5.time.length;

    const table: DataTableBlock = {
      headers: ["Thermal Indicator (ERA5 2m Air)", "Value", "Units / Context"],
      rows: [
        ["Peak Daily Maximum Temp", formatTempLabel(peakMax, input.unitSystem), `Observed across ${daysAnalyzed} days`],
        ["Mean Daily Maximum Temp", formatTempLabel(meanMax, input.unitSystem), "Daytime thermal load"],
        ["Mean Daily Temperature", formatTempLabel(meanTemp, input.unitSystem), "24-hour average"],
        ["Mean Nighttime Minimum", formatTempLabel(meanMin, input.unitSystem), "Nocturnal heat retention"],
        [`Hot Days (≥ ${hotThreshLabel})`, `${hotDays} days`, `${((hotDays / Math.max(1, daysAnalyzed)) * 100).toFixed(1)}% of period`],
        [`Extreme Heat Days (≥ ${extThreshLabel})`, `${extremeDays} days`, "High thermal stress threshold"],
        ["Mean Solar Radiation", `${meanRad.toFixed(1)} MJ/m²`, "Daily shortwave insolation"],
      ],
    };

    const dispBars = [
      { label: "Peak Daily Max", val: Number(toDispTemp(peakMax).toFixed(1)), color: "#DC2626", highlighted: true },
      { label: "Mean Daily Max", val: Number(toDispTemp(meanMax).toFixed(1)), color: "#EA580C" },
      { label: "Mean 24h Temp", val: Number(toDispTemp(meanTemp).toFixed(1)), color: "#F59E0B" },
      { label: "Mean Night Min", val: Number(toDispTemp(meanMin).toFixed(1)), color: "#2563EB" },
    ];
    const minDispVal = Math.min(...dispBars.map((b) => b.val));
    const maxDispVal = Math.max(...dispBars.map((b) => b.val));
    const chartMin = minDispVal < 0 ? Math.floor(minDispVal / 10) * 10 : 0;
    const chartMax = Math.max(chartMin + 20, Math.ceil(Math.max(maxDispVal, chartMin + 10) / 10) * 10);
    const chartSpan = chartMax - chartMin;
    const chart: InlineChartBlock = {
      id: `chart-uhi-${Date.now()}`,
      title: `ERA5 Thermal Stress Profile — ${regionName} (${periodLabel})`,
      chartType: "bar",
      xAxisLabel: `Air Temperature (${tempUnit})`,
      unitSuffix: tempUnit,
      minValue: chartMin,
      maxValue: chartMax,
      ticks: Array.from(
        new Set([
          chartMin,
          Math.round(chartMin + chartSpan * 0.25),
          Math.round(chartMin + chartSpan * 0.5),
          Math.round(chartMin + chartSpan * 0.75),
          chartMax,
        ])
      ),
      bars: dispBars.map((b) => ({
        label: b.label,
        value: b.val,
        displayValue: `${b.val.toFixed(1)}${tempUnit}`,
        color: b.color,
        highlighted: b.highlighted,
      })),
      footnote: `Live Open-Meteo ERA5 Reanalysis (${daysAnalyzed} daily records at ${lat.toFixed(3)}°, ${lng.toFixed(3)}°).`,
    };

    const layer: AnalysisMapLayer = {
      id: `layer-uhi-${Date.now()}`,
      name: `ERA5 Thermal Footprint - ${regionName} (${startDate} to ${endDate})`,
      createdAt: formatNowShort(),
      visible: true,
      opacity: 0.65,
      kind: "vector",
      center: metrics.center,
      zoom: metrics.zoom,
      bounds: metrics.bounds,
      legend: [
        { label: `Peak: ${formatTempLabel(peakMax, input.unitSystem)}`, color: "#DC2626" },
        { label: `Mean Max: ${formatTempLabel(meanMax, input.unitSystem)}`, color: "#EA580C" },
        { label: `Mean Min: ${formatTempLabel(meanMin, input.unitSystem)}`, color: "#2563EB" },
      ],
      geojson: buildRoiFootprintGeoJson(polygon, {
        className: peakMax >= 35 ? "Extreme Thermal Load" : peakMax >= 30 ? "Warm Thermal Load" : "Moderate Thermal Load",
        color: peakMax >= 35 ? "#DC2626" : peakMax >= 30 ? "#EA580C" : "#F59E0B",
        peakMaxC: Number(peakMax.toFixed(1)),
        meanMaxC: Number(meanMax.toFixed(1)),
        hotDays,
      }),
    };

    const summaryParagraph = `Live Open-Meteo ERA5 Reanalysis for ${regionName} (${areaLabel} ROI, ${startDate} to ${endDate}, ${daysAnalyzed} days) recorded daily maximum temperatures averaging ${formatTempLabel(meanMax, input.unitSystem)} and peaking at ${formatTempLabel(peakMax, input.unitSystem)}, with ${hotDays} hot days ≥${hotThreshLabel} (${extremeDays} days ≥${extThreshLabel}).`;
    const contextBullets = [
      { bold: "Nocturnal Heat Retention:", text: `Overnight minimums averaged ${formatTempLabel(meanMin, input.unitSystem)} with a ${toDispDelta(meanMax - meanMin).toFixed(1)}${tempUnit} diurnal range.` },
      { bold: "Radiative Forcing:", text: `Mean shortwave insolation reached ${meanRad.toFixed(1)} MJ/m²/day across ${daysAnalyzed} ERA5 daily records.` },
    ];
    const closingParagraph = `The ROI thermal boundary is loaded in Insights Viewer. Run /compose_insights to generate an executive thermal risk report.`;
    const attributions = ["Open-Meteo ERA5 Reanalysis (ECMWF)", "OpenStreetMap Nominatim"];

    const kpis: ReportKpiCard[] = [
      { label: "Peak Daily Max", value: formatTempLabel(peakMax, input.unitSystem), description: `Highest daily temperature in ${periodLabel}.`, accentColor: "#DC2626" },
      { label: `Hot Days (≥${hotThreshLabel})`, value: `${hotDays}`, unit: "days", description: `${((hotDays / Math.max(1, daysAnalyzed)) * 100).toFixed(1)}% of analyzed period.`, accentColor: "#EA580C" },
      { label: "ROI Footprint", value: areaLabel, description: `Center ${lat.toFixed(3)}°, ${lng.toFixed(3)}° · Perimeter ${isImperial ? `${(metrics.perimeterKm * 0.621371).toFixed(2)} mi` : `${metrics.perimeterKm} km`}.` },
    ];

    const report = composeGeoRetinaReport({
      title: `${regionName} Urban Heat & Thermal Stress`,
      category: "URBAN HEAT ISLAND & THERMAL RISK ASSESSMENT",
      subtitle: `ERA5 thermal exposure analysis for ${regionName} (${periodLabel}).`,
      regionName,
      periodLabel,
      resolutionLabel: "ERA5 0.25° Daily Reanalysis",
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
      tableLead: `ERA5 Thermal Stress Indicators for ${regionName} (${periodLabel}):`,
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
  // 3. Atmospheric Air Quality (Live Open-Meteo CAMS Fallback)
  // --------------------------------------------------------------------------
  if (input.analysisType === "air_pollution") {
    const aq = await fetchOpenMeteoAirQuality(lat, lng);
    if (!aq) {
      throw new Error(
        `Unable to retrieve live atmospheric data from Google Earth Engine or Open-Meteo CAMS for ${regionName}. Please retry shortly.`
      );
    }
    const meanPm25 = avg(aq.pm25);
    const maxPm25 = safeMax(aq.pm25);
    const meanPm10 = avg(aq.pm10);
    const meanNo2 = avg(aq.no2);
    const meanO3 = avg(aq.o3);
    const meanCo = avg(aq.co);
    const meanAqi = avg(aq.usAqi);
    const maxAqi = safeMax(aq.usAqi);
    const aqiStatus =
      meanAqi <= 50
        ? "Good"
        : meanAqi <= 100
        ? "Moderate"
        : meanAqi <= 150
        ? "Unhealthy for Sensitive Groups"
        : "Unhealthy";

    const table: DataTableBlock = {
      headers: ["Pollutant / Index (CAMS)", "Mean Value", "Status / Unit"],
      rows: [
        ["US Air Quality Index (AQI)", `${Math.round(meanAqi)} (peak ${Math.round(maxAqi)})`, aqiStatus],
        ["PM2.5 Fine Particulates", `${meanPm25.toFixed(1)} µg/m³`, `Peak ${maxPm25.toFixed(1)} µg/m³`],
        ["PM10 Coarse Particulates", `${meanPm10.toFixed(1)} µg/m³`, "CAMS hourly mean"],
        ["Nitrogen Dioxide (NO2)", `${meanNo2.toFixed(1)} µg/m³`, "Traffic & urban combustion"],
        ["Surface Ozone (O3)", `${meanO3.toFixed(1)} µg/m³`, "Photochemical oxidant"],
        ["Carbon Monoxide (CO)", `${Math.round(meanCo)} µg/m³`, "Atmospheric column proxy"],
      ],
    };

    const barMax = Math.max(80, Math.ceil(Math.max(meanAqi, meanO3, meanPm10, meanPm25) / 20) * 20);
    const chart: InlineChartBlock = {
      id: `chart-aq-${Date.now()}`,
      title: `CAMS Air Quality & Pollutant Concentrations — ${regionName}`,
      chartType: "bar",
      xAxisLabel: "Concentration (µg/m³) / AQI",
      unitSuffix: "",
      maxValue: barMax,
      ticks: buildTicks(barMax, 4),
      bars: [
        { label: "US AQI", value: Math.round(meanAqi), displayValue: `${Math.round(meanAqi)} (${aqiStatus})`, color: "#F97316", highlighted: true },
        { label: "Ozone (O3)", value: Number(meanO3.toFixed(1)), displayValue: `${meanO3.toFixed(1)} µg/m³`, color: "#0EA5E9" },
        { label: "PM10", value: Number(meanPm10.toFixed(1)), displayValue: `${meanPm10.toFixed(1)} µg/m³`, color: "#EAB308" },
        { label: "NO2", value: Number(meanNo2.toFixed(1)), displayValue: `${meanNo2.toFixed(1)} µg/m³`, color: "#8B5CF6" },
        { label: "PM2.5", value: Number(meanPm25.toFixed(1)), displayValue: `${meanPm25.toFixed(1)} µg/m³`, color: "#DC2626" },
      ],
      footnote: `Live Open-Meteo CAMS Global Air Quality (${aq.hours} hourly samples at ${lat.toFixed(3)}°, ${lng.toFixed(3)}°).`,
    };

    const layer: AnalysisMapLayer = {
      id: `layer-aq-${Date.now()}`,
      name: `CAMS Air Quality Footprint - ${regionName}`,
      createdAt: formatNowShort(),
      visible: true,
      opacity: 0.65,
      kind: "vector",
      center: metrics.center,
      zoom: metrics.zoom,
      bounds: metrics.bounds,
      legend: [
        { label: `US AQI: ${Math.round(meanAqi)} (${aqiStatus})`, color: meanAqi <= 50 ? "#16A34A" : meanAqi <= 100 ? "#EAB308" : "#F97316" },
        { label: `PM2.5: ${meanPm25.toFixed(1)} µg/m³`, color: "#DC2626" },
      ],
      geojson: buildRoiFootprintGeoJson(polygon, {
        className: `AQI ${Math.round(meanAqi)} (${aqiStatus})`,
        color: meanAqi <= 50 ? "#16A34A" : meanAqi <= 100 ? "#EAB308" : meanAqi <= 150 ? "#F97316" : "#DC2626",
        meanAqi: Math.round(meanAqi),
        meanPm25: Number(meanPm25.toFixed(1)),
        meanNo2: Number(meanNo2.toFixed(1)),
      }),
    };

    const summaryParagraph = `Live Open-Meteo CAMS atmospheric monitoring for ${regionName} (${aq.hours} hourly samples) shows a mean US AQI of ${Math.round(meanAqi)} (${aqiStatus}), with fine particulate matter (PM2.5) averaging ${meanPm25.toFixed(1)} µg/m³ (peaking at ${maxPm25.toFixed(1)} µg/m³) and NO2 averaging ${meanNo2.toFixed(1)} µg/m³.`;
    const contextBullets = [
      { bold: "Particulate & Health Exposure:", text: `PM2.5 (${meanPm25.toFixed(1)} µg/m³) relative to the WHO 24-hour guideline (15 µg/m³) is ${meanPm25 > 15 ? "elevated" : "within guideline"}, while PM10 averaged ${meanPm10.toFixed(1)} µg/m³.` },
      { bold: "Trace Gas Dynamics:", text: `Surface O3 averaged ${meanO3.toFixed(1)} µg/m³ and CO averaged ${Math.round(meanCo)} µg/m³ across ${aq.hours} hourly observations.` },
    ];
    const closingParagraph = `The CAMS air-quality boundary has been added to Insights Viewer. Run /compose_insights to export an atmospheric briefing.`;
    const attributions = ["Open-Meteo CAMS Global Air Quality (Copernicus)", "OpenStreetMap Nominatim"];

    const kpis: ReportKpiCard[] = [
      { label: "Mean US AQI", value: `${Math.round(meanAqi)}`, description: `${aqiStatus} air quality (peak ${Math.round(maxAqi)}).`, accentColor: "#F97316" },
      { label: "Mean PM2.5", value: `${meanPm25.toFixed(1)}`, unit: "µg/m³", description: `Peak ${maxPm25.toFixed(1)} µg/m³ over recent 5-day window.`, accentColor: "#DC2626" },
      { label: "Mean NO2", value: `${meanNo2.toFixed(1)}`, unit: "µg/m³", description: `Primary urban combustion indicator across ${areaLabel}.` },
    ];

    const report = composeGeoRetinaReport({
      title: `${regionName} Atmospheric Air Quality Assessment`,
      category: "AIR QUALITY & ENVIRONMENTAL EXPOSURE",
      subtitle: `Multi-pollutant CAMS assessment of PM2.5, PM10, NO2, O3, and US AQI over ${regionName}.`,
      regionName,
      periodLabel: "Recent 5-Day Hourly Window",
      resolutionLabel: "CAMS Global 0.4° Hourly",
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
      tableLead: `Atmospheric Pollutant Breakdown for ${regionName}:`,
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
  // 4. Climate, Flood, Wildfire, Restoration, Vegetation, & Physical Risk
  //    (Live Open-Meteo ERA5 Reanalysis Fallback when GEE is unavailable)
  // --------------------------------------------------------------------------
  const era5Types: ReadonlySet<AnalysisTypeId> = new Set([
    "climate_risk",
    "remote_sensing_flood",
    "wildfire_susceptibility",
    "physical_risk_screening",
    "restoration_trajectory",
    "vegetation_monitoring",
  ]);
  if (era5Types.has(input.analysisType)) {
    const era5 = await fetchOpenMeteoEra5(lat, lng, startDate, endDate);
    if (!era5) {
      throw new Error(
        `Unable to retrieve live ERA5 meteorological data from Open-Meteo for ${regionName} (${periodLabel}). Please retry shortly.`
      );
    }
    const totalPrecip = era5.precip.reduce((a, b) => a + b, 0);
    const totalEt0 = era5.et0.reduce((a, b) => a + b, 0);
    const maxDailyRain = safeMax(era5.precip);
    const heavyRainDays = era5.precip.filter((p) => p >= 20).length;
    const dryDays = era5.precip.filter((p) => p < 1).length;
    const heatDays = era5.tempMax.filter((t) => t >= 30).length;
    const maxWind = safeMax(era5.windMax);
    const meanTemp = avg(era5.tempMean);
    const daysAnalyzed = era5.time.length;
    const waterBalanceMm = Number((totalPrecip - totalEt0).toFixed(1));

    const hazardChartMax = Math.max(
      40,
      Math.ceil(Math.max(maxDailyRain, maxWind, heatDays, heavyRainDays, 10) / 20) * 20
    );

    const table: DataTableBlock = {
      headers: ["ERA5 Climate / Hazard Metric", "Observed Value", "Interpretation"],
      rows: [
        ["Cumulative Precipitation", `${totalPrecip.toFixed(1)} mm`, `Across ${daysAnalyzed} days`],
        ["Peak Single-Day Rainfall", `${maxDailyRain.toFixed(1)} mm/day`, maxDailyRain >= 50 ? "Flash-flood watch level" : "Moderate storm peak"],
        ["Heavy Rain Days (≥ 20 mm)", `${heavyRainDays} days`, "Pluvial runoff & drainage pressure"],
        ["Dry Days (< 1 mm rain)", `${dryDays} days`, `${((dryDays / Math.max(1, daysAnalyzed)) * 100).toFixed(1)}% of window (fire/drought fuel)`],
        ["Heat Stress Days (≥ 30°C)", `${heatDays} days`, "Thermal & evaporative stress"],
        ["Peak Wind Gust", `${maxWind.toFixed(1)} km/h`, "Windstorm & fire-spread potential"],
        ["Climatic Water Balance (P − ET₀)", `${waterBalanceMm >= 0 ? "+" : ""}${waterBalanceMm} mm`, waterBalanceMm < 0 ? "Moisture deficit" : "Moisture surplus"],
      ],
    };

    const isGeeMeteorologicalProxy = input.analysisType !== "climate_risk";
    const era5DisplayName = isGeeMeteorologicalProxy
      ? `${catalogMeta.name} (ERA5 Meteorological Proxy)`
      : catalogMeta.name;

    const chart: InlineChartBlock = {
      id: `chart-climate-${Date.now()}`,
      title: `${era5DisplayName} — ${regionName} (${periodLabel})`,
      chartType: "histogram",
      xAxisLabel: "ERA5 Observed Hazard Magnitude",
      unitSuffix: "",
      maxValue: hazardChartMax,
      ticks: buildTicks(hazardChartMax, 4),
      bars: [
        { label: "Peak Rain (mm)", value: Number(maxDailyRain.toFixed(1)), displayValue: `${maxDailyRain.toFixed(1)} mm`, color: "#2563EB", highlighted: true },
        { label: "Peak Wind", value: Number(maxWind.toFixed(1)), displayValue: `${maxWind.toFixed(1)} km/h`, color: "#7C3AED" },
        { label: "Heat ≥30°C", value: heatDays, displayValue: `${heatDays} d`, color: "#EA580C" },
        { label: "Rain ≥20mm", value: heavyRainDays, displayValue: `${heavyRainDays} d`, color: "#0891B2" },
      ],
      footnote: isGeeMeteorologicalProxy
        ? `Fallback meteorological proxy via Open-Meteo ERA5 (${daysAnalyzed} days at ${lat.toFixed(3)}°, ${lng.toFixed(3)}°) because Google Earth Engine satellite imagery was unavailable for this window.`
        : `Live Open-Meteo ERA5 Historical Reanalysis (${daysAnalyzed} daily observations at ${lat.toFixed(3)}°, ${lng.toFixed(3)}°).`,
    };

    const layer: AnalysisMapLayer = {
      id: `layer-climate-${Date.now()}`,
      name: `${era5DisplayName} - ${regionName} (${startDate} to ${endDate})`,
      createdAt: formatNowShort(),
      visible: true,
      opacity: 0.65,
      kind: "vector",
      center: metrics.center,
      zoom: metrics.zoom,
      bounds: metrics.bounds,
      legend: [
        { label: `Total Rain: ${Math.round(totalPrecip)} mm`, color: "#2563EB" },
        { label: `Heat Days: ${heatDays} d`, color: "#EA580C" },
        { label: `Peak Wind: ${maxWind.toFixed(0)} km/h`, color: "#7C3AED" },
      ],
      geojson: buildRoiFootprintGeoJson(polygon, {
        className: era5DisplayName,
        color: maxDailyRain >= 50 || heatDays >= 30 ? "#EA580C" : "#2563EB",
        totalPrecipMm: Number(totalPrecip.toFixed(1)),
        maxDailyRainMm: Number(maxDailyRain.toFixed(1)),
        heatDays,
        waterBalanceMm,
      }),
    };

    const summaryParagraph = isGeeMeteorologicalProxy
      ? `Satellite imagery from Google Earth Engine was unavailable for ${regionName} (${periodLabel}), so Chat2Geo fell back to live Open-Meteo ERA5 meteorological proxy screening (${daysAnalyzed} days): ${totalPrecip.toFixed(1)} mm precipitation (peak ${maxDailyRain.toFixed(1)} mm/day, ${heavyRainDays} heavy rain days ≥20 mm), ${heatDays} heat days ≥30°C, peak wind gusts of ${maxWind.toFixed(1)} km/h, and climatic water balance (P − ET₀) of ${waterBalanceMm >= 0 ? "+" : ""}${waterBalanceMm} mm.`
      : `Live Open-Meteo ERA5 screening (${catalogMeta.name}) for ${regionName} (${periodLabel}, ${daysAnalyzed} days) recorded ${totalPrecip.toFixed(1)} mm of precipitation (peak ${maxDailyRain.toFixed(1)} mm/day, ${heavyRainDays} heavy rain days ≥20 mm), ${heatDays} heat stress days ≥30°C, peak wind gusts of ${maxWind.toFixed(1)} km/h, and a climatic water balance (P − ET₀) of ${waterBalanceMm >= 0 ? "+" : ""}${waterBalanceMm} mm.`;
    const contextBullets = [
      { bold: "Hydro-Climatic Exposure:", text: `${heavyRainDays} days exceeded 20 mm rainfall (peak ${maxDailyRain.toFixed(1)} mm/day) alongside ${dryDays} dry days (<1 mm), characterizing runoff and drought dynamics.` },
      { bold: "Thermal & Wind Regime:", text: `Mean temperature was ${formatTempLabel(meanTemp, input.unitSystem)} with ${heatDays} days ≥30°C and peak winds up to ${maxWind.toFixed(1)} km/h.` },
      ...(isGeeMeteorologicalProxy
        ? [
            {
              bold: "Fallback Disclosure:",
              text: "These metrics come from ERA5 meteorological reanalysis rather than optical/SAR satellite pixels because cloud-free GEE scenes were unavailable for the requested date window.",
            },
          ]
        : []),
    ];
    const closingParagraph = `The ERA5 ROI layer is loaded in Insights Viewer. Run /compose_insights to export a stakeholder-ready hazard report.`;
    const attributions = ["Open-Meteo ERA5 Historical Archive (ECMWF)", "OpenStreetMap Nominatim"];

    const kpis: ReportKpiCard[] = [
      { label: "Total Rainfall", value: `${Math.round(totalPrecip)}`, unit: "mm", description: `${heavyRainDays} heavy rain days (≥20 mm).`, accentColor: "#2563EB" },
      { label: "Peak Day Rain", value: `${maxDailyRain.toFixed(1)}`, unit: "mm", description: "Highest 24h precipitation event.", accentColor: "#0891B2" },
      { label: "Heat Stress Days", value: `${heatDays}`, unit: "days", description: `Days ≥ 30°C across ${daysAnalyzed} days.`, accentColor: "#EA580C" },
      { label: "Water Balance", value: `${waterBalanceMm >= 0 ? "+" : ""}${Math.round(waterBalanceMm)}`, unit: "mm", description: "Precipitation minus FAO ET₀.", accentColor: waterBalanceMm < 0 ? "#DC2626" : "#16A34A" },
    ];

    const report = composeGeoRetinaReport({
      title: `${regionName} — ${era5DisplayName}`,
      category: `${catalogMeta.category.toUpperCase()} · ERA5`,
      subtitle: isGeeMeteorologicalProxy
        ? `ERA5 meteorological fallback screening for ${regionName} (${periodLabel}; GEE satellite imagery unavailable).`
        : `ERA5 historical hydro-climatic analysis for ${regionName} (${periodLabel}).`,
      regionName,
      periodLabel,
      resolutionLabel: "ERA5 Reanalysis Daily",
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
      engine: "open-meteo-era5",
      title: `${era5DisplayName} — ${regionName}`,
      regionName,
      periodLabel,
      roiPolygon: polygon,
      areaSqKm: metrics.areaSqKm,
      perimeterKm: metrics.perimeterKm,
      center: metrics.center,
      bounds: metrics.bounds,
      summaryParagraph,
      tableLead: `ERA5 Climate & Hazard Indicators for ${regionName} (${periodLabel}):`,
      table,
      contextHeading: "Hazard drivers & screening methodology",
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
  // 5. Land Cover, LULC Change, Forest/Flood Fallback, & ROI Spatial Profile
  //    (Live OpenStreetMap Overpass + Turf.js Geodesic Metrics — Zero Fabricated Splits!)
  // --------------------------------------------------------------------------
  const osm = await fetchOsmLandCover(metrics.bounds, metrics.areaSqKm, polygon);
  if (!osm && input.analysisType !== "roi_spatial_profile") {
    throw new Error(
      `Neither Google Earth Engine satellite imagery nor OpenStreetMap land-cover polygons were returned for ${regionName}. Try adjusting the date window or drawing a smaller ROI.`
    );
  }

  const rawAreas: Record<string, number> = osm?.areaByClass ?? {
    "Unmapped / Other": metrics.areaSqKm,
  };

  const totalArea = Math.max(
    0.01,
    Object.values(rawAreas).reduce((a, b) => a + b, 0)
  );
  const sortedClasses = Object.entries(rawAreas)
    .filter(([, sqKm]) => sqKm > 0.0001)
    .map(([label, sqKm]) => ({
      label,
      sqKm,
      pct: Number(((sqKm / totalArea) * 100).toFixed(2)),
      color: OSM_CLASS_COLORS[label] || "#64748B",
    }))
    .sort((a, b) => b.pct - a.pct);

  const topClass = sortedClasses[0] ?? {
    label: "Unmapped / Other",
    sqKm: metrics.areaSqKm,
    pct: 100,
    color: "#64748B",
  };
  const treesEntry = sortedClasses.find((c) => c.label === "Trees");
  const isSatelliteFallbackToOsm =
    input.analysisType !== "roi_spatial_profile" && input.analysisType !== "lulc_dynamic_world";

  const geojson: GeoJSON.FeatureCollection =
    osm && osm.features.length > 0
      ? { type: "FeatureCollection", features: osm.features }
      : buildRoiFootprintGeoJson(polygon, {
          className: "ROI Geodesic Footprint",
          color: "#397D49",
          areaSqKm: metrics.areaSqKm,
          perimeterKm: metrics.perimeterKm,
        });

  const table: DataTableBlock = {
    headers: ["OSM Class", "Share (%)", "Mapped Area (km²)"],
    rows: sortedClasses.map((c) => [c.label, `${c.pct.toFixed(2)}%`, c.sqKm.toFixed(2)]),
  };

  const chartMax = Math.min(100, Math.max(40, Math.ceil(topClass.pct / 20) * 20));
  const chart: InlineChartBlock = {
    id: `chart-lulc-${Date.now()}`,
    title: `OpenStreetMap Land Cover Inventory — ${regionName} (${areaLabel} ROI)`,
    chartType: "bar",
    xAxisLabel: "% of analyzed ROI",
    unitSuffix: "%",
    maxValue: chartMax,
    ticks: buildTicks(chartMax, 4),
    bars: sortedClasses.slice(0, 6).map((c) => ({
      label: c.label,
      value: c.pct,
      displayValue: `${c.pct.toFixed(2)}%`,
      color: c.color,
      highlighted: c.label === "Trees" || c.label === topClass.label,
    })),
    footnote: osm
      ? `Computed live from ${osm.featureCount} ROI-clipped OpenStreetMap vector polygons (${osm.mappedCoveragePct}% ROI coverage) using geodesic Turf.js area.`
      : `Geodesic ROI envelope computed via Turf.js (${areaLabel}, perimeter ${metrics.perimeterKm} km).`,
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
        : `OSM Land Cover Inventory - ${regionName}`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.82,
    kind: "vector",
    center: metrics.center,
    zoom: metrics.zoom,
    bounds: metrics.bounds,
    legend,
    geojson,
  };

  const osmFallbackPrefix = isSatelliteFallbackToOsm
    ? `Google Earth Engine satellite imagery was unavailable for ${catalogMeta.name} over ${regionName} (${periodLabel}), so Chat2Geo fell back to a live OpenStreetMap Overpass vector inventory: `
    : "";

  const summaryParagraph = osm
    ? `${osmFallbackPrefix}Across the ${regionName} study area (${areaLabel}, perimeter ${metrics.perimeterKm} km), live ROI-clipped OpenStreetMap Overpass inventory (${osm.featureCount} polygons covering ${osm.mappedCoveragePct}% of the ROI) identifies ${topClass.label} as the largest share at ${topClass.pct.toFixed(2)}% (${topClass.sqKm.toFixed(2)} km²)${treesEntry ? `, with mapped Trees covering ${treesEntry.pct.toFixed(2)}% (${treesEntry.sqKm.toFixed(2)} km²)` : ""}.`
    : `Geodesic spatial profile for ${regionName} spans ${areaLabel} with a perimeter of ${metrics.perimeterKm} km centered at (${lat.toFixed(4)}°, ${lng.toFixed(4)}°).`;

  const contextBullets = [
    {
      bold: "Geodesic ROI Metrics:",
      text: `Bounding area spans ${areaLabel} centered at (${lat.toFixed(4)}°, ${lng.toFixed(4)}°) with a perimeter of ${metrics.perimeterKm} km.`,
    },
    {
      bold: "Data Source & Coverage:",
      text: osm
        ? `Extracted ${osm.featureCount} live ROI-clipped OpenStreetMap landuse/natural/leisure vector features (${osm.mappedCoveragePct}% mapped ROI coverage). Unmapped areas are honestly labeled "Unmapped / Other" rather than inferred.`
        : "No overlapping OSM landuse polygons were returned in this bounding box; exact geodesic ROI geometry is preserved.",
    },
    ...(isSatelliteFallbackToOsm
      ? [
          {
            bold: "Fallback Disclosure:",
            text: `This vector inventory is a static OpenStreetMap baseline rather than multi-temporal satellite ${catalogMeta.name} imagery. Try adjusting the date window to retrieve cloud-free Google Earth Engine tiles.`,
          },
        ]
      : []),
  ];
  const closingParagraph = `The vector layer has been added to the Insights Viewer map. Click the layer card below to inspect polygons and attributes, or run /compose_insights to generate a full report.`;
  const attributions = osm
    ? ["OpenStreetMap Overpass API", "Turf.js Geodesic Spatial Engine"]
    : ["OpenStreetMap Nominatim", "Turf.js Geodesic Spatial Engine"];

  const kpis: ReportKpiCard[] = [
    { label: `${topClass.label} Share`, value: `${topClass.pct.toFixed(2)}%`, description: `${topClass.sqKm.toFixed(2)} km² across the analyzed ROI.`, accentColor: topClass.color },
    { label: "Mapped Tree Cover", value: `${(treesEntry?.pct ?? 0).toFixed(2)}%`, description: `${(treesEntry?.sqKm ?? 0).toFixed(2)} km² mapped woodland.`, accentColor: "#397D49" },
    { label: "ROI Footprint", value: areaLabel, description: osm ? `${osm.featureCount} live OSM polygons (${osm.mappedCoveragePct}% coverage).` : `Perimeter ${metrics.perimeterKm} km.` },
  ];

  const report = composeGeoRetinaReport({
    title: isSatelliteFallbackToOsm
      ? `${regionName} — OSM Vector Inventory Fallback`
      : `${regionName} Land Cover & Spatial Breakdown`,
    category: "LAND COVER & SPATIAL COMPOSITION ASSESSMENT",
    subtitle: `Vector spatial inventory of ${regionName} (${areaLabel}) using ${attributions[0]}.`,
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
    title: isSatelliteFallbackToOsm
      ? `${catalogMeta.name} (OSM Vector Fallback) — ${regionName}`
      : `${catalogMeta.name} — ${regionName}`,
    regionName,
    periodLabel,
    roiPolygon: polygon,
    areaSqKm: metrics.areaSqKm,
    perimeterKm: metrics.perimeterKm,
    center: metrics.center,
    bounds: metrics.bounds,
    summaryParagraph,
    tableLead: `Spatial Inventory Breakdown for ${regionName} (${areaLabel}):`,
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
