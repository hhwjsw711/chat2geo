import * as turf from "@turf/turf";

export const calculateGeometryArea = (geometry: GeoJSON.GeoJsonObject) => {
  const area = turf.area(geometry as turf.AllGeoJSON);
  const areaInKm2 = turf.convertArea(area, "meters", "kilometers");
  return areaInKm2;
};

export const checkGeometryAreaIsLessThanThreshold = (
  geometry: GeoJSON.GeoJsonObject,
  threshold: number // in square kilometers
) => {
  const area = calculateGeometryArea(geometry);
  return area < threshold;
};
