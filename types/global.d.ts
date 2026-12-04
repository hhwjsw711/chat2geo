////////////////////////////////////////////////////////////
// 1. Module Declarations
////////////////////////////////////////////////////////////

declare module "@google/earthengine" {
  const ee: any;
  export default ee;
}

////////////////////////////////////////////////////////////
// 2. Active Global Types & Interfaces
////////////////////////////////////////////////////////////

type BasemapType = "satellite" | "osm";

interface UHIMetric {
  Metric: string;
  Value: number;
  Unit: string;
  Description: string;
}

type UHIMetrics = UHIMetric[];

interface ChatHistory {
  chatId: string;
  title: string;
  createdAt: string;
}

interface ChatResponseBoxProps {
  chatId: string;
  initialMessages: any;
}

interface ROIGeometry {
  id: string;
  name: string;
  geometry: any;
  source: "drawn" | "arcgis" | "attached" | "generated";
}

interface Feature {
  UID: string;
  maplibreFeatureId?: string;
  geometry: "Point" | "Polygon";
  drawnFeatureName: string;
  lat?: number;
  lon?: number;
  coordinates?: number[][][];
  query?: any;
  rasterLayerName: string;
  [key: string]: any;
}

interface MapLayer {
  id: string;
  name: string;
  visible: boolean;
  type: "raster" | "roi";
  layerOpacity?: number;
  mapStats?: Record<string, any>;
  uhiMetrics?: UHIMetrics | null;
  layerFunctionType?: string;
  roiName: string | null;
}
