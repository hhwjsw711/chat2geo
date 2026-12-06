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
    name: "土地利用与土地覆盖制图",
    category: "土地与生态保护",
    description:
      "基于 Google Dynamic World V1（10米 GEE）或 OpenStreetMap 土地覆盖与 Turf.js 大地测量综合分析，对研究区内的建设用地、林地、水体、草地、耕地与裸地进行分类。",
    engines: ["gee", "osm-turf"],
    defaultPeriod: { startDate: "2024-06-01", endDate: "2024-08-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "lulc_change",
    name: "双时相土地覆盖变化检测",
    category: "土地与生态保护",
    description:
      "对比 Google Dynamic World V1 两个卫星时相，量化城市扩张、森林冠层变化与土地转换热点区域。",
    engines: ["gee", "osm-turf"],
    defaultPeriod: { startDate: "2020-06-01", endDate: "2024-08-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "forest_loss",
    name: "森林覆盖损失与毁林监测",
    category: "土地与生态保护",
    description:
      "基于 UMD Hansen 全球森林变化数据集 v1.12（30米 GEE）量化 2001–2024 年年度树冠损失与 2000 年基准冠层覆盖，并输出年度时间序列变化轨迹。",
    engines: ["gee", "osm-turf"],
    defaultPeriod: { startDate: "2001-01-01", endDate: "2024-12-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "restoration_trajectory",
    name: "生态系统恢复轨迹监测",
    category: "土地与生态保护",
    description:
      "基于 2018–2024 年 MODIS MOD13Q1 NDVI 多年序列追踪生态修复或保护地块的绿化/褐变趋势及 OLS 恢复斜率。",
    engines: ["gee", "open-meteo-era5"],
    defaultPeriod: { startDate: "2018-01-01", endDate: "2024-12-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "vegetation_monitoring",
    name: "植被健康与冠层监测",
    category: "植被与农业",
    description:
      "利用去云 Copernicus Sentinel-2 SR 的 NDVI 与 NDMI（10–20米 GEE）监测植被长势与干旱胁迫，并生成长势分级直方图。",
    engines: ["gee", "open-meteo-era5"],
    defaultPeriod: { startDate: "2024-06-01", endDate: "2024-08-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "urban_heat_island",
    name: "城市热岛与热胁迫评估",
    category: "气候与高温风险",
    description:
      "基于 30米 Landsat 8/9 地表温度与地表城市热岛强度（GEE）或 Open-Meteo ERA5 再分析热胁迫指标进行评估。",
    engines: ["gee", "open-meteo-era5"],
    defaultPeriod: { startDate: "2024-06-01", endDate: "2024-08-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "air_pollution",
    name: "大气空气质量评估",
    category: "环境与健康",
    description:
      "基于 Sentinel-5P TROPOMI 对流层 NO2 与 CO（GEE）或 Open-Meteo CAMS 全球大气成分数据（PM2.5、PM10、NO2、O3、US AQI）分析空气质量。",
    engines: ["gee", "open-meteo-cams"],
    defaultPeriod: { startDate: "2024-11-01", endDate: "2024-12-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "climate_risk",
    name: "气候与降水风险筛查",
    category: "气候与灾害风险",
    description:
      "利用 Open-Meteo ERA5 历史气象档案筛查多月累计降水量、强降雨日数、高温日数（≥30°C）与峰值阵风。",
    engines: ["open-meteo-era5"],
    defaultPeriod: { startDate: "2024-01-01", endDate: "2024-12-31" },
    supportsGee: false,
    supportsOpenData: true,
  },
  {
    id: "weather_forecast",
    name: "未来 7 天天气与气象预报",
    category: "气象与运行保障",
    description:
      "通过 Open-Meteo 提供实时 7 天业务天气预报（每日最高/最低气温、累计降雨量、降水概率、最大阵风与紫外线指数）。",
    engines: ["open-meteo-forecast"],
    defaultPeriod: { startDate: "next-7d", endDate: "next-7d" },
    supportsGee: false,
    supportsOpenData: true,
  },
  {
    id: "remote_sensing_flood",
    name: "遥感洪水范围与地表水体监测",
    category: "洪水与水文",
    description:
      "结合 JRC 全球地表水数据集 v1.4（30米）与 Copernicus GLO-30 数字高程模型，绘制永久性水体、季节性洪泛区与历史极端淹没范围。",
    engines: ["gee", "open-meteo-era5"],
    defaultPeriod: { startDate: "2024-01-01", endDate: "2024-12-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "physics_flood_exposure",
    name: "水文淹没深度与资产暴露度评估",
    category: "洪水与水文",
    description:
      "基于距最近水系高程差（MERIT Hydro HAND 90米）构建淹没深度代理分区，并评估建设用地基础设施暴露度（Dynamic World / OSM）。",
    engines: ["gee", "osm-turf"],
    defaultPeriod: { startDate: "2024-01-01", endDate: "2024-12-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "wildfire_susceptibility",
    name: "野火易发性与可燃物干燥度评估",
    category: "野火与灾害风险",
    description:
      "融合 Sentinel-2 可燃物载量与 NDMI 干燥度、Copernicus GLO-30 地形坡度及 NASA FIRMS 火点监测（或 Open-Meteo 火险干燥度）进行野火风险评分。",
    engines: ["gee", "open-meteo-era5"],
    defaultPeriod: { startDate: "2024-06-01", endDate: "2024-09-30" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "physical_risk_screening",
    name: "多灾种物理风险综合筛查",
    category: "气候与灾害风险",
    description:
      "融合洪水易发性（MERIT HAND + JRC）、地表热胁迫（MODIS LST / ERA5）与地形/大风风险，生成 0–100 分 TCFD 物理风险评分卡。",
    engines: ["gee", "open-meteo-era5"],
    defaultPeriod: { startDate: "2024-01-01", endDate: "2024-12-31" },
    supportsGee: true,
    supportsOpenData: true,
  },
  {
    id: "roi_spatial_profile",
    name: "研究区空间轮廓与要素筛查",
    category: "空间智能",
    description:
      "计算任意多边形研究区的大地测量面积、周长、外包矩形、质心以及实时 OpenStreetMap 土地覆盖与基础设施清单。",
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
    return `${(sqKm * 0.386102).toFixed(2)} 平方英里`;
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
      regionName: input.roiName || input.locationQuery || "选定研究区",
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
      `无法对位置「${explicitQuery}」进行地理编码。请指定可识别的城市/区域名称、经纬度坐标（例如 "40.78, -73.96"），或在地图上绘制研究区（ROI）多边形。`
    );
  }

  // Honest fail: NEVER silently substitute Central Park when no location or geometry was provided
  throw new Error(
    "未指定研究位置或研究区多边形。请提供城市/区域名称、经纬度坐标（例如 \"40.78, -73.96\"），或在地图上绘制研究区（ROI）。"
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
  0: "晴朗",
  1: "大部晴朗",
  2: "局部多云",
  3: "阴天",
  45: "雾",
  48: "雾凇",
  51: "毛毛细雨",
  53: "中度毛毛雨",
  55: "浓密毛毛雨",
  61: "小雨",
  63: "中雨",
  65: "大雨",
  71: "小雪",
  73: "中雪",
  75: "大雪",
  80: "阵雨",
  81: "强阵雨",
  82: "特强阵雨",
  95: "雷阵雨",
  96: "雷阵雨伴冰雹",
  99: "强雷阵雨",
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
  建设用地: "#C4281B",
  林地: "#397D49",
  水体: "#419BDF",
  草地: "#88B053",
  灌木丛: "#DFC35A",
  耕地: "#E49635",
  裸地: "#A59B8F",
  "未映射 / 其他": "#64748B",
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
    return "水体";
  }
  if (lu === "forest" || nat === "wood" || nat === "tree_row" || lei === "nature_reserve") {
    return "林地";
  }
  if (nat === "scrub" || nat === "heath" || nat === "moor") {
    return "灌木丛";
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
    return "草地";
  }
  if (lu === "farmland" || lu === "orchard" || lu === "vineyard" || lu === "allotments") {
    return "耕地";
  }
  if (nat === "sand" || nat === "bare_rock" || nat === "scree" || lu === "quarry") {
    return "裸地";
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
    return "建设用地";
  }
  return "未映射 / 其他";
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
      建设用地: 0,
      林地: 0,
      水体: 0,
      草地: 0,
      灌木丛: 0,
      耕地: 0,
      裸地: 0,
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
    // Honestly classify unmapped ROI remainder as "未映射 / 其他" instead of distorting Built Area
    if (mappedSum < roiAreaSqKm * 0.92) {
      areaByClass["未映射 / 其他"] =
        (areaByClass["未映射 / 其他"] || 0) + Math.max(0, roiAreaSqKm - mappedSum);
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
  const periodLabel = `${startDate} 至 ${endDate}`;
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
        `暂时无法连接 Open-Meteo 实时天气预报服务以获取${regionName}的气象数据，请稍后重试。`
      );
    }

    const isImperial = input.unitSystem === "imperial";
    const tempUnit = isImperial ? "°F" : "°C";
    const toDispTemp = (c: number) => (isImperial ? c * 1.8 + 32 : c);
    const windUnit = isImperial ? "英里/小时" : "km/h";
    const toDispWind = (kmh: number) => (isImperial ? kmh * 0.621371 : kmh);
    const rainUnit = isImperial ? "英寸" : "mm";
    const toDispRain = (mm: number) => (isImperial ? mm / 25.4 : mm);

    const peakHigh = safeMax(fc.tempMax, 0);
    const lowestMin = safeMin(fc.tempMin, 0);
    const totalRain = Number(fc.precipSum.reduce((a, b) => a + b, 0).toFixed(1));
    const maxWind = safeMax(fc.windMax, 0);
    const maxUv = safeMax(fc.uvMax, 0);
    const fcPeriod = `${fc.dates[0]} 至 ${fc.dates[fc.dates.length - 1]}`;

    const table: DataTableBlock = {
      headers: ["日期", "天气状况", "最高 / 最低温", "降水量（概率）", "最大风速"],
      rows: fc.dates.map((dt, i) => [
        dt,
        WMO_WEATHER_LABELS[fc.weatherCode[i]] ?? `WMO 代码 ${fc.weatherCode[i]}`,
        `${formatTempLabel(fc.tempMax[i], input.unitSystem)} / ${formatTempLabel(fc.tempMin[i], input.unitSystem)}`,
        `${toDispRain(fc.precipSum[i]).toFixed(isImperial ? 2 : 1)} ${rainUnit}（${Math.round(fc.precipProb[i])}%）`,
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
      title: `未来 7 天气温预报 — ${regionName}（${fcPeriod}）`,
      chartType: "line",
      xAxisLabel: `预报日期（时区：${fc.timezone}）`,
      yAxisLabel: `气温 (${tempUnit})`,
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
          label: `日最高温 (${tempUnit})`,
          color: "#EA580C",
          points: fc.dates.map((dt, i) => {
            const val = Number(toDispTemp(fc.tempMax[i]).toFixed(1));
            return {
              x: dt.slice(5),
              y: val,
              displayValue: `最高 ${val.toFixed(1)}${tempUnit}`,
            };
          }),
        },
        {
          label: `日最低温 (${tempUnit})`,
          color: "#2563EB",
          points: fc.dates.map((dt, i) => {
            const val = Number(toDispTemp(fc.tempMin[i]).toFixed(1));
            return {
              x: dt.slice(5),
              y: val,
              displayValue: `最低 ${val.toFixed(1)}${tempUnit}`,
            };
          }),
        },
      ],
      footnote: `实时 Open-Meteo 数值天气预报（${fc.dates.length} 个逐日步长，坐标 ${lat.toFixed(3)}°, ${lng.toFixed(3)}°）。`,
    };

    const layer: AnalysisMapLayer = {
      id: `layer-weather-${Date.now()}`,
      name: `未来 7 天天气预报研究区 — ${regionName}`,
      createdAt: formatNowShort(),
      visible: true,
      opacity: 0.55,
      kind: "vector",
      center: metrics.center,
      zoom: metrics.zoom,
      bounds: metrics.bounds,
      legend: [
        { label: `峰值最高温：${formatTempLabel(peakHigh, input.unitSystem)}`, color: "#EA580C" },
        { label: `最低夜间温：${formatTempLabel(lowestMin, input.unitSystem)}`, color: "#2563EB" },
        { label: `7 天累计降水：${toDispRain(totalRain).toFixed(isImperial ? 2 : 1)} ${rainUnit}`, color: "#0284C7" },
      ],
      geojson: buildRoiFootprintGeoJson(polygon, {
        className: WMO_WEATHER_LABELS[fc.weatherCode[0]] ?? "气象预报区域",
        color: totalRain >= 25 ? "#0284C7" : peakHigh >= 30 ? "#EA580C" : "#10B981",
        region: regionName,
        peakHighC: Number(peakHigh.toFixed(1)),
        lowestMinC: Number(lowestMin.toFixed(1)),
        totalRainMm: totalRain,
      }),
    };

    const kpis: ReportKpiCard[] = [
      { label: "峰值最高温", value: formatTempLabel(peakHigh, input.unitSystem), description: `7 天日间峰值（${fcPeriod}）`, accentColor: "#EA580C" },
      { label: "最低夜间温", value: formatTempLabel(lowestMin, input.unitSystem), description: "夜间最低气温", accentColor: "#2563EB" },
      { label: "7 天累计降水", value: `${toDispRain(totalRain).toFixed(isImperial ? 2 : 1)}`, unit: rainUnit, description: `最大阵风 ${toDispWind(maxWind).toFixed(0)} ${windUnit}`, accentColor: "#0284C7" },
      { label: "紫外线峰值指数", value: maxUv.toFixed(1), description: `时区：${fc.timezone}`, accentColor: "#F59E0B" },
    ];

    const summaryParagraph = `${regionName}未来 7 天实时作业天气预报（${fcPeriod}，时区 ${fc.timezone}）显示：日间最高气温可达 ${formatTempLabel(peakHigh, input.unitSystem)}，夜间最低气温降至 ${formatTempLabel(lowestMin, input.unitSystem)}，累计降水量预计 ${toDispRain(totalRain).toFixed(isImperial ? 2 : 1)} ${rainUnit}，最大阵风风速可达 ${toDispWind(maxWind).toFixed(1)} ${windUnit}。`;
    const contextBullets = [
      {
        bold: "近期天气展望：",
        text: `今日（${fc.dates[0]}）：${WMO_WEATHER_LABELS[fc.weatherCode[0]] ?? "晴好"}，气温 ${formatTempLabel(fc.tempMax[0], input.unitSystem)} / ${formatTempLabel(fc.tempMin[0], input.unitSystem)}，降水量 ${toDispRain(fc.precipSum[0]).toFixed(isImperial ? 2 : 1)} ${rainUnit}（降水概率 ${Math.round(fc.precipProb[0])}%）。`,
      },
      {
        bold: "野外作业与日照条件：",
        text: `在 ${areaLabel} 研究区内，峰值紫外线指数达 ${maxUv.toFixed(1)}，最大瞬时阵风可达 ${toDispWind(maxWind).toFixed(1)} ${windUnit}。`,
      },
    ];
    const closingParagraph = `您可查看上方 7 天气温变化曲线，或在「定时任务」中设置周期性天气预报自动巡检。`;
    const attributions = ["Open-Meteo 气象预报 API（ECMWF / GFS / ICON）", "OpenStreetMap Nominatim"];

    const report = composeGeoRetinaReport({
      title: `未来 7 天气象预报 — ${regionName}`,
      category: "气象预报与作业天气",
      subtitle: `${regionName} 实时 7 天多模式气象预报（${fcPeriod}）`,
      regionName,
      periodLabel: fcPeriod,
      resolutionLabel: `Open-Meteo 数值预报（${fc.timezone}）`,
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
      title: `未来 7 天气象预报 — ${regionName}`,
      regionName,
      periodLabel: fcPeriod,
      roiPolygon: polygon,
      areaSqKm: metrics.areaSqKm,
      perimeterKm: metrics.perimeterKm,
      center: metrics.center,
      bounds: metrics.bounds,
      summaryParagraph,
      tableLead: `${regionName} 逐日作业天气预报（${fcPeriod}）：`,
      table,
      contextHeading: "气象预警提示与现场作业建议",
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
        `暂时无法从 Google Earth Engine 或 Open-Meteo ERA5 获取${regionName}（${periodLabel}）的实时热力数据，请检查日期范围或稍后重试。`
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
      headers: ["热力指标（ERA5 2m 气温）", "实测值", "单位 / 说明"],
      rows: [
        ["单日峰值最高温", formatTempLabel(peakMax, input.unitSystem), `统计跨度共 ${daysAnalyzed} 天`],
        ["平均日最高温", formatTempLabel(meanMax, input.unitSystem), "日间热负荷水平"],
        ["日平均气温", formatTempLabel(meanTemp, input.unitSystem), "24 小时均值"],
        ["平均夜间最低温", formatTempLabel(meanMin, input.unitSystem), "夜间余热滞留指标"],
        [`高温天数（≥ ${hotThreshLabel}）`, `${hotDays} 天`, `占统计时段 ${((hotDays / Math.max(1, daysAnalyzed)) * 100).toFixed(1)}%`],
        [`极端高温天数（≥ ${extThreshLabel}）`, `${extremeDays} 天`, "强热胁迫阈值"],
        ["日均太阳辐射", `${meanRad.toFixed(1)} MJ/m²`, "日均短波太阳辐射量"],
      ],
    };

    const dispBars = [
      { label: "峰值日最高温", val: Number(toDispTemp(peakMax).toFixed(1)), color: "#DC2626", highlighted: true },
      { label: "平均日最高温", val: Number(toDispTemp(meanMax).toFixed(1)), color: "#EA580C" },
      { label: "24 小时均温", val: Number(toDispTemp(meanTemp).toFixed(1)), color: "#F59E0B" },
      { label: "平均夜间低温", val: Number(toDispTemp(meanMin).toFixed(1)), color: "#2563EB" },
    ];
    const minDispVal = Math.min(...dispBars.map((b) => b.val));
    const maxDispVal = Math.max(...dispBars.map((b) => b.val));
    const chartMin = minDispVal < 0 ? Math.floor(minDispVal / 10) * 10 : 0;
    const chartMax = Math.max(chartMin + 20, Math.ceil(Math.max(maxDispVal, chartMin + 10) / 10) * 10);
    const chartSpan = chartMax - chartMin;
    const chart: InlineChartBlock = {
      id: `chart-uhi-${Date.now()}`,
      title: `ERA5 热胁迫气温剖面 — ${regionName}（${periodLabel}）`,
      chartType: "bar",
      xAxisLabel: `气温 (${tempUnit})`,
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
      footnote: `实时 Open-Meteo ERA5 再分析数据（${daysAnalyzed} 天逐日记录，坐标 ${lat.toFixed(3)}°, ${lng.toFixed(3)}°）。`,
    };

    const layer: AnalysisMapLayer = {
      id: `layer-uhi-${Date.now()}`,
      name: `ERA5 热力范围 — ${regionName}（${periodLabel}）`,
      createdAt: formatNowShort(),
      visible: true,
      opacity: 0.65,
      kind: "vector",
      center: metrics.center,
      zoom: metrics.zoom,
      bounds: metrics.bounds,
      legend: [
        { label: `峰值最高温：${formatTempLabel(peakMax, input.unitSystem)}`, color: "#DC2626" },
        { label: `平均日最高温：${formatTempLabel(meanMax, input.unitSystem)}`, color: "#EA580C" },
        { label: `平均夜间低温：${formatTempLabel(meanMin, input.unitSystem)}`, color: "#2563EB" },
      ],
      geojson: buildRoiFootprintGeoJson(polygon, {
        className: peakMax >= 35 ? "极端热负荷" : peakMax >= 30 ? "偏高热负荷" : "温和热负荷",
        color: peakMax >= 35 ? "#DC2626" : peakMax >= 30 ? "#EA580C" : "#F59E0B",
        peakMaxC: Number(peakMax.toFixed(1)),
        meanMaxC: Number(meanMax.toFixed(1)),
        hotDays,
      }),
    };

    const summaryParagraph = `基于 Open-Meteo ERA5 实时再分析数据对${regionName}（研究区面积 ${areaLabel}，${periodLabel}，共 ${daysAnalyzed} 天）开展热力评估：平均日最高温为 ${formatTempLabel(meanMax, input.unitSystem)}，单日峰值达 ${formatTempLabel(peakMax, input.unitSystem)}，其中 ≥${hotThreshLabel} 的高温天数共 ${hotDays} 天（≥${extThreshLabel} 极端高温 ${extremeDays} 天）。`;
    const contextBullets = [
      { bold: "夜间余热滞留：", text: `平均夜间最低温为 ${formatTempLabel(meanMin, input.unitSystem)}，平均昼夜温差为 ${toDispDelta(meanMax - meanMin).toFixed(1)}${tempUnit}。` },
      { bold: "太阳辐射驱动：", text: `在 ${daysAnalyzed} 天 ERA5 逐日记录中，日均短波太阳辐射量达 ${meanRad.toFixed(1)} MJ/m²/天。` },
    ];
    const closingParagraph = `研究区热力边界已加载至洞察视图（Insights Viewer），可使用 /compose_insights 一键生成完整城市热风险报告。`;
    const attributions = ["Open-Meteo ERA5 再分析资料（ECMWF）", "OpenStreetMap Nominatim"];

    const kpis: ReportKpiCard[] = [
      { label: "峰值日最高温", value: formatTempLabel(peakMax, input.unitSystem), description: `${periodLabel} 时段内单日最高气温。`, accentColor: "#DC2626" },
      { label: `高温天数（≥${hotThreshLabel}）`, value: `${hotDays}`, unit: "天", description: `占分析时段 ${((hotDays / Math.max(1, daysAnalyzed)) * 100).toFixed(1)}%。`, accentColor: "#EA580C" },
      { label: "研究区面积", value: areaLabel, description: `中心点 ${lat.toFixed(3)}°, ${lng.toFixed(3)}° · 周长 ${isImperial ? `${(metrics.perimeterKm * 0.621371).toFixed(2)} 英里` : `${metrics.perimeterKm} km`}。` },
    ];

    const report = composeGeoRetinaReport({
      title: `${regionName} 城市热岛与热胁迫分析`,
      category: "城市热岛与热风险评估",
      subtitle: `${regionName} ERA5 热力暴露特征评估（${periodLabel}）。`,
      regionName,
      periodLabel,
      resolutionLabel: "ERA5 0.25° 逐日再分析",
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
      title: `城市热岛效应分析 — ${regionName}`,
      regionName,
      periodLabel,
      roiPolygon: polygon,
      areaSqKm: metrics.areaSqKm,
      perimeterKm: metrics.perimeterKm,
      center: metrics.center,
      bounds: metrics.bounds,
      summaryParagraph,
      tableLead: `${regionName} ERA5 热胁迫核心指标（${periodLabel}）：`,
      table,
      contextHeading: "热环境特征与城市热岛成因说明",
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
        `暂时无法从 Google Earth Engine 或 Open-Meteo CAMS 获取${regionName}的实时大气环境数据，请稍后重试。`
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
        ? "优"
        : meanAqi <= 100
        ? "良"
        : meanAqi <= 150
        ? "对敏感人群不健康"
        : "不健康";

    const table: DataTableBlock = {
      headers: ["污染物 / 指数（CAMS）", "均值", "等级 / 说明"],
      rows: [
        ["美国空气质量指数 (US AQI)", `${Math.round(meanAqi)}（峰值 ${Math.round(maxAqi)}）`, aqiStatus],
        ["细颗粒物 PM2.5", `${meanPm25.toFixed(1)} µg/m³`, `峰值 ${maxPm25.toFixed(1)} µg/m³`],
        ["可吸入颗粒物 PM10", `${meanPm10.toFixed(1)} µg/m³`, "CAMS 逐小时均值"],
        ["二氧化氮 (NO2)", `${meanNo2.toFixed(1)} µg/m³`, "交通与城镇燃烧排放指标"],
        ["近地面臭氧 (O3)", `${meanO3.toFixed(1)} µg/m³`, "光化学氧化剂"],
        ["一氧化碳 (CO)", `${Math.round(meanCo)} µg/m³`, "大气柱浓度参考值"],
      ],
    };

    const barMax = Math.max(80, Math.ceil(Math.max(meanAqi, meanO3, meanPm10, meanPm25) / 20) * 20);
    const chart: InlineChartBlock = {
      id: `chart-aq-${Date.now()}`,
      title: `CAMS 空气质量与污染物浓度分布 — ${regionName}`,
      chartType: "bar",
      xAxisLabel: "浓度 (µg/m³) / AQI",
      unitSuffix: "",
      maxValue: barMax,
      ticks: buildTicks(barMax, 4),
      bars: [
        { label: "US AQI", value: Math.round(meanAqi), displayValue: `${Math.round(meanAqi)}（${aqiStatus}）`, color: "#F97316", highlighted: true },
        { label: "臭氧 (O3)", value: Number(meanO3.toFixed(1)), displayValue: `${meanO3.toFixed(1)} µg/m³`, color: "#0EA5E9" },
        { label: "PM10", value: Number(meanPm10.toFixed(1)), displayValue: `${meanPm10.toFixed(1)} µg/m³`, color: "#EAB308" },
        { label: "NO2", value: Number(meanNo2.toFixed(1)), displayValue: `${meanNo2.toFixed(1)} µg/m³`, color: "#8B5CF6" },
        { label: "PM2.5", value: Number(meanPm25.toFixed(1)), displayValue: `${meanPm25.toFixed(1)} µg/m³`, color: "#DC2626" },
      ],
      footnote: `实时 Open-Meteo CAMS 全球空气质量数据（${aq.hours} 个逐小时样本，坐标 ${lat.toFixed(3)}°, ${lng.toFixed(3)}°）。`,
    };

    const layer: AnalysisMapLayer = {
      id: `layer-aq-${Date.now()}`,
      name: `CAMS 空气质量监测范围 — ${regionName}`,
      createdAt: formatNowShort(),
      visible: true,
      opacity: 0.65,
      kind: "vector",
      center: metrics.center,
      zoom: metrics.zoom,
      bounds: metrics.bounds,
      legend: [
        { label: `US AQI：${Math.round(meanAqi)}（${aqiStatus}）`, color: meanAqi <= 50 ? "#16A34A" : meanAqi <= 100 ? "#EAB308" : "#F97316" },
        { label: `PM2.5：${meanPm25.toFixed(1)} µg/m³`, color: "#DC2626" },
      ],
      geojson: buildRoiFootprintGeoJson(polygon, {
        className: `AQI ${Math.round(meanAqi)}（${aqiStatus}）`,
        color: meanAqi <= 50 ? "#16A34A" : meanAqi <= 100 ? "#EAB308" : meanAqi <= 150 ? "#F97316" : "#DC2626",
        meanAqi: Math.round(meanAqi),
        meanPm25: Number(meanPm25.toFixed(1)),
        meanNo2: Number(meanNo2.toFixed(1)),
      }),
    };

    const summaryParagraph = `基于 Open-Meteo CAMS 对${regionName}开展实时大气监测（共 ${aq.hours} 个逐小时样本），平均 US AQI 为 ${Math.round(meanAqi)}（${aqiStatus}），细颗粒物 PM2.5 均值 ${meanPm25.toFixed(1)} µg/m³（峰值 ${maxPm25.toFixed(1)} µg/m³），二氧化氮（NO2）均值 ${meanNo2.toFixed(1)} µg/m³。`;
    const contextBullets = [
      { bold: "颗粒物与健康暴露：", text: `PM2.5（${meanPm25.toFixed(1)} µg/m³）对照世界卫生组织 24 小时指导值（15 µg/m³）处于${meanPm25 > 15 ? "偏高水平" : "达标范围内"}，同期 PM10 均值为 ${meanPm10.toFixed(1)} µg/m³。` },
      { bold: "痕量气体动态：", text: `近 ${aq.hours} 小时观测中，近地面 O3 均值为 ${meanO3.toFixed(1)} µg/m³，CO 均值为 ${Math.round(meanCo)} µg/m³。` },
    ];
    const closingParagraph = `CAMS 空气质量监测范围已添加至洞察视图（Insights Viewer），可使用 /compose_insights 导出大气环境简报。`;
    const attributions = ["Open-Meteo CAMS 全球空气质量（Copernicus）", "OpenStreetMap Nominatim"];

    const kpis: ReportKpiCard[] = [
      { label: "平均 US AQI", value: `${Math.round(meanAqi)}`, description: `空气质量${aqiStatus}（峰值 ${Math.round(maxAqi)}）。`, accentColor: "#F97316" },
      { label: "平均 PM2.5", value: `${meanPm25.toFixed(1)}`, unit: "µg/m³", description: `近 5 日峰值 ${maxPm25.toFixed(1)} µg/m³。`, accentColor: "#DC2626" },
      { label: "平均 NO2", value: `${meanNo2.toFixed(1)}`, unit: "µg/m³", description: `${areaLabel} 研究区城镇燃烧主要指标。` },
    ];

    const report = composeGeoRetinaReport({
      title: `${regionName} 大气空气质量评估`,
      category: "空气质量与环境暴露评估",
      subtitle: `${regionName} CAMS 多污染物（PM2.5、PM10、NO2、O3、US AQI）综合评估。`,
      regionName,
      periodLabel: "近 5 天逐小时窗口",
      resolutionLabel: "CAMS 全球 0.4° 逐小时",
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
      title: `空气质量分析 — ${regionName}`,
      regionName,
      periodLabel: "近 5 天逐小时窗口",
      roiPolygon: polygon,
      areaSqKm: metrics.areaSqKm,
      perimeterKm: metrics.perimeterKm,
      center: metrics.center,
      bounds: metrics.bounds,
      summaryParagraph,
      tableLead: `${regionName} 大气污染物分项浓度明细：`,
      table,
      contextHeading: "空气质量特征与健康暴露说明",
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
        `暂时无法从 Open-Meteo 获取${regionName}（${periodLabel}）的实时 ERA5 气象数据，请稍后重试。`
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
      headers: ["ERA5 气候 / 灾害指标", "观测值", "风险解译"],
      rows: [
        ["累计降水量", `${totalPrecip.toFixed(1)} mm`, `统计跨度共 ${daysAnalyzed} 天`],
        ["单日最大降水量", `${maxDailyRain.toFixed(1)} mm/天`, maxDailyRain >= 50 ? "达到短时山洪警戒水平" : "常规强降水峰值"],
        ["大雨及以上天数（≥ 20 mm）", `${heavyRainDays} 天`, "地表径流与城市排水压力指标"],
        ["无有效降水天数（< 1 mm）", `${dryDays} 天`, `占窗口期 ${((dryDays / Math.max(1, daysAnalyzed)) * 100).toFixed(1)}%（反映干旱与可燃物干燥度）`],
        ["高温热胁迫天数（≥ 30°C）", `${heatDays} 天`, "高温与蒸散胁迫指标"],
        ["峰值最大阵风", `${maxWind.toFixed(1)} km/h`, "大风及火势蔓延风险指标"],
        ["气候水平衡（P − ET₀）", `${waterBalanceMm >= 0 ? "+" : ""}${waterBalanceMm} mm`, waterBalanceMm < 0 ? "水分亏缺" : "水分盈余"],
      ],
    };

    const isGeeMeteorologicalProxy = input.analysisType !== "climate_risk";
    const era5DisplayName = isGeeMeteorologicalProxy
      ? `${catalogMeta.name}（ERA5 气象代理评估）`
      : catalogMeta.name;

    const chart: InlineChartBlock = {
      id: `chart-climate-${Date.now()}`,
      title: `${era5DisplayName} — ${regionName}（${periodLabel}）`,
      chartType: "histogram",
      xAxisLabel: "ERA5 观测灾害强度指标",
      unitSuffix: "",
      maxValue: hazardChartMax,
      ticks: buildTicks(hazardChartMax, 4),
      bars: [
        { label: "峰值日雨量 (mm)", value: Number(maxDailyRain.toFixed(1)), displayValue: `${maxDailyRain.toFixed(1)} mm`, color: "#2563EB", highlighted: true },
        { label: "峰值风速", value: Number(maxWind.toFixed(1)), displayValue: `${maxWind.toFixed(1)} km/h`, color: "#7C3AED" },
        { label: "高温 ≥30°C", value: heatDays, displayValue: `${heatDays} 天`, color: "#EA580C" },
        { label: "大雨 ≥20mm", value: heavyRainDays, displayValue: `${heavyRainDays} 天`, color: "#0891B2" },
      ],
      footnote: isGeeMeteorologicalProxy
        ? `由于该时段暂不可获取 Google Earth Engine 卫星影像，已自动回退至 Open-Meteo ERA5 实时气象代理评估（${daysAnalyzed} 天，坐标 ${lat.toFixed(3)}°, ${lng.toFixed(3)}°）。`
        : `实时 Open-Meteo ERA5 历史再分析数据（${daysAnalyzed} 天逐日观测，坐标 ${lat.toFixed(3)}°, ${lng.toFixed(3)}°）。`,
    };

    const layer: AnalysisMapLayer = {
      id: `layer-climate-${Date.now()}`,
      name: `${era5DisplayName} — ${regionName}（${periodLabel}）`,
      createdAt: formatNowShort(),
      visible: true,
      opacity: 0.65,
      kind: "vector",
      center: metrics.center,
      zoom: metrics.zoom,
      bounds: metrics.bounds,
      legend: [
        { label: `累计降水：${Math.round(totalPrecip)} mm`, color: "#2563EB" },
        { label: `高温天数：${heatDays} 天`, color: "#EA580C" },
        { label: `峰值风速：${maxWind.toFixed(0)} km/h`, color: "#7C3AED" },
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
      ? `由于${regionName}在 ${periodLabel} 期间暂未检索到可用 Google Earth Engine 卫星影像，Chat2Geo 已自动切换至 Open-Meteo ERA5 实时气象代理评估（共 ${daysAnalyzed} 天）：累计降水量 ${totalPrecip.toFixed(1)} mm（单日峰值 ${maxDailyRain.toFixed(1)} mm/天，大雨天数 ≥20 mm 共 ${heavyRainDays} 天），高温天数 ≥30°C 共 ${heatDays} 天，峰值阵风 ${maxWind.toFixed(1)} km/h，气候水平衡（P − ET₀）为 ${waterBalanceMm >= 0 ? "+" : ""}${waterBalanceMm} mm。`
      : `基于 Open-Meteo ERA5 实时历史再分析对${regionName}开展「${catalogMeta.name}」（${periodLabel}，共 ${daysAnalyzed} 天）：累计降水量 ${totalPrecip.toFixed(1)} mm（单日峰值 ${maxDailyRain.toFixed(1)} mm/天，大雨天数 ≥20 mm 共 ${heavyRainDays} 天），高温热胁迫天数 ≥30°C 共 ${heatDays} 天，峰值阵风 ${maxWind.toFixed(1)} km/h，气候水平衡（P − ET₀）为 ${waterBalanceMm >= 0 ? "+" : ""}${waterBalanceMm} mm。`;
    const contextBullets = [
      { bold: "水文气候暴露特征：", text: `统计期内有 ${heavyRainDays} 天单日降水超过 20 mm（峰值 ${maxDailyRain.toFixed(1)} mm/天），同时出现 ${dryDays} 天无有效降水（<1 mm），共同刻画径流积涝与干旱胁迫节律。` },
      { bold: "热力与风场特征：", text: `平均气温为 ${formatTempLabel(meanTemp, input.unitSystem)}，高温天数 ≥30°C 共 ${heatDays} 天，最大阵风风速达 ${maxWind.toFixed(1)} km/h。` },
      ...(isGeeMeteorologicalProxy
        ? [
            {
              bold: "数据源回退说明：",
              text: "由于所选时间窗口内暂无无云 GEE 光学/雷达卫星影像，上述指标来源于 ERA5 气象再分析资料，建议调整时间范围以获取卫星像元级评估。",
            },
          ]
        : []),
    ];
    const closingParagraph = `ERA5 研究区图层已加载至洞察视图（Insights Viewer），可使用 /compose_insights 导出决策级气候灾害评估报告。`;
    const attributions = ["Open-Meteo ERA5 历史再分析档案（ECMWF）", "OpenStreetMap Nominatim"];

    const kpis: ReportKpiCard[] = [
      { label: "累计降水量", value: `${Math.round(totalPrecip)}`, unit: "mm", description: `大雨天数（≥20 mm）共 ${heavyRainDays} 天。`, accentColor: "#2563EB" },
      { label: "单日最大降水", value: `${maxDailyRain.toFixed(1)}`, unit: "mm", description: "24 小时最大单次降水过程。", accentColor: "#0891B2" },
      { label: "高温胁迫天数", value: `${heatDays}`, unit: "天", description: `${daysAnalyzed} 天内气温 ≥ 30°C 的天数。`, accentColor: "#EA580C" },
      { label: "气候水平衡", value: `${waterBalanceMm >= 0 ? "+" : ""}${Math.round(waterBalanceMm)}`, unit: "mm", description: "降水量减去 FAO 潜在蒸散量 ET₀。", accentColor: waterBalanceMm < 0 ? "#DC2626" : "#16A34A" },
    ];

    const report = composeGeoRetinaReport({
      title: `${regionName} — ${era5DisplayName}`,
      category: `${catalogMeta.category} · ERA5`,
      subtitle: isGeeMeteorologicalProxy
        ? `${regionName} ERA5 气象回退筛查（${periodLabel}；GEE 卫星影像暂不可用）。`
        : `${regionName} ERA5 历史水文气候分析（${periodLabel}）。`,
      regionName,
      periodLabel,
      resolutionLabel: "ERA5 逐日再分析",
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
      tableLead: `${regionName} ERA5 气候与灾害风险指标（${periodLabel}）：`,
      table,
      contextHeading: "致灾因子与筛查方法说明",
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
      `暂未检索到${regionName}的 Google Earth Engine 卫星影像或 OpenStreetMap 土地覆盖矢量数据，请尝试调整时间窗口或缩小研究区范围。`
    );
  }

  const rawAreas: Record<string, number> = osm?.areaByClass ?? {
    "未映射 / 其他": metrics.areaSqKm,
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
    label: "未映射 / 其他",
    sqKm: metrics.areaSqKm,
    pct: 100,
    color: "#64748B",
  };
  const treesEntry = sortedClasses.find((c) => c.label === "林地");
  const isSatelliteFallbackToOsm =
    input.analysisType !== "roi_spatial_profile" && input.analysisType !== "lulc_dynamic_world";

  const geojson: GeoJSON.FeatureCollection =
    osm && osm.features.length > 0
      ? { type: "FeatureCollection", features: osm.features }
      : buildRoiFootprintGeoJson(polygon, {
          className: "研究区大地测量范围",
          color: "#397D49",
          areaSqKm: metrics.areaSqKm,
          perimeterKm: metrics.perimeterKm,
        });

  const table: DataTableBlock = {
    headers: ["OSM 地类", "占比 (%)", "测算面积 (km²)"],
    rows: sortedClasses.map((c) => [c.label, `${c.pct.toFixed(2)}%`, c.sqKm.toFixed(2)]),
  };

  const chartMax = Math.min(100, Math.max(40, Math.ceil(topClass.pct / 20) * 20));
  const chart: InlineChartBlock = {
    id: `chart-lulc-${Date.now()}`,
    title: `OpenStreetMap 土地覆盖矢量统计 — ${regionName}（${areaLabel}）`,
    chartType: "bar",
    xAxisLabel: "占研究区面积百分比 (%)",
    unitSuffix: "%",
    maxValue: chartMax,
    ticks: buildTicks(chartMax, 4),
    bars: sortedClasses.slice(0, 6).map((c) => ({
      label: c.label,
      value: c.pct,
      displayValue: `${c.pct.toFixed(2)}%`,
      color: c.color,
      highlighted: c.label === "林地" || c.label === topClass.label,
    })),
    footnote: osm
      ? `基于 ${osm.featureCount} 个研究区裁剪后的 OpenStreetMap 矢量多边形实时计算（已映射覆盖率 ${osm.mappedCoveragePct}%），采用 Turf.js 椭球面面积算法。`
      : `基于 Turf.js 椭球面算法测算研究区几何轮廓（面积 ${areaLabel}，周长 ${metrics.perimeterKm} km）。`,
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
        ? `研究区空间轮廓 — ${regionName}`
        : `OSM 土地覆盖矢量清单 — ${regionName}`,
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
    ? `由于${regionName}在 ${periodLabel} 期间暂未获取到「${catalogMeta.name}」所需的 Google Earth Engine 卫星影像，Chat2Geo 已回退至实时 OpenStreetMap Overpass 矢量地类清单：`
    : "";

  const summaryParagraph = osm
    ? `${osmFallbackPrefix}在${regionName}研究区范围内（面积 ${areaLabel}，周长 ${metrics.perimeterKm} km），基于实时裁剪的 OpenStreetMap Overpass 矢量要素（共 ${osm.featureCount} 个多边形，覆盖研究区 ${osm.mappedCoveragePct}%），占比最高地类为「${topClass.label}」，占 ${topClass.pct.toFixed(2)}%（${topClass.sqKm.toFixed(2)} km²）${treesEntry ? `；其中已标绘林地覆盖占 ${treesEntry.pct.toFixed(2)}%（${treesEntry.sqKm.toFixed(2)} km²）` : ""}。`
    : `${regionName}研究区空间轮廓测算完成：面积 ${areaLabel}，周长 ${metrics.perimeterKm} km，几何中心位于（${lat.toFixed(4)}°, ${lng.toFixed(4)}°）。`;

  const contextBullets = [
    {
      bold: "大地测量研究区指标：",
      text: `研究区覆盖面积 ${areaLabel}，中心坐标（${lat.toFixed(4)}°, ${lng.toFixed(4)}°），边界周长 ${metrics.perimeterKm} km。`,
    },
    {
      bold: "数据源与覆盖率说明：",
      text: osm
        ? `共提取 ${osm.featureCount} 个裁剪至研究区内的实时 OpenStreetMap 土地利用/自然地物矢量多边形（已映射覆盖率 ${osm.mappedCoveragePct}%）。未标绘区域均如实归入「未映射 / 其他」，不作人为推算。`
        : "当前边界框内未返回重叠的 OSM 土地利用多边形，已完整保留研究区精确大地测量几何。",
    },
    ...(isSatelliteFallbackToOsm
      ? [
          {
            bold: "回退数据源提示：",
            text: `该矢量清单为 OpenStreetMap 静态本底统计，而非多时相卫星「${catalogMeta.name}」影像结果。建议调整日期窗口以检索无云 Google Earth Engine 卫星瓦片。`,
          },
        ]
      : []),
  ];
  const closingParagraph = `矢量图层已添加至洞察视图（Insights Viewer）地图中，点击下方图层卡片即可查看多边形属性，或执行 /compose_insights 生成完整分析报告。`;
  const attributions = osm
    ? ["OpenStreetMap Overpass API", "Turf.js 椭球面空间引擎"]
    : ["OpenStreetMap Nominatim", "Turf.js 椭球面空间引擎"];

  const kpis: ReportKpiCard[] = [
    { label: `主导地类（${topClass.label}）`, value: `${topClass.pct.toFixed(2)}%`, description: `研究区内面积 ${topClass.sqKm.toFixed(2)} km²。`, accentColor: topClass.color },
    { label: "已标绘林地占比", value: `${(treesEntry?.pct ?? 0).toFixed(2)}%`, description: `已标绘林地面积 ${(treesEntry?.sqKm ?? 0).toFixed(2)} km²。`, accentColor: "#397D49" },
    { label: "研究区面积", value: areaLabel, description: osm ? `${osm.featureCount} 个实时 OSM 多边形（覆盖率 ${osm.mappedCoveragePct}%）。` : `周长 ${metrics.perimeterKm} km。` },
  ];

  const report = composeGeoRetinaReport({
    title: isSatelliteFallbackToOsm
      ? `${regionName} — OSM 矢量清单回退评估`
      : `${regionName} 土地覆盖与空间构成分析`,
    category: "土地覆盖与空间构成评估",
    subtitle: `基于 ${attributions[0]} 对${regionName}（${areaLabel}）开展矢量空间清单统计。`,
    regionName,
    periodLabel,
    resolutionLabel: osm ? "OSM 矢量多边形 + Turf.js" : "椭球面几何包络",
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
      ? `${catalogMeta.name}（OSM 矢量回退）— ${regionName}`
      : `${catalogMeta.name} — ${regionName}`,
    regionName,
    periodLabel,
    roiPolygon: polygon,
    areaSqKm: metrics.areaSqKm,
    perimeterKm: metrics.perimeterKm,
    center: metrics.center,
    bounds: metrics.bounds,
    summaryParagraph,
    tableLead: `${regionName} 空间地类构成明细（${areaLabel}）：`,
    table,
    contextHeading: "简要结论与空间背景",
    contextBullets,
    chart,
    closingParagraph,
    attributions,
    layer,
    kpis,
    report,
  };
}
