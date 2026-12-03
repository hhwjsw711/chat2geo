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
    "breadcrumb": "Analysis ▸ Extract",
    "title": "Filter",
    "description": "Keep the features or rows where a condition holds, such as \"land use\" = 'forest' and area_ha > 10.",
    "emptyHint": "Add a GeoJSON layer or a CSV table first; this tool works on attributes.",
    "inputKind": "vector_or_table"
  },
  {
    "id": "clip",
    "node": "analysis/extract/clip",
    "breadcrumb": "Analysis ▸ Extract",
    "title": "Clip",
    "description": "Cut a layer's features to the polygons of another layer: the parts outside them are removed, and attributes are kept.",
    "emptyHint": "Add a GeoJSON layer first; Clip cuts its features to the polygons of another layer.",
    "inputKind": "vector"
  },
  {
    "id": "buffer",
    "node": "analysis/proximity/buffer",
    "breadcrumb": "Analysis ▸ Proximity",
    "title": "Buffer",
    "description": "Draw the area within a distance of each feature, in metres: rounded around points and lines, grown or (with a negative distance) inset for polygons.",
    "emptyHint": "Add a GeoJSON layer first; Buffer draws the area within a distance of its features.",
    "inputKind": "vector"
  },
  {
    "id": "spatial_join",
    "node": "analysis/overlay/spatial-join",
    "breadcrumb": "Analysis ▸ Overlay",
    "title": "Spatial Join",
    "description": "Give each feature the attributes of the features of another layer it intersects, contains, lies within or lies near, with how many it meets.",
    "emptyHint": "Add a GeoJSON layer first; Spatial Join gives its features the attributes of the features they meet.",
    "inputKind": "vector"
  },
  {
    "id": "summary_statistics",
    "node": "analysis/statistics/summary-statistics",
    "breadcrumb": "Analysis ▸ Statistics",
    "title": "Summary Statistics",
    "description": "Count, sum, average and measure features, overall or by group, into a table.",
    "emptyHint": "Add a GeoJSON layer or a CSV table first; this tool works on attributes.",
    "inputKind": "vector_or_table"
  },
  {
    "id": "calculate_field",
    "node": "data-management/fields/calculate-field",
    "breadcrumb": "Data Management ▸ Fields",
    "title": "Calculate Field",
    "description": "Fill a new or existing field from an expression over each feature's attributes, such as pop / area_ha.",
    "emptyHint": "Add a GeoJSON layer or a CSV table first; this tool works on attributes.",
    "inputKind": "vector_or_table"
  },
  {
    "id": "dissolve",
    "node": "data-management/generalization/dissolve",
    "breadcrumb": "Data Management ▸ Generalization",
    "title": "Dissolve",
    "description": "Merge features that share a field's values (or all of them) into one, with each group's count and statistics.",
    "emptyHint": "Add a GeoJSON layer first; Dissolve merges its features by group.",
    "inputKind": "vector"
  },
  {
    "id": "project",
    "node": "data-management/projections/project",
    "breadcrumb": "Data Management ▸ Projections",
    "title": "Project",
    "description": "Convert a layer's coordinates to WGS 84, Web Mercator or a UTM zone.",
    "emptyHint": "Add a GeoJSON layer first; Project converts vector layers' coordinates.",
    "inputKind": "vector"
  },
  {
    "id": "raster_calculator",
    "node": "raster-analysis/map-algebra/raster-calculator",
    "breadcrumb": "Raster Analysis ▸ Map Algebra",
    "title": "Raster Calculator",
    "description": "Compute a new raster from an expression over aligned rasters, such as (B - A) / (B + A) for NDVI.",
    "emptyHint": "Add a GeoTIFF raster first; this tool works on rasters.",
    "inputKind": "raster"
  },
  {
    "id": "reclassify",
    "node": "raster-analysis/reclass/reclassify",
    "breadcrumb": "Raster Analysis ▸ Reclass",
    "title": "Reclassify",
    "description": "Turn ranges of a raster's values into new values, such as elevation bands into classes 1, 2 and 3.",
    "emptyHint": "Add a GeoTIFF raster first; this tool works on rasters.",
    "inputKind": "raster"
  },
  {
    "id": "zonal_statistics",
    "node": "raster-analysis/zonal/zonal-statistics",
    "breadcrumb": "Raster Analysis ▸ Zonal",
    "title": "Zonal Statistics",
    "description": "Summarize a raster's cells within each polygon, or each group of polygons: count, sum, mean, range, spread and majority.",
    "emptyHint": "Add a GeoTIFF raster first; Zonal Statistics summarizes its cells within polygons.",
    "inputKind": "raster"
  }
];

export const STUDIO_TOOLS_BY_ID: Record<string, StudioToolDef> = Object.fromEntries(
  STUDIO_TOOLS.map((t) => [t.id, t])
);

export const STUDIO_TOOLBOXES: StudioToolboxDef[] = [
  {
    id: "analysis",
    label: "Analysis",
    toolsets: [
      { id: "analysis/extract", label: "Extract", toolIds: ["filter", "clip"] },
      { id: "analysis/proximity", label: "Proximity", toolIds: ["buffer"] },
      { id: "analysis/overlay", label: "Overlay", toolIds: ["spatial_join"] },
      { id: "analysis/statistics", label: "Statistics", toolIds: ["summary_statistics"] },
    ],
  },
  {
    id: "data-management",
    label: "Data Management",
    toolsets: [
      { id: "data-management/fields", label: "Fields", toolIds: ["calculate_field"] },
      { id: "data-management/generalization", label: "Generalization", toolIds: ["dissolve"] },
      { id: "data-management/projections", label: "Projections", toolIds: ["project"] },
    ],
  },
  {
    id: "raster-analysis",
    label: "Raster Analysis",
    toolsets: [
      { id: "raster-analysis/map-algebra", label: "Map Algebra", toolIds: ["raster_calculator"] },
      { id: "raster-analysis/reclass", label: "Reclass", toolIds: ["reclassify"] },
      { id: "raster-analysis/zonal", label: "Zonal", toolIds: ["zonal_statistics"] },
    ],
  },
];
