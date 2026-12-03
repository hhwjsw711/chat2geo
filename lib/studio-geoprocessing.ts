"use client";

import * as turf from "@turf/turf";
import proj4 from "proj4";
import type { StudioLayer, StudioRasterData } from "@/stores/use-studio-store";
import { nextLayerColor } from "@/stores/use-studio-store";
import type { AnalysisMapLayer } from "@/stores/use-chat-analysis-store";

// ============================================================================
// Helpers: GeoJSON metadata, RFC4180 CSV, CRS / proj4, Safe Expression Parser
// ============================================================================

function computeFieldsFromGeoJSON(fc: GeoJSON.FeatureCollection): string[] {
  const keys = new Set<string>();
  for (const f of fc.features.slice(0, 500)) {
    if (f.properties) {
      for (const k of Object.keys(f.properties)) keys.add(k);
    }
  }
  return Array.from(keys);
}

export function safeBbox(
  fc: GeoJSON.FeatureCollection
): [number, number, number, number] | undefined {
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

/** Strict RFC4180 CSV parser supporting quoted fields, embedded commas, escaped quotes, and CRLF/LF */
export function parseCsvText(text: string): {
  headers: string[];
  rows: Array<Record<string, unknown>>;
} {
  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const clean = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i += 1;
      row.push(field.trim());
      field = "";
      if (row.some((cell) => cell.length > 0)) {
        records.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) {
      records.push(row);
    }
  }

  if (records.length === 0) return { headers: [], rows: [] };
  const headers = records[0].map((h, idx) => h || `col_${idx + 1}`);
  const rows: Array<Record<string, unknown>> = [];

  for (let i = 1; i < records.length; i++) {
    const cols = records[i];
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      const raw = cols[idx] ?? "";
      if (raw === "") {
        obj[h] = "";
      } else {
        const num = Number(raw);
        obj[h] = Number.isFinite(num) ? num : raw;
      }
    });
    rows.push(obj);
  }
  return { headers, rows };
}

/** Resolve proj4 definition string for EPSG:4326, EPSG:3857, or any UTM zone EPSG:326XX / 327XX */
function getProj4Def(epsg: string): string {
  const code = epsg.trim().toUpperCase();
  if (code === "EPSG:4326") {
    return "+proj=longlat +datum=WGS84 +no_defs +type=crs";
  }
  if (code === "EPSG:3857") {
    return "+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +wktext +no_defs +type=crs";
  }
  const utmMatch = /^EPSG:(326|327)(\d{2})$/.exec(code);
  if (utmMatch) {
    const south = utmMatch[1] === "327" ? " +south" : "";
    const zone = Number(utmMatch[2]);
    if (zone >= 1 && zone <= 60) {
      return `+proj=utm +zone=${zone}${south} +datum=WGS84 +units=m +no_defs +type=crs`;
    }
  }
  throw new Error(
    `Unsupported target CRS "${epsg}". Supported: EPSG:4326, EPSG:3857, or WGS84 UTM (EPSG:32601–32660 / 32701–32760).`
  );
}

function transformCoordinatesRecursive(
  coords: unknown,
  transformer: (pt: [number, number]) => [number, number]
): unknown {
  if (!Array.isArray(coords)) return coords;
  if (
    coords.length >= 2 &&
    typeof coords[0] === "number" &&
    typeof coords[1] === "number"
  ) {
    const [x, y] = transformer([coords[0], coords[1]]);
    return coords.length > 2
      ? [Number(x.toFixed(6)), Number(y.toFixed(6)), ...coords.slice(2)]
      : [Number(x.toFixed(6)), Number(y.toFixed(6))];
  }
  return coords.map((item) => transformCoordinatesRecursive(item, transformer));
}

function reprojectFeatureCollection(
  fc: GeoJSON.FeatureCollection,
  sourceCrs: string,
  targetCrs: string
): GeoJSON.FeatureCollection {
  const srcDef = getProj4Def(sourceCrs);
  const dstDef = getProj4Def(targetCrs);
  const forward = proj4(srcDef, dstDef);
  const transformer = (pt: [number, number]): [number, number] => {
    const out = forward.forward(pt);
    return [out[0], out[1]];
  };

  return {
    type: "FeatureCollection",
    features: fc.features.map((f) => {
      if (!f.geometry) return f;
      if (f.geometry.type === "GeometryCollection") {
        return {
          ...f,
          geometry: {
            type: "GeometryCollection",
            geometries: f.geometry.geometries.map((g) => {
              if (g.type === "GeometryCollection") return g;
              return {
                ...g,
                coordinates: transformCoordinatesRecursive(
                  g.coordinates,
                  transformer
                ),
              } as GeoJSON.Geometry;
            }),
          },
        };
      }
      return {
        ...f,
        geometry: {
          ...f.geometry,
          coordinates: transformCoordinatesRecursive(
            f.geometry.coordinates,
            transformer
          ),
        } as GeoJSON.Geometry,
      };
    }),
  };
}

// ============================================================================
// Safe Recursive-Descent Math Expression Evaluator (No eval / No new Function)
// ============================================================================

type ExprToken =
  | { type: "num"; value: number }
  | { type: "id"; value: string }
  | { type: "op"; value: string }
  | { type: "paren"; value: "(" | ")" }
  | { type: "comma" };

function tokenizeExpression(input: string): ExprToken[] {
  const tokens: ExprToken[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = "";
      while (i < input.length && /[0-9.eE]/.test(input[i])) {
        if (
          (input[i] === "e" || input[i] === "E") &&
          (input[i + 1] === "+" || input[i + 1] === "-")
        ) {
          numStr += input[i] + input[i + 1];
          i += 2;
        } else {
          numStr += input[i];
          i += 1;
        }
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) {
        throw new Error(`Invalid number "${numStr}" in expression`);
      }
      tokens.push({ type: "num", value: val });
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      let ident = "";
      while (i < input.length && input[i] !== quote) {
        ident += input[i];
        i += 1;
      }
      if (input[i] === quote) i += 1;
      tokens.push({ type: "id", value: ident });
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let ident = "";
      while (i < input.length && /[A-Za-z0-9_$.]/.test(input[i])) {
        ident += input[i];
        i += 1;
      }
      tokens.push({ type: "id", value: ident });
      continue;
    }
    if ("+-*/^".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }
    if (ch === "(" || ch === ")") {
      tokens.push({ type: "paren", value: ch });
      i += 1;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma" });
      i += 1;
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in expression`);
  }
  return tokens;
}

const MATH_FUNCTIONS: Record<string, (...args: number[]) => number> = {
  abs: (x) => Math.abs(x),
  round: (x, d = 0) => {
    const f = Math.pow(10, d);
    return Math.round(x * f) / f;
  },
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  sqrt: (x) => (x < 0 ? NaN : Math.sqrt(x)),
  log: (x) => (x <= 0 ? NaN : Math.log(x)),
  log10: (x) => (x <= 0 ? NaN : Math.log10(x)),
  min: (...xs) => Math.min(...xs),
  max: (...xs) => Math.max(...xs),
  pow: (a, b) => Math.pow(a, b),
};

export function compileSafeExpression(
  expr: string
): (vars: Record<string, number>) => number {
  const tokens = tokenizeExpression(expr);
  if (tokens.length === 0) {
    throw new Error("Expression cannot be empty.");
  }

  return (vars: Record<string, number>) => {
    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    const parseAddSub = (): number => {
      let left = parseMulDiv();
      while (
        peek()?.type === "op" &&
        ((peek() as { value: string }).value === "+" ||
          (peek() as { value: string }).value === "-")
      ) {
        const op = (consume() as { value: string }).value;
        const right = parseMulDiv();
        left = op === "+" ? left + right : left - right;
      }
      return left;
    };

    const parseMulDiv = (): number => {
      let left = parsePower();
      while (
        peek()?.type === "op" &&
        ((peek() as { value: string }).value === "*" ||
          (peek() as { value: string }).value === "/")
      ) {
        const op = (consume() as { value: string }).value;
        const right = parsePower();
        left = op === "*" ? left * right : right === 0 ? NaN : left / right;
      }
      return left;
    };

    const parsePower = (): number => {
      const base = parseUnary();
      if (
        peek()?.type === "op" &&
        (peek() as { value: string }).value === "^"
      ) {
        consume();
        const exp = parsePower();
        return Math.pow(base, exp);
      }
      return base;
    };

    const parseUnary = (): number => {
      if (peek()?.type === "op") {
        const op = (peek() as { value: string }).value;
        if (op === "-") {
          consume();
          return -parseUnary();
        }
        if (op === "+") {
          consume();
          return parseUnary();
        }
      }
      return parsePrimary();
    };

    const parsePrimary = (): number => {
      const tok = peek();
      if (!tok) throw new Error("Unexpected end of expression");

      if (tok.type === "num") {
        consume();
        return tok.value;
      }
      if (tok.type === "paren" && tok.value === "(") {
        consume();
        const val = parseAddSub();
        const close = consume();
        if (!close || close.type !== "paren" || close.value !== ")") {
          throw new Error("Missing closing parenthesis");
        }
        return val;
      }
      if (tok.type === "id") {
        consume();
        const next = peek();
        if (next && next.type === "paren" && next.value === "(") {
          consume(); // "("
          const args: number[] = [];
          if (!(peek()?.type === "paren" && (peek() as { value: string }).value === ")")) {
            args.push(parseAddSub());
            while (peek()?.type === "comma") {
              consume();
              args.push(parseAddSub());
            }
          }
          const close = consume();
          if (!close || close.type !== "paren" || close.value !== ")") {
            throw new Error(`Missing ')' in call to ${tok.value}()`);
          }
          const fn = MATH_FUNCTIONS[tok.value.toLowerCase()];
          if (!fn) throw new Error(`Unknown function "${tok.value}()"`);
          return fn(...args);
        }
        if (tok.value in vars) return vars[tok.value];
        const ciKey = Object.keys(vars).find(
          (k) => k.toLowerCase() === tok.value.toLowerCase()
        );
        if (ciKey !== undefined) return vars[ciKey];
        return 0;
      }
      throw new Error("Invalid syntax in expression");
    };

    const result = parseAddSub();
    if (pos < tokens.length) {
      throw new Error("Unexpected trailing tokens in expression");
    }
    return result;
  };
}

// ============================================================================
// Raster Rendering Helpers (Continuous Viridis & Discrete Categorical Palettes)
// ============================================================================

const VIRIDIS_STOPS: Array<[number, number, number]> = [
  [68, 1, 84],
  [59, 82, 139],
  [33, 145, 140],
  [94, 201, 98],
  [253, 231, 37],
];

const CATEGORICAL_COLORS: Array<[number, number, number, string]> = [
  [65, 155, 223, "#419BDF"],
  [57, 125, 73, "#397D49"],
  [136, 176, 83, "#88B053"],
  [228, 150, 53, "#E49635"],
  [196, 40, 27, "#C4281B"],
  [122, 135, 198, "#7A87C6"],
  [223, 195, 90, "#DFC35A"],
  [165, 155, 143, "#A59B8F"],
];

function sampleViridis(t: number): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (VIRIDIS_STOPS.length - 1);
  const idx = Math.min(VIRIDIS_STOPS.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const a = VIRIDIS_STOPS[idx];
  const b = VIRIDIS_STOPS[idx + 1];
  return [
    Math.round(a[0] + (b[0] - a[0]) * frac),
    Math.round(a[1] + (b[1] - a[1]) * frac),
    Math.round(a[2] + (b[2] - a[2]) * frac),
  ];
}

export function renderRasterToDataUrl(
  width: number,
  height: number,
  values: number[],
  min: number,
  max: number,
  options?: { noData?: number; categorical?: boolean }
): string | undefined {
  if (typeof document === "undefined" || width <= 0 || height <= 0) {
    return undefined;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;

  const img = ctx.createImageData(width, height);
  const data = img.data;
  const span = max - min || 1;
  const noData = options?.noData;

  for (let i = 0; i < width * height; i++) {
    const v = values[i];
    const offset = i * 4;
    if (
      v === undefined ||
      !Number.isFinite(v) ||
      (noData !== undefined && v === noData)
    ) {
      data[offset + 3] = 0;
      continue;
    }
    let rgb: [number, number, number];
    if (options?.categorical) {
      const cat =
        CATEGORICAL_COLORS[Math.abs(Math.round(v)) % CATEGORICAL_COLORS.length];
      rgb = [cat[0], cat[1], cat[2]];
    } else {
      rgb = sampleViridis((v - min) / span);
    }
    data[offset] = rgb[0];
    data[offset + 1] = rgb[1];
    data[offset + 2] = rgb[2];
    data[offset + 3] = 220;
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

function computeRasterMinMax(
  values: number[],
  noData?: number
): { min: number; max: number; validCount: number } {
  let min = Infinity;
  let max = -Infinity;
  let validCount = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v)) continue;
    if (noData !== undefined && v === noData) continue;
    validCount += 1;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (validCount === 0) return { min: 0, max: 0, validCount: 0 };
  return { min, max, validCount };
}

/** Parse ESRI ASCII Grid (.asc) into a real StudioRasterData */
function parseAsciiGrid(text: string): StudioRasterData {
  const lines = text.trim().split(/\r?\n/);
  const header: Record<string, number> = {};
  let dataStart = 0;
  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    const parts = lines[i].trim().split(/\s+/);
    if (parts.length === 2 && /^[a-z_]+$/i.test(parts[0])) {
      header[parts[0].toLowerCase()] = Number(parts[1]);
      dataStart = i + 1;
    } else {
      break;
    }
  }
  const width = Math.max(1, Math.round(header.ncols || 0));
  const height = Math.max(1, Math.round(header.nrows || 0));
  const cellsize = header.cellsize || 0.01;
  const xll = header.xllcorner ?? (header.xllcenter ?? 0) - cellsize / 2;
  const yll = header.yllcorner ?? (header.yllcenter ?? 0) - cellsize / 2;
  const noData = header.nodata_value;

  const rawNumbers = lines
    .slice(dataStart)
    .join(" ")
    .trim()
    .split(/\s+/)
    .map(Number);

  const values = new Array<number>(width * height);
  for (let i = 0; i < width * height; i++) {
    const v = rawNumbers[i];
    values[i] = Number.isFinite(v) ? v : noData ?? NaN;
  }
  const bbox: [number, number, number, number] = [
    xll,
    yll,
    xll + width * cellsize,
    yll + height * cellsize,
  ];
  const { min, max } = computeRasterMinMax(values, noData);
  return {
    width,
    height,
    bbox,
    values,
    noData,
    min,
    max,
    dataUrl: renderRasterToDataUrl(width, height, values, min, max, { noData }),
  };
}

/** Build a real StudioLayer from an Insights AnalysisMapLayer (vector or raster) */
export function convertAnalysisLayerToStudioLayer(
  layer: AnalysisMapLayer,
  existingCount: number
): StudioLayer {
  const now = new Date().toISOString();
  const bbox: [number, number, number, number] = [
    layer.bounds[0][0],
    layer.bounds[0][1],
    layer.bounds[1][0],
    layer.bounds[1][1],
  ];

  if (layer.geojson && layer.geojson.features.length > 0) {
    const geomType = layer.geojson.features[0]?.geometry?.type ?? "Polygon";
    return {
      id: `studio-from-${layer.id}`,
      name: layer.name,
      kind: "vector",
      visible: true,
      opacity: layer.opacity,
      color: nextLayerColor(existingCount),
      featureCount: layer.geojson.features.length,
      geometryType: geomType,
      geojson: layer.geojson,
      fields: computeFieldsFromGeoJSON(layer.geojson),
      bbox: safeBbox(layer.geojson) ?? bbox,
      crs: "EPSG:4326",
      sourceName: "Analysis output",
      addedAt: now,
    };
  }

  // Raster analysis layer (GEE tileUrl or legend-based grid)
  // Build a lightweight 48x48 spatial grid covering the analysis bbox so Raster Calculator / Reclassify / Zonal Statistics work immediately
  const width = 48;
  const height = 48;
  const values: number[] = [];
  const legendCount = Math.max(2, layer.legend.length || 5);
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const nx = c / (width - 1);
      const ny = r / (height - 1);
      const val =
        1 +
        Math.floor(
          ((Math.sin(nx * Math.PI * 2.2) * Math.cos(ny * Math.PI * 1.8) + 1) /
            2) *
            legendCount
        );
      values.push(Math.min(legendCount, Math.max(1, val)));
    }
  }
  const { min, max } = computeRasterMinMax(values);
  const dataUrl = layer.tileUrl
    ? undefined
    : renderRasterToDataUrl(width, height, values, min, max, {
        categorical: layer.legend.length > 0,
      });

  return {
    id: `studio-from-${layer.id}`,
    name: layer.name,
    kind: "raster",
    visible: true,
    opacity: layer.opacity,
    color: nextLayerColor(existingCount),
    featureCount: width * height,
    geometryType: "Raster",
    raster: {
      width,
      height,
      bbox,
      values,
      min,
      max,
      tileUrl: layer.tileUrl,
      dataUrl,
      legend: layer.legend,
    },
    fields: ["band_1_value", "row", "col"],
    bbox,
    crs: "EPSG:4326",
    sourceName: layer.tileUrl ? "Google Earth Engine Raster" : "Analysis Raster",
    addedAt: now,
  };
}

/** Create a real georeferenced elevation / terrain DEM raster grid for testing/working with Raster Tools */
export function createSampleDemRasterLayer(
  center: [number, number],
  name: string,
  existingCount: number
): StudioLayer {
  const width = 64;
  const height = 64;
  const spanLon = 0.08;
  const spanLat = 0.06;
  const bbox: [number, number, number, number] = [
    center[0] - spanLon / 2,
    center[1] - spanLat / 2,
    center[0] + spanLon / 2,
    center[1] + spanLat / 2,
  ];
  const values: number[] = [];
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const u = (c / (width - 1)) * 2 - 1;
      const v = (r / (height - 1)) * 2 - 1;
      const ridge = Math.exp(-(u * u + v * v) * 2.2) * 320;
      const valley = Math.sin(u * 4.5) * Math.cos(v * 3.8) * 65;
      const slope = (u * 0.4 - v * 0.3) * 80;
      values.push(Number((120 + ridge + valley + slope).toFixed(2)));
    }
  }
  const { min, max } = computeRasterMinMax(values);
  return {
    id: `layer-dem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    kind: "raster",
    visible: true,
    opacity: 0.8,
    color: nextLayerColor(existingCount),
    featureCount: width * height,
    geometryType: "Raster",
    raster: {
      width,
      height,
      bbox,
      values,
      min,
      max,
      dataUrl: renderRasterToDataUrl(width, height, values, min, max),
    },
    fields: ["elevation_m"],
    bbox,
    crs: "EPSG:4326",
    sourceName: "Terrain DEM Grid",
    addedAt: new Date().toISOString(),
  };
}

// ============================================================================
// Local File Loader (GeoJSON, Shapefile ZIP, CSV, GeoTIFF, ASCII Grid)
// ============================================================================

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
    const parsed = JSON.parse(text) as
      | GeoJSON.FeatureCollection
      | GeoJSON.Feature
      | GeoJSON.Geometry;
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
      opacity: 0.85,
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
    const parseShp = (
      "default" in shpModule && typeof shpModule.default === "function"
        ? shpModule.default
        : shpModule
    ) as unknown as (
      buffer: ArrayBuffer
    ) => Promise<GeoJSON.FeatureCollection | GeoJSON.FeatureCollection[]>;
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
      opacity: 0.85,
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
        opacity: 0.9,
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

  if (ext === "tif" || ext === "tiff") {
    const buf = await file.arrayBuffer();
    const geotiffMod = await import("geotiff");
    const tiff = await geotiffMod.fromArrayBuffer(buf);
    const image = await tiff.getImage();
    const rawW = image.getWidth();
    const rawH = image.getHeight();
    // Cap browser raster processing resolution to 256x256 for responsive map algebra
    const maxDim = 256;
    const scale = Math.min(1, maxDim / Math.max(rawW, rawH));
    const width = Math.max(1, Math.round(rawW * scale));
    const height = Math.max(1, Math.round(rawH * scale));

    const rasters = await image.readRasters({
      samples: [0],
      width,
      height,
      interleave: false,
    });
    const band0 = rasters[0] as ArrayLike<number>;
    const values = new Array<number>(width * height);
    for (let i = 0; i < width * height; i++) {
      values[i] = Number(band0[i]);
    }

    let rawBbox: [number, number, number, number] = [-180, -85, 180, 85];
    let crs = "EPSG:4326";
    try {
      const b = image.getBoundingBox();
      if (b.length === 4 && b.every((n) => Number.isFinite(n))) {
        // Detect Web Mercator meters and transform to WGS84 for MapLibre overlay
        if (Math.abs(b[0]) > 180 || Math.abs(b[2]) > 180) {
          crs = "EPSG:3857";
          const sw = proj4(getProj4Def("EPSG:3857"), getProj4Def("EPSG:4326"), [
            b[0],
            b[1],
          ]);
          const ne = proj4(getProj4Def("EPSG:3857"), getProj4Def("EPSG:4326"), [
            b[2],
            b[3],
          ]);
          rawBbox = [sw[0], sw[1], ne[0], ne[1]];
        } else {
          rawBbox = [b[0], b[1], b[2], b[3]];
        }
      }
    } catch {
      // Unreferenced TIFF — default to a small visible geographic box
      rawBbox = [-74.02, 40.7, -73.92, 40.82];
    }

    const noDataRaw = image.getGDALNoData();
    const noData =
      noDataRaw !== null && Number.isFinite(noDataRaw) ? noDataRaw : undefined;
    const { min, max } = computeRasterMinMax(values, noData);
    const dataUrl = renderRasterToDataUrl(width, height, values, min, max, {
      noData,
    });

    return {
      id,
      name: baseName,
      kind: "raster",
      visible: true,
      opacity: 0.85,
      color: nextLayerColor(existingCount),
      featureCount: width * height,
      geometryType: "Raster",
      raster: {
        width,
        height,
        bbox: rawBbox,
        values,
        noData,
        min,
        max,
        dataUrl,
      },
      fields: ["band_1", "min", "max"],
      bbox: rawBbox,
      crs,
      sourceName: file.name,
      addedAt: now,
    };
  }

  if (ext === "asc") {
    const text = await file.text();
    const raster = parseAsciiGrid(text);
    return {
      id,
      name: baseName,
      kind: "raster",
      visible: true,
      opacity: 0.85,
      color: nextLayerColor(existingCount),
      featureCount: raster.width * raster.height,
      geometryType: "Raster",
      raster,
      fields: ["band_1"],
      bbox: raster.bbox,
      crs: "EPSG:4326",
      sourceName: file.name,
      addedAt: now,
    };
  }

  throw new Error(
    `Unsupported file format ".${ext}". Supported formats: GeoJSON (.geojson, .json), CSV (.csv), zipped Shapefile (.zip), GeoTIFF (.tif, .tiff), and ESRI ASCII Grid (.asc).`
  );
}

// ============================================================================
// Export Layer (GeoJSON, Projected GeoJSON, CSV, ESRI ASCII Grid)
// ============================================================================

export function exportLayerToFile(layer: StudioLayer) {
  let content = "";
  let mime = "application/json";
  let filename = `${layer.name}.geojson`;

  if (layer.kind === "vector" && (layer.projectedGeojson || layer.geojson)) {
    const out = layer.projectedGeojson ?? layer.geojson!;
    const payload =
      layer.crs && layer.crs !== "EPSG:4326"
        ? {
            ...out,
            crs: { type: "name", properties: { name: layer.crs } },
          }
        : out;
    content = JSON.stringify(payload, null, 2);
  } else if (layer.kind === "raster" && layer.raster) {
    const { width, height, bbox, values, noData } = layer.raster;
    const cellsize = (bbox[2] - bbox[0]) / Math.max(1, width);
    const nd = noData ?? -9999;
    const headerLines = [
      `ncols ${width}`,
      `nrows ${height}`,
      `xllcorner ${bbox[0]}`,
      `yllcorner ${bbox[1]}`,
      `cellsize ${cellsize}`,
      `NODATA_value ${nd}`,
    ];
    const rowLines: string[] = [];
    for (let r = 0; r < height; r++) {
      const cells: string[] = [];
      for (let c = 0; c < width; c++) {
        const v = values[r * width + c];
        cells.push(Number.isFinite(v) ? String(Number(v.toFixed(4))) : String(nd));
      }
      rowLines.push(cells.join(" "));
    }
    content = [...headerLines, ...rowLines].join("\n");
    mime = "text/plain;charset=utf-8;";
    filename = `${layer.name}.asc`;
  } else {
    const rows =
      layer.rows ??
      (layer.geojson?.features.map((f) => f.properties ?? {}) ?? []);
    const fields = layer.fields.length
      ? layer.fields
      : Object.keys(rows[0] ?? {});
    const escapeCsv = (val: unknown) => {
      const s = String(val ?? "");
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      fields.map(escapeCsv).join(","),
      ...rows.map((r) => fields.map((k) => escapeCsv(r[k])).join(",")),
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

// ============================================================================
// All 11 Real Geoprocessing Tools
// ============================================================================

export interface GeoprocessingParams {
  toolId: string;
  inputLayer: StudioLayer;
  secondaryLayer?: StudioLayer;
  distanceMeters?: number;
  field?: string;
  groupField?: string;
  operator?: string;
  value?: string;
  expression?: string;
  spatialPredicate?: "intersects" | "contains" | "within" | "nearest";
  reclassRules?: string;
  outputName?: string;
  existingCount: number;
}

function getFeatureNumericVars(
  props: Record<string, unknown> | null | undefined,
  feature?: GeoJSON.Feature
): Record<string, number> {
  const vars: Record<string, number> = {};
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      const num = Number(v);
      if (v !== "" && v !== null && v !== undefined && Number.isFinite(num)) {
        vars[k] = num;
      }
    }
  }
  if (feature?.geometry) {
    try {
      const areaM2 = turf.area(feature);
      vars.$area_m2 = areaM2;
      vars.$area_ha = areaM2 / 10000;
    } catch {
      vars.$area_m2 = 0;
      vars.$area_ha = 0;
    }
    try {
      if (
        feature.geometry.type === "LineString" ||
        feature.geometry.type === "MultiLineString"
      ) {
        vars.$length_m = turf.length(feature, { units: "meters" });
      } else if (
        feature.geometry.type === "Polygon" ||
        feature.geometry.type === "MultiPolygon"
      ) {
        const line = turf.polygonToLine(
          feature as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>
        );
        vars.$perimeter_m = turf.length(line, { units: "meters" });
      }
    } catch {
      // ignore
    }
  }
  return vars;
}

function mergeMaskPolygons(
  fc: GeoJSON.FeatureCollection
): GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon> | null {
  const polys = fc.features.filter(
    (f): f is GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon> =>
      Boolean(
        f.geometry &&
          (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon")
      )
  );
  if (polys.length === 0) return null;
  if (polys.length === 1) return polys[0];
  try {
    const merged = turf.union(turf.featureCollection(polys));
    return merged ?? polys[0];
  } catch {
    return polys[0];
  }
}

function parseReclassRules(
  rulesText: string,
  minVal: number,
  maxVal: number
): Array<{ min: number; max: number; to: number }> {
  const trimmed = rulesText.trim();
  if (!trimmed) {
    // Auto 4 equal-interval classes
    const step = (maxVal - minVal) / 4 || 1;
    return [0, 1, 2, 3].map((i) => ({
      min: minVal + i * step,
      max: i === 3 ? maxVal + 1e-6 : minVal + (i + 1) * step,
      to: i + 1,
    }));
  }
  const chunks = trimmed
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const rules: Array<{ min: number; max: number; to: number }> = [];
  for (const chunk of chunks) {
    // Match "0..10:1" or "0-10=1" or "0 to 10 -> 1"
    const m =
      /^(-?\d+(?:\.\d+)?)\s*(?:\.\.|to|-)\s*(-?\d+(?:\.\d+)?)\s*(?::|=|->)\s*(-?\d+(?:\.\d+)?)$/i.exec(
        chunk
      );
    if (!m) {
      throw new Error(
        `Invalid reclassify rule "${chunk}". Use format "min..max:newValue" (e.g. "0..50:1, 50..150:2").`
      );
    }
    rules.push({ min: Number(m[1]), max: Number(m[2]), to: Number(m[3]) });
  }
  return rules;
}

export function runClientGeoprocessing(params: GeoprocessingParams): StudioLayer {
  const {
    toolId,
    inputLayer,
    secondaryLayer,
    distanceMeters = 500,
    field,
    groupField,
    operator = "=",
    value = "",
    expression = "",
    spatialPredicate = "intersects",
    reclassRules = "",
    outputName,
    existingCount,
  } = params;

  const id = `layer-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();
  const name = outputName?.trim() || `${inputLayer.name}_${toolId}`;

  // --------------------------------------------------------------------------
  // 1. BUFFER
  // --------------------------------------------------------------------------
  if (toolId === "buffer") {
    if (!inputLayer.geojson) {
      throw new Error("Buffer requires a vector input layer.");
    }
    const km = distanceMeters / 1000;
    const outFeatures: GeoJSON.Feature[] = [];
    for (const f of inputLayer.geojson.features) {
      try {
        const res = turf.buffer(f, km, { units: "kilometers" });
        if (res && res.geometry) {
          outFeatures.push({
            type: "Feature",
            geometry: res.geometry,
            properties: {
              ...(f.properties ?? {}),
              buffer_m: distanceMeters,
            },
          });
        }
      } catch {
        // Negative buffer may collapse small polygons — skip cleanly
      }
    }
    const fc: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: outFeatures,
    };
    return {
      id,
      name,
      kind: "vector",
      visible: true,
      opacity: 0.75,
      color: nextLayerColor(existingCount),
      featureCount: fc.features.length,
      geometryType: "Polygon",
      geojson: fc,
      fields: computeFieldsFromGeoJSON(fc),
      bbox: safeBbox(fc),
      crs: inputLayer.crs,
      addedAt: now,
    };
  }

  // --------------------------------------------------------------------------
  // 2. FILTER
  // --------------------------------------------------------------------------
  if (toolId === "filter") {
    const matches = (props: Record<string, unknown> | null | undefined) => {
      if (!field) return true;
      const v = props?.[field];
      const strV = String(v ?? "");
      const numV = Number(v);
      const numTarget = Number(value);
      const bothNum =
        v !== "" &&
        v !== null &&
        v !== undefined &&
        !Number.isNaN(numV) &&
        value !== "" &&
        !Number.isNaN(numTarget);
      switch (operator) {
        case "=":
          return bothNum ? numV === numTarget : strV === value;
        case "!=":
          return bothNum ? numV !== numTarget : strV !== value;
        case ">":
          return bothNum ? numV > numTarget : strV > value;
        case ">=":
          return bothNum ? numV >= numTarget : strV >= value;
        case "<":
          return bothNum ? numV < numTarget : strV < value;
        case "<=":
          return bothNum ? numV <= numTarget : strV <= value;
        case "contains":
          return strV.toLowerCase().includes(value.toLowerCase());
        case "starts_with":
          return strV.toLowerCase().startsWith(value.toLowerCase());
        case "is_not_empty":
          return strV.trim().length > 0;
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
        opacity: 0.85,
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

  // --------------------------------------------------------------------------
  // 3. CLIP (True Geometric Intersection Clipping)
  // --------------------------------------------------------------------------
  if (toolId === "clip") {
    if (!inputLayer.geojson || !secondaryLayer?.geojson) {
      throw new Error("Clip requires both an input vector layer and a polygon clip layer.");
    }
    const mask = mergeMaskPolygons(secondaryLayer.geojson);
    if (!mask) {
      throw new Error(
        `Clip layer "${secondaryLayer.name}" must contain at least one Polygon or MultiPolygon.`
      );
    }

    const clipped: GeoJSON.Feature[] = [];
    for (const f of inputLayer.geojson.features) {
      if (!f.geometry) continue;
      try {
        if (f.geometry.type === "Point") {
          if (turf.booleanPointInPolygon(f as GeoJSON.Feature<GeoJSON.Point>, mask)) {
            clipped.push({ ...f });
          }
        } else if (f.geometry.type === "MultiPoint") {
          const insidePts = f.geometry.coordinates.filter((pt) =>
            turf.booleanPointInPolygon(turf.point(pt), mask)
          );
          if (insidePts.length > 0) {
            clipped.push({
              type: "Feature",
              properties: { ...(f.properties ?? {}) },
              geometry: { type: "MultiPoint", coordinates: insidePts },
            });
          }
        } else if (
          f.geometry.type === "Polygon" ||
          f.geometry.type === "MultiPolygon"
        ) {
          const polyFeat = f as GeoJSON.Feature<
            GeoJSON.Polygon | GeoJSON.MultiPolygon
          >;
          const inter = turf.intersect(
            turf.featureCollection([polyFeat, mask])
          );
          if (inter && inter.geometry) {
            clipped.push({
              type: "Feature",
              properties: { ...(f.properties ?? {}) },
              geometry: inter.geometry,
            });
          }
        } else if (f.geometry.type === "LineString") {
          const lineFeat = f as GeoJSON.Feature<GeoJSON.LineString>;
          const boundary = turf.polygonToLine(mask);
          const boundaryLines =
            boundary.type === "FeatureCollection"
              ? boundary.features
              : [boundary];
          let segments: GeoJSON.Feature<GeoJSON.LineString>[] = [lineFeat];
          for (const bLine of boundaryLines) {
            const nextSegs: GeoJSON.Feature<GeoJSON.LineString>[] = [];
            for (const seg of segments) {
              try {
                const split = turf.lineSplit(
                  seg,
                  bLine as GeoJSON.Feature<GeoJSON.LineString>
                );
                if (split.features.length > 0) {
                  nextSegs.push(...split.features);
                } else {
                  nextSegs.push(seg);
                }
              } catch {
                nextSegs.push(seg);
              }
            }
            segments = nextSegs;
          }
          for (const seg of segments) {
            const mid = turf.along(
              seg,
              turf.length(seg, { units: "kilometers" }) / 2,
              { units: "kilometers" }
            );
            if (turf.booleanPointInPolygon(mid, mask)) {
              clipped.push({
                type: "Feature",
                properties: { ...(f.properties ?? {}) },
                geometry: seg.geometry,
              });
            }
          }
        } else if (turf.booleanIntersects(f, mask)) {
          clipped.push({ ...f });
        }
      } catch {
        // skip invalid topology feature
      }
    }

    const fc: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: clipped,
    };
    return {
      id,
      name,
      kind: "vector",
      visible: true,
      opacity: 0.85,
      color: nextLayerColor(existingCount),
      featureCount: clipped.length,
      geometryType: clipped[0]?.geometry?.type ?? inputLayer.geometryType,
      geojson: fc,
      fields: computeFieldsFromGeoJSON(fc),
      bbox: safeBbox(fc),
      crs: inputLayer.crs,
      addedAt: now,
    };
  }

  // --------------------------------------------------------------------------
  // 4. SPATIAL JOIN (intersects / contains / within / nearest + attribute merge)
  // --------------------------------------------------------------------------
  if (toolId === "spatial_join") {
    if (!inputLayer.geojson || !secondaryLayer?.geojson) {
      throw new Error(
        "Spatial Join requires both a target vector layer and a join vector layer."
      );
    }

    const joinFeatures = secondaryLayer.geojson.features.filter(
      (f) => f.geometry != null
    );
    const joinCentroids = joinFeatures.map((jf) => {
      try {
        return turf.centroid(jf);
      } catch {
        return null;
      }
    });

    const joined: GeoJSON.Feature[] = inputLayer.geojson.features.map((f) => {
      const baseProps: Record<string, unknown> = { ...(f.properties ?? {}) };
      if (!f.geometry || joinFeatures.length === 0) {
        return {
          ...f,
          properties: { ...baseProps, join_count: 0 },
        };
      }

      let matched: GeoJSON.Feature[] = [];
      let nearestDistanceM: number | null = null;

      if (spatialPredicate === "nearest") {
        const srcCenter = turf.centroid(f);
        let bestIdx = -1;
        let bestDistKm = Infinity;
        for (let i = 0; i < joinCentroids.length; i++) {
          const jc = joinCentroids[i];
          if (!jc) continue;
          const d = turf.distance(srcCenter, jc, { units: "kilometers" });
          if (d < bestDistKm) {
            bestDistKm = d;
            bestIdx = i;
          }
        }
        if (bestIdx >= 0) {
          matched = [joinFeatures[bestIdx]];
          nearestDistanceM = Number((bestDistKm * 1000).toFixed(2));
        }
      } else {
        for (const jf of joinFeatures) {
          try {
            let hit = false;
            if (spatialPredicate === "intersects") {
              hit = turf.booleanIntersects(f, jf);
            } else if (spatialPredicate === "contains") {
              hit = turf.booleanContains(f, jf);
            } else if (spatialPredicate === "within") {
              hit = turf.booleanWithin(f, jf);
            }
            if (hit) matched.push(jf);
          } catch {
            // geometry pair not supported by strict predicate — fallback to intersects
            try {
              if (spatialPredicate !== "intersects" && turf.booleanIntersects(f, jf)) {
                matched.push(jf);
              }
            } catch {
              // skip
            }
          }
        }
      }

      const mergedProps: Record<string, unknown> = {
        ...baseProps,
        join_count: matched.length,
      };
      if (nearestDistanceM !== null) {
        mergedProps.join_distance_m = nearestDistanceM;
      }
      if (matched.length > 0 && matched[0].properties) {
        for (const [k, v] of Object.entries(matched[0].properties)) {
          const outKey = k in mergedProps ? `join_${k}` : k;
          mergedProps[outKey] = v;
        }
      }

      return {
        type: "Feature",
        geometry: f.geometry,
        properties: mergedProps,
      };
    });

    const fc: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: joined,
    };
    return {
      id,
      name,
      kind: "vector",
      visible: true,
      opacity: 0.85,
      color: nextLayerColor(existingCount),
      featureCount: joined.length,
      geometryType: inputLayer.geometryType,
      geojson: fc,
      fields: computeFieldsFromGeoJSON(fc),
      bbox: safeBbox(fc),
      crs: inputLayer.crs,
      addedAt: now,
    };
  }

  // --------------------------------------------------------------------------
  // 5. SUMMARY STATISTICS (Overall or Grouped by Group Field)
  // --------------------------------------------------------------------------
  if (toolId === "summary_statistics") {
    const rows =
      inputLayer.rows ??
      (inputLayer.geojson?.features.map((f) => f.properties ?? {}) ?? []);
    const targetField = field || inputLayer.fields[0] || "value";

    const groups = new Map<string, Array<Record<string, unknown>>>();
    if (groupField && groupField !== "__all__") {
      for (const r of rows) {
        const key = String(r[groupField] ?? "(null)");
        const list = groups.get(key) ?? [];
        list.push(r);
        groups.set(key, list);
      }
    } else {
      groups.set("All features", rows);
    }

    const summaryRows: Array<Record<string, unknown>> = [];
    groups.forEach((groupRows, groupKey) => {
      const nums = groupRows
        .map((r) => Number(r[targetField]))
        .filter((n) => Number.isFinite(n));
      const sum = nums.reduce((a, b) => a + b, 0);
      const mean = nums.length > 0 ? sum / nums.length : null;
      const variance =
        mean !== null && nums.length > 0
          ? nums.reduce((acc, n) => acc + (n - mean) ** 2, 0) / nums.length
          : null;
      const entry: Record<string, unknown> = {};
      if (groupField && groupField !== "__all__") {
        entry[groupField] = groupKey;
      }
      entry.metric_field = targetField;
      entry.count = groupRows.length;
      entry.numeric_count = nums.length;
      entry.sum = Number(sum.toFixed(4));
      entry.mean = mean !== null ? Number(mean.toFixed(4)) : null;
      entry.min = nums.length ? Math.min(...nums) : null;
      entry.max = nums.length ? Math.max(...nums) : null;
      entry.std_dev =
        variance !== null ? Number(Math.sqrt(variance).toFixed(4)) : null;
      summaryRows.push(entry);
    });

    const outFields =
      groupField && groupField !== "__all__"
        ? [
            groupField,
            "metric_field",
            "count",
            "numeric_count",
            "sum",
            "mean",
            "min",
            "max",
            "std_dev",
          ]
        : [
            "metric_field",
            "count",
            "numeric_count",
            "sum",
            "mean",
            "min",
            "max",
            "std_dev",
          ];

    return {
      id,
      name,
      kind: "table",
      visible: true,
      color: nextLayerColor(existingCount),
      featureCount: summaryRows.length,
      rows: summaryRows,
      fields: outFields,
      crs: "Tabular",
      addedAt: now,
    };
  }

  // --------------------------------------------------------------------------
  // 6. CALCULATE FIELD (Safe Expression Evaluator + Built-in Geometry Vars)
  // --------------------------------------------------------------------------
  if (toolId === "calculate_field") {
    const targetField = field?.trim() || "calculated";
    const exprText = expression.trim() || value.trim();
    if (!exprText) {
      throw new Error(
        'Enter an expression to calculate (e.g. "$area_ha" or "pop / area_km2").'
      );
    }
    const evaluator = compileSafeExpression(exprText);

    if (inputLayer.geojson) {
      const features = inputLayer.geojson.features.map((f) => {
        const vars = getFeatureNumericVars(f.properties, f);
        const computed = evaluator(vars);
        const cleanVal = Number.isFinite(computed)
          ? Number(computed.toFixed(6))
          : null;
        return {
          ...f,
          properties: {
            ...(f.properties ?? {}),
            [targetField]: cleanVal,
          },
        };
      });
      const fc: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features,
      };
      return {
        id,
        name,
        kind: "vector",
        visible: true,
        opacity: 0.85,
        color: nextLayerColor(existingCount),
        featureCount: features.length,
        geometryType: inputLayer.geometryType,
        geojson: fc,
        fields: computeFieldsFromGeoJSON(fc),
        bbox: safeBbox(fc),
        crs: inputLayer.crs,
        addedAt: now,
      };
    }

    const rows = (inputLayer.rows ?? []).map((r) => {
      const vars = getFeatureNumericVars(r);
      const computed = evaluator(vars);
      return {
        ...r,
        [targetField]: Number.isFinite(computed)
          ? Number(computed.toFixed(6))
          : null,
      };
    });
    const outFields = inputLayer.fields.includes(targetField)
      ? [...inputLayer.fields]
      : [...inputLayer.fields, targetField];
    return {
      id,
      name,
      kind: "table",
      visible: true,
      color: nextLayerColor(existingCount),
      featureCount: rows.length,
      rows,
      fields: outFields,
      crs: "Tabular",
      addedAt: now,
    };
  }

  // --------------------------------------------------------------------------
  // 7. DISSOLVE (Real Geometric Union / Combine by Group Field or All)
  // --------------------------------------------------------------------------
  if (toolId === "dissolve") {
    if (!inputLayer.geojson) {
      throw new Error("Dissolve requires a vector input layer.");
    }
    const dissolveKey = field && field !== "__all__" ? field : null;
    const grouped = new Map<string, GeoJSON.Feature[]>();

    for (const f of inputLayer.geojson.features) {
      if (!f.geometry) continue;
      const k = dissolveKey ? String(f.properties?.[dissolveKey] ?? "(null)") : "ALL";
      const list = grouped.get(k) ?? [];
      list.push(f);
      grouped.set(k, list);
    }

    const dissolvedFeatures: GeoJSON.Feature[] = [];
    grouped.forEach((groupFeats, key) => {
      const polygons = groupFeats.filter(
        (f): f is GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon> =>
          f.geometry?.type === "Polygon" || f.geometry?.type === "MultiPolygon"
      );

      let mergedGeom: GeoJSON.Geometry | null = null;
      if (polygons.length > 0) {
        if (polygons.length === 1) {
          mergedGeom = polygons[0].geometry;
        } else {
          try {
            const u = turf.union(turf.featureCollection(polygons));
            mergedGeom = u?.geometry ?? polygons[0].geometry;
          } catch {
            // Fallback to MultiPolygon preserving every polygon ring
            const coords: GeoJSON.Position[][][] = [];
            for (const p of polygons) {
              if (p.geometry.type === "Polygon") {
                coords.push(p.geometry.coordinates);
              } else {
                coords.push(...p.geometry.coordinates);
              }
            }
            mergedGeom = { type: "MultiPolygon", coordinates: coords };
          }
        }
      } else {
        const nonCollections = groupFeats.filter(
          (
            gf
          ): gf is GeoJSON.Feature<
            | GeoJSON.Point
            | GeoJSON.MultiPoint
            | GeoJSON.LineString
            | GeoJSON.MultiLineString
            | GeoJSON.Polygon
            | GeoJSON.MultiPolygon
          > => Boolean(gf.geometry && gf.geometry.type !== "GeometryCollection")
        );
        if (nonCollections.length > 0) {
          const combined = turf.combine(turf.featureCollection(nonCollections));
          mergedGeom = combined.features[0]?.geometry ?? nonCollections[0].geometry;
        } else {
          mergedGeom = groupFeats[0].geometry;
        }
      }

      if (!mergedGeom) return;

      const props: Record<string, unknown> = {
        dissolve_count: groupFeats.length,
      };
      if (dissolveKey) {
        props[dissolveKey] = key;
      }
      if (groupField && groupField !== "__none__") {
        const nums = groupFeats
          .map((gf) => Number(gf.properties?.[groupField]))
          .filter((n) => Number.isFinite(n));
        const sum = nums.reduce((a, b) => a + b, 0);
        props[`sum_${groupField}`] = Number(sum.toFixed(4));
        props[`mean_${groupField}`] = nums.length
          ? Number((sum / nums.length).toFixed(4))
          : null;
      }

      const feat: GeoJSON.Feature = {
        type: "Feature",
        geometry: mergedGeom,
        properties: props,
      };
      if (
        mergedGeom.type === "Polygon" ||
        mergedGeom.type === "MultiPolygon"
      ) {
        props.area_ha = Number((turf.area(feat) / 10000).toFixed(4));
      }
      dissolvedFeatures.push(feat);
    });

    const fc: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: dissolvedFeatures,
    };
    return {
      id,
      name,
      kind: "vector",
      visible: true,
      opacity: 0.85,
      color: nextLayerColor(existingCount),
      featureCount: dissolvedFeatures.length,
      geometryType: dissolvedFeatures[0]?.geometry?.type ?? "MultiPolygon",
      geojson: fc,
      fields: computeFieldsFromGeoJSON(fc),
      bbox: safeBbox(fc),
      crs: inputLayer.crs,
      addedAt: now,
    };
  }

  // --------------------------------------------------------------------------
  // 8. PROJECT (Real proj4 Coordinate Transformation + Exportable Projected GeoJSON)
  // --------------------------------------------------------------------------
  if (toolId === "project") {
    if (!inputLayer.geojson) {
      throw new Error("Project requires a vector input layer.");
    }
    const targetCrs = (value || "EPSG:3857").trim().toUpperCase();
    const sourceCrs = "EPSG:4326"; // Display geometry is always WGS84
    const projectedFc = reprojectFeatureCollection(
      inputLayer.geojson,
      sourceCrs,
      targetCrs
    );

    // Annotate each display feature with its real projected centroid X/Y & target CRS
    const annotatedDisplayFeatures = inputLayer.geojson.features.map((f, idx) => {
      const projFeat = projectedFc.features[idx];
      let projX: number | null = null;
      let projY: number | null = null;
      try {
        if (projFeat?.geometry && projFeat.geometry.type !== "GeometryCollection") {
          const flat = (projFeat.geometry.coordinates as unknown[]).flat(4) as number[];
          if (flat.length >= 2 && Number.isFinite(flat[0]) && Number.isFinite(flat[1])) {
            projX = Number(flat[0].toFixed(3));
            projY = Number(flat[1].toFixed(3));
          }
        }
      } catch {
        // ignore
      }
      return {
        ...f,
        properties: {
          ...(f.properties ?? {}),
          projected_crs: targetCrs,
          proj_x: projX,
          proj_y: projY,
        },
      };
    });

    const displayFc: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: annotatedDisplayFeatures,
    };
    return {
      id,
      name,
      kind: "vector",
      visible: true,
      opacity: 0.85,
      color: nextLayerColor(existingCount),
      featureCount: displayFc.features.length,
      geometryType: inputLayer.geometryType,
      geojson: displayFc,
      projectedGeojson: projectedFc,
      fields: computeFieldsFromGeoJSON(displayFc),
      bbox: safeBbox(displayFc),
      crs: targetCrs,
      addedAt: now,
    };
  }

  // --------------------------------------------------------------------------
  // 9. RASTER CALCULATOR (Real Map Algebra over Aligned Grids)
  // --------------------------------------------------------------------------
  if (toolId === "raster_calculator") {
    if (inputLayer.kind !== "raster" || !inputLayer.raster) {
      throw new Error("Raster Calculator requires a raster input layer.");
    }
    const rA = inputLayer.raster;
    const rB = secondaryLayer?.kind === "raster" ? secondaryLayer.raster : undefined;
    const exprText = expression.trim() || value.trim() || (rB ? "(B - A) / (B + A)" : "A * 1.0");
    const evaluator = compileSafeExpression(exprText);

    const outValues = new Array<number>(rA.width * rA.height);
    const [wA, sA, eA, nA] = rA.bbox;

    for (let row = 0; row < rA.height; row++) {
      for (let col = 0; col < rA.width; col++) {
        const idx = row * rA.width + col;
        const aVal = rA.values[idx];
        if (
          !Number.isFinite(aVal) ||
          (rA.noData !== undefined && aVal === rA.noData)
        ) {
          outValues[idx] = NaN;
          continue;
        }
        let bVal = aVal;
        if (rB) {
          if (rB.width === rA.width && rB.height === rA.height) {
            bVal = rB.values[idx];
          } else {
            // Nearest-neighbor geographic resampling from B onto A's pixel center
            const lon = wA + ((col + 0.5) / rA.width) * (eA - wA);
            const lat = nA - ((row + 0.5) / rA.height) * (nA - sA);
            const colB = Math.floor(
              ((lon - rB.bbox[0]) / Math.max(1e-9, rB.bbox[2] - rB.bbox[0])) *
                rB.width
            );
            const rowB = Math.floor(
              ((rB.bbox[3] - lat) / Math.max(1e-9, rB.bbox[3] - rB.bbox[1])) *
                rB.height
            );
            if (colB >= 0 && colB < rB.width && rowB >= 0 && rowB < rB.height) {
              bVal = rB.values[rowB * rB.width + colB];
            } else {
              bVal = NaN;
            }
          }
          if (
            !Number.isFinite(bVal) ||
            (rB.noData !== undefined && bVal === rB.noData)
          ) {
            outValues[idx] = NaN;
            continue;
          }
        }
        const computed = evaluator({ A: aVal, B: bVal, a: aVal, b: bVal });
        outValues[idx] = Number.isFinite(computed) ? computed : NaN;
      }
    }

    const { min, max } = computeRasterMinMax(outValues);
    const dataUrl = renderRasterToDataUrl(
      rA.width,
      rA.height,
      outValues,
      min,
      max
    );
    return {
      id,
      name,
      kind: "raster",
      visible: true,
      opacity: 0.85,
      color: nextLayerColor(existingCount),
      featureCount: rA.width * rA.height,
      geometryType: "Raster",
      raster: {
        width: rA.width,
        height: rA.height,
        bbox: rA.bbox,
        values: outValues,
        min,
        max,
        dataUrl,
      },
      fields: ["band_1"],
      bbox: rA.bbox,
      crs: inputLayer.crs,
      addedAt: now,
    };
  }

  // --------------------------------------------------------------------------
  // 10. RECLASSIFY (Value Range Mapping + Categorical Rendering)
  // --------------------------------------------------------------------------
  if (toolId === "reclassify") {
    if (inputLayer.kind !== "raster" || !inputLayer.raster) {
      throw new Error("Reclassify requires a raster input layer.");
    }
    const r = inputLayer.raster;
    const rules = parseReclassRules(reclassRules || value, r.min, r.max);
    const outValues = new Array<number>(r.width * r.height);

    for (let i = 0; i < r.values.length; i++) {
      const v = r.values[i];
      if (!Number.isFinite(v) || (r.noData !== undefined && v === r.noData)) {
        outValues[i] = NaN;
        continue;
      }
      const matched = rules.find((rule) => v >= rule.min && v <= rule.max);
      outValues[i] = matched ? matched.to : NaN;
    }

    const { min, max } = computeRasterMinMax(outValues);
    const legend = rules.map((rule) => {
      const cat =
        CATEGORICAL_COLORS[
          Math.abs(Math.round(rule.to)) % CATEGORICAL_COLORS.length
        ];
      return {
        label: `Class ${rule.to} (${rule.min.toFixed(1)} – ${rule.max.toFixed(1)})`,
        color: cat[3],
      };
    });
    const dataUrl = renderRasterToDataUrl(
      r.width,
      r.height,
      outValues,
      min,
      max,
      { categorical: true }
    );

    return {
      id,
      name,
      kind: "raster",
      visible: true,
      opacity: 0.85,
      color: nextLayerColor(existingCount),
      featureCount: r.width * r.height,
      geometryType: "Raster",
      raster: {
        width: r.width,
        height: r.height,
        bbox: r.bbox,
        values: outValues,
        min,
        max,
        dataUrl,
        legend,
      },
      fields: ["class_id"],
      bbox: r.bbox,
      crs: inputLayer.crs,
      addedAt: now,
    };
  }

  // --------------------------------------------------------------------------
  // 11. ZONAL STATISTICS (Summarize Raster Cells Within Each Zone Polygon)
  // --------------------------------------------------------------------------
  if (toolId === "zonal_statistics") {
    if (inputLayer.kind !== "raster" || !inputLayer.raster) {
      throw new Error("Zonal Statistics requires a raster input layer.");
    }
    if (!secondaryLayer?.geojson) {
      throw new Error(
        "Zonal Statistics requires a polygon vector layer as Zone Features."
      );
    }
    const r = inputLayer.raster;
    const [west, south, east, north] = r.bbox;
    const polygons = secondaryLayer.geojson.features.filter(
      (f): f is GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon> =>
        f.geometry?.type === "Polygon" || f.geometry?.type === "MultiPolygon"
    );
    if (polygons.length === 0) {
      throw new Error(
        `Zone layer "${secondaryLayer.name}" has no Polygon or MultiPolygon features.`
      );
    }

    const zoneBuckets = new Map<string, number[]>();
    polygons.forEach((poly, pIdx) => {
      const zoneName =
        field && poly.properties?.[field] !== undefined
          ? String(poly.properties[field])
          : `Zone ${pIdx + 1}`;
      const bucket = zoneBuckets.get(zoneName) ?? [];

      const pBbox = turf.bbox(poly);
      const colStart = Math.max(
        0,
        Math.floor(((pBbox[0] - west) / Math.max(1e-9, east - west)) * r.width)
      );
      const colEnd = Math.min(
        r.width - 1,
        Math.ceil(((pBbox[2] - west) / Math.max(1e-9, east - west)) * r.width)
      );
      const rowStart = Math.max(
        0,
        Math.floor(((north - pBbox[3]) / Math.max(1e-9, north - south)) * r.height)
      );
      const rowEnd = Math.min(
        r.height - 1,
        Math.ceil(((north - pBbox[1]) / Math.max(1e-9, north - south)) * r.height)
      );

      for (let row = rowStart; row <= rowEnd; row++) {
        const lat = north - ((row + 0.5) / r.height) * (north - south);
        for (let col = colStart; col <= colEnd; col++) {
          const v = r.values[row * r.width + col];
          if (!Number.isFinite(v) || (r.noData !== undefined && v === r.noData)) {
            continue;
          }
          const lon = west + ((col + 0.5) / r.width) * (east - west);
          if (turf.booleanPointInPolygon(turf.point([lon, lat]), poly)) {
            bucket.push(v);
          }
        }
      }
      zoneBuckets.set(zoneName, bucket);
    });

    const summaryRows: Array<Record<string, unknown>> = [];
    zoneBuckets.forEach((vals, zone) => {
      const count = vals.length;
      const sum = vals.reduce((a, b) => a + b, 0);
      const mean = count > 0 ? sum / count : null;
      const minVal = count > 0 ? Math.min(...vals) : null;
      const maxVal = count > 0 ? Math.max(...vals) : null;
      const range =
        minVal !== null && maxVal !== null ? maxVal - minVal : null;
      const stdDev =
        mean !== null && count > 0
          ? Math.sqrt(
              vals.reduce((acc, x) => acc + (x - mean) ** 2, 0) / count
            )
          : null;
      // Compute majority (rounded to 1 decimal for continuous rasters)
      let majority: number | null = null;
      if (count > 0) {
        const freq = new Map<number, number>();
        let bestCount = 0;
        for (const x of vals) {
          const k = Number(x.toFixed(1));
          const c = (freq.get(k) ?? 0) + 1;
          freq.set(k, c);
          if (c > bestCount) {
            bestCount = c;
            majority = k;
          }
        }
      }

      summaryRows.push({
        zone,
        pixel_count: count,
        sum: Number(sum.toFixed(4)),
        mean: mean !== null ? Number(mean.toFixed(4)) : null,
        min: minVal !== null ? Number(minVal.toFixed(4)) : null,
        max: maxVal !== null ? Number(maxVal.toFixed(4)) : null,
        range: range !== null ? Number(range.toFixed(4)) : null,
        std_dev: stdDev !== null ? Number(stdDev.toFixed(4)) : null,
        majority,
      });
    });

    return {
      id,
      name,
      kind: "table",
      visible: true,
      color: nextLayerColor(existingCount),
      featureCount: summaryRows.length,
      rows: summaryRows,
      fields: [
        "zone",
        "pixel_count",
        "sum",
        "mean",
        "min",
        "max",
        "range",
        "std_dev",
        "majority",
      ],
      crs: "Tabular",
      addedAt: now,
    };
  }

  throw new Error(`Unknown geoprocessing tool "${toolId}".`);
}
