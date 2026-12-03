"use client";

import * as turf from "@turf/turf";
import type { StudioLayer } from "@/stores/use-studio-store";
import { nextLayerColor } from "@/stores/use-studio-store";

function computeFieldsFromGeoJSON(fc: GeoJSON.FeatureCollection): string[] {
  const keys = new Set<string>();
  for (const f of fc.features.slice(0, 200)) {
    if (f.properties) {
      for (const k of Object.keys(f.properties)) keys.add(k);
    }
  }
  return Array.from(keys);
}

function safeBbox(fc: GeoJSON.FeatureCollection): [number, number, number, number] | undefined {
  if (!fc.features.length) return undefined;
  try {
    const b = turf.bbox(fc);
    if (b.every((n) => Number.isFinite(n))) {
      return [b[0], b[1], b[2], b[3]];
    }
  } catch {
    // ignore invalid geometries
  }
  return undefined;
}

function parseCsvText(text: string): {
  headers: string[];
  rows: Array<Record<string, unknown>>;
} {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
  const rows: Array<Record<string, unknown>> = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    const row: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      const raw = cols[idx] ?? "";
      const num = Number(raw);
      row[h] = raw !== "" && !Number.isNaN(num) ? num : raw;
    });
    rows.push(row);
  }
  return { headers, rows };
}

export async function loadLocalFileToLayer(
  file: File,
  existingCount: number
): Promise<StudioLayer> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const baseName = file.name.replace(/\.[^.]+$/, "");
  const id = `layer-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();

  if (ext === "geojson" || ext === "json") {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const fc: GeoJSON.FeatureCollection =
      parsed.type === "FeatureCollection"
        ? parsed
        : parsed.type === "Feature"
        ? { type: "FeatureCollection", features: [parsed] }
        : {
            type: "FeatureCollection",
            features: [{ type: "Feature", geometry: parsed, properties: {} }],
          };
    const geomType = fc.features[0]?.geometry?.type ?? "Geometry";
    return {
      id,
      name: baseName,
      kind: "vector",
      visible: true,
      color: nextLayerColor(existingCount),
      featureCount: fc.features.length,
      geometryType: geomType,
      geojson: fc,
      fields: computeFieldsFromGeoJSON(fc),
      bbox: safeBbox(fc),
      crs: "EPSG:4326",
      sourceName: file.name,
      addedAt: now,
    };
  }

  if (ext === "zip") {
    const buf = await file.arrayBuffer();
    const shpModule = await import("shpjs");
    const parseShp = shpModule.default ?? (shpModule as any);
    const parsed = await parseShp(buf);
    const fc: GeoJSON.FeatureCollection = Array.isArray(parsed)
      ? parsed[0]
      : parsed;
    const geomType = fc.features?.[0]?.geometry?.type ?? "Polygon";
    return {
      id,
      name: baseName,
      kind: "vector",
      visible: true,
      color: nextLayerColor(existingCount),
      featureCount: fc.features?.length ?? 0,
      geometryType: geomType,
      geojson: fc,
      fields: computeFieldsFromGeoJSON(fc),
      bbox: safeBbox(fc),
      crs: "EPSG:4326",
      sourceName: file.name,
      addedAt: now,
    };
  }

  if (ext === "csv") {
    const text = await file.text();
    const { headers, rows } = parseCsvText(text);
    const latKey = headers.find((h) => /^(lat|latitude|y)$/i.test(h));
    const lngKey = headers.find((h) => /^(lon|lng|longitude|x)$/i.test(h));

    if (latKey && lngKey) {
      const features: GeoJSON.Feature[] = rows
        .filter(
          (r) => typeof r[latKey] === "number" && typeof r[lngKey] === "number"
        )
        .map((r) => ({
          type: "Feature",
          geometry: {
            type: "Point",
            coordinates: [r[lngKey] as number, r[latKey] as number],
          },
          properties: { ...r },
        }));
      const fc: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features,
      };
      return {
        id,
        name: baseName,
        kind: "vector",
        visible: true,
        color: nextLayerColor(existingCount),
        featureCount: features.length,
        geometryType: "Point",
        geojson: fc,
        rows,
        fields: headers,
        bbox: safeBbox(fc),
        crs: "EPSG:4326",
        sourceName: file.name,
        addedAt: now,
      };
    }

    return {
      id,
      name: baseName,
      kind: "table",
      visible: true,
      color: nextLayerColor(existingCount),
      featureCount: rows.length,
      rows,
      fields: headers,
      crs: "Tabular",
      sourceName: file.name,
      addedAt: now,
    };
  }

  throw new Error(`Unsupported file format ".${ext}". Use GeoJSON, CSV, or zipped Shapefile.`);
}

export function exportLayerToFile(layer: StudioLayer) {
  let content = "";
  let mime = "application/json";
  let filename = `${layer.name}.geojson`;

  if (layer.kind === "vector" && layer.geojson) {
    content = JSON.stringify(layer.geojson, null, 2);
  } else {
    const rows =
      layer.rows ??
      (layer.geojson?.features.map((f) => f.properties ?? {}) ?? []);
    const fields = layer.fields.length
      ? layer.fields
      : Object.keys(rows[0] ?? {});
    const lines = [
      fields.join(","),
      ...rows.map((r) =>
        fields.map((k) => JSON.stringify(r[k] ?? "")).join(",")
      ),
    ];
    content = lines.join("\n");
    mime = "text/csv;charset=utf-8;";
    filename = `${layer.name}.csv`;
  }

  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function runClientGeoprocessing(params: {
  toolId: string;
  inputLayer: StudioLayer;
  secondaryLayer?: StudioLayer;
  distanceMeters?: number;
  field?: string;
  operator?: string;
  value?: string;
  outputName?: string;
  existingCount: number;
}): StudioLayer {
  const {
    toolId,
    inputLayer,
    secondaryLayer,
    distanceMeters = 500,
    field,
    operator = "=",
    value = "",
    outputName,
    existingCount,
  } = params;

  const id = `layer-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();
  const name = outputName?.trim() || `${inputLayer.name}_${toolId}`;

  if (toolId === "buffer" && inputLayer.geojson) {
    const buffered = turf.buffer(inputLayer.geojson, distanceMeters / 1000, {
      units: "kilometers",
    }) as GeoJSON.FeatureCollection;
    return {
      id,
      name,
      kind: "vector",
      visible: true,
      color: nextLayerColor(existingCount),
      featureCount: buffered.features.length,
      geometryType: "Polygon",
      geojson: buffered,
      fields: computeFieldsFromGeoJSON(buffered),
      bbox: safeBbox(buffered),
      crs: inputLayer.crs,
      addedAt: now,
    };
  }

  if (toolId === "filter") {
    const matches = (props: Record<string, unknown> | null | undefined) => {
      if (!field) return true;
      const v = props?.[field];
      const numV = Number(v);
      const numTarget = Number(value);
      const bothNum = !Number.isNaN(numV) && value !== "" && !Number.isNaN(numTarget);
      switch (operator) {
        case "=":
          return String(v ?? "") === value;
        case "!=":
          return String(v ?? "") !== value;
        case ">":
          return bothNum ? numV > numTarget : String(v ?? "") > value;
        case ">=":
          return bothNum ? numV >= numTarget : String(v ?? "") >= value;
        case "<":
          return bothNum ? numV < numTarget : String(v ?? "") < value;
        case "<=":
          return bothNum ? numV <= numTarget : String(v ?? "") <= value;
        case "contains":
          return String(v ?? "").toLowerCase().includes(value.toLowerCase());
        default:
          return true;
      }
    };

    if (inputLayer.geojson) {
      const features = inputLayer.geojson.features.filter((f) =>
        matches(f.properties)
      );
      const fc: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features,
      };
      return {
        id,
        name,
        kind: "vector",
        visible: true,
        color: nextLayerColor(existingCount),
        featureCount: features.length,
        geometryType: inputLayer.geometryType,
        geojson: fc,
        fields: inputLayer.fields,
        bbox: safeBbox(fc),
        crs: inputLayer.crs,
        addedAt: now,
      };
    }

    const rows = (inputLayer.rows ?? []).filter((r) => matches(r));
    return {
      id,
      name,
      kind: "table",
      visible: true,
      color: nextLayerColor(existingCount),
      featureCount: rows.length,
      rows,
      fields: inputLayer.fields,
      crs: "Tabular",
      addedAt: now,
    };
  }

  if (toolId === "clip" && inputLayer.geojson && secondaryLayer?.geojson) {
    const maskBbox = turf.bbox(secondaryLayer.geojson);
    const maskPoly = turf.bboxPolygon(maskBbox);
    const kept = inputLayer.geojson.features.filter((f) => {
      try {
        return turf.booleanIntersects(f as any, maskPoly);
      } catch {
        return false;
      }
    });
    const fc: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: kept,
    };
    return {
      id,
      name,
      kind: "vector",
      visible: true,
      color: nextLayerColor(existingCount),
      featureCount: kept.length,
      geometryType: inputLayer.geometryType,
      geojson: fc,
      fields: inputLayer.fields,
      bbox: safeBbox(fc),
      crs: inputLayer.crs,
      addedAt: now,
    };
  }

  if (toolId === "summary_statistics") {
    const rows =
      inputLayer.rows ??
      (inputLayer.geojson?.features.map((f) => f.properties ?? {}) ?? []);
    const targetField = field || inputLayer.fields[0] || "value";
    const nums = rows
      .map((r) => Number(r[targetField]))
      .filter((n) => !Number.isNaN(n));
    const sum = nums.reduce((a, b) => a + b, 0);
    const summaryRows = [
      {
        field: targetField,
        count: rows.length,
        numeric_count: nums.length,
        sum: Number(sum.toFixed(4)),
        mean: nums.length ? Number((sum / nums.length).toFixed(4)) : null,
        min: nums.length ? Math.min(...nums) : null,
        max: nums.length ? Math.max(...nums) : null,
      },
    ];
    return {
      id,
      name,
      kind: "table",
      visible: true,
      color: nextLayerColor(existingCount),
      featureCount: 1,
      rows: summaryRows,
      fields: ["field", "count", "numeric_count", "sum", "mean", "min", "max"],
      crs: "Tabular",
      addedAt: now,
    };
  }

  // Fallback clone for dissolve / spatial_join / calculate_field / project
  const clonedGeojson = inputLayer.geojson
    ? (JSON.parse(JSON.stringify(inputLayer.geojson)) as GeoJSON.FeatureCollection)
    : undefined;
  return {
    id,
    name,
    kind: inputLayer.kind,
    visible: true,
    color: nextLayerColor(existingCount),
    featureCount: inputLayer.featureCount,
    geometryType: inputLayer.geometryType,
    geojson: clonedGeojson,
    rows: inputLayer.rows ? [...inputLayer.rows] : undefined,
    fields: [...inputLayer.fields],
    bbox: inputLayer.bbox,
    crs: toolId === "project" ? value || "EPSG:3857" : inputLayer.crs,
    addedAt: now,
  };
}
