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
  "Water",
  "Trees",
  "Grass",
  "Flooded Vegetation",
  "Crops",
  "Shrub & Scrub",
  "Built Area",
  "Bare Ground",
  "Snow & Ice",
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
  return unitSystem === "imperial" ? "sq mi" : "km²";
}

export function geeSmallAreaUnit(unitSystem?: "metric" | "imperial"): string {
  return unitSystem === "imperial" ? "ac" : "ha";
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
    return `${(km * 0.621371).toFixed(decimals)} mi`;
  }
  return `${km.toFixed(decimals)} km`;
}

export function formatGeeElevation(
  meters: number,
  unitSystem?: "metric" | "imperial",
  decimals = 1
): string {
  if (unitSystem === "imperial") {
    return `${(meters * 3.28084).toFixed(decimals)} ft`;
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
        label: DYNAMIC_WORLD_LABELS[idx] ?? `Class ${key}`,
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
  const trees = classes.find((c) => c.label === "Trees");
  const built = classes.find((c) => c.label === "Built Area");
  const water = classes.find((c) => c.label === "Water");
  const periodLabel = `${ctx.startDate} to ${ctx.endDate}`;
  const areaUnit = geeAreaUnit(ctx.unitSystem);

  const table: DataTableBlock = {
    headers: ["Land Cover Class", "Share (%)", `Est. Area (${areaUnit})`, `Valid Pixels (${scale} m)`],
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
    title: `Google Dynamic World V1 Land Cover — ${ctx.regionName} (${periodLabel})`,
    chartType: "bar",
    xAxisLabel: "Area Share (%)",
    unitSuffix: "%",
    maxValue: chartMax,
    ticks: [0, Math.round(chartMax * 0.25), Math.round(chartMax * 0.5), Math.round(chartMax * 0.75), chartMax],
    bars: classes.slice(0, 7).map((c, i) => ({
      label: c.label,
      value: c.pct,
      displayValue: `${c.pct.toFixed(2)}%`,
      color: c.color,
      highlighted: i === 0 || c.label === "Trees",
    })),
    footnote: `Computed live on Google Earth Engine from ${imageCount} Sentinel-2 Dynamic World V1 scenes (${totalPixels.toLocaleString()} valid pixels at ${scale} m scale).`,
  };

  const legend: LayerLegendEntry[] = classes.map((c) => ({
    label: `${c.label} (${c.pct.toFixed(1)}%)`,
    color: c.color,
  }));

  const layer: AnalysisMapLayer = {
    id: `layer-gee-dw-${Date.now()}`,
    name: `Dynamic World V1 LULC - ${ctx.regionName} (${periodLabel})`,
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
      label: "DOMINANT CLASS",
      value: `${dominant.pct.toFixed(1)}%`,
      unit: dominant.label,
      description: `${formatGeeArea(dominant.sqKm, ctx.unitSystem, 2)} across ROI`,
      accentColor: dominant.color,
    },
    {
      label: "TREE CANOPY",
      value: `${(trees?.pct ?? 0).toFixed(2)}%`,
      unit: formatGeeArea(trees?.sqKm ?? 0, ctx.unitSystem, 2),
      description: `${(trees?.pixels ?? 0).toLocaleString()} valid pixels`,
      accentColor: "#397D49",
    },
    {
      label: "BUILT AREA",
      value: `${(built?.pct ?? 0).toFixed(2)}%`,
      unit: formatGeeArea(built?.sqKm ?? 0, ctx.unitSystem, 2),
      description: "Impervious & urban footprint",
      accentColor: "#C4281B",
    },
    {
      label: "SATELLITE SCENES",
      value: String(imageCount),
      unit: `${scale} m scale`,
      description: `Google Dynamic World V1 (${totalPixels.toLocaleString()} px)`,
      accentColor: "#419BDF",
    },
  ];

  const summaryParagraph = `Live Google Earth Engine analysis (Google Dynamic World V1, ${imageCount} Sentinel-2 scenes, ${periodLabel}) over ${ctx.regionName} (${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)}) shows ${dominant.label} is the dominant land cover class at ${dominant.pct.toFixed(2)}% (${formatGeeArea(dominant.sqKm, ctx.unitSystem, 2)}), with Tree Canopy covering ${(trees?.pct ?? 0).toFixed(2)}%, Built Area at ${(built?.pct ?? 0).toFixed(2)}%, and Water at ${(water?.pct ?? 0).toFixed(2)}%.`;

  const contextBullets = [
    {
      bold: "Live Sentinel-2 Satellite Composite:",
      text: `Aggregated modal class probability across ${imageCount} Copernicus Sentinel-2 L1C scenes (${totalPixels.toLocaleString()} valid pixels evaluated at ${scale} m resolution in Google Earth Engine).`,
    },
    {
      bold: "Interactive GEE Raster Tiles:",
      text: `Live tile mosaic streamed directly from Google Earth Engine into the Insights Viewer map with class-level opacity control and legend breakdown.`,
    },
    {
      bold: "ROI Geometry Footprint:",
      text: `Bounding ROI covers ${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)} (perimeter ${formatGeeLength(ctx.perimeterKm, ctx.unitSystem, 2)}) centered at ${ctx.center[1].toFixed(4)}°N, ${ctx.center[0].toFixed(4)}°E.`,
    },
  ];

  const closingParagraph = `Inspect the live Google Dynamic World V1 satellite classification layer in the Insights Viewer map, toggle opacity to compare against underlying satellite imagery, or run /compose_insights to export an executive briefing.`;
  const attributions = [
    "Google Earth Engine (GOOGLE/DYNAMICWORLD/V1)",
    "Copernicus Sentinel-2 L1C (10 m)",
  ];

  const report = composeGeoRetinaReport({
    title: `Land Use / Land Cover Analysis — ${ctx.regionName}`,
    category: "LAND & CONSERVATION · GEE",
    subtitle: `Live Google Dynamic World V1 Sentinel-2 Classification (${periodLabel})`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: `${scale} m · ${imageCount} Sentinel-2 scenes`,
    primarySource: "Google Earth Engine (Dynamic World V1)",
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
    title: `Dynamic World V1 Land Cover — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `Live Google Dynamic World V1 Land Cover Breakdown (${periodLabel}):`,
    table,
    contextHeading: "Satellite processing notes & spatial context",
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
    return { label, color: DYNAMIC_WORLD_PALETTE[idx], p1, p2, delta };
  })
    .filter((d) => d.p1 > 0.05 || d.p2 > 0.05)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  if (diffs.length === 0) return null;

  const biggestShift = diffs[0];
  const treesDiff = diffs.find((d) => d.label === "Trees");
  const builtDiff = diffs.find((d) => d.label === "Built Area");
  const periodLabel = `${start1}..${end1} vs ${start2}..${end2}`;

  const table: DataTableBlock = {
    headers: ["Land Cover Class", `Period 1 (${start1.slice(0, 4)})`, `Period 2 (${start2.slice(0, 4)})`, "Net Change (pp)"],
    rows: diffs.map((d) => [
      d.label,
      `${d.p1.toFixed(2)}%`,
      `${d.p2.toFixed(2)}%`,
      `${d.delta >= 0 ? "+" : ""}${d.delta.toFixed(2)} pp`,
    ]),
  };

  const maxAbsDelta = diffs.reduce((m, d) => Math.max(m, Math.abs(d.delta)), 0);
  const chartLimit = Math.max(10, Math.ceil(maxAbsDelta / 5) * 5);
  const hasNegDelta = diffs.slice(0, 6).some((d) => d.delta < 0);
  const chartMinDelta = hasNegDelta ? -chartLimit : 0;
  const chart: InlineChartBlock = {
    id: `chart-gee-change-${Date.now()}`,
    title: `Bi-Temporal Land Cover Shift (pp) — ${ctx.regionName}`,
    chartType: "bar",
    xAxisLabel: "Net Shift (percentage points)",
    unitSuffix: " pp",
    minValue: chartMinDelta,
    maxValue: chartLimit,
    ticks: hasNegDelta
      ? [-chartLimit, -Math.round(chartLimit / 2), 0, Math.round(chartLimit / 2), chartLimit]
      : [0, Math.round(chartLimit * 0.25), Math.round(chartLimit * 0.5), Math.round(chartLimit * 0.75), chartLimit],
    bars: diffs.slice(0, 6).map((d, i) => ({
      label: d.label,
      value: d.delta,
      displayValue: `${d.delta >= 0 ? "+" : ""}${d.delta.toFixed(2)} pp`,
      color: d.color,
      highlighted: i === 0,
    })),
    footnote: `Live Google Earth Engine Dynamic World V1 comparison (${count1} scenes in ${start1.slice(0, 4)} vs ${count2} scenes in ${start2.slice(0, 4)}).`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-change-${Date.now()}`,
    name: `Land Cover Change (${start1.slice(0, 4)}→${start2.slice(0, 4)}) - ${ctx.regionName}`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.85,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend: diffs.slice(0, 6).map((d) => ({
      label: `Changed to ${d.label} (${d.delta >= 0 ? "+" : ""}${d.delta.toFixed(1)} pp)`,
      color: d.color,
    })),
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    {
      label: "LARGEST SHIFT",
      value: `${biggestShift.delta >= 0 ? "+" : ""}${biggestShift.delta.toFixed(2)}`,
      unit: `pp (${biggestShift.label})`,
      description: `${biggestShift.p1.toFixed(1)}% → ${biggestShift.p2.toFixed(1)}%`,
      accentColor: biggestShift.color,
    },
    {
      label: "TREE CANOPY Δ",
      value: `${(treesDiff?.delta ?? 0) >= 0 ? "+" : ""}${(treesDiff?.delta ?? 0).toFixed(2)}`,
      unit: "pp",
      description: `${(treesDiff?.p1 ?? 0).toFixed(1)}% → ${(treesDiff?.p2 ?? 0).toFixed(1)}%`,
      accentColor: "#397D49",
    },
    {
      label: "BUILT AREA Δ",
      value: `${(builtDiff?.delta ?? 0) >= 0 ? "+" : ""}${(builtDiff?.delta ?? 0).toFixed(2)}`,
      unit: "pp",
      description: `${(builtDiff?.p1 ?? 0).toFixed(1)}% → ${(builtDiff?.p2 ?? 0).toFixed(1)}%`,
      accentColor: "#C4281B",
    },
    {
      label: "SCENES COMPARED",
      value: `${count1} / ${count2}`,
      unit: `${scale} m`,
      description: "Google Dynamic World V1",
      accentColor: "#419BDF",
    },
  ];

  const summaryParagraph = `Live Google Earth Engine bi-temporal Dynamic World V1 change detection across ${ctx.regionName} (${start1.slice(0, 4)} vs ${start2.slice(0, 4)}) identifies ${biggestShift.label} as the largest land cover shift (${biggestShift.delta >= 0 ? "+" : ""}${biggestShift.delta.toFixed(2)} percentage points, from ${biggestShift.p1.toFixed(2)}% to ${biggestShift.p2.toFixed(2)}%). Tree canopy shifted by ${(treesDiff?.delta ?? 0) >= 0 ? "+" : ""}${(treesDiff?.delta ?? 0).toFixed(2)} pp and Built Area by ${(builtDiff?.delta ?? 0) >= 0 ? "+" : ""}${(builtDiff?.delta ?? 0).toFixed(2)} pp.`;

  const contextBullets = [
    {
      bold: "Pixel-Level Change Mask:",
      text: `The live GEE map tile highlights exclusively pixels whose modal class changed between ${start1.slice(0, 4)} (${count1} scenes) and ${start2.slice(0, 4)} (${count2} scenes), colored by their new target class.`,
    },
    {
      bold: "Study Area Footprint:",
      text: `Evaluated across ${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)} at ${scale} m spatial scale.`,
    },
  ];

  const closingParagraph = `Toggle the change-mask raster layer in the Insights Viewer to inspect spatial hotspots of land conversion directly over high-resolution basemap imagery.`;
  const attributions = [
    "Google Earth Engine (GOOGLE/DYNAMICWORLD/V1 Bi-Temporal Change)",
    "Copernicus Sentinel-2 L1C",
  ];

  const report = composeGeoRetinaReport({
    title: `Bi-Temporal Land Cover Change — ${ctx.regionName}`,
    category: "LAND CHANGE · GEE",
    subtitle: `Google Dynamic World V1 Change Detection (${periodLabel})`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: `${scale} m · ${count1 + count2} scenes`,
    primarySource: "Google Earth Engine (Dynamic World V1)",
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
    title: `Land Cover Change — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `Google Dynamic World V1 Class Share Transitions (${periodLabel}):`,
    table,
    contextHeading: "Change detection methodology",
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

  const periodLabel = `${ctx.startDate} to ${ctx.endDate}`;

  const table: DataTableBlock = {
    headers: ["Thermal Indicator (Landsat ST_B10)", "Value", "Context"],
    rows: [
      ["Mean Land Surface Temp (LST)", fmtT(meanLst), `Median of ${sceneCount} Landsat 8/9 scenes`],
      ["90th Percentile Hotspots", fmtT(p90Lst ?? maxLst), "Peak urban surface heat zones"],
      ["Maximum Surface Temp", fmtT(maxLst), "ROI thermal maximum"],
      ["Minimum Surface Temp", fmtT(minLst), "Coolest canopy / water pixels"],
      ...(typeof urbanMean === "number"
        ? [["Built-Up Surface Mean LST", fmtT(urbanMean), "Dynamic World Built class"]]
        : []),
      ...(typeof nonUrbanMean === "number"
        ? [["Non-Built Surface Mean LST", fmtT(nonUrbanMean), "Vegetation / water / open land"]]
        : []),
      ...(suhii !== null
        ? [
            [
              "Surface UHI Intensity (SUHII)",
              `${toDisplayDelta(suhii) >= 0 ? "+" : ""}${toDisplayDelta(suhii).toFixed(2)} ${tempUnit}`,
              "Built minus Non-Built LST",
            ],
          ]
        : []),
    ],
  };

  const barsRaw = [
    { label: "Peak LST", rawC: maxLst, color: "#DC2626", highlighted: true },
    { label: "P90 Hotspots", rawC: p90Lst ?? maxLst, color: "#EA580C" },
    ...(typeof urbanMean === "number"
      ? [{ label: "Built-Up Mean", rawC: urbanMean, color: "#F59E0B" }]
      : []),
    { label: "ROI Mean LST", rawC: meanLst, color: "#10B981" },
    ...(typeof nonUrbanMean === "number"
      ? [{ label: "Non-Built Mean", rawC: nonUrbanMean, color: "#2563EB" }]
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
    title: `Landsat 8/9 Land Surface Temperature — ${ctx.regionName} (${periodLabel})`,
    chartType: "bar",
    xAxisLabel: `Surface Temperature (${tempUnit})`,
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
    footnote: `Computed live on Google Earth Engine from ${sceneCount} cloud/snow-masked Landsat 8/9 Collection 2 Level-2 thermal scenes (30 m).`,
  };

  const legend: LayerLegendEntry[] = [
    { label: `Cool (${toDisplayTemp(visMin).toFixed(0)}${tempUnit})`, color: "#2563EB" },
    { label: "Moderate", color: "#10B981" },
    { label: "Warm", color: "#F59E0B" },
    { label: "Hot", color: "#EA580C" },
    { label: `Extreme (${toDisplayTemp(visMax).toFixed(0)}${tempUnit}+)`, color: "#DC2626" },
  ];

  const layer: AnalysisMapLayer = {
    id: `layer-gee-uhi-${Date.now()}`,
    name: `Landsat 8/9 LST Urban Heat Island - ${ctx.regionName} (${periodLabel})`,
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
      label: "MEAN LST",
      value: `${toDisplayTemp(meanLst).toFixed(1)}${tempUnit}`,
      unit: "Landsat 30m",
      description: `${sceneCount} cloud-masked scenes`,
      accentColor: "#EA580C",
    },
    {
      label: "P90 HOTSPOTS",
      value: `${toDisplayTemp(p90Lst ?? maxLst).toFixed(1)}${tempUnit}`,
      unit: `Max ${toDisplayTemp(maxLst).toFixed(1)}${tempUnit}`,
      description: "Peak thermal loading",
      accentColor: "#DC2626",
    },
    {
      label: "SUHII INDEX",
      value:
        suhiiDisplay !== null
          ? `${suhiiDisplay >= 0 ? "+" : ""}${suhiiDisplay.toFixed(2)}${tempUnit}`
          : "N/A",
      unit: "Built vs Non-Built",
      description: canUseDynamicWorld ? "Dynamic World stratified" : "Pre-2016 thermal window",
      accentColor: "#F59E0B",
    },
    {
      label: "ROI AREA",
      value: formatGeeAreaVal(ctx.areaSqKm, ctx.unitSystem, 1),
      unit: geeAreaUnit(ctx.unitSystem),
      description: "Thermal footprint",
      accentColor: "#2563EB",
    },
  ];

  const summaryParagraph = `Live Google Earth Engine thermal analysis (Landsat 8/9 Collection 2 Level-2 ST_B10, ${sceneCount} cloud-masked scenes, ${periodLabel}) over ${ctx.regionName} measured a mean Land Surface Temperature (LST) of ${fmtT(meanLst)}, with 90th-percentile urban hotspots reaching ${fmtT(p90Lst ?? maxLst)} (peak ${fmtT(maxLst)})${suhiiDisplay !== null ? ` and a Surface Urban Heat Island Intensity (SUHII) of ${suhiiDisplay >= 0 ? "+" : ""}${suhiiDisplay.toFixed(2)} ${tempUnit} between built-up and vegetated/water pixels` : ""}.`;

  const contextBullets = [
    {
      bold: "Satellite Thermal Derivation:",
      text: `Derived from 30 m Landsat 8/9 Band ST_B10 calibrated to ${isImperial ? "Fahrenheit" : "Celsius"} with QA_PIXEL cloud, cloud-shadow, and snow masking.`,
    },
    {
      bold: "Urban vs. Vegetated Contrast:",
      text:
        typeof urbanMean === "number" && typeof nonUrbanMean === "number"
          ? `Built-up areas averaged ${fmtT(urbanMean)} compared to ${fmtT(nonUrbanMean)} across non-built surfaces.`
          : `Surface temperatures ranged from ${fmtT(minLst)} (coolest water/canopy) to ${fmtT(maxLst)} (peak impervious surfaces).`,
    },
  ];

  const closingParagraph = `Inspect the live 30 m Landsat thermal mosaic directly in the Insights Viewer map to pinpoint street-level heat hotspots for tree-canopy or cool-roof mitigation.`;
  const attributions = [
    "Google Earth Engine (USGS Landsat 8/9 Collection 2 L2 ST_B10)",
    ...(canUseDynamicWorld ? ["Google Dynamic World V1 (Urban Mask)"] : []),
  ];

  const report = composeGeoRetinaReport({
    title: `Urban Heat Island Assessment — ${ctx.regionName}`,
    category: "CLIMATE & HEAT RISK · GEE",
    subtitle: `Live 30 m Landsat 8/9 Land Surface Temperature & SUHII (${periodLabel})`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: `30 m · ${sceneCount} Landsat 8/9 scenes`,
    primarySource: "Google Earth Engine (Landsat 8/9 LST)",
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
    title: `Landsat 8/9 Urban Heat Island — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `Landsat 8/9 Surface Temperature Metrics (${periodLabel}):`,
    table,
    contextHeading: "Thermal derivation & urban heat drivers",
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
    meanNo2 < 50 ? "Low" : meanNo2 < 120 ? "Moderate" : meanNo2 < 200 ? "Elevated" : "High";
  const periodLabel = `${start} to ${end}`;

  const table: DataTableBlock = {
    headers: ["TROPOMI Atmospheric Column", "Measured Value", "Unit / Interpretation"],
    rows: [
      ["Mean Tropospheric NO₂", `${meanNo2.toFixed(1)} µmol/m²`, `${severity} urban/traffic signal`],
      ["Peak Tropospheric NO₂", `${maxNo2.toFixed(1)} µmol/m²`, "Hotspot maximum inside ROI"],
      ["Minimum Tropospheric NO₂", `${minNo2.toFixed(1)} µmol/m²`, "Background minimum inside ROI"],
      ...(typeof coMean === "number"
        ? [["Mean Carbon Monoxide (CO)", `${coMean.toFixed(1)} mmol/m²`, "Total column density"]]
        : []),
      ["Satellite Swaths Composite", `${no2Count} passes`, "Copernicus Sentinel-5P TROPOMI"],
    ],
  };

  const chartMax = Math.max(100, Math.ceil(maxNo2 / 25) * 25);
  const chart: InlineChartBlock = {
    id: `chart-gee-s5p-${Date.now()}`,
    title: `Sentinel-5P TROPOMI Tropospheric NO₂ — ${ctx.regionName} (${periodLabel})`,
    chartType: "bar",
    xAxisLabel: "Column Density (µmol/m²)",
    unitSuffix: "",
    maxValue: chartMax,
    ticks: [0, Math.round(chartMax * 0.25), Math.round(chartMax * 0.5), Math.round(chartMax * 0.75), chartMax],
    bars: [
      { label: "Peak NO₂", value: Number(maxNo2.toFixed(1)), displayValue: `${maxNo2.toFixed(1)} µmol/m²`, color: "#DC2626", highlighted: true },
      { label: "Mean NO₂", value: Number(meanNo2.toFixed(1)), displayValue: `${meanNo2.toFixed(1)} µmol/m²`, color: "#F97316" },
      { label: "Min NO₂", value: Number(minNo2.toFixed(1)), displayValue: `${minNo2.toFixed(1)} µmol/m²`, color: "#16A34A" },
    ],
    footnote: `Live Google Earth Engine Copernicus Sentinel-5P TROPOMI (${no2Count} orbital passes, 1.1 km resolution).`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-s5p-${Date.now()}`,
    name: `Sentinel-5P TROPOMI NO₂ - ${ctx.regionName} (${periodLabel})`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.78,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend: [
      { label: "Low (<50 µmol/m²)", color: "#16A34A" },
      { label: "Moderate (50–120)", color: "#EAB308" },
      { label: "Elevated (120–180)", color: "#F97316" },
      { label: "High (180–220)", color: "#DC2626" },
      { label: "Severe (>220)", color: "#7E22CE" },
    ],
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    {
      label: "MEAN NO₂",
      value: `${meanNo2.toFixed(1)}`,
      unit: "µmol/m²",
      description: `${severity} tropospheric burden`,
      accentColor: "#F97316",
    },
    {
      label: "PEAK NO₂",
      value: `${maxNo2.toFixed(1)}`,
      unit: "µmol/m²",
      description: "Spatial hotspot peak",
      accentColor: "#DC2626",
    },
    {
      label: "MEAN CO",
      value: typeof coMean === "number" ? `${coMean.toFixed(1)}` : "N/A",
      unit: "mmol/m²",
      description: "TROPOMI CO column",
      accentColor: "#8B5CF6",
    },
    {
      label: "S5P PASSES",
      value: String(no2Count),
      unit: "1.1 km",
      description: "Sentinel-5P TROPOMI",
      accentColor: "#16A34A",
    },
  ];

  const summaryParagraph = `Live Google Earth Engine Sentinel-5P TROPOMI monitoring over ${ctx.regionName} (${periodLabel}, ${no2Count} orbital passes) measured a mean tropospheric NO₂ column density of ${meanNo2.toFixed(1)} µmol/m² (${severity}), peaking at ${maxNo2.toFixed(1)} µmol/m²${typeof coMean === "number" ? `, with mean carbon monoxide (CO) column density at ${coMean.toFixed(1)} mmol/m²` : ""}.`;

  const contextBullets = [
    {
      bold: "Satellite Trace-Gas Observation:",
      text: "Derived directly from Copernicus Sentinel-5P OFFL L3 NO₂ and CO collections at ~1.1 km resolution in Google Earth Engine.",
    },
    {
      bold: "Emission Plume Screening:",
      text: "Live TROPOMI raster tiles are streamed into the Insights Viewer map to inspect combustion, transport, and industrial NO₂ gradients.",
    },
  ];

  const closingParagraph = `Inspect the live Sentinel-5P TROPOMI NO₂ plume map in the Insights Viewer or schedule weekly monitoring under Tasks.`;
  const attributions = [
    "Google Earth Engine (COPERNICUS/S5P/OFFL/L3_NO2 & L3_CO)",
    "ESA Copernicus Sentinel-5P TROPOMI",
  ];

  const report = composeGeoRetinaReport({
    title: `Sentinel-5P Atmospheric Air Quality — ${ctx.regionName}`,
    category: "ATMOSPHERIC MONITORING · GEE",
    subtitle: `Live Copernicus Sentinel-5P TROPOMI NO₂ & CO Assessment (${periodLabel})`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: `1.1 km · ${no2Count} S5P passes`,
    primarySource: "Google Earth Engine (Sentinel-5P TROPOMI)",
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
    title: `Sentinel-5P Air Quality — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `Copernicus Sentinel-5P TROPOMI Column Metrics (${periodLabel}):`,
    table,
    contextHeading: "Atmospheric remote sensing context",
    contextBullets,
    chart,
    closingParagraph,
    attributions,
    layer,
    kpis,
    report,
  };
}
