import type {
  AnalysisMapLayer,
  DataTableBlock,
  InlineChartBlock,
  LayerLegendEntry,
  ReportKpiCard,
} from "@/stores/use-chat-analysis-store";
import { formatNowShort } from "@/lib/utils/date-format";
import { composeGeoRetinaReport } from "./report-composer";
import type { AnalysisExecutionOutput } from "./analysis-engine";
import {
  eeEvaluate,
  eeGetMapId,
  formatGeeArea,
  formatGeeAreaVal,
  formatGeeElevation,
  formatGeeSmallArea,
  formatGeeSmallAreaVal,
  geeAreaUnit,
  geeSmallAreaUnit,
  type EeClient,
  type EeImage,
  type EeObject,
  type GeeRunContext,
} from "./gee-engine";

function computeTicks(maxVal: number, steps = 4): number[] {
  const safeMax = Math.max(1, maxVal);
  const out: number[] = [];
  for (let i = 0; i <= steps; i++) {
    out.push(Number(((safeMax * i) / steps).toFixed(safeMax < 2 ? 2 : 0)));
  }
  return Array.from(new Set(out));
}

function getGlobalDem30m(ee: EeClient, geometry: EeObject): EeImage {
  const col = ee
    .ImageCollection("COPERNICUS/DEM/GLO30")
    .filterBounds(geometry)
    .select("DEM");
  return col
    .mosaic()
    .setDefaultProjection(col.first().projection())
    .rename("elevation")
    .clip(geometry);
}

// ============================================================================
// 1. Forest Cover Loss & Deforestation (UMD Hansen Global Forest Change v1.12)
// ============================================================================
export async function runGeeForestLoss(
  ee: EeClient,
  geometry: EeObject,
  ctx: GeeRunContext
): Promise<AnalysisExecutionOutput | null> {
  const hansen = ee.Image("UMD/hansen/global_forest_change_2024_v1_12").clip(geometry);
  const treeCover2000 = hansen.select("treecover2000");
  const lossYear = hansen.select("lossyear");
  const gain = hansen.select("gain");
  const scale = ctx.areaSqKm > 120 ? 60 : 30;
  const pixelAreaKm2 = ee.Image.pixelArea().divide(1e6);

  const forestMask2000 = treeCover2000.gte(30);
  const validLossMask = forestMask2000.and(lossYear.gt(0));

  const baselineAndGainExpr = ee.Image.cat([
    pixelAreaKm2.updateMask(forestMask2000).rename("forest2000"),
    pixelAreaKm2.updateMask(gain.eq(1)).rename("gain"),
  ]).reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry,
    scale,
    maxPixels: 1e9,
    bestEffort: true,
  });

  // Exact latitude-compensated area per loss year (km²), masked by >=30% 2000 canopy
  const lossAreaByYearExpr = pixelAreaKm2
    .rename("area")
    .addBands(lossYear.rename("year"))
    .updateMask(validLossMask)
    .reduceRegion({
      reducer: ee.Reducer.sum().group({ groupField: 1, groupName: "year" }),
      geometry,
      scale,
      tileScale: 4,
      maxPixels: 1e9,
      bestEffort: true,
    })
    .get("groups");

  const [baseStats, lossGroups, mapMeta] = await Promise.all([
    eeEvaluate<{ forest2000?: number | null; gain?: number | null } | null>(
      baselineAndGainExpr,
      26000
    ),
    eeEvaluate<Array<{ year: number; sum: number }> | null>(lossAreaByYearExpr, 28000),
    eeGetMapId(
      lossYear.updateMask(validLossMask),
      {
        min: 1,
        max: 24,
        palette: ["#FDE047", "#FB923C", "#F97316", "#EF4444", "#B91C1C", "#7F1D1D"],
      },
      20000
    ),
  ]);

  const forestArea2000 = Math.max(0, Number(baseStats?.forest2000 || 0));
  const gainArea = Math.max(0, Number(baseStats?.gain || 0));
  const lossByYearCode = new Map<number, number>();
  for (const entry of lossGroups ?? []) {
    const code = Math.round(Number(entry.year));
    if (code >= 1 && code <= 24) {
      lossByYearCode.set(code, Math.max(0, Number(entry.sum || 0)));
    }
  }

  const annualLoss: Array<{ year: number; km2: number; ha: number }> = [];
  for (let yr = 1; yr <= 24; yr++) {
    const km2 = Number((lossByYearCode.get(yr) ?? 0).toFixed(4));
    annualLoss.push({
      year: 2000 + yr,
      km2,
      ha: Number((km2 * 100).toFixed(1)),
    });
  }

  const totalLossKm2 = Number(annualLoss.reduce((s, r) => s + r.km2, 0).toFixed(3));
  const totalLossHa = Number((totalLossKm2 * 100).toFixed(1));
  const lossPctOfForest =
    forestArea2000 > 0 ? Number(((totalLossKm2 / forestArea2000) * 100).toFixed(2)) : 0;
  const peakYearEntry = annualLoss.reduce(
    (best, cur) => (cur.ha > best.ha ? cur : best),
    annualLoss[0]
  );
  const recent5YrLossHa = Number(
    annualLoss.slice(-5).reduce((s, r) => s + r.ha, 0).toFixed(1)
  );
  const periodLabel = "2001 to 2024";

  const recentRows = annualLoss
    .filter((r) => r.ha > 0)
    .slice(-8)
    .reverse();

  const areaUnit = geeAreaUnit(ctx.unitSystem);
  const smallUnit = geeSmallAreaUnit(ctx.unitSystem);
  const haScale = ctx.unitSystem === "imperial" ? 2.47105 : 1;

  const table: DataTableBlock = {
    headers: ["Forest Metric / Year", `Area (${smallUnit})`, `Area (${areaUnit})`, "Share / Context"],
    rows: [
      [
        "Baseline Tree Canopy (2000, ≥30%)",
        formatGeeSmallArea(forestArea2000 * 100, ctx.unitSystem, 1),
        formatGeeArea(forestArea2000, ctx.unitSystem, 2),
        `${((forestArea2000 / Math.max(0.01, ctx.areaSqKm)) * 100).toFixed(1)}% of ROI`,
      ],
      [
        "Cumulative Tree Cover Loss (2001–2024)",
        formatGeeSmallArea(totalLossHa, ctx.unitSystem, 1),
        formatGeeArea(totalLossKm2, ctx.unitSystem, 3),
        `${lossPctOfForest.toFixed(2)}% of 2000 canopy`,
      ],
      [
        "Recent 5-Year Loss (2020–2024)",
        formatGeeSmallArea(recent5YrLossHa, ctx.unitSystem, 1),
        formatGeeArea(recent5YrLossHa / 100, ctx.unitSystem, 3),
        "Recent deforestation pressure",
      ],
      [
        "Tree Cover Gain (2000–2012)",
        formatGeeSmallArea(gainArea * 100, ctx.unitSystem, 1),
        formatGeeArea(gainArea, ctx.unitSystem, 3),
        "Hansen confirmed canopy regrowth",
      ],
      ...recentRows.map((r) => [
        `Annual Loss — ${r.year}`,
        formatGeeSmallArea(r.ha, ctx.unitSystem, 1),
        formatGeeArea(r.km2, ctx.unitSystem, 4),
        r.year === peakYearEntry.year ? "Peak loss year" : "Annual clearance",
      ]),
    ],
  };

  const chartSeriesSlice = annualLoss.slice(-15);
  const maxAnnualSmall = chartSeriesSlice.reduce((m, r) => Math.max(m, r.ha * haScale), 0);
  const chartMax = Math.max(5, Math.ceil(maxAnnualSmall / 5) * 5);
  const chart: InlineChartBlock = {
    id: `chart-gee-forest-${Date.now()}`,
    title: `Annual Tree Cover Loss Trajectory (2010–2024) — ${ctx.regionName}`,
    chartType: "line",
    xAxisLabel: "Observation Year (Hansen GFC v1.12, ≥30% Canopy)",
    yAxisLabel: `Tree Cover Loss (${smallUnit})`,
    unitSuffix: ` ${smallUnit}`,
    minValue: 0,
    maxValue: chartMax,
    ticks: computeTicks(chartMax, 4),
    bars: chartSeriesSlice.map((r) => {
      const dispVal = Number((r.ha * haScale).toFixed(1));
      return {
        label: String(r.year),
        value: dispVal,
        displayValue: `${dispVal.toFixed(1)} ${smallUnit}`,
        color: "#DC2626",
        highlighted: r.year === peakYearEntry.year,
      };
    }),
    series: [
      {
        label: `Annual Tree Loss (${smallUnit})`,
        color: "#DC2626",
        points: chartSeriesSlice.map((r) => {
          const dispVal = Number((r.ha * haScale).toFixed(1));
          return {
            x: String(r.year),
            y: dispVal,
            displayValue: `${r.year}: ${dispVal.toFixed(1)} ${smallUnit}`,
          };
        }),
      },
    ],
    footnote: `Computed live on Google Earth Engine from UMD/hansen/global_forest_change_2024_v1_12 (${scale} m geodesic pixelArea, ≥30% baseline canopy).`,
  };

  const legend: LayerLegendEntry[] = [
    { label: "Early Loss (2001–2008)", color: "#FDE047" },
    { label: "Mid Loss (2009–2016)", color: "#F97316" },
    { label: "Recent Loss (2017–2021)", color: "#EF4444" },
    { label: "Latest Loss (2022–2024)", color: "#7F1D1D" },
  ];

  const layer: AnalysisMapLayer = {
    id: `layer-gee-forest-${Date.now()}`,
    name: `Hansen Forest Cover Loss (2001–2024) - ${ctx.regionName}`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.85,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend,
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    {
      label: "TOTAL FOREST LOSS",
      value: formatGeeSmallAreaVal(totalLossHa, ctx.unitSystem, 1),
      unit: smallUnit,
      description: `${lossPctOfForest.toFixed(2)}% of 2000 canopy`,
      accentColor: "#DC2626",
    },
    {
      label: "2000 BASELINE CANOPY",
      value: formatGeeAreaVal(forestArea2000, ctx.unitSystem, 2),
      unit: areaUnit,
      description: "Canopy density ≥ 30%",
      accentColor: "#397D49",
    },
    {
      label: "PEAK LOSS YEAR",
      value: peakYearEntry.ha > 0 ? String(peakYearEntry.year) : "None",
      unit: peakYearEntry.ha > 0 ? formatGeeSmallArea(peakYearEntry.ha, ctx.unitSystem, 1) : `0 ${smallUnit}`,
      description: "Highest single-year clearance",
      accentColor: "#EA580C",
    },
    {
      label: "RECENT 5-YR LOSS",
      value: formatGeeSmallAreaVal(recent5YrLossHa, ctx.unitSystem, 1),
      unit: smallUnit,
      description: "2020–2024 cumulative",
      accentColor: "#B91C1C",
    },
  ];

  const summaryParagraph = `Live Google Earth Engine deforestation analysis (UMD Hansen Global Forest Change v1.12, 2001–2024) across ${ctx.regionName} (${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)}) identified ${formatGeeArea(forestArea2000, ctx.unitSystem, 2)} of year-2000 baseline tree canopy (≥30% cover) and ${formatGeeSmallArea(totalLossHa, ctx.unitSystem, 1)} (${formatGeeArea(totalLossKm2, ctx.unitSystem, 3)}, ${lossPctOfForest.toFixed(2)}% of baseline canopy) of cumulative tree cover loss${peakYearEntry.ha > 0 ? `, peaking in ${peakYearEntry.year} (${formatGeeSmallArea(peakYearEntry.ha, ctx.unitSystem, 1)})` : ""}.`;

  const contextBullets = [
    {
      bold: "Satellite Deforestation Dataset:",
      text: `Evaluated 30 m Landsat-derived UMD/hansen/global_forest_change_2024_v1_12 across ${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)} using latitude-true ee.Image.pixelArea() aggregation masked to ≥30% baseline canopy.`,
    },
    {
      bold: "Recent Pressure & Regrowth:",
      text: `Recent 5-year loss (2020–2024) totaled ${formatGeeSmallArea(recent5YrLossHa, ctx.unitSystem, 1)} alongside ${formatGeeSmallArea(gainArea * 100, ctx.unitSystem, 1)} of confirmed canopy regrowth (2000–2012).`,
    },
  ];

  const closingParagraph = `Inspect the annual color-coded forest loss tiles in the Insights Viewer map (yellow = earlier loss, dark crimson = 2022–2024 clearance) or run /compose_insights to generate an EUDR/conservation report.`;
  const attributions = [
    "Google Earth Engine (UMD/hansen/global_forest_change_2024_v1_12)",
    "Hansen/UMD/Google/USGS/NASA Global Forest Change (30 m)",
  ];

  const report = composeGeoRetinaReport({
    title: `Forest Cover Loss & Deforestation — ${ctx.regionName}`,
    category: "FOREST & CONSERVATION · GEE",
    subtitle: `Live 30 m Hansen Global Forest Change v1.12 Assessment (${periodLabel})`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: `${scale} m · Landsat 2001–2024`,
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
    analysisType: "forest_loss",
    engine: "gee",
    title: `Forest Cover Loss — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `Hansen Global Forest Change Breakdown (${periodLabel}):`,
    table,
    contextHeading: "Deforestation drivers & satellite methodology",
    contextBullets,
    chart,
    closingParagraph,
    attributions,
    layer,
    kpis,
    report,
  };
}

// ============================================================================
// 2. Remote Sensing Flood Extent & Surface Water (JRC GSW v1.4 + Copernicus GLO-30)
// ============================================================================
export async function runGeeRemoteSensingFlood(
  ee: EeClient,
  geometry: EeObject,
  ctx: GeeRunContext
): Promise<AnalysisExecutionOutput | null> {
  const jrc = ee.Image("JRC/GSW1_4/GlobalSurfaceWater").clip(geometry);
  const dem = getGlobalDem30m(ee, geometry);
  const occurrence = jrc.select("occurrence").unmask(0);
  const maxExtent = jrc.select("max_extent").unmask(0);
  const scale = ctx.areaSqKm > 100 ? 60 : 30;
  const pxAreaKm2 = ee.Image.pixelArea().divide(1e6);

  const permWaterMask = occurrence.gte(75);
  const seasonalWaterMask = occurrence.gte(10).and(occurrence.lt(75));
  const episodicFloodMask = maxExtent.eq(1).and(occurrence.lt(10));

  const waterZonesImg = ee.Image.cat([
    pxAreaKm2.updateMask(permWaterMask).rename("perm"),
    pxAreaKm2.updateMask(seasonalWaterMask).rename("seasonal"),
    pxAreaKm2.updateMask(episodicFloodMask).rename("episodic"),
  ]);

  const [waterAreas, elevStats, mapMeta] = await Promise.all([
    eeEvaluate<{ perm?: number | null; seasonal?: number | null; episodic?: number | null } | null>(
      waterZonesImg.reduceRegion({
        reducer: ee.Reducer.sum(),
        geometry,
        scale,
        maxPixels: 1e9,
        bestEffort: true,
      }),
      26000
    ),
    eeEvaluate<Record<string, number | null>>(
      dem.reduceRegion({
        reducer: ee.Reducer.mean()
          .combine({ reducer2: ee.Reducer.min(), sharedInputs: true })
          .combine({ reducer2: ee.Reducer.percentile([15]), sharedInputs: true }),
        geometry,
        scale: 30,
        maxPixels: 1e9,
        bestEffort: true,
      }),
      25000
    ),
    eeGetMapId(
      occurrence.updateMask(maxExtent.eq(1)),
      { min: 1, max: 100, palette: ["#93C5FD", "#38BDF8", "#0284C7", "#1D4ED8", "#1E3A8A"] },
      20000
    ),
  ]);

  const permKm2 = Number((waterAreas?.perm || 0).toFixed(3));
  const seasonalKm2 = Number((waterAreas?.seasonal || 0).toFixed(3));
  const episodicKm2 = Number((waterAreas?.episodic || 0).toFixed(3));
  const totalFloodExtentKm2 = Number((permKm2 + seasonalKm2 + episodicKm2).toFixed(3));
  const floodSharePct = Number(((totalFloodExtentKm2 / Math.max(0.01, ctx.areaSqKm)) * 100).toFixed(2));
  const meanElev = typeof elevStats?.elevation_mean === "number" ? elevStats.elevation_mean : 0;
  const minElev = typeof elevStats?.elevation_min === "number" ? elevStats.elevation_min : 0;
  const p15Elev = typeof elevStats?.elevation_p15 === "number" ? elevStats.elevation_p15 : minElev;
  const periodLabel = "JRC 1984–2021 + Copernicus GLO-30";
  const areaUnit = geeAreaUnit(ctx.unitSystem);
  const areaFactor = ctx.unitSystem === "imperial" ? 0.386102 : 1;

  const table: DataTableBlock = {
    headers: ["Surface Water / Flood Zone", `Area (${areaUnit})`, "Share of ROI (%)", "Hydrological Regime"],
    rows: [
      ["Permanent Surface Water (≥75% occ.)", formatGeeArea(permKm2, ctx.unitSystem, 3), `${((permKm2 / Math.max(0.01, ctx.areaSqKm)) * 100).toFixed(2)}%`, "Rivers, lakes & reservoirs"],
      ["Seasonal Inundation (10–74% occ.)", formatGeeArea(seasonalKm2, ctx.unitSystem, 3), `${((seasonalKm2 / Math.max(0.01, ctx.areaSqKm)) * 100).toFixed(2)}%`, "Recurring floodplains & wetlands"],
      ["Episodic Flood Extent (<10% occ.)", formatGeeArea(episodicKm2, ctx.unitSystem, 3), `${((episodicKm2 / Math.max(0.01, ctx.areaSqKm)) * 100).toFixed(2)}%`, "Historic extreme inundation"],
      ["Total Historical Water Footprint", formatGeeArea(totalFloodExtentKm2, ctx.unitSystem, 3), `${floodSharePct.toFixed(2)}%`, "JRC maximum observed water extent"],
      ["Terrain Elevation (Min / P15 / Mean)", formatGeeElevation(minElev, ctx.unitSystem, 1), `${formatGeeElevation(p15Elev, ctx.unitSystem, 1)} (P15)`, `Mean ${formatGeeElevation(meanElev, ctx.unitSystem, 1)} ASL (GLO-30)`],
    ],
  };

  const permDisp = Number((permKm2 * areaFactor).toFixed(2));
  const seasDisp = Number((seasonalKm2 * areaFactor).toFixed(2));
  const episDisp = Number((episodicKm2 * areaFactor).toFixed(2));
  const totalDisp = Number((totalFloodExtentKm2 * areaFactor).toFixed(2));
  const chartMax = Math.max(
    1,
    Number((Math.max(permDisp, seasDisp, episDisp, totalDisp) * 1.2).toFixed(2))
  );
  const chart: InlineChartBlock = {
    id: `chart-gee-rsflood-${Date.now()}`,
    title: `Satellite Surface Water & Flood Extent — ${ctx.regionName}`,
    chartType: "histogram",
    xAxisLabel: "Inundation Zone Classification",
    yAxisLabel: `Area (${areaUnit})`,
    unitSuffix: ` ${areaUnit}`,
    maxValue: chartMax,
    ticks: computeTicks(chartMax, 4),
    bars: [
      { label: "Permanent", value: permDisp, displayValue: formatGeeArea(permKm2, ctx.unitSystem, 2), color: "#1E3A8A" },
      { label: "Seasonal", value: seasDisp, displayValue: formatGeeArea(seasonalKm2, ctx.unitSystem, 2), color: "#0284C7", highlighted: true },
      { label: "Episodic Flood", value: episDisp, displayValue: formatGeeArea(episodicKm2, ctx.unitSystem, 2), color: "#38BDF8" },
      { label: "Max Extent", value: totalDisp, displayValue: formatGeeArea(totalFloodExtentKm2, ctx.unitSystem, 2), color: "#6366F1" },
    ],
    footnote: `Computed live on Google Earth Engine from JRC Global Surface Water v1.4 (30 m) & Copernicus GLO-30 DEM.`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-rsflood-${Date.now()}`,
    name: `Satellite Flood & Surface Water (JRC) - ${ctx.regionName}`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.82,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend: [
      { label: "Episodic Flood (<10%)", color: "#93C5FD" },
      { label: "Seasonal Inundation (10–40%)", color: "#38BDF8" },
      { label: "Frequent Water (40–75%)", color: "#0284C7" },
      { label: "Permanent Water (≥75%)", color: "#1E3A8A" },
    ],
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    { label: "MAX FLOOD EXTENT", value: formatGeeAreaVal(totalFloodExtentKm2, ctx.unitSystem, 2), unit: areaUnit, description: `${floodSharePct.toFixed(2)}% of ROI`, accentColor: "#0284C7" },
    { label: "SEASONAL + EPISODIC", value: formatGeeAreaVal(seasonalKm2 + episodicKm2, ctx.unitSystem, 2), unit: areaUnit, description: "Dynamic flood zone", accentColor: "#38BDF8" },
    { label: "PERMANENT WATER", value: formatGeeAreaVal(permKm2, ctx.unitSystem, 2), unit: areaUnit, description: "≥75% occurrence", accentColor: "#1E3A8A" },
    { label: "MIN / MEAN ELEV", value: formatGeeElevation(minElev, ctx.unitSystem, 0), unit: `avg ${formatGeeElevation(meanElev, ctx.unitSystem, 0)}`, description: "Copernicus GLO-30 terrain", accentColor: "#6366F1" },
  ];

  const summaryParagraph = `Live Google Earth Engine remote sensing flood screening (JRC Global Surface Water v1.4 + Copernicus GLO-30 DEM) over ${ctx.regionName} (${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)}) mapped ${formatGeeArea(totalFloodExtentKm2, ctx.unitSystem, 3)} (${floodSharePct.toFixed(2)}% of ROI) of historical surface water extent, including ${formatGeeArea(seasonalKm2, ctx.unitSystem, 3)} of seasonal floodplain and ${formatGeeArea(episodicKm2, ctx.unitSystem, 3)} of episodic extreme inundation, with terrain elevation ranging from ${formatGeeElevation(minElev, ctx.unitSystem, 1)} to mean ${formatGeeElevation(meanElev, ctx.unitSystem, 1)} ASL.`;

  const contextBullets = [
    { bold: "Multi-Decade Satellite Archive:", text: "Derived from 38 years of Landsat observations in JRC/GSW1_4/GlobalSurfaceWater at 30 m resolution." },
    { bold: "Topographic Basin Floor:", text: `Lowest 15% of ROI terrain lies at or below ${formatGeeElevation(p15Elev, ctx.unitSystem, 1)} ASL (minimum ${formatGeeElevation(minElev, ctx.unitSystem, 1)}, global Copernicus GLO-30 DEM), defining preferential flood accumulation corridors.` },
  ];

  const closingParagraph = `Inspect the live JRC inundation occurrence raster in Insights Viewer or switch to 3D Terrain view to visualize flood zones against real topography.`;
  const attributions = [
    "Google Earth Engine (JRC/GSW1_4/GlobalSurfaceWater)",
    "ESA Copernicus Global Digital Elevation Model 30 m (COPERNICUS/DEM/GLO30)",
  ];

  const report = composeGeoRetinaReport({
    title: `Remote Sensing Flood Extent — ${ctx.regionName}`,
    category: "FLOOD & HYDROLOGY · GEE",
    subtitle: `Live 30 m JRC Global Surface Water & Copernicus GLO-30 Topographic Screening`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: `${scale} m · JRC v1.4 + GLO-30`,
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
    analysisType: "remote_sensing_flood",
    engine: "gee",
    title: `Remote Sensing Flood Extent — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `JRC Surface Water & Episodic Flood Breakdown for ${ctx.regionName}:`,
    table,
    contextHeading: "Hydrological remote sensing context",
    contextBullets,
    chart,
    closingParagraph,
    attributions,
    layer,
    kpis,
    report,
  };
}

// ============================================================================
// 3. Hydrological Flood Depth & Asset Exposure (MERIT Hydro HAND + Dynamic World)
// ============================================================================
export async function runGeePhysicsFloodExposure(
  ee: EeClient,
  geometry: EeObject,
  ctx: GeeRunContext
): Promise<AnalysisExecutionOutput | null> {
  const merit = ee.Image("MERIT/Hydro/v1_0_1").clip(geometry);
  const hand = merit.select("hnd"); // Height Above Nearest Drainage (meters)
  const scale = 90;
  const pxAreaKm2 = ee.Image.pixelArea().divide(1e6);

  const dwCol = ee
    .ImageCollection("GOOGLE/DYNAMICWORLD/V1")
    .filterBounds(geometry)
    .filterDate("2024-01-01", "2024-12-31");
  const dwCount = await eeEvaluate<number>(dwCol.size(), 12000).catch(() => 0);

  const extremeMask = hand.gte(0).and(hand.lt(2));
  const highMask = hand.gte(2).and(hand.lt(5));
  const moderateMask = hand.gte(5).and(hand.lt(10));
  const lowMask = hand.gte(10);

  const zoneBands: EeImage[] = [
    pxAreaKm2.updateMask(extremeMask).rename("ext"),
    pxAreaKm2.updateMask(highMask).rename("high"),
    pxAreaKm2.updateMask(moderateMask).rename("mod"),
    pxAreaKm2.updateMask(lowMask).rename("low"),
  ];
  if (dwCount && dwCount > 0) {
    const dwBuilt = dwCol.select("label").mode().eq(6).clip(geometry);
    zoneBands.push(
      pxAreaKm2.updateMask(extremeMask.or(highMask).and(dwBuilt)).rename("builtExp")
    );
  }

  const [zoneStats, mapMeta] = await Promise.all([
    eeEvaluate<Record<string, number | null> | null>(
      ee.Image.cat(zoneBands).reduceRegion({
        reducer: ee.Reducer.sum(),
        geometry,
        scale,
        maxPixels: 1e9,
        bestEffort: true,
      }),
      26000
    ),
    eeGetMapId(
      hand.clamp(0, 15),
      { min: 0, max: 15, palette: ["#7C3AED", "#DC2626", "#F97316", "#FACC15", "#22C55E"] },
      20000
    ),
  ]);

  const zExtreme = Number((zoneStats?.ext || 0).toFixed(3));
  const zHigh = Number((zoneStats?.high || 0).toFixed(3));
  const zMod = Number((zoneStats?.mod || 0).toFixed(3));
  const zLow = Number((zoneStats?.low || 0).toFixed(3));
  const builtExp = Number((zoneStats?.builtExp || 0).toFixed(3));
  const totalZone = Math.max(0.01, zExtreme + zHigh + zMod + zLow);
  const highRiskPct = Number((((zExtreme + zHigh) / totalZone) * 100).toFixed(1));
  const periodLabel = "MERIT Hydro HAND 90m + DW 2024";
  const areaUnit = geeAreaUnit(ctx.unitSystem);

  const table: DataTableBlock = {
    headers: ["HAND Flood Depth Proxy Band", `Area (${areaUnit})`, "Share (%)", "Risk Tier"],
    rows: [
      ["HAND 0–2 m (Extreme Depth Proxy)", formatGeeArea(zExtreme, ctx.unitSystem, 3), `${((zExtreme / totalZone) * 100).toFixed(1)}%`, "Severe fluvial/pluvial inundation"],
      ["HAND 2–5 m (High Depth Proxy)", formatGeeArea(zHigh, ctx.unitSystem, 3), `${((zHigh / totalZone) * 100).toFixed(1)}%`, "100-yr floodplain corridor"],
      ["HAND 5–10 m (Moderate)", formatGeeArea(zMod, ctx.unitSystem, 3), `${((zMod / totalZone) * 100).toFixed(1)}%`, "Low-lying terrace / secondary runoff"],
      ["HAND ≥10 m (Low / Upland)", formatGeeArea(zLow, ctx.unitSystem, 3), `${((zLow / totalZone) * 100).toFixed(1)}%`, "Elevated / minimal fluvial risk"],
      [
        "Exposed Built-Up Assets (HAND <5 m)",
        dwCount ? formatGeeArea(builtExp, ctx.unitSystem, 3) : "No DW coverage",
        dwCount ? `${((builtExp / Math.max(0.01, ctx.areaSqKm)) * 100).toFixed(2)}% of ROI` : "—",
        "Dynamic World Built intersecting high flood zone",
      ],
    ],
  };

  const chartMax = Math.max(20, Math.ceil((Math.max(zExtreme, zHigh, zMod, zLow) / totalZone) * 100 / 10) * 10);
  const chart: InlineChartBlock = {
    id: `chart-gee-hand-${Date.now()}`,
    title: `Hydrological Flood Susceptibility (HAND Zones) — ${ctx.regionName}`,
    chartType: "histogram",
    xAxisLabel: "Height Above Nearest Drainage (HAND)",
    yAxisLabel: "ROI Share (%)",
    unitSuffix: "%",
    maxValue: chartMax,
    ticks: computeTicks(chartMax, 4),
    bars: [
      { label: "0–2m Extreme", value: Number(((zExtreme / totalZone) * 100).toFixed(1)), displayValue: `${((zExtreme / totalZone) * 100).toFixed(1)}%`, color: "#7C3AED", highlighted: true },
      { label: "2–5m High", value: Number(((zHigh / totalZone) * 100).toFixed(1)), displayValue: `${((zHigh / totalZone) * 100).toFixed(1)}%`, color: "#DC2626" },
      { label: "5–10m Mod.", value: Number(((zMod / totalZone) * 100).toFixed(1)), displayValue: `${((zMod / totalZone) * 100).toFixed(1)}%`, color: "#F97316" },
      { label: "≥10m Low", value: Number(((zLow / totalZone) * 100).toFixed(1)), displayValue: `${((zLow / totalZone) * 100).toFixed(1)}%`, color: "#22C55E" },
    ],
    footnote: `Computed live on Google Earth Engine using MERIT/Hydro/v1_0_1 (90 m HAND) + Google Dynamic World V1 urban exposure.`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-hand-${Date.now()}`,
    name: `Hydrological Flood Exposure (MERIT HAND) - ${ctx.regionName}`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.8,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend: [
      { label: "Extreme (HAND 0–2 m)", color: "#7C3AED" },
      { label: "High (2–5 m)", color: "#DC2626" },
      { label: "Moderate (5–10 m)", color: "#F97316" },
      { label: "Low (>10 m)", color: "#22C55E" },
    ],
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    { label: "HIGH FLOOD ZONE", value: `${highRiskPct.toFixed(1)}%`, unit: formatGeeArea(zExtreme + zHigh, ctx.unitSystem, 2), description: "HAND < 5 m terrain", accentColor: "#DC2626" },
    { label: "EXPOSED BUILT AREA", value: dwCount ? formatGeeAreaVal(builtExp, ctx.unitSystem, 2) : "N/A", unit: areaUnit, description: "Urban footprint in HAND < 5 m", accentColor: "#7C3AED" },
    { label: "EXTREME ZONE (<2m)", value: formatGeeAreaVal(zExtreme, ctx.unitSystem, 2), unit: areaUnit, description: "Immediate drainage floor", accentColor: "#9333EA" },
    { label: "MODEL SCALE", value: "90 m", unit: "MERIT Hydro", description: "Hydrologically conditioned DEM", accentColor: "#2563EB" },
  ];

  const summaryParagraph = `Live Google Earth Engine hydrological flood exposure modeling (MERIT Hydro v1.0.1 HAND + Dynamic World 2024 urban mask) across ${ctx.regionName} (${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)}) shows ${highRiskPct.toFixed(1)}% of terrain (${formatGeeArea(zExtreme + zHigh, ctx.unitSystem, 2)}) lies within 5 meters of nearest drainage channels (HAND < 5 m)${dwCount ? `, intersecting ${formatGeeArea(builtExp, ctx.unitSystem, 3)} of built-up urban infrastructure` : ""}.`;

  const contextBullets = [
    { bold: "Physics-Based HAND Proxy:", text: "Height Above Nearest Drainage (MERIT Hydro v1.0.1) normalizes terrain elevation relative to local river networks to delineate flood depth hazard zones without artificial radial grids." },
    { bold: "Built-Up Asset Exposure:", text: dwCount ? `Cross-tabulating HAND < 5 m against 2024 Dynamic World Built Area identifies ${formatGeeArea(builtExp, ctx.unitSystem, 3)} of potentially exposed urban structures and transport corridors.` : "Dynamic World 2024 coverage was unavailable for this high-latitude/cloud-obscured ROI; terrain HAND zones remain fully computed." },
  ];

  const closingParagraph = `Overlay the MERIT Hydro HAND raster with 3D Terrain mode in Insights Viewer to inspect vulnerable valley floors and built-up corridors.`;
  const attributions = [
    "Google Earth Engine (MERIT/Hydro/v1_0_1 Height Above Nearest Drainage)",
    "Google Dynamic World V1 (2024 Built-Up Exposure Mask)",
  ];

  const report = composeGeoRetinaReport({
    title: `Hydrological Flood Depth & Asset Exposure — ${ctx.regionName}`,
    category: "FLOOD EXPOSURE & INFRASTRUCTURE · GEE",
    subtitle: `Live MERIT Hydro HAND Flood Hazard Zones & Built-Up Exposure`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: "90 m MERIT Hydro + 10 m DW Built",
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
    analysisType: "physics_flood_exposure",
    engine: "gee",
    title: `Flood Depth & Exposure — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `MERIT Hydro HAND Flood Depth Proxy & Exposure for ${ctx.regionName}:`,
    table,
    contextHeading: "Hydrological modeling methodology",
    contextBullets,
    chart,
    closingParagraph,
    attributions,
    layer,
    kpis,
    report,
  };
}

// ============================================================================
// 4. Ecosystem Restoration Trajectory (MODIS MOD13Q1 Multi-Year NDVI 2018–2024)
// ============================================================================
export async function runGeeRestorationTrajectory(
  ee: EeClient,
  geometry: EeObject,
  ctx: GeeRunContext
): Promise<AnalysisExecutionOutput | null> {
  const years = [2018, 2019, 2020, 2021, 2022, 2023, 2024];
  const maskModisQa = (img: EeImage): EeImage => {
    // SummaryQA: 0 = Good data, 1 = Marginal data, 2 = Snow/Ice, 3 = Cloudy
    const qa = img.select("SummaryQA");
    return img.select("NDVI").updateMask(qa.lte(1));
  };

  const annualImages = years.map((yr) =>
    ee
      .ImageCollection("MODIS/061/MOD13Q1")
      .filterBounds(geometry)
      .filterDate(`${yr}-01-01`, `${yr}-12-31`)
      .map(maskModisQa)
      .mean()
      .multiply(0.0001)
      .rename(`y_${yr}`)
      .clip(geometry)
  );

  const annualStats = await eeEvaluate<Record<string, number | null> | null>(
    ee.Image.cat(annualImages).reduceRegion({
      reducer: ee.Reducer.mean(),
      geometry,
      scale: 250,
      maxPixels: 1e9,
      bestEffort: true,
    }),
    28000
  ).catch(() => null);

  const validSeries = years
    .map((year, idx) => ({ year, idx, ndvi: annualStats?.[`y_${year}`] ?? null }))
    .filter(
      (pt): pt is { year: number; idx: number; ndvi: number } =>
        typeof pt.ndvi === "number" && Number.isFinite(pt.ndvi)
    );

  if (validSeries.length < 2) return null;

  const first = validSeries[0];
  const last = validSeries[validSeries.length - 1];
  const netDelta = Number((last.ndvi - first.ndvi).toFixed(4));
  // Ordinary least-squares slope (ΔNDVI / year)
  const n = validSeries.length;
  const meanX = validSeries.reduce((s, p) => s + p.year, 0) / n;
  const meanY = validSeries.reduce((s, p) => s + p.ndvi, 0) / n;
  const num = validSeries.reduce((s, p) => s + (p.year - meanX) * (p.ndvi - meanY), 0);
  const den = validSeries.reduce((s, p) => s + (p.year - meanX) ** 2, 0) || 1;
  const slopePerYear = Number((num / den).toFixed(4));
  const trendLabel =
    slopePerYear >= 0.005
      ? "Positive Greening / Recovery"
      : slopePerYear <= -0.005
      ? "Declining / Browning"
      : "Stable Canopy Trajectory";

  // Delta map aligned to the exact first and last valid observation years
  const deltaImg = annualImages[last.idx].subtract(annualImages[first.idx]).clip(geometry);
  const mapMeta = await eeGetMapId(
    deltaImg,
    { min: -0.15, max: 0.15, palette: ["#991B1B", "#F97316", "#FEF08A", "#4ADE80", "#15803D"] },
    20000
  );

  const periodLabel = `${first.year} to ${last.year}`;

  const table: DataTableBlock = {
    headers: ["Observation Year", "Mean MODIS NDVI", "Δ vs Baseline", "Ecological Signal"],
    rows: validSeries.map((pt) => {
      const diff = pt.ndvi - first.ndvi;
      return [
        String(pt.year),
        pt.ndvi.toFixed(3),
        `${diff >= 0 ? "+" : ""}${diff.toFixed(3)}`,
        pt.ndvi >= 0.6 ? "Dense healthy canopy" : pt.ndvi >= 0.35 ? "Moderate vegetation" : "Sparse / urban cover",
      ];
    }),
  };

  const maxNdvi = validSeries.reduce((m, p) => Math.max(m, p.ndvi), 0.1);
  const minNdvi = validSeries.reduce((m, p) => Math.min(m, p.ndvi), 1);
  const chartMin = Math.max(0, Number((Math.floor(minNdvi * 10) / 10 - 0.1).toFixed(1)));
  const chartMax = Math.min(1, Number((Math.ceil(maxNdvi * 10) / 10 + 0.1).toFixed(1)));
  const ticks = Array.from(
    new Set([
      chartMin,
      Number((chartMin + (chartMax - chartMin) * 0.25).toFixed(2)),
      Number((chartMin + (chartMax - chartMin) * 0.5).toFixed(2)),
      Number((chartMin + (chartMax - chartMin) * 0.75).toFixed(2)),
      chartMax,
    ])
  );

  const chart: InlineChartBlock = {
    id: `chart-gee-restore-${Date.now()}`,
    title: `Multi-Year Ecosystem NDVI Trajectory (${periodLabel}) — ${ctx.regionName}`,
    chartType: "line",
    xAxisLabel: "Year (MODIS MOD13Q1 250 m, QA-Filtered)",
    yAxisLabel: "Mean NDVI",
    unitSuffix: "",
    minValue: chartMin,
    maxValue: chartMax,
    ticks,
    bars: validSeries.map((pt) => ({
      label: String(pt.year),
      value: Number(pt.ndvi.toFixed(3)),
      displayValue: pt.ndvi.toFixed(3),
      color: "#15803D",
    })),
    series: [
      {
        label: "Mean Annual NDVI",
        color: "#15803D",
        points: validSeries.map((pt) => ({
          x: String(pt.year),
          y: Number(pt.ndvi.toFixed(3)),
          displayValue: `${pt.year}: ${pt.ndvi.toFixed(3)}`,
        })),
      },
    ],
    footnote: `Computed live on Google Earth Engine from SummaryQA-filtered MODIS/061/MOD13Q1 (250 m 16-day NDVI). Linear slope: ${slopePerYear >= 0 ? "+" : ""}${slopePerYear.toFixed(4)} NDVI/yr.`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-restore-${Date.now()}`,
    name: `Restoration NDVI Change (${first.year}→${last.year}) - ${ctx.regionName}`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.82,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend: [
      { label: "Degradation (-0.15 ΔNDVI)", color: "#991B1B" },
      { label: "Slight Decline (-0.05)", color: "#F97316" },
      { label: "Stable (0.00)", color: "#FEF08A" },
      { label: "Recovery (+0.05)", color: "#4ADE80" },
      { label: "Strong Greening (+0.15)", color: "#15803D" },
    ],
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    { label: "TREND CLASSIFICATION", value: slopePerYear >= 0 ? `+${(slopePerYear * 100).toFixed(2)}` : `${(slopePerYear * 100).toFixed(2)}`, unit: "×10⁻² / yr", description: trendLabel, accentColor: slopePerYear >= 0 ? "#15803D" : "#DC2626" },
    { label: `NET ΔNDVI (${first.year}→${last.year})`, value: `${netDelta >= 0 ? "+" : ""}${netDelta.toFixed(3)}`, description: `${first.ndvi.toFixed(3)} → ${last.ndvi.toFixed(3)}`, accentColor: "#16A34A" },
    { label: `${last.year} MEAN NDVI`, value: last.ndvi.toFixed(3), unit: "MODIS 250m", description: "Latest annual greenness", accentColor: "#397D49" },
    { label: "YEARS ANALYZED", value: String(validSeries.length), unit: periodLabel, description: "MODIS/061/MOD13Q1", accentColor: "#0284C7" },
  ];

  const summaryParagraph = `Live Google Earth Engine ecosystem restoration trajectory analysis (SummaryQA-filtered MODIS MOD13Q1 250 m NDVI, ${periodLabel}) across ${ctx.regionName} shows a ${trendLabel.toLowerCase()} with mean NDVI moving from ${first.ndvi.toFixed(3)} in ${first.year} to ${last.ndvi.toFixed(3)} in ${last.year} (net change ${netDelta >= 0 ? "+" : ""}${netDelta.toFixed(3)}, OLS slope ${slopePerYear >= 0 ? "+" : ""}${slopePerYear.toFixed(4)} NDVI/yr).`;

  const contextBullets = [
    { bold: "Multi-Year Satellite Time-Series:", text: `Aggregated cloud/snow-filtered 16-day MODIS/061/MOD13Q1 vegetation composites (SummaryQA ≤ 1) across ${validSeries.length} full years (${periodLabel}) at 250 m resolution.` },
    { bold: "Spatial Greening vs. Browning Map:", text: "Green raster zones highlight measurable canopy recovery or reforestation gains; orange-red pixels flag localized clearing or moisture stress." },
  ];

  const closingParagraph = `Inspect the ΔNDVI restoration raster in Insights Viewer to verify intervention plots and export the multi-year trajectory chart via /compose_insights.`;
  const attributions = [
    "Google Earth Engine (MODIS/061/MOD13Q1 Terra Vegetation Indices 250 m)",
    "NASA LP DAAC MODIS Collection 6.1",
  ];

  const report = composeGeoRetinaReport({
    title: `Ecosystem Restoration Trajectory — ${ctx.regionName}`,
    category: "RESTORATION & BIODIVERSITY · GEE",
    subtitle: `Live MODIS 250 m Multi-Year NDVI Recovery & Trend Analysis (${periodLabel})`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: "250 m · MODIS MOD13Q1",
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
    analysisType: "restoration_trajectory",
    engine: "gee",
    title: `Restoration Trajectory — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `Annual MODIS NDVI Trajectory for ${ctx.regionName} (${periodLabel}):`,
    table,
    contextHeading: "Restoration monitoring methodology",
    contextBullets,
    chart,
    closingParagraph,
    attributions,
    layer,
    kpis,
    report,
  };
}

// ============================================================================
// 5. Vegetation Health & Canopy Stress (Sentinel-2 SR Harmonized NDVI / NDMI)
// ============================================================================
export async function runGeeVegetationMonitoring(
  ee: EeClient,
  geometry: EeObject,
  ctx: GeeRunContext
): Promise<AnalysisExecutionOutput | null> {
  const s2 = ee
    .ImageCollection("COPERNICUS/S2_SR_HARMONIZED")
    .filterBounds(geometry)
    .filterDate(ctx.startDate, ctx.endDate)
    .filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", 35));

  const sceneCount = await eeEvaluate<number>(s2.size(), 15000);
  if (!sceneCount || sceneCount <= 0) return null;

  const maskS2 = (img: EeImage): EeImage => {
    const scl = img.select("SCL");
    // Mask No Data (0), Saturated/Defective (1), Cloud Shadows (3), Cloud Med/High (8,9), Thin Cirrus (10), Snow/Ice (11)
    const clear = scl
      .neq(0)
      .and(scl.neq(1))
      .and(scl.neq(3))
      .and(scl.neq(8))
      .and(scl.neq(9))
      .and(scl.neq(10))
      .and(scl.neq(11));
    return img.updateMask(clear);
  };

  const composite = s2.map(maskS2).median().clip(geometry);
  const ndvi = composite.normalizedDifference(["B8", "B4"]).rename("NDVI");
  const ndmi = composite.normalizedDifference(["B8", "B11"]).rename("NDMI");
  const scale = ctx.areaSqKm > 80 ? 30 : 20;

  // Classify canopy vigor tiers: 0=Non-veg (<0.2), 1=Sparse/Stressed (0.2-0.4), 2=Moderate (0.4-0.6), 3=Dense Healthy (>=0.6)
  const tierImg = ee
    .Image(0)
    .add(ndvi.gte(0.2))
    .add(ndvi.gte(0.4))
    .add(ndvi.gte(0.6))
    .rename("tier")
    .clip(geometry);

  const [vegStats, tierHist, mapMeta] = await Promise.all([
    eeEvaluate<Record<string, number | null>>(
      ee.Image.cat([ndvi, ndmi]).reduceRegion({
        reducer: ee.Reducer.mean()
          .combine({ reducer2: ee.Reducer.min(), sharedInputs: true })
          .combine({ reducer2: ee.Reducer.max(), sharedInputs: true })
          .combine({ reducer2: ee.Reducer.percentile([10, 90]), sharedInputs: true }),
        geometry,
        scale,
        maxPixels: 1e9,
        bestEffort: true,
      }),
      26000
    ),
    eeEvaluate<Record<string, number> | null>(
      tierImg
        .reduceRegion({
          reducer: ee.Reducer.frequencyHistogram(),
          geometry,
          scale,
          tileScale: 4,
          maxPixels: 1e9,
          bestEffort: true,
        })
        .get("tier"),
      26000
    ),
    eeGetMapId(
      ndvi,
      { min: 0.0, max: 0.85, palette: ["#94A3B8", "#FDE047", "#86EFAC", "#22C55E", "#14532D"] },
      20000
    ),
  ]);

  const meanNdvi = typeof vegStats?.NDVI_mean === "number" ? vegStats.NDVI_mean : null;
  if (meanNdvi === null) return null;
  const p10Ndvi = typeof vegStats?.NDVI_p10 === "number" ? vegStats.NDVI_p10 : 0;
  const p90Ndvi = typeof vegStats?.NDVI_p90 === "number" ? vegStats.NDVI_p90 : meanNdvi;
  const meanNdmi = typeof vegStats?.NDMI_mean === "number" ? vegStats.NDMI_mean : null;

  const totalPx = Object.values(tierHist ?? {}).reduce((s, n) => s + Number(n || 0), 0) || 1;
  const pctFor = (k: string) => Number((((Number(tierHist?.[k] || 0)) / totalPx) * 100).toFixed(1));
  const tiers = [
    { label: "Dense Healthy (≥0.6)", pct: pctFor("3"), color: "#14532D" },
    { label: "Moderate (0.4–0.6)", pct: pctFor("2"), color: "#22C55E" },
    { label: "Sparse / Stressed (0.2–0.4)", pct: pctFor("1"), color: "#EAB308" },
    { label: "Non-Vegetated (<0.2)", pct: pctFor("0"), color: "#94A3B8" },
  ];
  const periodLabel = `${ctx.startDate} to ${ctx.endDate}`;

  const table: DataTableBlock = {
    headers: ["Vegetation Health Metric", "Measured Value", "Interpretation"],
    rows: [
      ["Mean Sentinel-2 NDVI", meanNdvi.toFixed(3), meanNdvi >= 0.5 ? "Vigorous green canopy" : meanNdvi >= 0.3 ? "Moderate mixed vegetation" : "Sparse / urban dominated"],
      ["Canopy P10 / P90 NDVI", `${p10Ndvi.toFixed(3)} / ${p90Ndvi.toFixed(3)}`, "Spatial vigor spread across ROI"],
      ...(meanNdmi !== null
        ? [["Mean Canopy Moisture (NDMI)", meanNdmi.toFixed(3), meanNdmi < 0 ? "Dry / water-stressed foliage" : "Adequate foliar moisture"]]
        : []),
      ...tiers.map((t) => [t.label, `${t.pct.toFixed(1)}%`, formatGeeArea((t.pct / 100) * ctx.areaSqKm, ctx.unitSystem, 2)]),
    ],
  };

  const chartMax = Math.max(40, Math.ceil(Math.max(...tiers.map((t) => t.pct)) / 10) * 10);
  const chart: InlineChartBlock = {
    id: `chart-gee-veg-${Date.now()}`,
    title: `Sentinel-2 Canopy Vigor Distribution — ${ctx.regionName} (${periodLabel})`,
    chartType: "histogram",
    xAxisLabel: "NDVI Vigor Class",
    yAxisLabel: "Share of ROI (%)",
    unitSuffix: "%",
    maxValue: chartMax,
    ticks: computeTicks(chartMax, 4),
    bars: [
      { label: "Non-Veg <0.2", value: tiers[3].pct, displayValue: `${tiers[3].pct}%`, color: "#94A3B8" },
      { label: "Stressed 0.2–.4", value: tiers[2].pct, displayValue: `${tiers[2].pct}%`, color: "#EAB308" },
      { label: "Moderate .4–.6", value: tiers[1].pct, displayValue: `${tiers[1].pct}%`, color: "#22C55E" },
      { label: "Dense ≥0.6", value: tiers[0].pct, displayValue: `${tiers[0].pct}%`, color: "#14532D", highlighted: true },
    ],
    footnote: `Computed live on Google Earth Engine from ${sceneCount} cloud/snow-masked Copernicus Sentinel-2 SR scenes (${scale} m).`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-veg-${Date.now()}`,
    name: `Sentinel-2 NDVI Vegetation Health - ${ctx.regionName} (${periodLabel})`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.82,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend: tiers.map((t) => ({ label: `${t.label} (${t.pct}%)`, color: t.color })),
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    { label: "MEAN NDVI", value: meanNdvi.toFixed(3), unit: "Sentinel-2", description: `${sceneCount} clear scenes`, accentColor: "#22C55E" },
    { label: "DENSE CANOPY", value: `${tiers[0].pct.toFixed(1)}%`, unit: "NDVI ≥ 0.6", description: formatGeeArea((tiers[0].pct / 100) * ctx.areaSqKm, ctx.unitSystem, 2), accentColor: "#14532D" },
    { label: "MEAN NDMI", value: meanNdmi !== null ? meanNdmi.toFixed(3) : "N/A", unit: "Moisture", description: meanNdmi !== null && meanNdmi < 0 ? "Dry stress signal" : "Healthy water status", accentColor: "#0284C7" },
    { label: "STRESSED SHARE", value: `${tiers[2].pct.toFixed(1)}%`, unit: "0.2–0.4 NDVI", description: "Priority monitoring area", accentColor: "#EAB308" },
  ];

  const summaryParagraph = `Live Google Earth Engine vegetation monitoring (Copernicus Sentinel-2 SR, ${sceneCount} cloud/snow-masked scenes, ${periodLabel}) over ${ctx.regionName} measured a mean NDVI of ${meanNdvi.toFixed(3)}${meanNdmi !== null ? ` and canopy moisture index (NDMI) of ${meanNdmi.toFixed(3)}` : ""}, with ${tiers[0].pct.toFixed(1)}% dense healthy canopy (NDVI ≥ 0.6) and ${tiers[2].pct.toFixed(1)}% sparse or potentially stressed vegetation (0.2–0.4).`;

  const contextBullets = [
    { bold: "SCL Cloud-Masked Optical Composite:", text: `Evaluated ${sceneCount} Sentinel-2 L2A scenes with Scene Classification Layer masking for no-data, saturated pixels, cloud shadows, cirrus, clouds, and snow/ice.` },
    { bold: "Canopy Moisture Coupling:", text: meanNdmi !== null ? `Normalized Difference Moisture Index (B8/B11) averaged ${meanNdmi.toFixed(3)}, enabling early drought and foliar stress detection.` : `NDVI spans from ${p10Ndvi.toFixed(3)} (10th percentile) to ${p90Ndvi.toFixed(3)} (90th percentile).` },
  ];

  const closingParagraph = `Inspect the high-resolution Sentinel-2 NDVI surface in Insights Viewer or schedule monthly vegetation monitoring via Tasks.`;
  const attributions = [
    "Google Earth Engine (COPERNICUS/S2_SR_HARMONIZED 10–20 m)",
    "ESA Copernicus Sentinel-2 L2A Surface Reflectance",
  ];

  const report = composeGeoRetinaReport({
    title: `Vegetation Health & Canopy Monitoring — ${ctx.regionName}`,
    category: "VEGETATION & AGRICULTURE · GEE",
    subtitle: `Live Sentinel-2 NDVI & NDMI Foliar Condition Assessment (${periodLabel})`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: `${scale} m · ${sceneCount} Sentinel-2 scenes`,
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
    analysisType: "vegetation_monitoring",
    engine: "gee",
    title: `Vegetation Monitoring — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `Sentinel-2 Vegetation Health & Moisture Indicators (${periodLabel}):`,
    table,
    contextHeading: "Optical remote sensing methodology",
    contextBullets,
    chart,
    closingParagraph,
    attributions,
    layer,
    kpis,
    report,
  };
}

// ============================================================================
// 6. Wildfire Susceptibility (Sentinel-2 SCL + NDMI Dryness + FIRMS + GLO-30 Slope)
// ============================================================================
export async function runGeeWildfireSusceptibility(
  ee: EeClient,
  geometry: EeObject,
  ctx: GeeRunContext
): Promise<AnalysisExecutionOutput | null> {
  const s2 = ee
    .ImageCollection("COPERNICUS/S2_SR_HARMONIZED")
    .filterBounds(geometry)
    .filterDate(ctx.startDate, ctx.endDate)
    .filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", 40));

  const s2Count = await eeEvaluate<number>(s2.size(), 15000);
  if (!s2Count || s2Count <= 0) return null;

  const maskS2 = (img: EeImage): EeImage => {
    const scl = img.select("SCL");
    // Mask No Data (0), Saturated/Defective (1), Cloud Shadows (3), Cloud Med/High (8,9), Thin Cirrus (10), Snow/Ice (11)
    const clear = scl
      .neq(0)
      .and(scl.neq(1))
      .and(scl.neq(3))
      .and(scl.neq(8))
      .and(scl.neq(9))
      .and(scl.neq(10))
      .and(scl.neq(11));
    return img.updateMask(clear);
  };

  const comp = s2.map(maskS2).median().clip(geometry);
  const ndvi = comp.normalizedDifference(["B8", "B4"]);
  const ndmi = comp.normalizedDifference(["B8", "B11"]);
  const slope = ee.Terrain.slope(getGlobalDem30m(ee, geometry)).clip(geometry);

  // Live FIRMS thermal anomalies over a valid 3-year lookback ending at ctx.endDate (safe for pre-2022 queries)
  const firmsEnd =
    ctx.endDate && /^\d{4}-\d{2}-\d{2}$/.test(ctx.endDate) && ctx.endDate >= "2001-01-01"
      ? ctx.endDate
      : "2024-12-31";
  const firmsEndYear = Math.max(2001, Number(firmsEnd.slice(0, 4)) || 2024);
  const firmsStart = `${Math.max(2001, firmsEndYear - 2)}-01-01`;
  const firmsWindowLabel = `${firmsStart.slice(0, 4)}–${firmsEnd.slice(0, 4)}`;

  const firmsCol = ee
    .ImageCollection("FIRMS")
    .filterBounds(geometry)
    .filterDate(firmsStart, firmsEnd)
    .select("T21");
  const firmsSceneCount = await eeEvaluate<number>(firmsCol.size(), 12000).catch(() => 0);

  // Gate dryness by vegetated fuel presence (NDVI > 0.15) so bare concrete/water don't score fake dryness hazard
  const fuelMask = ndvi.gt(0.15);
  const vegFuel = ndvi.clamp(0, 0.7).divide(0.7);
  const dryness = ee.Image(0.35).subtract(ndmi).clamp(0, 0.7).divide(0.7).multiply(fuelMask);
  const slopeFactor = slope.clamp(0, 35).divide(35).multiply(fuelMask);

  const fireRiskIndex = vegFuel
    .multiply(45)
    .add(dryness.multiply(40))
    .add(slopeFactor.multiply(15))
    .clamp(0, 100)
    .rename("fire_risk")
    .clip(geometry);

  const riskTier = ee
    .Image(0)
    .add(fireRiskIndex.gte(30))
    .add(fireRiskIndex.gte(55))
    .add(fireRiskIndex.gte(75))
    .rename("tier")
    .clip(geometry);

  const scale = ctx.areaSqKm > 100 ? 60 : 30;
  const firmsHotspotPixelsExpr =
    firmsSceneCount > 0
      ? firmsCol
          .max()
          .gt(300)
          .clip(geometry)
          .reduceRegion({
            reducer: ee.Reducer.sum(),
            geometry,
            scale: 1000,
            maxPixels: 1e8,
            bestEffort: true,
          })
          .get("T21")
      : null;

  const [stats, firmsHotspotPx, tierHist, mapMeta] = await Promise.all([
    eeEvaluate<Record<string, number | null>>(
      fireRiskIndex.reduceRegion({
        reducer: ee.Reducer.mean()
          .combine({ reducer2: ee.Reducer.max(), sharedInputs: true })
          .combine({ reducer2: ee.Reducer.percentile([90]), sharedInputs: true }),
        geometry,
        scale,
        maxPixels: 1e9,
        bestEffort: true,
      }),
      26000
    ),
    firmsHotspotPixelsExpr
      ? eeEvaluate<number | null>(firmsHotspotPixelsExpr, 18000).catch(() => 0)
      : Promise.resolve(0),
    eeEvaluate<Record<string, number> | null>(
      riskTier
        .reduceRegion({
          reducer: ee.Reducer.frequencyHistogram(),
          geometry,
          scale,
          tileScale: 4,
          maxPixels: 1e9,
          bestEffort: true,
        })
        .get("tier"),
      26000
    ),
    eeGetMapId(
      fireRiskIndex,
      { min: 10, max: 85, palette: ["#22C55E", "#FACC15", "#F97316", "#DC2626", "#7F1D1D"] },
      20000
    ),
  ]);

  const meanRisk = typeof stats?.fire_risk_mean === "number" ? stats.fire_risk_mean : null;
  if (meanRisk === null) return null;
  const p90Risk = typeof stats?.fire_risk_p90 === "number" ? stats.fire_risk_p90 : meanRisk;
  const maxRisk = typeof stats?.fire_risk_max === "number" ? stats.fire_risk_max : p90Risk;
  const activeFireCells = Math.max(0, Math.round(Number(firmsHotspotPx || 0)));

  const totalPx = Object.values(tierHist ?? {}).reduce((s, n) => s + Number(n || 0), 0) || 1;
  const pctFor = (k: string) => Number((((Number(tierHist?.[k] || 0)) / totalPx) * 100).toFixed(1));
  const lowPct = pctFor("0");
  const modPct = pctFor("1");
  const highPct = pctFor("2");
  const extPct = pctFor("3");
  const highPlusExtPct = Number((highPct + extPct).toFixed(1));
  const severity =
    meanRisk >= 65 ? "High" : meanRisk >= 45 ? "Elevated" : meanRisk >= 28 ? "Moderate" : "Low";
  const periodLabel = `${ctx.startDate} to ${ctx.endDate}`;

  const table: DataTableBlock = {
    headers: ["Wildfire Susceptibility Metric", "Value", "Assessment"],
    rows: [
      ["Mean Susceptibility Index (0–100)", `${meanRisk.toFixed(1)} / 100`, `${severity} composite fire hazard`],
      ["90th Percentile Hotspot Index", `${p90Risk.toFixed(1)} / 100`, `Peak ${maxRisk.toFixed(1)} / 100`],
      ["High + Extreme Risk Area (≥55)", `${highPlusExtPct.toFixed(1)}%`, formatGeeArea((highPlusExtPct / 100) * ctx.areaSqKm, ctx.unitSystem, 2)],
      ["Moderate Risk Area (30–55)", `${modPct.toFixed(1)}%`, formatGeeArea((modPct / 100) * ctx.areaSqKm, ctx.unitSystem, 2)],
      ["Low Risk Area (<30)", `${lowPct.toFixed(1)}%`, formatGeeArea((lowPct / 100) * ctx.areaSqKm, ctx.unitSystem, 2)],
      [`NASA FIRMS Hotspot Detections (1 km, ${firmsWindowLabel})`, `${activeFireCells} cells`, activeFireCells > 0 ? "Historical thermal anomalies inside ROI" : "No active thermal anomalies >300 K in ROI"],
    ],
  };

  const chartMax = Math.max(40, Math.ceil(Math.max(lowPct, modPct, highPct, extPct) / 10) * 10);
  const chart: InlineChartBlock = {
    id: `chart-gee-fire-${Date.now()}`,
    title: `Wildfire Susceptibility Distribution — ${ctx.regionName} (${periodLabel})`,
    chartType: "histogram",
    xAxisLabel: "Composite Wildfire Risk Band",
    yAxisLabel: "Share of ROI (%)",
    unitSuffix: "%",
    maxValue: chartMax,
    ticks: computeTicks(chartMax, 4),
    bars: [
      { label: "Low (<30)", value: lowPct, displayValue: `${lowPct}%`, color: "#22C55E" },
      { label: "Moderate", value: modPct, displayValue: `${modPct}%`, color: "#FACC15" },
      { label: "High (55–75)", value: highPct, displayValue: `${highPct}%`, color: "#F97316", highlighted: highPct >= extPct },
      { label: "Extreme (≥75)", value: extPct, displayValue: `${extPct}%`, color: "#DC2626", highlighted: extPct > highPct },
    ],
    footnote: `Live Google Earth Engine model combining SCL cloud/snow-masked Sentinel-2 fuel load & NDMI dryness (${s2Count} scenes) + Copernicus GLO-30 slope + NASA FIRMS.`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-fire-${Date.now()}`,
    name: `Wildfire Susceptibility Index - ${ctx.regionName} (${periodLabel})`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.82,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend: [
      { label: `Low (${lowPct}%)`, color: "#22C55E" },
      { label: `Moderate (${modPct}%)`, color: "#FACC15" },
      { label: `High (${highPct}%)`, color: "#F97316" },
      { label: `Extreme (${extPct}%)`, color: "#DC2626" },
    ],
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    { label: "MEAN FIRE INDEX", value: `${meanRisk.toFixed(1)}`, unit: "/ 100", description: `${severity} risk tier`, accentColor: "#F97316" },
    { label: "HIGH / EXTREME SHARE", value: `${highPlusExtPct.toFixed(1)}%`, unit: formatGeeArea((highPlusExtPct / 100) * ctx.areaSqKm, ctx.unitSystem, 2), description: "Priority fuel-break zones", accentColor: "#DC2626" },
    { label: "P90 HOTSPOTS", value: `${p90Risk.toFixed(1)}`, unit: "/ 100", description: "Steepest / driest fuels", accentColor: "#B91C1C" },
    { label: "FIRMS HOTSPOTS", value: String(activeFireCells), unit: "1 km cells", description: `T21 > 300 K detections (${firmsWindowLabel})`, accentColor: "#22C55E" },
  ];

  const summaryParagraph = `Live Google Earth Engine wildfire susceptibility screening (SCL cloud/snow-masked Sentinel-2 fuel load & NDVI-gated NDMI dryness + Copernicus GLO-30 slope + NASA FIRMS, ${periodLabel}) across ${ctx.regionName} computed a mean susceptibility index of ${meanRisk.toFixed(1)}/100 (${severity}), with ${highPlusExtPct.toFixed(1)}% of the ROI (${formatGeeArea((highPlusExtPct / 100) * ctx.areaSqKm, ctx.unitSystem, 2)}) classified in High or Extreme risk bands (P90 index ${p90Risk.toFixed(1)}/100; ${activeFireCells} historical FIRMS 1 km hotspot cells).`;

  const contextBullets = [
    { bold: "Multi-Factor Satellite Model:", text: "Combines SCL cloud-masked Sentinel-2 vegetation fuel density (NDVI), fuel-gated foliar moisture deficit (NDMI where NDVI > 0.15), and Copernicus GLO-30 terrain slope at 30–60 m resolution." },
    { bold: "Actionable Fuel Management:", text: "Red and crimson cells mark steep, moisture-stressed biomass corridors suitable for targeted defensible-space or prescribed-burn planning." },
  ];

  const closingParagraph = `Explore the wildfire susceptibility layer in 3D Terrain mode in Insights Viewer to visualize fuel dryness along ridgelines and slopes.`;
  const attributions = [
    "Google Earth Engine (COPERNICUS/S2_SR_HARMONIZED Fuel & Moisture)",
    "ESA Copernicus GLO-30 Slope (COPERNICUS/DEM/GLO30) & NASA FIRMS",
  ];

  const report = composeGeoRetinaReport({
    title: `Wildfire Susceptibility Assessment — ${ctx.regionName}`,
    category: "WILDFIRE & HAZARD RISK · GEE",
    subtitle: `Live Satellite Fuel Dryness, Slope & Thermal Anomaly Screening (${periodLabel})`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: `${scale} m · Sentinel-2 + GLO-30 + FIRMS`,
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
    analysisType: "wildfire_susceptibility",
    engine: "gee",
    title: `Wildfire Susceptibility — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `Satellite Wildfire Susceptibility Indicators (${periodLabel}):`,
    table,
    contextHeading: "Wildfire hazard drivers & satellite inputs",
    contextBullets,
    chart,
    closingParagraph,
    attributions,
    layer,
    kpis,
    report,
  };
}

// ============================================================================
// 7. Multi-Hazard Physical Risk Screening (Flood + Heat + Terrain Composite)
// ============================================================================
export async function runGeePhysicalRiskScreening(
  ee: EeClient,
  geometry: EeObject,
  ctx: GeeRunContext
): Promise<AnalysisExecutionOutput | null> {
  const modisCol = ee
    .ImageCollection("MODIS/061/MOD11A2")
    .filterBounds(geometry)
    .filterDate(ctx.startDate, ctx.endDate);
  const modisCount = await eeEvaluate<number>(modisCol.size(), 15000).catch(() => 0);
  if (!modisCount || modisCount <= 0) return null;

  const maskModisLst = (img: EeImage): EeImage => {
    const qc = img.select("QC_Day");
    // Bits 0-1: 00 = Good quality, 01 = Other quality (usable LST); exclude 10/11 (cloud/not produced)
    const validQa = qc.bitwiseAnd(0b11).lte(1);
    const lst = img.select("LST_Day_1km");
    return lst.updateMask(validQa.and(lst.gt(0)));
  };

  const jrcOcc = ee.Image("JRC/GSW1_4/GlobalSurfaceWater").select("occurrence").unmask(0).clip(geometry);
  const hand = ee.Image("MERIT/Hydro/v1_0_1").select("hnd").unmask(20).clip(geometry);
  const modisLst = modisCol
    .map(maskModisLst)
    .mean()
    .multiply(0.02)
    .subtract(273.15)
    .clip(geometry);
  const slope = ee.Terrain.slope(getGlobalDem30m(ee, geometry)).clip(geometry);

  // Sub-scores normalized 0–100
  const floodRisk = ee.Image(10).subtract(hand).clamp(0, 10).multiply(6).add(jrcOcc.multiply(0.4)).clamp(0, 100).rename("flood");
  const heatRisk = modisLst.subtract(18).clamp(0, 28).divide(28).multiply(100).rename("heat");
  const terrainRisk = slope.clamp(0, 35).divide(35).multiply(100).rename("terrain");
  const composite = floodRisk
    .multiply(0.42)
    .add(heatRisk.multiply(0.38))
    .add(terrainRisk.multiply(0.2))
    .clamp(0, 100)
    .rename("risk");

  const scale = 250;
  const stackedPillars = ee.Image.cat([composite, floodRisk, heatRisk, terrainRisk]);

  const [allStats, mapMeta] = await Promise.all([
    eeEvaluate<Record<string, number | null>>(
      stackedPillars.reduceRegion({
        reducer: ee.Reducer.mean()
          .combine({ reducer2: ee.Reducer.max(), sharedInputs: true })
          .combine({ reducer2: ee.Reducer.percentile([90]), sharedInputs: true }),
        geometry,
        scale,
        maxPixels: 1e9,
        bestEffort: true,
      }),
      28000
    ),
    eeGetMapId(
      composite,
      { min: 10, max: 80, palette: ["#22C55E", "#84CC16", "#FACC15", "#F97316", "#DC2626"] },
      20000
    ),
  ]);

  const meanComp = typeof allStats?.risk_mean === "number" ? allStats.risk_mean : null;
  const floodMeanRaw = typeof allStats?.flood_mean === "number" ? allStats.flood_mean : null;
  const heatMeanRaw = typeof allStats?.heat_mean === "number" ? allStats.heat_mean : null;
  const terrainMeanRaw = typeof allStats?.terrain_mean === "number" ? allStats.terrain_mean : null;

  // Never fabricate fallback scores (like 15.0 or meanComp) — require genuine observations for all pillars
  if (
    meanComp === null ||
    floodMeanRaw === null ||
    heatMeanRaw === null ||
    terrainMeanRaw === null
  ) {
    return null;
  }

  const p90Comp = typeof allStats?.risk_p90 === "number" ? allStats.risk_p90 : meanComp;
  const floodScore = Number(floodMeanRaw.toFixed(1));
  const heatScore = Number(heatMeanRaw.toFixed(1));
  const terrainScore = Number(terrainMeanRaw.toFixed(1));
  const tier = meanComp >= 60 ? "High" : meanComp >= 40 ? "Elevated" : meanComp >= 25 ? "Moderate" : "Low";
  const periodLabel = `${ctx.startDate} to ${ctx.endDate}`;

  const table: DataTableBlock = {
    headers: ["Physical Hazard Pillar", "Score (0–100)", "Satellite Source"],
    rows: [
      ["Composite Multi-Hazard Score", `${meanComp.toFixed(1)} / 100`, `${tier} overall physical risk (P90: ${p90Comp.toFixed(1)})`],
      ["Flood & Hydrological Exposure", `${floodScore.toFixed(1)} / 100`, "MERIT Hydro HAND + JRC Surface Water"],
      ["Surface Thermal Heat Stress", `${heatScore.toFixed(1)} / 100`, `MODIS Terra 8-Day Day LST (${modisCount} composites, QC-filtered)`],
      ["Topographic / Slope Instability", `${terrainScore.toFixed(1)} / 100`, "ESA Copernicus GLO-30 Digital Elevation Model"],
    ],
  };

  const chart: InlineChartBlock = {
    id: `chart-gee-physrisk-${Date.now()}`,
    title: `Multi-Hazard Physical Risk Scorecard — ${ctx.regionName}`,
    chartType: "histogram",
    xAxisLabel: "Physical Risk Pillar",
    yAxisLabel: "Risk Score (0–100)",
    unitSuffix: "",
    maxValue: 100,
    ticks: [0, 25, 50, 75, 100],
    bars: [
      { label: "Composite", value: Number(meanComp.toFixed(1)), displayValue: `${meanComp.toFixed(1)}`, color: "#DC2626", highlighted: true },
      { label: "Flood", value: floodScore, displayValue: `${floodScore}`, color: "#2563EB" },
      { label: "Heat Stress", value: heatScore, displayValue: `${heatScore}`, color: "#F97316" },
      { label: "Slope/Terrain", value: terrainScore, displayValue: `${terrainScore}`, color: "#8B5CF6" },
    ],
    footnote: `Computed live on Google Earth Engine fusing MERIT Hydro, JRC Surface Water, QC-filtered MODIS LST, and Copernicus GLO-30.`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-physrisk-${Date.now()}`,
    name: `Multi-Hazard Physical Risk - ${ctx.regionName} (${periodLabel})`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.8,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend: [
      { label: "Low Risk (<25)", color: "#22C55E" },
      { label: "Moderate (25–45)", color: "#FACC15" },
      { label: "Elevated (45–65)", color: "#F97316" },
      { label: "High Risk (≥65)", color: "#DC2626" },
    ],
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    { label: "COMPOSITE RISK", value: `${meanComp.toFixed(1)}`, unit: "/ 100", description: `${tier} multi-hazard tier`, accentColor: "#DC2626" },
    { label: "FLOOD PILLAR", value: `${floodScore.toFixed(1)}`, unit: "/ 100", description: "MERIT HAND + JRC", accentColor: "#2563EB" },
    { label: "HEAT PILLAR", value: `${heatScore.toFixed(1)}`, unit: "/ 100", description: "MODIS LST anomaly", accentColor: "#F97316" },
    { label: "P90 HOTSPOTS", value: `${p90Comp.toFixed(1)}`, unit: "/ 100", description: "Worst 10% of ROI", accentColor: "#7C3AED" },
  ];

  const summaryParagraph = `Live Google Earth Engine multi-hazard physical risk screening (MERIT Hydro HAND + JRC Surface Water + QC-filtered MODIS LST + Copernicus GLO-30 Slope, ${periodLabel}) across ${ctx.regionName} produced a composite score of ${meanComp.toFixed(1)}/100 (${tier}), driven by Flood Exposure (${floodScore.toFixed(1)}/100), Surface Heat Stress (${heatScore.toFixed(1)}/100), and Topographic Slope (${terrainScore.toFixed(1)}/100).`;

  const contextBullets = [
    { bold: "TCFD / Physical Climate Screening:", text: "Integrates hydrological inundation proximity, QC-filtered thermal loading, and global Copernicus GLO-30 terrain steepness into a spatially explicit 0–100 physical hazard raster." },
    { bold: "Hotspot Localization:", text: `90th-percentile compound hazard pockets reach ${p90Comp.toFixed(1)}/100 inside the ${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)} study boundary.` },
  ];

  const closingParagraph = `Review the composite multi-hazard raster in Insights Viewer or drill down into individual flood, heat, or wildfire layers for asset-level due diligence.`;
  const attributions = [
    "Google Earth Engine (MERIT Hydro + JRC GSW + MODIS MOD11A2 + Copernicus GLO-30)",
    "ESA Copernicus / NASA / European Commission JRC",
  ];

  const report = composeGeoRetinaReport({
    title: `Multi-Hazard Physical Risk Screening — ${ctx.regionName}`,
    category: "PHYSICAL CLIMATE RISK · GEE",
    subtitle: `Live Composite Flood, Heat & Topographic Risk Screening (${periodLabel})`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: "250 m Multi-Sensor Composite",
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
    analysisType: "physical_risk_screening",
    engine: "gee",
    title: `Physical Risk Screening — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `Multi-Hazard Physical Risk Pillars for ${ctx.regionName}:`,
    table,
    contextHeading: "Physical risk screening framework",
    contextBullets,
    chart,
    closingParagraph,
    attributions,
    layer,
    kpis,
    report,
  };
}
