import { lazyEe } from "@/lib/geospatial/gee/load-ee";
import type {
  AnalysisMapLayer,
  DataTableBlock,
  InlineChartBlock,
  LayerLegendEntry,
  ReportKpiCard,
} from "@/stores/use-chat-analysis-store";
import { formatNowShort } from "@/lib/utils/date-format";
import { composeGeoRetinaReport } from "./report-composer";
import type { AnalysisExecutionOutput, AnalysisTypeId } from "./analysis-engine";
import {
  runGeeForestLoss,
  runGeePhysicalRiskScreening,
  runGeePhysicsFloodExposure,
  runGeeRemoteSensingFlood,
  runGeeRestorationTrajectory,
  runGeeVegetationMonitoring,
  runGeeWildfireSusceptibility,
} from "./gee-pipelines-extended";

/** Structural types for the @google/earthengine runtime SDK (avoids `any`) */
export interface EeComputedObject {
  evaluate: <T>(callback: (result: T, err?: string) => void) => void;
  get?: (key: string) => EeComputedObject;
}

export interface EeImage extends EeComputedObject {
  select: (bands: string | string[]) => EeImage;
  clip: (geometry: EeObject) => EeImage;
  mode: () => EeImage;
  mean: () => EeImage;
  median: () => EeImage;
  max: () => EeImage;
  min: () => EeImage;
  sum: () => EeImage;
  neq: (other: EeImage | number) => EeImage;
  eq: (other: EeImage | number) => EeImage;
  gt: (other: EeImage | number) => EeImage;
  gte: (other: EeImage | number) => EeImage;
  lt: (other: EeImage | number) => EeImage;
  lte: (other: EeImage | number) => EeImage;
  and: (other: EeImage) => EeImage;
  or: (other: EeImage) => EeImage;
  add: (other: EeImage | number) => EeImage;
  addBands: (other: EeImage) => EeImage;
  subtract: (other: EeImage | number) => EeImage;
  multiply: (other: EeImage | number) => EeImage;
  divide: (other: EeImage | number) => EeImage;
  clamp: (low: number, high: number) => EeImage;
  bitwiseAnd: (mask: number) => EeImage;
  selfMask: () => EeImage;
  unmask: (value?: number) => EeImage;
  updateMask: (mask: EeImage) => EeImage;
  rename: (name: string | string[]) => EeImage;
  projection: () => EeObject;
  setDefaultProjection: (proj: EeObject) => EeImage;
  normalizedDifference: (bands: [string, string]) => EeImage;
  expression: (expr: string, map: Record<string, EeImage>) => EeImage;
  reduceRegion: (params: Record<string, unknown>) => EeComputedObject & {
    get: (key: string) => EeComputedObject;
  };
  getMapId: (
    visParams: Record<string, unknown>,
    callback: (obj: { urlFormat?: string } | null, err?: string) => void
  ) => void;
}

export interface EeImageCollection extends EeComputedObject {
  filterBounds: (geometry: EeObject) => EeImageCollection;
  filterDate: (start: string, end: string) => EeImageCollection;
  filter: (filter: EeObject) => EeImageCollection;
  select: (bands: string | string[]) => EeImageCollection;
  map: (fn: (img: EeImage) => EeImage) => EeImageCollection;
  merge: (other: EeImageCollection) => EeImageCollection;
  first: () => EeImage;
  mosaic: () => EeImage;
  size: () => EeComputedObject;
  mode: () => EeImage;
  mean: () => EeImage;
  median: () => EeImage;
  max: () => EeImage;
  sum: () => EeImage;
  count: () => EeImage;
}

export type EeObject = Record<string, unknown>;

export interface EeReducer {
  combine: (params: { reducer2: EeReducer; sharedInputs: boolean }) => EeReducer;
  group: (params: { groupField: number; groupName: string }) => EeReducer;
}

export interface EeClient {
  data: {
    authenticateViaPrivateKey: (
      creds: Record<string, unknown>,
      success: () => void,
      error: (err: unknown) => void
    ) => void;
  };
  initialize: (
    baseUrl: string | null,
    tileUrl: string | null,
    success: () => void,
    error: (err: unknown) => void
  ) => void;
  Geometry: {
    Polygon: (coords: GeoJSON.Position[][]) => EeObject;
    MultiPolygon: (coords: GeoJSON.Position[][][]) => EeObject;
  };
  Image: {
    (idOrValue: string | number): EeImage;
    pixelArea: () => EeImage;
    cat: (images: EeImage[]) => EeImage;
  };
  ImageCollection: (id: string) => EeImageCollection;
  Terrain: {
    slope: (dem: EeImage) => EeImage;
  };
  Filter: {
    lt: (prop: string, val: number) => EeObject;
  };
  Reducer: {
    frequencyHistogram: () => EeReducer;
    mean: () => EeReducer;
    min: () => EeReducer;
    max: () => EeReducer;
    sum: () => EeReducer;
    count: () => EeReducer;
    percentile: (percentiles: number[]) => EeReducer;
  };
}

const DYNAMIC_WORLD_LABELS = [
  "水体",
  "林木/树冠",
  "草地",
  "湿地植被",
  "耕地",
  "灌木丛",
  "建成区",
  "裸地",
  "冰雪",
];

const DYNAMIC_WORLD_PALETTE = [
  "#419BDF", // Water
  "#397D49", // Trees
  "#88B053", // Grass
  "#7A87C6", // Flooded Vegetation
  "#E49635", // Crops
  "#DFC35A", // Shrub & Scrub
  "#C4281B", // Built Area
  "#A59B8F", // Bare Ground
  "#D1DDF9", // Snow & Ice
];

/** Refresh GEE OAuth token every 45 minutes (Google access tokens expire at 60 min) */
const GEE_TOKEN_TTL_MS = 45 * 60 * 1000;

const globalGeeState = globalThis as typeof globalThis & {
  __chat2geoGeeInitPromise?: Promise<void> | null;
  __chat2geoGeeInitInFlight?: boolean;
  __chat2geoGeeInitAt?: number;
};

export function invalidateGeeSession(): void {
  globalGeeState.__chat2geoGeeInitPromise = null;
  globalGeeState.__chat2geoGeeInitInFlight = false;
  globalGeeState.__chat2geoGeeInitAt = 0;
}

export function hasGeeCredentials(): boolean {
  const raw = process.env.GCP_SERVICE_ACCOUNT_KEY?.trim();
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as { client_email?: string; private_key?: string };
    return Boolean(parsed.client_email && parsed.private_key);
  } catch {
    return false;
  }
}

export async function ensureGeeInitialized(): Promise<void> {
  if (!hasGeeCredentials()) {
    throw new Error("GCP_SERVICE_ACCOUNT_KEY is not configured");
  }
  // If an auth+init attempt is already in flight, share it across concurrent callers
  if (globalGeeState.__chat2geoGeeInitInFlight && globalGeeState.__chat2geoGeeInitPromise) {
    return globalGeeState.__chat2geoGeeInitPromise;
  }

  const now = Date.now();
  const isExpired =
    !globalGeeState.__chat2geoGeeInitAt ||
    now - globalGeeState.__chat2geoGeeInitAt > GEE_TOKEN_TTL_MS;

  if (!globalGeeState.__chat2geoGeeInitPromise || isExpired) {
    globalGeeState.__chat2geoGeeInitInFlight = true;
    globalGeeState.__chat2geoGeeInitPromise = new Promise<void>((resolve, reject) => {
      try {
        const ee = lazyEe() as unknown as EeClient;
        const creds = JSON.parse(process.env.GCP_SERVICE_ACCOUNT_KEY!) as Record<string, unknown>;
        ee.data.authenticateViaPrivateKey(
          creds,
          () => {
            ee.initialize(
              null,
              null,
              () => {
                globalGeeState.__chat2geoGeeInitAt = Date.now();
                globalGeeState.__chat2geoGeeInitInFlight = false;
                resolve();
              },
              (initErr: unknown) => {
                invalidateGeeSession();
                reject(new Error(String(initErr || "GEE initialize failed")));
              }
            );
          },
          (authErr: unknown) => {
            invalidateGeeSession();
            reject(new Error(String(authErr || "GEE private key auth failed")));
          }
        );
      } catch (err) {
        invalidateGeeSession();
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }
  return globalGeeState.__chat2geoGeeInitPromise;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function isAuthError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err);
  return /\b401\b|unauthenticated|invalid_grant|token.*expired|authorization|credential/i.test(msg);
}

function isTransientSocketError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err);
  return /aborted|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|fetch failed|Invalid JSON|Computation timed out|\b(?:429|500|502|503|504)\b/i.test(
    msg
  );
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (isAuthError(err)) {
        invalidateGeeSession();
        if (attempt < maxRetries) {
          await ensureGeeInitialized();
          continue;
        }
      }
      if (attempt < maxRetries && isTransientSocketError(err)) {
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export function eeEvaluate<T>(computed: EeComputedObject, timeoutMs = 30000): Promise<T> {
  return withRetry(
    () =>
      withTimeout(
        new Promise<T>((resolve, reject) => {
          computed.evaluate<T>((result: T, err?: string) => {
            if (err) {
              reject(new Error(err));
            } else {
              resolve(result);
            }
          });
        }),
        timeoutMs,
        "GEE evaluate"
      ),
    2
  );
}

export function eeGetMapId(
  image: EeImage,
  visParams: Record<string, unknown>,
  timeoutMs = 25000
): Promise<{ urlFormat: string }> {
  return withRetry(
    () =>
      withTimeout(
        new Promise<{ urlFormat: string }>((resolve, reject) => {
          image.getMapId(visParams, (obj, err) => {
            if (err || !obj?.urlFormat) {
              reject(new Error(err || "Failed to generate GEE map tile URL"));
            } else {
              resolve({ urlFormat: obj.urlFormat });
            }
          });
        }),
        timeoutMs,
        "GEE getMapId"
      ),
    2
  );
}

export function geeAreaUnit(unitSystem?: "metric" | "imperial"): string {
  return unitSystem === "imperial" ? "平方英里" : "km²";
}

export function geeSmallAreaUnit(unitSystem?: "metric" | "imperial"): string {
  return unitSystem === "imperial" ? "英亩" : "公顷";
}

export function formatGeeAreaVal(
  sqKm: number,
  unitSystem?: "metric" | "imperial",
  decimals = 2
): string {
  const val = unitSystem === "imperial" ? sqKm * 0.386102 : sqKm;
  return val.toFixed(decimals);
}

export function formatGeeArea(
  sqKm: number,
  unitSystem?: "metric" | "imperial",
  decimals = 2
): string {
  return `${formatGeeAreaVal(sqKm, unitSystem, decimals)} ${geeAreaUnit(unitSystem)}`;
}

export function formatGeeSmallAreaVal(
  ha: number,
  unitSystem?: "metric" | "imperial",
  decimals = 1
): string {
  const val = unitSystem === "imperial" ? ha * 2.47105 : ha;
  return val.toFixed(decimals);
}

export function formatGeeSmallArea(
  ha: number,
  unitSystem?: "metric" | "imperial",
  decimals = 1
): string {
  return `${formatGeeSmallAreaVal(ha, unitSystem, decimals)} ${geeSmallAreaUnit(unitSystem)}`;
}

export function formatGeeLength(
  km: number,
  unitSystem?: "metric" | "imperial",
  decimals = 2
): string {
  if (unitSystem === "imperial") {
    return `${(km * 0.621371).toFixed(decimals)} 英里`;
  }
  return `${km.toFixed(decimals)} km`;
}

export function formatGeeElevation(
  meters: number,
  unitSystem?: "metric" | "imperial",
  decimals = 1
): string {
  if (unitSystem === "imperial") {
    return `${(meters * 3.28084).toFixed(decimals)} 英尺`;
  }
  return `${meters.toFixed(decimals)} m`;
}

export interface GeeRunContext {
  analysisType: AnalysisTypeId;
  regionName: string;
  roiPolygon: GeoJSON.Polygon | GeoJSON.MultiPolygon;
  bounds: [[number, number], [number, number]];
  center: [number, number];
  zoom: number;
  areaSqKm: number;
  perimeterKm: number;
  startDate: string;
  endDate: string;
  startDate2?: string;
  endDate2?: string;
  unitSystem?: "metric" | "imperial";
}

const GEE_SUPPORTED_TYPES: ReadonlySet<AnalysisTypeId> = new Set<AnalysisTypeId>([
  "lulc_dynamic_world",
  "lulc_change",
  "urban_heat_island",
  "air_pollution",
  "forest_loss",
  "remote_sensing_flood",
  "physics_flood_exposure",
  "restoration_trajectory",
  "vegetation_monitoring",
  "wildfire_susceptibility",
  "physical_risk_screening",
]);

/**
 * Executes real Google Earth Engine satellite analysis when GCP_SERVICE_ACCOUNT_KEY is configured.
 * Returns null if the analysis type is not GEE-backed or if GEE returns empty imagery / errors,
 * allowing analysis-engine.ts to fall back smoothly to live open-data engines.
 */
export async function tryExecuteGeeAnalysis(
  ctx: GeeRunContext
): Promise<AnalysisExecutionOutput | null> {
  if (!hasGeeCredentials()) return null;
  if (!GEE_SUPPORTED_TYPES.has(ctx.analysisType)) return null;

  try {
    await withRetry(() => withTimeout(ensureGeeInitialized(), 35000, "GEE auth"), 1);
    const ee = lazyEe() as unknown as EeClient;
    const geometry =
      ctx.roiPolygon.type === "MultiPolygon"
        ? ee.Geometry.MultiPolygon(ctx.roiPolygon.coordinates)
        : ee.Geometry.Polygon(ctx.roiPolygon.coordinates);

    switch (ctx.analysisType) {
      case "lulc_dynamic_world":
        return await runGeeDynamicWorld(ee, geometry, ctx);
      case "lulc_change":
        return await runGeeLandCoverChange(ee, geometry, ctx);
      case "urban_heat_island":
        return await runGeeLandsatUhi(ee, geometry, ctx);
      case "air_pollution":
        return await runGeeSentinel5pAirPollution(ee, geometry, ctx);
      case "forest_loss":
        return await runGeeForestLoss(ee, geometry, ctx);
      case "remote_sensing_flood":
        return await runGeeRemoteSensingFlood(ee, geometry, ctx);
      case "physics_flood_exposure":
        return await runGeePhysicsFloodExposure(ee, geometry, ctx);
      case "restoration_trajectory":
        return await runGeeRestorationTrajectory(ee, geometry, ctx);
      case "vegetation_monitoring":
        return await runGeeVegetationMonitoring(ee, geometry, ctx);
      case "wildfire_susceptibility":
        return await runGeeWildfireSusceptibility(ee, geometry, ctx);
      case "physical_risk_screening":
        return await runGeePhysicalRiskScreening(ee, geometry, ctx);
      default:
        return null;
    }
  } catch (err) {
    if (isAuthError(err)) {
      invalidateGeeSession();
    }
    console.warn(
      `[chat2geo-gee] GEE ${ctx.analysisType} fallback triggered:`,
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}

async function runGeeDynamicWorld(
  ee: EeClient,
  geometry: EeObject,
  ctx: GeeRunContext
): Promise<AnalysisExecutionOutput | null> {
  const collection = ee
    .ImageCollection("GOOGLE/DYNAMICWORLD/V1")
    .filterBounds(geometry)
    .filterDate(ctx.startDate, ctx.endDate);

  const imageCount = await eeEvaluate<number>(collection.size(), 15000);
  if (!imageCount || imageCount <= 0) return null;

  const modeImage = collection.select("label").mode().clip(geometry);
  const scale = ctx.areaSqKm > 80 ? 30 : 10;

  const histogramExpr = modeImage
    .reduceRegion({
      reducer: ee.Reducer.frequencyHistogram(),
      geometry,
      scale,
      tileScale: 8,
      maxPixels: 1e9,
      bestEffort: true,
    })
    .get("label");

  const [histogram, mapMeta] = await Promise.all([
    eeEvaluate<Record<string, number> | null>(histogramExpr, 28000),
    eeGetMapId(modeImage, { min: 0, max: 8, palette: DYNAMIC_WORLD_PALETTE }, 20000),
  ]);

  if (!histogram || Object.keys(histogram).length === 0) return null;

  const totalPixels = Object.values(histogram).reduce((sum, n) => sum + Number(n || 0), 0);
  if (totalPixels <= 0) return null;

  const classes = Object.entries(histogram)
    .map(([key, rawCount]) => {
      const idx = parseInt(key, 10);
      const count = Math.round(Number(rawCount || 0));
      const pct = Number(((count / totalPixels) * 100).toFixed(2));
      const sqKm = Number(((pct / 100) * ctx.areaSqKm).toFixed(2));
      return {
        idx,
        label: DYNAMIC_WORLD_LABELS[idx] ?? `类别 ${key}`,
        color: DYNAMIC_WORLD_PALETTE[idx] ?? "#64748B",
        pixels: count,
        pct,
        sqKm,
      };
    })
    .filter((c) => c.pixels > 0)
    .sort((a, b) => b.pct - a.pct);

  if (classes.length === 0) return null;

  const dominant = classes[0];
  const trees = classes.find((c) => c.idx === 1);
  const built = classes.find((c) => c.idx === 6);
  const water = classes.find((c) => c.idx === 0);
  const periodLabel = `${ctx.startDate} 至 ${ctx.endDate}`;
  const areaUnit = geeAreaUnit(ctx.unitSystem);

  const table: DataTableBlock = {
    headers: ["土地覆盖类别", "面积占比 (%)", `估算面积 (${areaUnit})`, `有效像元数 (${scale} m)`],
    rows: classes.map((c) => [
      c.label,
      `${c.pct.toFixed(2)}%`,
      formatGeeArea(c.sqKm, ctx.unitSystem, 2),
      c.pixels.toLocaleString(),
    ]),
  };

  const chartMax = Math.max(30, Math.ceil((dominant?.pct ?? 50) / 10) * 10);
  const chart: InlineChartBlock = {
    id: `chart-gee-dw-${Date.now()}`,
    title: `Google Dynamic World V1 土地覆盖分布 — ${ctx.regionName}（${periodLabel}）`,
    chartType: "bar",
    xAxisLabel: "面积占比 (%)",
    unitSuffix: "%",
    maxValue: chartMax,
    ticks: [0, Math.round(chartMax * 0.25), Math.round(chartMax * 0.5), Math.round(chartMax * 0.75), chartMax],
    bars: classes.slice(0, 7).map((c, i) => ({
      label: c.label,
      value: c.pct,
      displayValue: `${c.pct.toFixed(2)}%`,
      color: c.color,
      highlighted: i === 0 || c.idx === 1,
    })),
    footnote: `基于 Google Earth Engine 实时计算，汇总 ${imageCount} 景 Sentinel-2 Dynamic World V1 卫星影像（${scale} m 分辨率，共 ${totalPixels.toLocaleString()} 个有效像元）。`,
  };

  const legend: LayerLegendEntry[] = classes.map((c) => ({
    label: `${c.label} (${c.pct.toFixed(1)}%)`,
    color: c.color,
  }));

  const layer: AnalysisMapLayer = {
    id: `layer-gee-dw-${Date.now()}`,
    name: `Dynamic World V1 土地覆盖 - ${ctx.regionName}（${periodLabel}）`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.82,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend,
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    {
      label: "主导地类",
      value: `${dominant.pct.toFixed(1)}%`,
      unit: dominant.label,
      description: `研究区（ROI）内约 ${formatGeeArea(dominant.sqKm, ctx.unitSystem, 2)}`,
      accentColor: dominant.color,
    },
    {
      label: "树冠覆盖率",
      value: `${(trees?.pct ?? 0).toFixed(2)}%`,
      unit: formatGeeArea(trees?.sqKm ?? 0, ctx.unitSystem, 2),
      description: `${(trees?.pixels ?? 0).toLocaleString()} 个有效像元`,
      accentColor: "#397D49",
    },
    {
      label: "建成区占比",
      value: `${(built?.pct ?? 0).toFixed(2)}%`,
      unit: formatGeeArea(built?.sqKm ?? 0, ctx.unitSystem, 2),
      description: "不透水面与城镇建设用地",
      accentColor: "#C4281B",
    },
    {
      label: "卫星影像景数",
      value: String(imageCount),
      unit: `${scale} m 分辨率`,
      description: `Google Dynamic World V1（${totalPixels.toLocaleString()} 像元）`,
      accentColor: "#419BDF",
    },
  ];

  const summaryParagraph = `基于 Google Earth Engine 实时遥感分析（Google Dynamic World V1，${imageCount} 景 Sentinel-2 卫星影像，${periodLabel}），研究区（ROI）${ctx.regionName}（总面积 ${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)}）的主导地类为${dominant.label}，占比 ${dominant.pct.toFixed(2)}%（约 ${formatGeeArea(dominant.sqKm, ctx.unitSystem, 2)}）；其中林木/树冠覆盖率为 ${(trees?.pct ?? 0).toFixed(2)}%，建成区占比 ${(built?.pct ?? 0).toFixed(2)}%，水体占比 ${(water?.pct ?? 0).toFixed(2)}%。`;

  const contextBullets = [
    {
      bold: "Sentinel-2 卫星影像实时合成：",
      text: `在 Google Earth Engine 云端对 ${imageCount} 景 Copernicus Sentinel-2 L1C 卫星影像进行众数地类概率聚合（以 ${scale} m 空间分辨率统计 ${totalPixels.toLocaleString()} 个有效像元）。`,
    },
    {
      bold: "GEE 交互式栅格瓦片图层：",
      text: "实时栅格瓦片已直接从 Google Earth Engine 推送至洞察地图视图，支持图层透明度调节与各地类图例对照查看。",
    },
    {
      bold: "研究区（ROI）空间范围：",
      text: `研究区（ROI）总面积 ${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)}（周长 ${formatGeeLength(ctx.perimeterKm, ctx.unitSystem, 2)}），中心坐标位于 ${ctx.center[1].toFixed(4)}°N, ${ctx.center[0].toFixed(4)}°E。`,
    },
  ];

  const closingParagraph =
    "可在右侧洞察地图视图中查看实时 Google Dynamic World V1 土地覆盖分类图层，调节透明度并与高清卫星底图叠加对比，或运行 /compose_insights 导出决策分析简报。";
  const attributions = [
    "Google Earth Engine (GOOGLE/DYNAMICWORLD/V1)",
    "Copernicus Sentinel-2 L1C（10 m）",
  ];

  const report = composeGeoRetinaReport({
    title: `土地利用与土地覆盖分析 — ${ctx.regionName}`,
    category: "土地覆盖与生态保护 · GEE",
    subtitle: `Google Dynamic World V1 Sentinel-2 实时地物分类（${periodLabel}）`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: `${scale} m · ${imageCount} 景 Sentinel-2 影像`,
    primarySource: "Google Earth Engine（Dynamic World V1）",
    kpis,
    summaryParagraph,
    contextBullets,
    closingParagraph,
    chart,
    table,
    attributions,
  });

  return {
    analysisType: "lulc_dynamic_world",
    engine: "gee",
    title: `Dynamic World V1 土地覆盖分析 — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `Google Dynamic World V1 土地覆盖实时统计明细（${periodLabel}）：`,
    table,
    contextHeading: "卫星遥感处理说明与空间背景",
    contextBullets,
    chart,
    closingParagraph,
    attributions,
    layer,
    kpis,
    report,
  };
}

async function runGeeLandCoverChange(
  ee: EeClient,
  geometry: EeObject,
  ctx: GeeRunContext
): Promise<AnalysisExecutionOutput | null> {
  // Properly derive non-overlapping Period 1 and Period 2 windows, honoring explicit month/day dates
  const start1Year = Math.max(2016, Math.min(2024, Number(ctx.startDate?.slice(0, 4)) || 2020));
  const rawEnd2Year = Number((ctx.endDate2 || ctx.endDate)?.slice(0, 4)) || 2024;
  const end2Year = Math.max(start1Year + 1, Math.min(2025, rawEnd2Year));

  const start2 = ctx.startDate2 || `${end2Year}-06-01`;
  const end2 = ctx.endDate2 || `${end2Year}-08-31`;
  const hasExplicitNonOverlappingP1 =
    Boolean(ctx.startDate && ctx.endDate) && ctx.endDate < start2;
  const start1 = hasExplicitNonOverlappingP1 ? ctx.startDate : `${start1Year}-06-01`;
  const end1 = hasExplicitNonOverlappingP1 ? ctx.endDate : `${start1Year}-08-31`;
  const scale = ctx.areaSqKm > 80 ? 30 : 20;

  const col1 = ee.ImageCollection("GOOGLE/DYNAMICWORLD/V1").filterBounds(geometry).filterDate(start1, end1);
  const col2 = ee.ImageCollection("GOOGLE/DYNAMICWORLD/V1").filterBounds(geometry).filterDate(start2, end2);

  const [count1, count2] = await Promise.all([
    eeEvaluate<number>(col1.size(), 15000),
    eeEvaluate<number>(col2.size(), 15000),
  ]);
  if (!count1 || !count2) return null;

  const mode1 = col1.select("label").mode().clip(geometry);
  const mode2 = col2.select("label").mode().clip(geometry);
  const changedMask = mode1.neq(mode2).selfMask();

  const combinedModes = ee.Image.cat([mode1.rename("p1"), mode2.rename("p2")]);

  const [combinedHist, mapMeta] = await Promise.all([
    eeEvaluate<{ p1?: Record<string, number> | null; p2?: Record<string, number> | null } | null>(
      combinedModes.reduceRegion({
        reducer: ee.Reducer.frequencyHistogram(),
        geometry,
        scale,
        tileScale: 8,
        maxPixels: 1e9,
        bestEffort: true,
      }),
      28000
    ),
    eeGetMapId(
      mode2.updateMask(changedMask),
      { min: 0, max: 8, palette: DYNAMIC_WORLD_PALETTE },
      20000
    ),
  ]);

  const hist1 = combinedHist?.p1 ?? null;
  const hist2 = combinedHist?.p2 ?? null;
  if (!hist1 || !hist2) return null;

  const total1 = Object.values(hist1).reduce((s, v) => s + Number(v || 0), 0);
  const total2 = Object.values(hist2).reduce((s, v) => s + Number(v || 0), 0);
  if (total1 <= 0 || total2 <= 0) return null;

  const diffs = DYNAMIC_WORLD_LABELS.map((label, idx) => {
    const p1 = Number((((Number(hist1[String(idx)] || 0)) / total1) * 100).toFixed(2));
    const p2 = Number((((Number(hist2[String(idx)] || 0)) / total2) * 100).toFixed(2));
    const delta = Number((p2 - p1).toFixed(2));
    return { idx, label, color: DYNAMIC_WORLD_PALETTE[idx], p1, p2, delta };
  })
    .filter((d) => d.p1 > 0.05 || d.p2 > 0.05)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  if (diffs.length === 0) return null;

  const biggestShift = diffs[0];
  const treesDiff = diffs.find((d) => d.idx === 1);
  const builtDiff = diffs.find((d) => d.idx === 6);
  const periodLabel = `${start1} 至 ${end1} 对比 ${start2} 至 ${end2}`;

  const table: DataTableBlock = {
    headers: ["土地覆盖类别", `前期（${start1.slice(0, 4)}年）`, `后期（${start2.slice(0, 4)}年）`, "净变化（百分点）"],
    rows: diffs.map((d) => [
      d.label,
      `${d.p1.toFixed(2)}%`,
      `${d.p2.toFixed(2)}%`,
      `${d.delta >= 0 ? "+" : ""}${d.delta.toFixed(2)} 百分点`,
    ]),
  };

  const maxAbsDelta = diffs.reduce((m, d) => Math.max(m, Math.abs(d.delta)), 0);
  const chartLimit = Math.max(10, Math.ceil(maxAbsDelta / 5) * 5);
  const hasNegDelta = diffs.slice(0, 6).some((d) => d.delta < 0);
  const chartMinDelta = hasNegDelta ? -chartLimit : 0;
  const chart: InlineChartBlock = {
    id: `chart-gee-change-${Date.now()}`,
    title: `双时相土地覆盖变化（百分点）— ${ctx.regionName}`,
    chartType: "bar",
    xAxisLabel: "净变化幅度（百分点）",
    unitSuffix: " 百分点",
    minValue: chartMinDelta,
    maxValue: chartLimit,
    ticks: hasNegDelta
      ? [-chartLimit, -Math.round(chartLimit / 2), 0, Math.round(chartLimit / 2), chartLimit]
      : [0, Math.round(chartLimit * 0.25), Math.round(chartLimit * 0.5), Math.round(chartLimit * 0.75), chartLimit],
    bars: diffs.slice(0, 6).map((d, i) => ({
      label: d.label,
      value: d.delta,
      displayValue: `${d.delta >= 0 ? "+" : ""}${d.delta.toFixed(2)} 百分点`,
      color: d.color,
      highlighted: i === 0,
    })),
    footnote: `基于 Google Earth Engine Dynamic World V1 实时双时相对比（${start1.slice(0, 4)}年 ${count1} 景影像 对比 ${start2.slice(0, 4)}年 ${count2} 景影像）。`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-change-${Date.now()}`,
    name: `土地覆盖变化监测（${start1.slice(0, 4)}→${start2.slice(0, 4)}）- ${ctx.regionName}`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.85,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend: diffs.slice(0, 6).map((d) => ({
      label: `转为${d.label} (${d.delta >= 0 ? "+" : ""}${d.delta.toFixed(1)} 百分点)`,
      color: d.color,
    })),
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    {
      label: "最大地类变化",
      value: `${biggestShift.delta >= 0 ? "+" : ""}${biggestShift.delta.toFixed(2)}`,
      unit: `百分点（${biggestShift.label}）`,
      description: `${biggestShift.p1.toFixed(1)}% → ${biggestShift.p2.toFixed(1)}%`,
      accentColor: biggestShift.color,
    },
    {
      label: "树冠覆盖率变化",
      value: `${(treesDiff?.delta ?? 0) >= 0 ? "+" : ""}${(treesDiff?.delta ?? 0).toFixed(2)}`,
      unit: "百分点",
      description: `${(treesDiff?.p1 ?? 0).toFixed(1)}% → ${(treesDiff?.p2 ?? 0).toFixed(1)}%`,
      accentColor: "#397D49",
    },
    {
      label: "建成区变化",
      value: `${(builtDiff?.delta ?? 0) >= 0 ? "+" : ""}${(builtDiff?.delta ?? 0).toFixed(2)}`,
      unit: "百分点",
      description: `${(builtDiff?.p1 ?? 0).toFixed(1)}% → ${(builtDiff?.p2 ?? 0).toFixed(1)}%`,
      accentColor: "#C4281B",
    },
    {
      label: "对比影像景数",
      value: `${count1} / ${count2}`,
      unit: `${scale} m`,
      description: "Google Dynamic World V1",
      accentColor: "#419BDF",
    },
  ];

  const summaryParagraph = `基于 Google Earth Engine Dynamic World V1 双时相变化监测，对${ctx.regionName}（${start1.slice(0, 4)}年 对比 ${start2.slice(0, 4)}年）的分析显示，变化幅度最大的地类为${biggestShift.label}（净变化 ${biggestShift.delta >= 0 ? "+" : ""}${biggestShift.delta.toFixed(2)} 个百分点，由 ${biggestShift.p1.toFixed(2)}% 变化至 ${biggestShift.p2.toFixed(2)}%）。同期林木/树冠覆盖率变化 ${(treesDiff?.delta ?? 0) >= 0 ? "+" : ""}${(treesDiff?.delta ?? 0).toFixed(2)} 个百分点，建成区变化 ${(builtDiff?.delta ?? 0) >= 0 ? "+" : ""}${(builtDiff?.delta ?? 0).toFixed(2)} 个百分点。`;

  const contextBullets = [
    {
      bold: "像元级变化掩膜：",
      text: `实时 GEE 栅格瓦片仅高亮展示 ${start1.slice(0, 4)}年（${count1} 景影像）至 ${start2.slice(0, 4)}年（${count2} 景影像）间主导地类发生转变的像元，并按转变后的目标地类着色。`,
    },
    {
      bold: "研究区（ROI）空间范围：",
      text: `本次变化监测覆盖面积 ${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)}，空间分辨率为 ${scale} m。`,
    },
  ];

  const closingParagraph =
    "可在洞察地图视图中切换土地覆盖变化掩膜图层，直接叠加高清底图定位地类转换热点区域。";
  const attributions = [
    "Google Earth Engine (GOOGLE/DYNAMICWORLD/V1 双时相变化监测)",
    "Copernicus Sentinel-2 L1C",
  ];

  const report = composeGeoRetinaReport({
    title: `双时相土地覆盖变化监测 — ${ctx.regionName}`,
    category: "土地覆盖变化监测 · GEE",
    subtitle: `Google Dynamic World V1 双时相变化检测（${periodLabel}）`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: `${scale} m · 共 ${count1 + count2} 景影像`,
    primarySource: "Google Earth Engine（Dynamic World V1）",
    kpis,
    summaryParagraph,
    contextBullets,
    closingParagraph,
    chart,
    table,
    attributions,
  });

  return {
    analysisType: "lulc_change",
    engine: "gee",
    title: `土地覆盖变化监测 — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `Google Dynamic World V1 地类占比变化明细（${periodLabel}）：`,
    table,
    contextHeading: "变化监测方法说明",
    contextBullets,
    chart,
    closingParagraph,
    attributions,
    layer,
    kpis,
    report,
  };
}

async function runGeeLandsatUhi(
  ee: EeClient,
  geometry: EeObject,
  ctx: GeeRunContext
): Promise<AnalysisExecutionOutput | null> {
  const maskAndScaleLst = (img: EeImage): EeImage => {
    const qa = img.select("QA_PIXEL");
    // Mask bits 0..5: Fill (0), Dilated Cloud (1), Cirrus (2), Cloud (3), Cloud Shadow (4), Snow (5)
    const qaClear = qa.bitwiseAnd(0b111111).eq(0);
    const rawSt = img.select("ST_B10");
    const validSt = rawSt.gt(0);
    const lstC = rawSt
      .multiply(0.00341802)
      .add(149.0)
      .subtract(273.15)
      .rename("LST_C");
    return lstC.updateMask(qaClear.and(validSt));
  };

  const l8 = ee
    .ImageCollection("LANDSAT/LC08/C02/T1_L2")
    .filterBounds(geometry)
    .filterDate(ctx.startDate, ctx.endDate)
    .filter(ee.Filter.lt("CLOUD_COVER", 45))
    .map(maskAndScaleLst);

  const l9 = ee
    .ImageCollection("LANDSAT/LC09/C02/T1_L2")
    .filterBounds(geometry)
    .filterDate(ctx.startDate, ctx.endDate)
    .filter(ee.Filter.lt("CLOUD_COVER", 45))
    .map(maskAndScaleLst);

  const merged = l8.merge(l9);
  const sceneCount = await eeEvaluate<number>(merged.size(), 15000);
  if (!sceneCount || sceneCount <= 0) return null;

  const lstImage = merged.median().clip(geometry);
  const startYear = Number(ctx.startDate.slice(0, 4)) || 2024;
  // Dynamic World V1 starts June 2015 — guard pre-2015 thermal queries safely
  const canUseDynamicWorld = startYear >= 2016;

  const statsExpr = lstImage.reduceRegion({
    reducer: ee.Reducer.mean()
      .combine({ reducer2: ee.Reducer.min(), sharedInputs: true })
      .combine({ reducer2: ee.Reducer.max(), sharedInputs: true })
      .combine({ reducer2: ee.Reducer.percentile([90]), sharedInputs: true }),
    geometry,
    scale: 30,
    maxPixels: 1e9,
    bestEffort: true,
  });

  let urbanMean: number | null = null;
  let nonUrbanMean: number | null = null;
  let stats: Record<string, number | null>;

  if (canUseDynamicWorld) {
    const dwCol = ee
      .ImageCollection("GOOGLE/DYNAMICWORLD/V1")
      .filterBounds(geometry)
      .filterDate(ctx.startDate, ctx.endDate);
    const dwCount = await eeEvaluate<number>(dwCol.size(), 12000).catch(() => 0);

    if (dwCount && dwCount > 0) {
      const dwMode = dwCol.select("label").mode().clip(geometry);
      const builtMask = dwMode.eq(6);
      const nonBuiltMask = dwMode.neq(6);

      const uhiBands = ee.Image.cat([
        lstImage.updateMask(builtMask).rename("urban"),
        lstImage.updateMask(nonBuiltMask).rename("rural"),
      ]);
      const uhiSplitExpr = uhiBands.reduceRegion({
        reducer: ee.Reducer.mean(),
        geometry,
        scale: 30,
        maxPixels: 1e9,
        bestEffort: true,
      });

      const [evalStats, evalSplit] = await Promise.all([
        eeEvaluate<Record<string, number | null>>(statsExpr, 26000),
        eeEvaluate<{ urban?: number | null; rural?: number | null } | null>(uhiSplitExpr, 26000).catch(
          () => null
        ),
      ]);
      stats = evalStats;
      urbanMean = typeof evalSplit?.urban === "number" ? evalSplit.urban : null;
      nonUrbanMean = typeof evalSplit?.rural === "number" ? evalSplit.rural : null;
    } else {
      stats = await eeEvaluate<Record<string, number | null>>(statsExpr, 26000);
    }
  } else {
    stats = await eeEvaluate<Record<string, number | null>>(statsExpr, 26000);
  }

  const meanLst = typeof stats?.LST_C_mean === "number" ? stats.LST_C_mean : null;
  const minLst = typeof stats?.LST_C_min === "number" ? stats.LST_C_min : null;
  const maxLst = typeof stats?.LST_C_max === "number" ? stats.LST_C_max : null;
  const p90Lst = typeof stats?.LST_C_p90 === "number" ? stats.LST_C_p90 : maxLst;

  if (meanLst === null || minLst === null || maxLst === null) return null;

  // Preserve sub-zero / cold-climate minimum LST rather than clamping at +5°C
  const visMin = Math.floor(minLst);
  const visMax = Math.max(visMin + 5, Math.ceil(p90Lst ?? maxLst));
  const thermalPalette = ["#2563EB", "#10B981", "#F59E0B", "#EA580C", "#DC2626"];
  const mapMeta = await eeGetMapId(lstImage, { min: visMin, max: visMax, palette: thermalPalette }, 20000);

  const suhii =
    typeof urbanMean === "number" && typeof nonUrbanMean === "number"
      ? Number((urbanMean - nonUrbanMean).toFixed(2))
      : null;

  const isImperial = ctx.unitSystem === "imperial";
  const tempUnit = isImperial ? "°F" : "°C";
  const toDisplayTemp = (c: number) => (isImperial ? c * 1.8 + 32 : c);
  const toDisplayDelta = (deltaC: number) => (isImperial ? deltaC * 1.8 : deltaC);
  const fmtT = (c: number) => `${toDisplayTemp(c).toFixed(1)} ${tempUnit}`;

  const periodLabel = `${ctx.startDate} 至 ${ctx.endDate}`;

  const table: DataTableBlock = {
    headers: ["热环境指标（Landsat ST_B10）", "监测数值", "指标说明"],
    rows: [
      ["平均地表温度（LST）", fmtT(meanLst), `基于 ${sceneCount} 景 Landsat 8/9 影像中位数合成`],
      ["90分位高温热点温度", fmtT(p90Lst ?? maxLst), "城市地表高温核心区"],
      ["最高地表温度", fmtT(maxLst), "研究区（ROI）地表温度极高值"],
      ["最低地表温度", fmtT(minLst), "低温林木/树冠与水体像元"],
      ...(typeof urbanMean === "number"
        ? [["建成区平均地表温度", fmtT(urbanMean), "Dynamic World 建成区类别"]]
        : []),
      ...(typeof nonUrbanMean === "number"
        ? [["非建成区平均地表温度", fmtT(nonUrbanMean), "植被 / 水体 / 开敞地表"]]
        : []),
      ...(suhii !== null
        ? [
            [
              "地表城市热岛强度（SUHII）",
              `${toDisplayDelta(suhii) >= 0 ? "+" : ""}${toDisplayDelta(suhii).toFixed(2)} ${tempUnit}`,
              "建成区与非建成区平均地表温度差值",
            ],
          ]
        : []),
    ],
  };

  const barsRaw = [
    { label: "峰值地表温度", rawC: maxLst, color: "#DC2626", highlighted: true },
    { label: "P90 高温热点", rawC: p90Lst ?? maxLst, color: "#EA580C" },
    ...(typeof urbanMean === "number"
      ? [{ label: "建成区均温", rawC: urbanMean, color: "#F59E0B" }]
      : []),
    { label: "研究区均温", rawC: meanLst, color: "#10B981" },
    ...(typeof nonUrbanMean === "number"
      ? [{ label: "非建成区均温", rawC: nonUrbanMean, color: "#2563EB" }]
      : []),
  ];
  const barDisplayVals = barsRaw.map((b) => Number(toDisplayTemp(b.rawC).toFixed(1)));
  const minBarVal = Math.min(...barDisplayVals);
  const maxBarVal = Math.max(...barDisplayVals);
  const chartMin = minBarVal < 0 ? Math.floor(minBarVal / 10) * 10 : 0;
  const chartMax = Math.max(chartMin + 20, Math.ceil(Math.max(maxBarVal, chartMin + 10) / 10) * 10);
  const chartSpan = chartMax - chartMin;

  const chart: InlineChartBlock = {
    id: `chart-gee-uhi-${Date.now()}`,
    title: `Landsat 8/9 地表温度分布 — ${ctx.regionName}（${periodLabel}）`,
    chartType: "bar",
    xAxisLabel: `地表温度 (${tempUnit})`,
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
    bars: barsRaw.map((b, i) => ({
      label: b.label,
      value: barDisplayVals[i],
      displayValue: `${barDisplayVals[i].toFixed(1)}${tempUnit}`,
      color: b.color,
      highlighted: b.highlighted,
    })),
    footnote: `基于 Google Earth Engine 实时计算，汇总 ${sceneCount} 景去云及去雪掩膜后的 Landsat 8/9 Collection 2 Level-2 热红外卫星影像（30 m 分辨率）。`,
  };

  const legend: LayerLegendEntry[] = [
    { label: `偏凉 (${toDisplayTemp(visMin).toFixed(0)}${tempUnit})`, color: "#2563EB" },
    { label: "温和", color: "#10B981" },
    { label: "偏暖", color: "#F59E0B" },
    { label: "高温", color: "#EA580C" },
    { label: `极端高温 (${toDisplayTemp(visMax).toFixed(0)}${tempUnit}+)`, color: "#DC2626" },
  ];

  const layer: AnalysisMapLayer = {
    id: `layer-gee-uhi-${Date.now()}`,
    name: `Landsat 8/9 地表温度与城市热岛 - ${ctx.regionName}（${periodLabel}）`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.82,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend,
    tileUrl: mapMeta.urlFormat,
  };

  const suhiiDisplay = suhii !== null ? toDisplayDelta(suhii) : null;
  const kpis: ReportKpiCard[] = [
    {
      label: "平均地表温度",
      value: `${toDisplayTemp(meanLst).toFixed(1)}${tempUnit}`,
      unit: "Landsat 30 m",
      description: `${sceneCount} 景去云影像`,
      accentColor: "#EA580C",
    },
    {
      label: "P90 高温热点",
      value: `${toDisplayTemp(p90Lst ?? maxLst).toFixed(1)}${tempUnit}`,
      unit: `峰值 ${toDisplayTemp(maxLst).toFixed(1)}${tempUnit}`,
      description: "高温热负荷核心区",
      accentColor: "#DC2626",
    },
    {
      label: "城市热岛强度",
      value:
        suhiiDisplay !== null
          ? `${suhiiDisplay >= 0 ? "+" : ""}${suhiiDisplay.toFixed(2)}${tempUnit}`
          : "暂无数据",
      unit: "建成区 vs 非建成区",
      description: canUseDynamicWorld ? "基于 Dynamic World 分层计算" : "2016年前热红外时段",
      accentColor: "#F59E0B",
    },
    {
      label: "研究区面积",
      value: formatGeeAreaVal(ctx.areaSqKm, ctx.unitSystem, 1),
      unit: geeAreaUnit(ctx.unitSystem),
      description: "热环境评估范围",
      accentColor: "#2563EB",
    },
  ];

  const summaryParagraph = `基于 Google Earth Engine 实时热红外遥感分析（Landsat 8/9 Collection 2 Level-2 ST_B10，${sceneCount} 景去云卫星影像，${periodLabel}），${ctx.regionName}研究区（ROI）的平均地表温度（LST）为 ${fmtT(meanLst)}，90分位城市高温热点达 ${fmtT(p90Lst ?? maxLst)}（最高峰值 ${fmtT(maxLst)}）${suhiiDisplay !== null ? `；建成区与植被/水体像元之间的地表城市热岛强度（SUHII）为 ${suhiiDisplay >= 0 ? "+" : ""}${suhiiDisplay.toFixed(2)} ${tempUnit}` : ""}。`;

  const contextBullets = [
    {
      bold: "卫星热红外反演方法：",
      text: `基于 30 m 分辨率 Landsat 8/9 ST_B10 热红外波段定标换算为${isImperial ? "华氏度" : "摄氏度"}，并结合 QA_PIXEL 波段完成云层、云影与积雪掩膜处理。`,
    },
    {
      bold: "建成区与绿地水体温差对比：",
      text:
        typeof urbanMean === "number" && typeof nonUrbanMean === "number"
          ? `建成区平均地表温度为 ${fmtT(urbanMean)}，非建成区地表平均温度为 ${fmtT(nonUrbanMean)}。`
          : `研究区地表温度分布范围为 ${fmtT(minLst)}（低温水体/树冠区）至 ${fmtT(maxLst)}（高热不透水面峰值）。`,
    },
  ];

  const closingParagraph =
    "可在洞察地图视图中直接查看 30 m 实时 Landsat 地表温度热力图，精准定位街道级高温热点，为增绿扩冠或冷屋顶降温改造提供依据。";
  const attributions = [
    "Google Earth Engine (USGS Landsat 8/9 Collection 2 L2 ST_B10)",
    ...(canUseDynamicWorld ? ["Google Dynamic World V1（建成区掩膜）"] : []),
  ];

  const report = composeGeoRetinaReport({
    title: `城市热岛效应评估 — ${ctx.regionName}`,
    category: "气候与城市热风险 · GEE",
    subtitle: `30 m Landsat 8/9 实时地表温度与城市热岛强度分析（${periodLabel}）`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: `30 m · ${sceneCount} 景 Landsat 8/9 影像`,
    primarySource: "Google Earth Engine（Landsat 8/9 地表温度）",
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
    engine: "gee",
    title: `Landsat 8/9 城市热岛分析 — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `Landsat 8/9 地表温度核心指标（${periodLabel}）：`,
    table,
    contextHeading: "热红外反演说明与城市热岛驱动因素",
    contextBullets,
    chart,
    closingParagraph,
    attributions,
    layer,
    kpis,
    report,
  };
}

async function runGeeSentinel5pAirPollution(
  ee: EeClient,
  geometry: EeObject,
  ctx: GeeRunContext
): Promise<AnalysisExecutionOutput | null> {
  // Validate endDate and clamp to Sentinel-5P archive availability (July 2018+)
  const rawEnd = ctx.endDate || "2024-12-31";
  const parsedEnd = new Date(rawEnd);
  const validEndDate = Number.isNaN(parsedEnd.getTime())
    ? new Date("2024-12-31T00:00:00Z")
    : parsedEnd;
  const minS5pDate = new Date("2018-07-15T00:00:00Z");
  const maxSafeDate = new Date(Date.now() - 3 * 86_400_000);
  const clampedEnd = new Date(
    Math.min(maxSafeDate.getTime(), Math.max(minS5pDate.getTime(), validEndDate.getTime()))
  );
  const startObj = new Date(clampedEnd.getTime() - 30 * 86_400_000);
  const start = startObj.toISOString().slice(0, 10);
  const end = clampedEnd.toISOString().slice(0, 10);

  const no2Col = ee
    .ImageCollection("COPERNICUS/S5P/OFFL/L3_NO2")
    .select("tropospheric_NO2_column_number_density")
    .filterBounds(geometry)
    .filterDate(start, end);

  const coCol = ee
    .ImageCollection("COPERNICUS/S5P/OFFL/L3_CO")
    .select("CO_column_number_density")
    .filterBounds(geometry)
    .filterDate(start, end);

  const no2Count = await eeEvaluate<number>(no2Col.size(), 15000);
  if (!no2Count || no2Count <= 0) return null;

  const no2Img = no2Col.mean().multiply(1e6).clip(geometry); // µmol/m²
  const coImg = coCol.mean().multiply(1e3).clip(geometry); // mmol/m²

  const [no2Stats, coMean, mapMeta] = await Promise.all([
    eeEvaluate<Record<string, number | null>>(
      no2Img.reduceRegion({
        reducer: ee.Reducer.mean()
          .combine({ reducer2: ee.Reducer.max(), sharedInputs: true })
          .combine({ reducer2: ee.Reducer.min(), sharedInputs: true }),
        geometry,
        scale: 1113.2,
        maxPixels: 1e9,
        bestEffort: true,
      }),
      25000
    ),
    eeEvaluate<number | null>(
      coImg
        .reduceRegion({ reducer: ee.Reducer.mean(), geometry, scale: 1113.2, maxPixels: 1e9, bestEffort: true })
        .get("CO_column_number_density"),
      25000
    ).catch(() => null),
    eeGetMapId(
      no2Img,
      { min: 20, max: 220, palette: ["#16A34A", "#EAB308", "#F97316", "#DC2626", "#7E22CE"] },
      20000
    ),
  ]);

  const meanNo2 =
    typeof no2Stats?.tropospheric_NO2_column_number_density_mean === "number"
      ? no2Stats.tropospheric_NO2_column_number_density_mean
      : null;
  if (meanNo2 === null) return null;

  const maxNo2 =
    typeof no2Stats?.tropospheric_NO2_column_number_density_max === "number"
      ? no2Stats.tropospheric_NO2_column_number_density_max
      : meanNo2;
  const minNo2 =
    typeof no2Stats?.tropospheric_NO2_column_number_density_min === "number"
      ? no2Stats.tropospheric_NO2_column_number_density_min
      : meanNo2;

  const severity =
    meanNo2 < 50 ? "低" : meanNo2 < 120 ? "中等" : meanNo2 < 200 ? "偏高" : "高";
  const periodLabel = `${start} 至 ${end}`;

  const table: DataTableBlock = {
    headers: ["TROPOMI 大气柱浓度指标", "监测数值", "单位与解读"],
    rows: [
      ["对流层平均 NO₂ 柱浓度", `${meanNo2.toFixed(1)} µmol/m²`, `城市/交通排放信号：${severity}`],
      ["对流层峰值 NO₂ 柱浓度", `${maxNo2.toFixed(1)} µmol/m²`, "研究区（ROI）内热点极大值"],
      ["对流层最低 NO₂ 柱浓度", `${minNo2.toFixed(1)} µmol/m²`, "研究区（ROI）内背景极小值"],
      ...(typeof coMean === "number"
        ? [["平均一氧化碳（CO）柱浓度", `${coMean.toFixed(1)} mmol/m²`, "大气总柱浓度"]]
        : []),
      ["合成卫星过境条带", `${no2Count} 次过境`, "Copernicus Sentinel-5P TROPOMI"],
    ],
  };

  const chartMax = Math.max(100, Math.ceil(maxNo2 / 25) * 25);
  const chart: InlineChartBlock = {
    id: `chart-gee-s5p-${Date.now()}`,
    title: `Sentinel-5P TROPOMI 对流层 NO₂ 柱浓度 — ${ctx.regionName}（${periodLabel}）`,
    chartType: "bar",
    xAxisLabel: "柱浓度 (µmol/m²)",
    unitSuffix: "",
    maxValue: chartMax,
    ticks: [0, Math.round(chartMax * 0.25), Math.round(chartMax * 0.5), Math.round(chartMax * 0.75), chartMax],
    bars: [
      { label: "峰值 NO₂", value: Number(maxNo2.toFixed(1)), displayValue: `${maxNo2.toFixed(1)} µmol/m²`, color: "#DC2626", highlighted: true },
      { label: "平均 NO₂", value: Number(meanNo2.toFixed(1)), displayValue: `${meanNo2.toFixed(1)} µmol/m²`, color: "#F97316" },
      { label: "最低 NO₂", value: Number(minNo2.toFixed(1)), displayValue: `${minNo2.toFixed(1)} µmol/m²`, color: "#16A34A" },
    ],
    footnote: `基于 Google Earth Engine Copernicus Sentinel-5P TROPOMI 实时观测（${no2Count} 次卫星轨道过境，1.1 km 分辨率）。`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-s5p-${Date.now()}`,
    name: `Sentinel-5P TROPOMI NO₂ 空气质量 - ${ctx.regionName}（${periodLabel}）`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.78,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend: [
      { label: "低 (<50 µmol/m²)", color: "#16A34A" },
      { label: "中等 (50–120)", color: "#EAB308" },
      { label: "偏高 (120–180)", color: "#F97316" },
      { label: "高 (180–220)", color: "#DC2626" },
      { label: "严重 (>220)", color: "#7E22CE" },
    ],
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    {
      label: "平均 NO₂ 柱浓度",
      value: `${meanNo2.toFixed(1)}`,
      unit: "µmol/m²",
      description: `对流层负荷等级：${severity}`,
      accentColor: "#F97316",
    },
    {
      label: "峰值 NO₂ 柱浓度",
      value: `${maxNo2.toFixed(1)}`,
      unit: "µmol/m²",
      description: "空间热点极值",
      accentColor: "#DC2626",
    },
    {
      label: "平均 CO 柱浓度",
      value: typeof coMean === "number" ? `${coMean.toFixed(1)}` : "暂无数据",
      unit: "mmol/m²",
      description: "TROPOMI CO 总柱浓度",
      accentColor: "#8B5CF6",
    },
    {
      label: "S5P 过境次数",
      value: String(no2Count),
      unit: "1.1 km",
      description: "Sentinel-5P TROPOMI",
      accentColor: "#16A34A",
    },
  ];

  const summaryParagraph = `基于 Google Earth Engine Sentinel-5P TROPOMI 实时大气遥感监测，${ctx.regionName}研究区（ROI）在 ${periodLabel} 期间（共 ${no2Count} 次卫星过境）测得对流层平均 NO₂ 柱浓度为 ${meanNo2.toFixed(1)} µmol/m²（负荷等级：${severity}），空间热点峰值达 ${maxNo2.toFixed(1)} µmol/m²${typeof coMean === "number" ? `；同期一氧化碳（CO）平均柱浓度为 ${coMean.toFixed(1)} mmol/m²` : ""}。`;

  const contextBullets = [
    {
      bold: "卫星痕量气体观测：",
      text: "直接调用 Google Earth Engine 平台 Copernicus Sentinel-5P OFFL L3 NO₂ 与 CO 数据集，空间分辨率约 1.1 km。",
    },
    {
      bold: "排放羽流空间筛查：",
      text: "实时 TROPOMI 栅格瓦片已推送至洞察地图视图，可用于排查燃烧源、交通干道与工业区 NO₂ 浓度梯度分布。",
    },
  ];

  const closingParagraph =
    "可在洞察地图视图中查看实时 Sentinel-5P TROPOMI NO₂ 羽流分布图，或在任务中心配置按周自动执行的空气质量周期监测。";
  const attributions = [
    "Google Earth Engine (COPERNICUS/S5P/OFFL/L3_NO2 & L3_CO)",
    "ESA Copernicus Sentinel-5P TROPOMI",
  ];

  const report = composeGeoRetinaReport({
    title: `Sentinel-5P 大气空气质量评估 — ${ctx.regionName}`,
    category: "大气环境监测 · GEE",
    subtitle: `Copernicus Sentinel-5P TROPOMI NO₂ 与 CO 实时遥感评估（${periodLabel}）`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: `1.1 km · ${no2Count} 次 S5P 过境`,
    primarySource: "Google Earth Engine（Sentinel-5P TROPOMI）",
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
    engine: "gee",
    title: `Sentinel-5P 空气质量监测 — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `Copernicus Sentinel-5P TROPOMI 大气柱浓度核心指标（${periodLabel}）：`,
    table,
    contextHeading: "大气遥感监测说明",
    contextBullets,
    chart,
    closingParagraph,
    attributions,
    layer,
    kpis,
    report,
  };
}
