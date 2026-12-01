import maplibregl from "maplibre-gl";

// Tianditu basemaps served through the internal proxy routes.
// Layer IDs (tiandituSatellite / tiandituAnnotation / tiandituVector) are
// referenced by use-basemap-toggle.ts when switching basemaps.
export const initializeMap = (containerId: string): maplibregl.Map => {
  return new maplibregl.Map({
    container: containerId,
    attributionControl: false,

    style: {
      version: 8,
      sources: {
        "tianditu-satellite": {
          type: "raster",
          tiles: [
            "/api/services/google-maps/basemaps/satellite?z={z}&x={x}&y={y}",
          ],
          tileSize: 256,
        },
        "tianditu-annotation": {
          type: "raster",
          tiles: [
            "/api/services/google-maps/basemaps/annotation?z={z}&x={x}&y={y}",
          ],
          tileSize: 256,
        },
        "tianditu-vector": {
          type: "raster",
          tiles: [
            "/api/services/google-maps/basemaps/roadmap?z={z}&x={x}&y={y}",
          ],
          tileSize: 256,
        },
      },
      layers: [
        {
          id: "tiandituSatellite",
          type: "raster",
          source: "tianditu-satellite",
          minzoom: 0,
          maxzoom: 18,
          layout: {
            visibility: "visible",
          },
        },
        {
          id: "tiandituAnnotation",
          type: "raster",
          source: "tianditu-annotation",
          minzoom: 0,
          maxzoom: 18,
          layout: {
            visibility: "visible",
          },
        },
        {
          id: "tiandituVector",
          type: "raster",
          source: "tianditu-vector",
          minzoom: 0,
          maxzoom: 18,
          layout: {
            visibility: "none",
          },
        },
      ],
    },

    center: [-76.493, 44.2334],
    zoom: 2,
    pitch: 0,
    bearing: 0,
    antialias: true,
  });
};
