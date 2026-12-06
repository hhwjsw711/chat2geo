const REPORT_CATEGORY_EXACT_ZH: Record<string, string> = {
  "land & conservation · gee": "土地覆盖与生态保护 · GEE",
  "land change · gee": "土地覆盖变化监测 · GEE",
  "climate & heat risk · gee": "气候与城市热风险 · GEE",
  "atmospheric monitoring · gee": "大气环境监测 · GEE",
  "forest & conservation · gee": "森林与生态保护 · GEE",
  "flood & hydrology · gee": "洪水与水文分析 · GEE",
  "flood exposure & infrastructure · gee": "洪水暴露度与基础设施 · GEE",
  "restoration & biodiversity · gee": "生态修复与生物多样性 · GEE",
  "vegetation & agriculture · gee": "植被与农业监测 · GEE",
  "wildfire & hazard risk · gee": "野火与灾害风险 · GEE",
  "physical climate risk · gee": "物理气候风险评估 · GEE",
  "operational weather forecast": "气象预报与作业天气",
  "urban heat island & thermal risk assessment": "城市热岛与热风险评估",
  "air quality & environmental exposure": "空气质量与环境暴露评估",
  "land cover & spatial composition assessment": "土地覆盖与空间构成评估",
  "land & conservation": "土地与生态保护",
  "vegetation & agriculture": "植被与农业监测",
  "climate & heat risk": "气候与热风险",
  "environmental & health": "环境与健康",
  "climate & hazard risk": "气候与灾害风险",
  "meteorology & operations": "气象与作业监测",
  "flood & hydrology": "洪水与水文分析",
  "wildfire & hazard risk": "野火与灾害风险",
  "spatial intelligence": "空间智能分析",
  "geospatial insight report": "地理空间洞察报告",
  "geospatial insights report": "地理空间洞察报告",
  "land cover & urban canopy assessment": "土地覆盖与城市冠层评估",
  "deforestation & land change assessment": "毁林与土地变化评估",
  "climate & physical hazard screening": "气候与物理灾害风险筛查",
};

/**
 * Localize legacy or backend-stored English report category headers
 * (e.g. "LAND & CONSERVATION · GEE", "OPERATIONAL WEATHER FORECAST",
 * "CLIMATE & HAZARD RISK · ERA5") into Simplified Chinese for UI rendering.
 */
export function formatReportCategoryZh(category?: string | null): string {
  const trimmed = category?.trim();
  if (!trimmed) return "地理空间洞察报告";
  const normalized = trimmed.toLowerCase().replace(/\s+/g, " ");
  if (REPORT_CATEGORY_EXACT_ZH[normalized]) {
    return REPORT_CATEGORY_EXACT_ZH[normalized];
  }
  const suffixMatch = normalized.match(/^(.+?)\s*·\s*(gee|era5)$/);
  if (suffixMatch) {
    const base = suffixMatch[1].trim();
    const suffix = suffixMatch[2].toUpperCase();
    const mappedBase = REPORT_CATEGORY_EXACT_ZH[base];
    if (mappedBase) {
      return `${mappedBase} · ${suffix}`;
    }
  }
  return trimmed;
}

const CLOUD_MIME_TYPE_ZH: Record<string, string> = {
  "application/vnd.google-apps.folder": "文件夹",
  "application/vnd.google-apps.document": "Google 文档",
  "application/vnd.google-apps.spreadsheet": "Google 表格",
  "application/vnd.google-apps.presentation": "Google 幻灯片",
  "application/geo+json": "GeoJSON 矢量文件",
  "application/json": "JSON 文件",
  "application/pdf": "PDF 文档",
  "application/octet-stream": "通用文件",
  "text/csv": "CSV 表格",
  "text/plain": "纯文本文件",
  "text/markdown": "Markdown 文档",
  "application/zip": "ZIP 压缩包",
  "application/x-zip-compressed": "ZIP 压缩包",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word 文档（DOCX）",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel 表格（XLSX）",
  "image/tiff": "GeoTIFF / TIFF 影像",
  "image/png": "PNG 图片",
  "image/jpeg": "JPEG 图片",
  "application/vnd.google-earth.kml+xml": "KML 空间文件",
  "application/vnd.google-earth.kmz": "KMZ 空间文件",
};

/**
 * Format raw cloud storage MIME types (Google Drive / OneDrive) into concise Chinese labels.
 */
export function formatCloudMimeTypeZh(mimeType?: string | null): string {
  const trimmed = mimeType?.trim();
  if (!trimmed) return "文件";
  const base = trimmed.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!base) return "文件";
  if (CLOUD_MIME_TYPE_ZH[base]) return CLOUD_MIME_TYPE_ZH[base];
  if (base.startsWith("image/")) return "图片文件";
  if (base.startsWith("text/")) return "文本文件";
  return trimmed;
}
