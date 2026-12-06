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
  const periodLabel = "2001 至 2024";

  const recentRows = annualLoss
    .filter((r) => r.ha > 0)
    .slice(-8)
    .reverse();

  const areaUnit = geeAreaUnit(ctx.unitSystem);
  const smallUnit = geeSmallAreaUnit(ctx.unitSystem);
  const haScale = ctx.unitSystem === "imperial" ? 2.47105 : 1;

  const table: DataTableBlock = {
    headers: ["森林指标 / 年份", `面积 (${smallUnit})`, `面积 (${areaUnit})`, "占比 / 说明"],
    rows: [
      [
        "基准树冠覆盖 (2000年，≥30%)",
        formatGeeSmallArea(forestArea2000 * 100, ctx.unitSystem, 1),
        formatGeeArea(forestArea2000, ctx.unitSystem, 2),
        `占研究区 ${((forestArea2000 / Math.max(0.01, ctx.areaSqKm)) * 100).toFixed(1)}%`,
      ],
      [
        "累计树冠损失 (2001–2024)",
        formatGeeSmallArea(totalLossHa, ctx.unitSystem, 1),
        formatGeeArea(totalLossKm2, ctx.unitSystem, 3),
        `占 2000 年树冠 ${lossPctOfForest.toFixed(2)}%`,
      ],
      [
        "近 5 年树冠损失 (2020–2024)",
        formatGeeSmallArea(recent5YrLossHa, ctx.unitSystem, 1),
        formatGeeArea(recent5YrLossHa / 100, ctx.unitSystem, 3),
        "近期森林砍伐压力",
      ],
      [
        "树冠增益 (2000–2012)",
        formatGeeSmallArea(gainArea * 100, ctx.unitSystem, 1),
        formatGeeArea(gainArea, ctx.unitSystem, 3),
        "Hansen 确认的树冠再生",
      ],
      ...recentRows.map((r) => [
        `年度损失 — ${r.year}年`,
        formatGeeSmallArea(r.ha, ctx.unitSystem, 1),
        formatGeeArea(r.km2, ctx.unitSystem, 4),
        r.year === peakYearEntry.year ? "损失峰值年份" : "年度林地清除",
      ]),
    ],
  };

  const chartSeriesSlice = annualLoss.slice(-15);
  const maxAnnualSmall = chartSeriesSlice.reduce((m, r) => Math.max(m, r.ha * haScale), 0);
  const chartMax = Math.max(5, Math.ceil(maxAnnualSmall / 5) * 5);
  const chart: InlineChartBlock = {
    id: `chart-gee-forest-${Date.now()}`,
    title: `年度树冠覆盖损失趋势 (2010–2024) — ${ctx.regionName}`,
    chartType: "line",
    xAxisLabel: "观测年份（Hansen GFC v1.12，≥30% 树冠覆盖）",
    yAxisLabel: `树冠损失面积 (${smallUnit})`,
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
        label: `年度树冠损失 (${smallUnit})`,
        color: "#DC2626",
        points: chartSeriesSlice.map((r) => {
          const dispVal = Number((r.ha * haScale).toFixed(1));
          return {
            x: String(r.year),
            y: dispVal,
            displayValue: `${r.year}年：${dispVal.toFixed(1)} ${smallUnit}`,
          };
        }),
      },
    ],
    footnote: `由 Google Earth Engine 基于 UMD/hansen/global_forest_change_2024_v1_12 实时计算（${scale} m 测地像素面积，≥30% 基准树冠覆盖）。`,
  };

  const legend: LayerLegendEntry[] = [
    { label: "早期损失 (2001–2008)", color: "#FDE047" },
    { label: "中期损失 (2009–2016)", color: "#F97316" },
    { label: "近期损失 (2017–2021)", color: "#EF4444" },
    { label: "最新损失 (2022–2024)", color: "#7F1D1D" },
  ];

  const layer: AnalysisMapLayer = {
    id: `layer-gee-forest-${Date.now()}`,
    name: `Hansen 森林覆盖损失 (2001–2024) - ${ctx.regionName}`,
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
      label: "累计森林损失",
      value: formatGeeSmallAreaVal(totalLossHa, ctx.unitSystem, 1),
      unit: smallUnit,
      description: `占 2000 年树冠 ${lossPctOfForest.toFixed(2)}%`,
      accentColor: "#DC2626",
    },
    {
      label: "2000 年基准树冠",
      value: formatGeeAreaVal(forestArea2000, ctx.unitSystem, 2),
      unit: areaUnit,
      description: "树冠覆盖度 ≥ 30%",
      accentColor: "#397D49",
    },
    {
      label: "损失峰值年份",
      value: peakYearEntry.ha > 0 ? String(peakYearEntry.year) : "无",
      unit: peakYearEntry.ha > 0 ? formatGeeSmallArea(peakYearEntry.ha, ctx.unitSystem, 1) : `0 ${smallUnit}`,
      description: "单年最高林地清除量",
      accentColor: "#EA580C",
    },
    {
      label: "近 5 年累计损失",
      value: formatGeeSmallAreaVal(recent5YrLossHa, ctx.unitSystem, 1),
      unit: smallUnit,
      description: "2020–2024 年累计",
      accentColor: "#B91C1C",
    },
  ];

  const summaryParagraph = `基于 Google Earth Engine 对 ${ctx.regionName}（${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)}）开展的实时森林砍伐分析（UMD Hansen Global Forest Change v1.12，2001–2024）显示：2000 年基准树冠覆盖面积（覆盖度 ≥30%）为 ${formatGeeArea(forestArea2000, ctx.unitSystem, 2)}，累计树冠覆盖损失达 ${formatGeeSmallArea(totalLossHa, ctx.unitSystem, 1)}（${formatGeeArea(totalLossKm2, ctx.unitSystem, 3)}，占基准树冠的 ${lossPctOfForest.toFixed(2)}%）${peakYearEntry.ha > 0 ? `，其中 ${peakYearEntry.year} 年达到损失峰值（${formatGeeSmallArea(peakYearEntry.ha, ctx.unitSystem, 1)}）` : ""}。`;

  const contextBullets = [
    {
      bold: "卫星森林砍伐数据集：",
      text: `在 ${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)} 研究区内评估了 30 m Landsat 衍生的 UMD/hansen/global_forest_change_2024_v1_12 数据，采用经纬度真面积 ee.Image.pixelArea() 聚合，并限定于 ≥30% 基准树冠覆盖像元。`,
    },
    {
      bold: "近期砍伐压力与再生：",
      text: `近 5 年（2020–2024）累计树冠损失达 ${formatGeeSmallArea(recent5YrLossHa, ctx.unitSystem, 1)}，同时 2000–2012 年确认的树冠再生面积为 ${formatGeeSmallArea(gainArea * 100, ctx.unitSystem, 1)}。`,
    },
  ];

  const closingParagraph = `可在洞察视图地图中查看按年份着色的森林损失栅格图层（黄色代表早期损失，深红色代表 2022–2024 年最新清除区域），或运行 /compose_insights 生成 EUDR/生态保护分析报告。`;
  const attributions = [
    "Google Earth Engine (UMD/hansen/global_forest_change_2024_v1_12)",
    "Hansen/UMD/Google/USGS/NASA 全球森林变化数据集（30 m）",
  ];

  const report = composeGeoRetinaReport({
    title: `森林覆盖损失与砍伐分析 — ${ctx.regionName}`,
    category: "森林与生态保护 · GEE",
    subtitle: `实时 30 m Hansen Global Forest Change v1.12 评估（${periodLabel}）`,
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
    title: `森林覆盖损失 — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `Hansen 全球森林变化明细（${periodLabel}）：`,
    table,
    contextHeading: "森林砍伐驱动因素与卫星监测方法",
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
    headers: ["地表水 / 洪水区域", `面积 (${areaUnit})`, "研究区占比 (%)", "水文特征"],
    rows: [
      ["永久地表水（出现频率 ≥75%）", formatGeeArea(permKm2, ctx.unitSystem, 3), `${((permKm2 / Math.max(0.01, ctx.areaSqKm)) * 100).toFixed(2)}%`, "河流、湖泊与水库"],
      ["季节性淹没区（出现频率 10–74%）", formatGeeArea(seasonalKm2, ctx.unitSystem, 3), `${((seasonalKm2 / Math.max(0.01, ctx.areaSqKm)) * 100).toFixed(2)}%`, "周期性洪泛平原与湿地"],
      ["偶发性洪水范围（出现频率 <10%）", formatGeeArea(episodicKm2, ctx.unitSystem, 3), `${((episodicKm2 / Math.max(0.01, ctx.areaSqKm)) * 100).toFixed(2)}%`, "历史极端淹没区"],
      ["历史最大水域总范围", formatGeeArea(totalFloodExtentKm2, ctx.unitSystem, 3), `${floodSharePct.toFixed(2)}%`, "JRC 观测到的历史最大水域范围"],
      ["地形高程（最低 / P15 / 均值）", formatGeeElevation(minElev, ctx.unitSystem, 1), `${formatGeeElevation(p15Elev, ctx.unitSystem, 1)}（P15）`, `平均海拔 ${formatGeeElevation(meanElev, ctx.unitSystem, 1)}（GLO-30）`],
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
    title: `卫星地表水与洪水范围分析 — ${ctx.regionName}`,
    chartType: "histogram",
    xAxisLabel: "淹没区分类",
    yAxisLabel: `面积 (${areaUnit})`,
    unitSuffix: ` ${areaUnit}`,
    maxValue: chartMax,
    ticks: computeTicks(chartMax, 4),
    bars: [
      { label: "永久水体", value: permDisp, displayValue: formatGeeArea(permKm2, ctx.unitSystem, 2), color: "#1E3A8A" },
      { label: "季节性淹没", value: seasDisp, displayValue: formatGeeArea(seasonalKm2, ctx.unitSystem, 2), color: "#0284C7", highlighted: true },
      { label: "偶发洪水", value: episDisp, displayValue: formatGeeArea(episodicKm2, ctx.unitSystem, 2), color: "#38BDF8" },
      { label: "最大范围", value: totalDisp, displayValue: formatGeeArea(totalFloodExtentKm2, ctx.unitSystem, 2), color: "#6366F1" },
    ],
    footnote: `由 Google Earth Engine 基于 JRC Global Surface Water v1.4（30 m）与 Copernicus GLO-30 DEM 实时计算。`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-rsflood-${Date.now()}`,
    name: `卫星洪水与地表水范围 (JRC) - ${ctx.regionName}`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.82,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend: [
      { label: "偶发洪水 (<10%)", color: "#93C5FD" },
      { label: "季节性淹没 (10–40%)", color: "#38BDF8" },
      { label: "高频水体 (40–75%)", color: "#0284C7" },
      { label: "永久水体 (≥75%)", color: "#1E3A8A" },
    ],
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    { label: "最大洪水范围", value: formatGeeAreaVal(totalFloodExtentKm2, ctx.unitSystem, 2), unit: areaUnit, description: `占研究区 ${floodSharePct.toFixed(2)}%`, accentColor: "#0284C7" },
    { label: "季节性 + 偶发洪水", value: formatGeeAreaVal(seasonalKm2 + episodicKm2, ctx.unitSystem, 2), unit: areaUnit, description: "动态淹没风险区", accentColor: "#38BDF8" },
    { label: "永久水体", value: formatGeeAreaVal(permKm2, ctx.unitSystem, 2), unit: areaUnit, description: "出现频率 ≥75%", accentColor: "#1E3A8A" },
    { label: "最低 / 平均海拔", value: formatGeeElevation(minElev, ctx.unitSystem, 0), unit: `均值 ${formatGeeElevation(meanElev, ctx.unitSystem, 0)}`, description: "Copernicus GLO-30 地形", accentColor: "#6366F1" },
  ];

  const summaryParagraph = `基于 Google Earth Engine 对 ${ctx.regionName}（${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)}）开展的实时遥感洪水筛查（JRC Global Surface Water v1.4 + Copernicus GLO-30 DEM）共识别出 ${formatGeeArea(totalFloodExtentKm2, ctx.unitSystem, 3)}（占研究区的 ${floodSharePct.toFixed(2)}%）的历史地表水范围，其中包括 ${formatGeeArea(seasonalKm2, ctx.unitSystem, 3)} 季节性洪泛区与 ${formatGeeArea(episodicKm2, ctx.unitSystem, 3)} 偶发性极端淹没区；区内地形海拔最低 ${formatGeeElevation(minElev, ctx.unitSystem, 1)}，平均海拔 ${formatGeeElevation(meanElev, ctx.unitSystem, 1)}。`;

  const contextBullets = [
    { bold: "数十年卫星观测档案：", text: "基于 JRC/GSW1_4/GlobalSurfaceWater 30 m 分辨率数据集，融合了 38 年 Landsat 连续观测记录。" },
    { bold: "低洼汇水地形特征：", text: `研究区海拔最低的 15% 区域位于 ${formatGeeElevation(p15Elev, ctx.unitSystem, 1)} 及以下（最低 ${formatGeeElevation(minElev, ctx.unitSystem, 1)}，源自全球 Copernicus GLO-30 DEM），构成了洪水优先积聚廊道。` },
  ];

  const closingParagraph = `可在洞察视图中查看实时 JRC 水体出现频率栅格，或切换至 3D 地形模式结合真实地貌直观审视洪水淹没区。`;
  const attributions = [
    "Google Earth Engine (JRC/GSW1_4/GlobalSurfaceWater)",
    "ESA Copernicus 全球 30 m 数字高程模型 (COPERNICUS/DEM/GLO30)",
  ];

  const report = composeGeoRetinaReport({
    title: `遥感洪水范围分析 — ${ctx.regionName}`,
    category: "洪水与水文分析 · GEE",
    subtitle: `实时 30 m JRC 全球地表水与 Copernicus GLO-30 地形筛查`,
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
    title: `遥感洪水范围 — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `${ctx.regionName} JRC 地表水与偶发洪水明细：`,
    table,
    contextHeading: "水文遥感监测背景",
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
  const periodLabel = "MERIT Hydro HAND 90m + Dynamic World 2024";
  const areaUnit = geeAreaUnit(ctx.unitSystem);

  const table: DataTableBlock = {
    headers: ["HAND 洪深代理分级", `面积 (${areaUnit})`, "占比 (%)", "风险等级说明"],
    rows: [
      ["HAND 0–2 m（极高水深代理）", formatGeeArea(zExtreme, ctx.unitSystem, 3), `${((zExtreme / totalZone) * 100).toFixed(1)}%`, "严重河道/内涝淹没风险"],
      ["HAND 2–5 m（高水深代理）", formatGeeArea(zHigh, ctx.unitSystem, 3), `${((zHigh / totalZone) * 100).toFixed(1)}%`, "百年一遇洪泛廊道"],
      ["HAND 5–10 m（中度风险）", formatGeeArea(zMod, ctx.unitSystem, 3), `${((zMod / totalZone) * 100).toFixed(1)}%`, "低洼阶地 / 次级径流区"],
      ["HAND ≥10 m（低风险 / 高地）", formatGeeArea(zLow, ctx.unitSystem, 3), `${((zLow / totalZone) * 100).toFixed(1)}%`, "地势较高 / 河洪风险极低"],
      [
        "高风险区暴露建成资产 (HAND <5 m)",
        dwCount ? formatGeeArea(builtExp, ctx.unitSystem, 3) : "无 Dynamic World 覆盖",
        dwCount ? `占研究区 ${((builtExp / Math.max(0.01, ctx.areaSqKm)) * 100).toFixed(2)}%` : "—",
        "Dynamic World 建成区与高洪水风险区重叠面积",
      ],
    ],
  };

  const chartMax = Math.max(20, Math.ceil((Math.max(zExtreme, zHigh, zMod, zLow) / totalZone) * 100 / 10) * 10);
  const chart: InlineChartBlock = {
    id: `chart-gee-hand-${Date.now()}`,
    title: `水文洪水易发性分布（HAND 分级） — ${ctx.regionName}`,
    chartType: "histogram",
    xAxisLabel: "距最近排水河道高差 (HAND)",
    yAxisLabel: "研究区占比 (%)",
    unitSuffix: "%",
    maxValue: chartMax,
    ticks: computeTicks(chartMax, 4),
    bars: [
      { label: "0–2m 极高", value: Number(((zExtreme / totalZone) * 100).toFixed(1)), displayValue: `${((zExtreme / totalZone) * 100).toFixed(1)}%`, color: "#7C3AED", highlighted: true },
      { label: "2–5m 高风险", value: Number(((zHigh / totalZone) * 100).toFixed(1)), displayValue: `${((zHigh / totalZone) * 100).toFixed(1)}%`, color: "#DC2626" },
      { label: "5–10m 中风险", value: Number(((zMod / totalZone) * 100).toFixed(1)), displayValue: `${((zMod / totalZone) * 100).toFixed(1)}%`, color: "#F97316" },
      { label: "≥10m 低风险", value: Number(((zLow / totalZone) * 100).toFixed(1)), displayValue: `${((zLow / totalZone) * 100).toFixed(1)}%`, color: "#22C55E" },
    ],
    footnote: `由 Google Earth Engine 基于 MERIT/Hydro/v1_0_1（90 m HAND）与 Google Dynamic World V1 城市暴露度实时计算。`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-hand-${Date.now()}`,
    name: `水文洪水暴露度 (MERIT HAND) - ${ctx.regionName}`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.8,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend: [
      { label: "极高风险 (HAND 0–2 m)", color: "#7C3AED" },
      { label: "高风险 (2–5 m)", color: "#DC2626" },
      { label: "中风险 (5–10 m)", color: "#F97316" },
      { label: "低风险 (>10 m)", color: "#22C55E" },
    ],
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    { label: "高洪水风险区", value: `${highRiskPct.toFixed(1)}%`, unit: formatGeeArea(zExtreme + zHigh, ctx.unitSystem, 2), description: "HAND < 5 m 低洼地形", accentColor: "#DC2626" },
    { label: "暴露建成区面积", value: dwCount ? formatGeeAreaVal(builtExp, ctx.unitSystem, 2) : "无数据", unit: areaUnit, description: "位于 HAND < 5 m 内的建成区", accentColor: "#7C3AED" },
    { label: "极高风险区 (<2m)", value: formatGeeAreaVal(zExtreme, ctx.unitSystem, 2), unit: areaUnit, description: "紧邻河道排洪谷底", accentColor: "#9333EA" },
    { label: "模型分辨率", value: "90 m", unit: "MERIT Hydro", description: "水文校正数字高程模型", accentColor: "#2563EB" },
  ];

  const summaryParagraph = `基于 Google Earth Engine 对 ${ctx.regionName}（${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)}）开展的实时水文洪水暴露度建模（MERIT Hydro v1.0.1 HAND + Dynamic World 2024 建成区掩膜）表明：研究区有 ${highRiskPct.toFixed(1)}% 的地形（${formatGeeArea(zExtreme + zHigh, ctx.unitSystem, 2)}）位于距最近排水河道 5 m 高差以内（HAND < 5 m）${dwCount ? `，与 ${formatGeeArea(builtExp, ctx.unitSystem, 3)} 的城市建成基础设施重叠` : ""}。`;

  const contextBullets = [
    { bold: "基于物理地形的 HAND 代理指标：", text: "距最近排水河道高差（MERIT Hydro v1.0.1）将地表高程相对于局部河网进行归一化，无需人为规则网格即可刻画洪水淹没深度风险区。" },
    { bold: "建成资产暴露度评估：", text: dwCount ? `将 HAND < 5 m 高风险区与 2024 年 Dynamic World 建成区叠加分析，共识别出 ${formatGeeArea(builtExp, ctx.unitSystem, 3)} 潜在受洪水威胁的城市建筑与交通廊道。` : "当前高纬度或云层遮挡研究区暂无 Dynamic World 2024 覆盖数据，地形 HAND 分区已完成完整计算。" },
  ];

  const closingParagraph = `可在洞察视图中将 MERIT Hydro HAND 栅格与 3D 地形模式叠加，直观排查脆弱河谷低地与沿河建成廊道。`;
  const attributions = [
    "Google Earth Engine (MERIT/Hydro/v1_0_1 距最近排水高差 HAND)",
    "Google Dynamic World V1（2024 年建成区暴露度掩膜）",
  ];

  const report = composeGeoRetinaReport({
    title: `水文洪水深度与资产暴露度分析 — ${ctx.regionName}`,
    category: "洪水暴露度与基础设施 · GEE",
    subtitle: `实时 MERIT Hydro HAND 洪水风险分区与建成区暴露度评估`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: "90 m MERIT Hydro + 10 m Dynamic World 建成区",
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
    title: `洪水深度与资产暴露度 — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `${ctx.regionName} MERIT Hydro HAND 洪深代理与建成区暴露度明细：`,
    table,
    contextHeading: "水文建模与暴露度评估方法",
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
      ? "显著绿化与生态恢复"
      : slopePerYear <= -0.005
      ? "植被退化与褐变"
      : "冠层趋势基本稳定";

  // Delta map aligned to the exact first and last valid observation years
  const deltaImg = annualImages[last.idx].subtract(annualImages[first.idx]).clip(geometry);
  const mapMeta = await eeGetMapId(
    deltaImg,
    { min: -0.15, max: 0.15, palette: ["#991B1B", "#F97316", "#FEF08A", "#4ADE80", "#15803D"] },
    20000
  );

  const periodLabel = `${first.year} 至 ${last.year}`;

  const table: DataTableBlock = {
    headers: ["观测年份", "MODIS 平均 NDVI", "较基期变化 (Δ)", "生态状态信号"],
    rows: validSeries.map((pt) => {
      const diff = pt.ndvi - first.ndvi;
      return [
        String(pt.year),
        pt.ndvi.toFixed(3),
        `${diff >= 0 ? "+" : ""}${diff.toFixed(3)}`,
        pt.ndvi >= 0.6 ? "茂密健康冠层" : pt.ndvi >= 0.35 ? "中等植被覆盖" : "稀疏植被 / 城镇地表",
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
    title: `多年生态系统 NDVI 演替轨迹（${periodLabel}）— ${ctx.regionName}`,
    chartType: "line",
    xAxisLabel: "年份（MODIS MOD13Q1 250 m，QA 质控过滤）",
    yAxisLabel: "平均 NDVI",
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
        label: "年均 NDVI",
        color: "#15803D",
        points: validSeries.map((pt) => ({
          x: String(pt.year),
          y: Number(pt.ndvi.toFixed(3)),
          displayValue: `${pt.year}年：${pt.ndvi.toFixed(3)}`,
        })),
      },
    ],
    footnote: `基于 Google Earth Engine 实时计算（SummaryQA 质控过滤的 MODIS/061/MOD13Q1 250 m 16 天 NDVI 合成）。线性斜率：${slopePerYear >= 0 ? "+" : ""}${slopePerYear.toFixed(4)} NDVI/年。`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-restore-${Date.now()}`,
    name: `生态修复 NDVI 变化（${first.year}→${last.year}）— ${ctx.regionName}`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.82,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend: [
      { label: "明显退化 (-0.15 ΔNDVI)", color: "#991B1B" },
      { label: "轻度下降 (-0.05)", color: "#F97316" },
      { label: "基本稳定 (0.00)", color: "#FEF08A" },
      { label: "逐步恢复 (+0.05)", color: "#4ADE80" },
      { label: "显著绿化 (+0.15)", color: "#15803D" },
    ],
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    { label: "演替趋势分级", value: slopePerYear >= 0 ? `+${(slopePerYear * 100).toFixed(2)}` : `${(slopePerYear * 100).toFixed(2)}`, unit: "×10⁻² / 年", description: trendLabel, accentColor: slopePerYear >= 0 ? "#15803D" : "#DC2626" },
    { label: `净 ΔNDVI（${first.year}→${last.year}）`, value: `${netDelta >= 0 ? "+" : ""}${netDelta.toFixed(3)}`, description: `${first.ndvi.toFixed(3)} → ${last.ndvi.toFixed(3)}`, accentColor: "#16A34A" },
    { label: `${last.year} 年平均 NDVI`, value: last.ndvi.toFixed(3), unit: "MODIS 250 m", description: "最新年度绿度水平", accentColor: "#397D49" },
    { label: "分析跨度年数", value: String(validSeries.length), unit: periodLabel, description: "MODIS/061/MOD13Q1", accentColor: "#0284C7" },
  ];

  const summaryParagraph = `基于 Google Earth Engine 对${ctx.regionName}开展多年生态修复轨迹分析（SummaryQA 质控过滤的 MODIS MOD13Q1 250 m NDVI，${periodLabel}），结果显示该区域整体呈「${trendLabel}」态势：年均 NDVI 从 ${first.year} 年的 ${first.ndvi.toFixed(3)} 变化至 ${last.year} 年的 ${last.ndvi.toFixed(3)}（净变化 ${netDelta >= 0 ? "+" : ""}${netDelta.toFixed(3)}，线性回归斜率 ${slopePerYear >= 0 ? "+" : ""}${slopePerYear.toFixed(4)} NDVI/年）。`;

  const contextBullets = [
    { bold: "多年卫星时间序列：", text: `汇总 ${validSeries.length} 个完整年份（${periodLabel}）经云雪掩膜过滤的 16 天 MODIS/061/MOD13Q1 植被合成影像（SummaryQA ≤ 1），空间分辨率 250 m。` },
    { bold: "绿化与退化空间分布：", text: "绿色像元指示显著的树冠恢复或造林修复成效；橙红色像元提示局部植被清除或水分胁迫区域。" },
  ];

  const closingParagraph = `您可以在右侧洞察视图（Insights Viewer）中查看 ΔNDVI 修复栅格以核验重点干预地块，或使用 /compose_insights 导出多年演替轨迹报告。`;
  const attributions = [
    "Google Earth Engine（MODIS/061/MOD13Q1 Terra 250 m 植被指数）",
    "NASA LP DAAC MODIS Collection 6.1",
  ];

  const report = composeGeoRetinaReport({
    title: `生态系统修复轨迹分析 — ${ctx.regionName}`,
    category: "生态修复与生物多样性 · GEE",
    subtitle: `实时 MODIS 250 m 多年 NDVI 恢复与趋势评估（${periodLabel}）`,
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
    title: `生态修复轨迹 — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `${ctx.regionName} 逐年 MODIS NDVI 演替轨迹（${periodLabel}）：`,
    table,
    contextHeading: "生态修复遥感监测方法说明",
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
    { label: "茂密健康植被 (≥0.6)", pct: pctFor("3"), color: "#14532D" },
    { label: "中等长势植被 (0.4–0.6)", pct: pctFor("2"), color: "#22C55E" },
    { label: "稀疏 / 胁迫植被 (0.2–0.4)", pct: pctFor("1"), color: "#EAB308" },
    { label: "非植被区 (<0.2)", pct: pctFor("0"), color: "#94A3B8" },
  ];
  const periodLabel = `${ctx.startDate} 至 ${ctx.endDate}`;

  const table: DataTableBlock = {
    headers: ["植被健康指标", "实测值", "生态解译"],
    rows: [
      ["Sentinel-2 平均 NDVI", meanNdvi.toFixed(3), meanNdvi >= 0.5 ? "绿色冠层长势旺盛" : meanNdvi >= 0.3 ? "中等混合植被覆盖" : "稀疏植被或城镇主导"],
      ["冠层 NDVI P10 / P90", `${p10Ndvi.toFixed(3)} / ${p90Ndvi.toFixed(3)}`, "研究区内植被长势空间离散范围"],
      ...(meanNdmi !== null
        ? [["冠层平均水分指数 (NDMI)", meanNdmi.toFixed(3), meanNdmi < 0 ? "叶片偏干，存在水分胁迫" : "叶片含水状态良好"]]
        : []),
      ...tiers.map((t) => [t.label, `${t.pct.toFixed(1)}%`, formatGeeArea((t.pct / 100) * ctx.areaSqKm, ctx.unitSystem, 2)]),
    ],
  };

  const chartMax = Math.max(40, Math.ceil(Math.max(...tiers.map((t) => t.pct)) / 10) * 10);
  const chart: InlineChartBlock = {
    id: `chart-gee-veg-${Date.now()}`,
    title: `Sentinel-2 冠层长势分级分布 — ${ctx.regionName}（${periodLabel}）`,
    chartType: "histogram",
    xAxisLabel: "NDVI 长势等级",
    yAxisLabel: "占研究区比例 (%)",
    unitSuffix: "%",
    maxValue: chartMax,
    ticks: computeTicks(chartMax, 4),
    bars: [
      { label: "非植被 <0.2", value: tiers[3].pct, displayValue: `${tiers[3].pct}%`, color: "#94A3B8" },
      { label: "胁迫 0.2–0.4", value: tiers[2].pct, displayValue: `${tiers[2].pct}%`, color: "#EAB308" },
      { label: "中等 0.4–0.6", value: tiers[1].pct, displayValue: `${tiers[1].pct}%`, color: "#22C55E" },
      { label: "茂密 ≥0.6", value: tiers[0].pct, displayValue: `${tiers[0].pct}%`, color: "#14532D", highlighted: true },
    ],
    footnote: `基于 Google Earth Engine 实时计算，融合 ${sceneCount} 景经云雪掩膜处理的 Copernicus Sentinel-2 SR 影像（${scale} m）。`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-veg-${Date.now()}`,
    name: `Sentinel-2 NDVI 植被健康 — ${ctx.regionName}（${periodLabel}）`,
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
    { label: "平均 NDVI", value: meanNdvi.toFixed(3), unit: "Sentinel-2", description: `${sceneCount} 景无云影像`, accentColor: "#22C55E" },
    { label: "茂密冠层占比", value: `${tiers[0].pct.toFixed(1)}%`, unit: "NDVI ≥ 0.6", description: formatGeeArea((tiers[0].pct / 100) * ctx.areaSqKm, ctx.unitSystem, 2), accentColor: "#14532D" },
    { label: "平均水分指数 NDMI", value: meanNdmi !== null ? meanNdmi.toFixed(3) : "暂无", unit: "冠层水分", description: meanNdmi !== null && meanNdmi < 0 ? "存在干旱胁迫信号" : "冠层含水状态健康", accentColor: "#0284C7" },
    { label: "胁迫植被占比", value: `${tiers[2].pct.toFixed(1)}%`, unit: "0.2–0.4 NDVI", description: "建议重点监测区域", accentColor: "#EAB308" },
  ];

  const summaryParagraph = `基于 Google Earth Engine 对${ctx.regionName}开展植被健康监测（Copernicus Sentinel-2 SR，${sceneCount} 景经云雪掩膜影像，${periodLabel}），测得区域平均 NDVI 为 ${meanNdvi.toFixed(3)}${meanNdmi !== null ? `、平均冠层水分指数（NDMI）为 ${meanNdmi.toFixed(3)}` : ""}；其中茂密健康冠层（NDVI ≥ 0.6）占比 ${tiers[0].pct.toFixed(1)}%，稀疏或潜在胁迫植被（0.2–0.4）占比 ${tiers[2].pct.toFixed(1)}%。`;

  const contextBullets = [
    { bold: "SCL 云掩膜光学合成：", text: `处理 ${sceneCount} 景 Sentinel-2 L2A 影像，通过场景分类层（SCL）自动剔除无数据、过饱和像元、云影、卷云、中高云及冰雪干扰。` },
    { bold: "冠层水分耦合评估：", text: meanNdmi !== null ? `归一化水分指数（NDMI，B8/B11）均值为 ${meanNdmi.toFixed(3)}，可用于早期干旱与叶片水分胁迫预警。` : `研究区内 NDVI 分布跨度从第 10 百分位 ${p10Ndvi.toFixed(3)} 至第 90 百分位 ${p90Ndvi.toFixed(3)}。` },
  ];

  const closingParagraph = `可在洞察视图（Insights Viewer）中查看高分辨率 Sentinel-2 NDVI 空间分布，或在「定时任务」中配置按月自动植被监测计划。`;
  const attributions = [
    "Google Earth Engine（COPERNICUS/S2_SR_HARMONIZED 10–20 m）",
    "ESA Copernicus Sentinel-2 L2A 地表反射率产品",
  ];

  const report = composeGeoRetinaReport({
    title: `植被健康与冠层长势监测 — ${ctx.regionName}`,
    category: "植被与农业监测 · GEE",
    subtitle: `实时 Sentinel-2 NDVI 与 NDMI 叶片长势评估（${periodLabel}）`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: `${scale} m · ${sceneCount} 景 Sentinel-2 影像`,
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
    title: `植被健康监测 — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `Sentinel-2 植被健康与冠层水分指标（${periodLabel}）：`,
    table,
    contextHeading: "光学遥感监测方法说明",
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
    meanRisk >= 65 ? "高风险" : meanRisk >= 45 ? "偏高风险" : meanRisk >= 28 ? "中等风险" : "低风险";
  const periodLabel = `${ctx.startDate} 至 ${ctx.endDate}`;

  const table: DataTableBlock = {
    headers: ["野火易发性指标", "数值", "风险评估"],
    rows: [
      ["综合野火易发性指数 (0–100)", `${meanRisk.toFixed(1)} / 100`, `${severity}综合火险等级`],
      ["第 90 百分位高风险热点指数", `${p90Risk.toFixed(1)} / 100`, `峰值 ${maxRisk.toFixed(1)} / 100`],
      ["高风险与极高风险面积 (≥55)", `${highPlusExtPct.toFixed(1)}%`, formatGeeArea((highPlusExtPct / 100) * ctx.areaSqKm, ctx.unitSystem, 2)],
      ["中等风险面积 (30–55)", `${modPct.toFixed(1)}%`, formatGeeArea((modPct / 100) * ctx.areaSqKm, ctx.unitSystem, 2)],
      ["低风险面积 (<30)", `${lowPct.toFixed(1)}%`, formatGeeArea((lowPct / 100) * ctx.areaSqKm, ctx.unitSystem, 2)],
      [`NASA FIRMS 火点热异常（1 km，${firmsWindowLabel}）`, `${activeFireCells} 个像元`, activeFireCells > 0 ? "研究区内存在历史热异常监测记录" : "研究区内未检出 >300 K 活跃热异常"],
    ],
  };

  const chartMax = Math.max(40, Math.ceil(Math.max(lowPct, modPct, highPct, extPct) / 10) * 10);
  const chart: InlineChartBlock = {
    id: `chart-gee-fire-${Date.now()}`,
    title: `野火易发性等级分布 — ${ctx.regionName}（${periodLabel}）`,
    chartType: "histogram",
    xAxisLabel: "综合野火风险等级",
    yAxisLabel: "占研究区比例 (%)",
    unitSuffix: "%",
    maxValue: chartMax,
    ticks: computeTicks(chartMax, 4),
    bars: [
      { label: "低风险 (<30)", value: lowPct, displayValue: `${lowPct}%`, color: "#22C55E" },
      { label: "中等风险", value: modPct, displayValue: `${modPct}%`, color: "#FACC15" },
      { label: "高风险 (55–75)", value: highPct, displayValue: `${highPct}%`, color: "#F97316", highlighted: highPct >= extPct },
      { label: "极高风险 (≥75)", value: extPct, displayValue: `${extPct}%`, color: "#DC2626", highlighted: extPct > highPct },
    ],
    footnote: `基于 Google Earth Engine 实时模型，综合 SCL 云雪掩膜 Sentinel-2 可燃物载量与 NDMI 干燥度（${s2Count} 景）、Copernicus GLO-30 坡度及 NASA FIRMS 火点数据。`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-fire-${Date.now()}`,
    name: `野火易发性指数 — ${ctx.regionName}（${periodLabel}）`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.82,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend: [
      { label: `低风险 (${lowPct}%)`, color: "#22C55E" },
      { label: `中等风险 (${modPct}%)`, color: "#FACC15" },
      { label: `高风险 (${highPct}%)`, color: "#F97316" },
      { label: `极高风险 (${extPct}%)`, color: "#DC2626" },
    ],
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    { label: "平均火险指数", value: `${meanRisk.toFixed(1)}`, unit: "/ 100", description: `${severity}等级`, accentColor: "#F97316" },
    { label: "高 / 极高风险占比", value: `${highPlusExtPct.toFixed(1)}%`, unit: formatGeeArea((highPlusExtPct / 100) * ctx.areaSqKm, ctx.unitSystem, 2), description: "优先布设防火隔离带区域", accentColor: "#DC2626" },
    { label: "P90 热点指数", value: `${p90Risk.toFixed(1)}`, unit: "/ 100", description: "最陡峭且最干燥可燃区", accentColor: "#B91C1C" },
    { label: "FIRMS 火点像元", value: String(activeFireCells), unit: "1 km 像元", description: `T21 > 300 K 监测（${firmsWindowLabel}）`, accentColor: "#22C55E" },
  ];

  const summaryParagraph = `基于 Google Earth Engine 对${ctx.regionName}开展野火易发性筛查（融合 SCL 云雪掩膜 Sentinel-2 可燃物载量与植被掩膜 NDMI 干燥度、Copernicus GLO-30 地形坡度及 NASA FIRMS，${periodLabel}），区域平均易发性指数为 ${meanRisk.toFixed(1)}/100（${severity}）；其中高风险与极高风险区占研究区总面积的 ${highPlusExtPct.toFixed(1)}%（${formatGeeArea((highPlusExtPct / 100) * ctx.areaSqKm, ctx.unitSystem, 2)}），第 90 百分位热点指数达 ${p90Risk.toFixed(1)}/100，历史 FIRMS 1 km 火点异常像元为 ${activeFireCells} 个。`;

  const contextBullets = [
    { bold: "多因子卫星风险模型：", text: "在 30–60 m 分辨率下综合 SCL 云掩膜 Sentinel-2 植被可燃物密度（NDVI）、有植被区叶片水分亏缺（NDMI，NDVI > 0.15）与 Copernicus GLO-30 地形坡度。" },
    { bold: "可燃物防控建议：", text: "红色与深红色像元代表坡度陡峭、含水率偏低的生物量廊道，适合作为防火隔离带与计划烧除的优先布控区域。" },
  ];

  const closingParagraph = `可在洞察视图（Insights Viewer）中切换至 3D 地形模式查看野火易发性图层，直观识别山脊线与陡坡带的高燥可燃区域。`;
  const attributions = [
    "Google Earth Engine（COPERNICUS/S2_SR_HARMONIZED 可燃物与水分）",
    "ESA Copernicus GLO-30 坡度（COPERNICUS/DEM/GLO30）与 NASA FIRMS",
  ];

  const report = composeGeoRetinaReport({
    title: `野火易发性综合评估 — ${ctx.regionName}`,
    category: "野火与灾害风险 · GEE",
    subtitle: `实时卫星可燃物干燥度、坡度与热异常筛查（${periodLabel}）`,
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
    title: `野火易发性评估 — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `卫星野火易发性评估指标（${periodLabel}）：`,
    table,
    contextHeading: "野火致灾因子与卫星数据源说明",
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
  const tier = meanComp >= 60 ? "高风险" : meanComp >= 40 ? "偏高风险" : meanComp >= 25 ? "中等风险" : "低风险";
  const periodLabel = `${ctx.startDate} 至 ${ctx.endDate}`;

  const table: DataTableBlock = {
    headers: ["物理灾害维度", "风险评分 (0–100)", "卫星数据源"],
    rows: [
      ["多灾种综合风险评分", `${meanComp.toFixed(1)} / 100`, `整体呈${tier}（P90 热点：${p90Comp.toFixed(1)}）`],
      ["洪水与水文暴露度", `${floodScore.toFixed(1)} / 100`, "MERIT Hydro HAND + JRC 地表水"],
      ["地表高温热胁迫", `${heatScore.toFixed(1)} / 100`, `MODIS Terra 8 天白天地表温度（${modisCount} 期合成，QC 质控）`],
      ["地形坡度稳定性风险", `${terrainScore.toFixed(1)} / 100`, "ESA Copernicus GLO-30 数字高程模型"],
    ],
  };

  const chart: InlineChartBlock = {
    id: `chart-gee-physrisk-${Date.now()}`,
    title: `多灾种物理气候风险评分卡 — ${ctx.regionName}`,
    chartType: "histogram",
    xAxisLabel: "物理风险维度",
    yAxisLabel: "风险评分 (0–100)",
    unitSuffix: "",
    maxValue: 100,
    ticks: [0, 25, 50, 75, 100],
    bars: [
      { label: "综合评分", value: Number(meanComp.toFixed(1)), displayValue: `${meanComp.toFixed(1)}`, color: "#DC2626", highlighted: true },
      { label: "洪水暴露", value: floodScore, displayValue: `${floodScore}`, color: "#2563EB" },
      { label: "高温胁迫", value: heatScore, displayValue: `${heatScore}`, color: "#F97316" },
      { label: "坡度地形", value: terrainScore, displayValue: `${terrainScore}`, color: "#8B5CF6" },
    ],
    footnote: `基于 Google Earth Engine 实时融合 MERIT Hydro、JRC 地表水、QC 质控 MODIS 地表温度及 Copernicus GLO-30 地形数据计算。`,
  };

  const layer: AnalysisMapLayer = {
    id: `layer-gee-physrisk-${Date.now()}`,
    name: `多灾种物理风险 — ${ctx.regionName}（${periodLabel}）`,
    createdAt: formatNowShort(),
    visible: true,
    opacity: 0.8,
    kind: "raster",
    center: ctx.center,
    zoom: ctx.zoom,
    bounds: ctx.bounds,
    legend: [
      { label: "低风险 (<25)", color: "#22C55E" },
      { label: "中等风险 (25–45)", color: "#FACC15" },
      { label: "偏高风险 (45–65)", color: "#F97316" },
      { label: "高风险 (≥65)", color: "#DC2626" },
    ],
    tileUrl: mapMeta.urlFormat,
  };

  const kpis: ReportKpiCard[] = [
    { label: "综合物理风险", value: `${meanComp.toFixed(1)}`, unit: "/ 100", description: `多灾种${tier}等级`, accentColor: "#DC2626" },
    { label: "洪水暴露维度", value: `${floodScore.toFixed(1)}`, unit: "/ 100", description: "MERIT HAND + JRC", accentColor: "#2563EB" },
    { label: "高温胁迫维度", value: `${heatScore.toFixed(1)}`, unit: "/ 100", description: "MODIS 地表温度异常", accentColor: "#F97316" },
    { label: "P90 风险热点", value: `${p90Comp.toFixed(1)}`, unit: "/ 100", description: "研究区最严峻 10% 区域", accentColor: "#7C3AED" },
  ];

  const summaryParagraph = `基于 Google Earth Engine 对${ctx.regionName}开展多灾种物理风险筛查（融合 MERIT Hydro HAND、JRC 地表水、QC 质控 MODIS 地表温度与 Copernicus GLO-30 坡度，${periodLabel}），综合风险评分为 ${meanComp.toFixed(1)}/100（${tier}）；其中洪水暴露度 ${floodScore.toFixed(1)}/100、地表高温热胁迫 ${heatScore.toFixed(1)}/100、地形坡度风险 ${terrainScore.toFixed(1)}/100。`;

  const contextBullets = [
    { bold: "TCFD / 物理气候风险筛查框架：", text: "将水文淹没邻近度、QC 质控地表热负荷与全球 Copernicus GLO-30 地形陡峭度综合为空间显式的 0–100 物理灾害栅格。" },
    { bold: "复合风险热点定位：", text: `在 ${formatGeeArea(ctx.areaSqKm, ctx.unitSystem, 2)} 研究区范围内，第 90 百分位复合灾害热点评分达 ${p90Comp.toFixed(1)}/100。` },
  ];

  const closingParagraph = `可在洞察视图（Insights Viewer）中查看综合多灾种风险栅格，或进一步下钻至洪水、热岛、野火等单项图层开展资产级尽职调查。`;
  const attributions = [
    "Google Earth Engine（MERIT Hydro + JRC GSW + MODIS MOD11A2 + Copernicus GLO-30）",
    "ESA Copernicus / NASA / 欧盟委员会 JRC",
  ];

  const report = composeGeoRetinaReport({
    title: `多灾种物理气候风险筛查 — ${ctx.regionName}`,
    category: "物理气候风险评估 · GEE",
    subtitle: `实时洪水、高温与地形复合风险筛查（${periodLabel}）`,
    regionName: ctx.regionName,
    periodLabel,
    resolutionLabel: "250 m 多传感器融合",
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
    title: `物理气候风险筛查 — ${ctx.regionName}`,
    regionName: ctx.regionName,
    periodLabel,
    roiPolygon: ctx.roiPolygon,
    center: ctx.center,
    bounds: ctx.bounds,
    areaSqKm: ctx.areaSqKm,
    perimeterKm: ctx.perimeterKm,
    summaryParagraph,
    tableLead: `${ctx.regionName} 多灾种物理风险分项评分：`,
    table,
    contextHeading: "物理风险筛查评估框架",
    contextBullets,
    chart,
    closingParagraph,
    attributions,
    layer,
    kpis,
    report,
  };
}
