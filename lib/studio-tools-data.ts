// Verbatim GeoRetina Studio Geoprocessing Toolbox & Tool Registry (from app.georetina.ai/studio)

export type StudioToolInputKind = "vector" | "vector_or_table" | "raster";

export interface StudioToolDef {
  id: string;
  node: string;
  breadcrumb: string;
  title: string;
  description: string;
  emptyHint: string;
  inputKind: StudioToolInputKind;
}

export interface StudioToolsetDef {
  id: string;
  label: string;
  toolIds: string[];
}

export interface StudioToolboxDef {
  id: string;
  label: string;
  toolsets: StudioToolsetDef[];
}

export const STUDIO_TOOLS: StudioToolDef[] = [
  {
    "id": "filter",
    "node": "analysis/extract/filter",
    "breadcrumb": "空间分析 ▸ 提取分析",
    "title": "属性筛选",
    "description": "按属性条件筛选并保留符合要求的要素或记录，例如 \"land use\" = 'forest' 且 area_ha > 10。",
    "emptyHint": "请先添加 GeoJSON 图层或 CSV 表格；此工具基于属性字段执行。",
    "inputKind": "vector_or_table"
  },
  {
    "id": "clip",
    "node": "analysis/extract/clip",
    "breadcrumb": "空间分析 ▸ 提取分析",
    "title": "裁剪",
    "description": "使用另一图层的面要素边界裁剪输入要素：移除边界外的部分，同时保留原有属性。",
    "emptyHint": "请先添加 GeoJSON 图层；裁剪工具将按另一图层的面范围裁切要素。",
    "inputKind": "vector"
  },
  {
    "id": "buffer",
    "node": "analysis/proximity/buffer",
    "breadcrumb": "空间分析 ▸ 邻域分析",
    "title": "缓冲区分析",
    "description": "按指定距离（米）围绕每个要素生成缓冲区域：点与线生成外扩缓冲区，面要素支持外扩或负值内缩。",
    "emptyHint": "请先添加 GeoJSON 图层；缓冲区分析将围绕要素生成指定距离范围的区域。",
    "inputKind": "vector"
  },
  {
    "id": "spatial_join",
    "node": "analysis/overlay/spatial-join",
    "breadcrumb": "空间分析 ▸ 叠加分析",
    "title": "空间连接",
    "description": "根据相交、包含、位于内部或最近邻等空间关系，将另一图层的属性及匹配计数连接到目标要素。",
    "emptyHint": "请先添加 GeoJSON 图层；空间连接可将相交或邻近要素的属性附加到目标图层。",
    "inputKind": "vector"
  },
  {
    "id": "summary_statistics",
    "node": "analysis/statistics/summary-statistics",
    "breadcrumb": "空间分析 ▸ 统计分析",
    "title": "汇总统计",
    "description": "对要素进行全局或分组计数、求和、均值与极值统计，并生成统计结果表。",
    "emptyHint": "请先添加 GeoJSON 图层或 CSV 表格；此工具基于属性字段执行。",
    "inputKind": "vector_or_table"
  },
  {
    "id": "calculate_field",
    "node": "data-management/fields/calculate-field",
    "breadcrumb": "数据管理 ▸ 字段管理",
    "title": "计算字段",
    "description": "通过属性表达式为新建或已有字段赋值，例如 pop / area_ha。",
    "emptyHint": "请先添加 GeoJSON 图层或 CSV 表格；此工具基于属性字段执行。",
    "inputKind": "vector_or_table"
  },
  {
    "id": "dissolve",
    "node": "data-management/generalization/dissolve",
    "breadcrumb": "数据管理 ▸ 制图综合",
    "title": "融合",
    "description": "按指定字段的相同值（或全部要素）将要素合并为一体，并输出各分组的要素数量与统计值。",
    "emptyHint": "请先添加 GeoJSON 图层；融合工具可按分组将要素合并。",
    "inputKind": "vector"
  },
  {
    "id": "project",
    "node": "data-management/projections/project",
    "breadcrumb": "数据管理 ▸ 投影与变换",
    "title": "投影转换",
    "description": "将图层坐标转换至 WGS84、Web 墨卡托或指定 UTM 投影分带。",
    "emptyHint": "请先添加 GeoJSON 图层；投影转换用于转换矢量图层的坐标系。",
    "inputKind": "vector"
  },
  {
    "id": "raster_calculator",
    "node": "raster-analysis/map-algebra/raster-calculator",
    "breadcrumb": "栅格分析 ▸ 地图代数",
    "title": "栅格计算器",
    "description": "使用地图代数表达式对对齐栅格进行像元级运算，例如 (B - A) / (B + A) 计算 NDVI。",
    "emptyHint": "请先添加 GeoTIFF 栅格图层；此工具仅适用于栅格数据。",
    "inputKind": "raster"
  },
  {
    "id": "reclassify",
    "node": "raster-analysis/reclass/reclassify",
    "breadcrumb": "栅格分析 ▸ 重分类",
    "title": "重分类",
    "description": "将栅格像元的连续值域重新映射为离散类别，例如将高程区间划分为 1、2、3 级。",
    "emptyHint": "请先添加 GeoTIFF 栅格图层；此工具仅适用于栅格数据。",
    "inputKind": "raster"
  },
  {
    "id": "zonal_statistics",
    "node": "raster-analysis/zonal/zonal-statistics",
    "breadcrumb": "栅格分析 ▸ 分区统计",
    "title": "分区统计",
    "description": "按面要素或分组区域汇总栅格像元统计指标，包括计数、总和、均值、值域、标准差及众数。",
    "emptyHint": "请先添加 GeoTIFF 栅格图层；分区统计将在面要素范围内汇总栅格像元值。",
    "inputKind": "raster"
  }
];

export const STUDIO_TOOLS_BY_ID: Record<string, StudioToolDef> = Object.fromEntries(
  STUDIO_TOOLS.map((t) => [t.id, t])
);

export const STUDIO_TOOLBOXES: StudioToolboxDef[] = [
  {
    id: "analysis",
    label: "空间分析",
    toolsets: [
      { id: "analysis/extract", label: "提取分析", toolIds: ["filter", "clip"] },
      { id: "analysis/proximity", label: "邻域分析", toolIds: ["buffer"] },
      { id: "analysis/overlay", label: "叠加分析", toolIds: ["spatial_join"] },
      { id: "analysis/statistics", label: "统计分析", toolIds: ["summary_statistics"] },
    ],
  },
  {
    id: "data-management",
    label: "数据管理",
    toolsets: [
      { id: "data-management/fields", label: "字段管理", toolIds: ["calculate_field"] },
      { id: "data-management/generalization", label: "制图综合", toolIds: ["dissolve"] },
      { id: "data-management/projections", label: "投影与变换", toolIds: ["project"] },
    ],
  },
  {
    id: "raster-analysis",
    label: "栅格分析",
    toolsets: [
      { id: "raster-analysis/map-algebra", label: "地图代数", toolIds: ["raster_calculator"] },
      { id: "raster-analysis/reclass", label: "重分类", toolIds: ["reclassify"] },
      { id: "raster-analysis/zonal", label: "分区统计", toolIds: ["zonal_statistics"] },
    ],
  },
];
