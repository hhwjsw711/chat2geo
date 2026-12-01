import maplibregl from "maplibre-gl";

// Attributions for the Tianditu basemap stack.
// Per Tianditu service terms, the data source must be attributed.
export const setupMapAttributions = (
  map: maplibregl.Map,
  googleSatelliteAttributionRef: any,
  osmAttributionRef: any,
  googleAttributionRef: any
) => {
  googleSatelliteAttributionRef.current = new maplibregl.AttributionControl({
    compact: false,
    customAttribution:
      '<span style="font-weight: 500;">影像数据 © 天地图 · 国家地理信息公共服务平台 tianditu.gov.cn</span>',
  });

  osmAttributionRef.current = new maplibregl.AttributionControl({
    compact: false,
    customAttribution:
      '<span style="font-weight: 500;">矢量数据 © 天地图 · 国家地理信息公共服务平台 tianditu.gov.cn</span>',
  });

  googleAttributionRef.current = new maplibregl.AttributionControl({
    compact: false,
    customAttribution: "天地图",
  });

  map.addControl(googleSatelliteAttributionRef.current, "bottom-right");
  map.addControl(osmAttributionRef.current, "bottom-right");
  map.addControl(googleAttributionRef.current, "bottom-right");

  osmAttributionRef.current._container.style.display = "none";
  googleAttributionRef.current._container.style.display = "none";
};
