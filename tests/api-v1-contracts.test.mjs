import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { isValidGeoJsonGeometry } from "../lib/geospatial/geojson-validation.ts";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);
const HTTP_METHODS = new Set(["GET", "POST", "PATCH", "PUT", "DELETE"]);
const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

function walkRoutes(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkRoutes(full, out);
    } else if (entry.name === "route.ts") {
      out.push(full);
    }
  }
  return out;
}

function getExportedHttpHandlers(filePath, src) {
  const sf = ts.createSourceFile(
    filePath,
    src,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const handlers = [];

  for (const stmt of sf.statements) {
    const isExported = Boolean(
      ts.canHaveModifiers(stmt) &&
        ts
          .getModifiers(stmt)
          ?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    );
    if (!isExported) continue;

    if (
      ts.isFunctionDeclaration(stmt) &&
      stmt.name &&
      HTTP_METHODS.has(stmt.name.text) &&
      stmt.body
    ) {
      handlers.push({ method: stmt.name.text, body: stmt.body });
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (
          ts.isIdentifier(decl.name) &&
          HTTP_METHODS.has(decl.name.text) &&
          decl.initializer &&
          (ts.isArrowFunction(decl.initializer) ||
            ts.isFunctionExpression(decl.initializer))
        ) {
          handlers.push({ method: decl.name.text, body: decl.initializer.body });
        }
      }
    }
  }
  return handlers;
}

function collectCalledIdentifiers(node, out = new Set()) {
  if (ts.isCallExpression(node)) {
    if (ts.isIdentifier(node.expression)) {
      out.add(node.expression.text);
    } else if (ts.isPropertyAccessExpression(node.expression)) {
      out.add(node.expression.name.text);
    }
  }
  ts.forEachChild(node, (child) => {
    collectCalledIdentifiers(child, out);
  });
  return out;
}

test("every exported HTTP handler in /api/v1 enforces auth, rate-limiting, authorization, and flushSupabaseSyncs on mutations", () => {
  const routes = walkRoutes(path.join(REPO_ROOT, "app", "api", "v1")).sort();
  assert.ok(routes.length >= 20, "Expected /api/v1 routes to be discovered");

  const rateLimitExempt = new Set(["app/api/v1/health/route.ts:GET"]);
  const authzExempt = new Set([
    "app/api/v1/health/route.ts:GET",
    "app/api/v1/auth/whoami/route.ts:GET",
    "app/api/v1/capabilities/route.ts:GET",
  ]);

  const violations = [];
  let checkedHandlers = 0;

  for (const file of routes) {
    const rel = path.relative(REPO_ROOT, file);
    const src = fs.readFileSync(file, "utf8");
    const handlers = getExportedHttpHandlers(file, src);
    assert.ok(handlers.length > 0, `${rel}: expected at least one exported HTTP handler`);

    for (const { method, body } of handlers) {
      checkedHandlers += 1;
      const key = `${rel}:${method}`;
      const calls = collectCalledIdentifiers(body);

      if (!calls.has("resolveRequestContext")) {
        violations.push(`${key}: missing resolveRequestContext() call`);
      }
      if (!rateLimitExempt.has(key) && !calls.has("enforceRateLimit")) {
        violations.push(`${key}: missing enforceRateLimit() call`);
      }
      if (
        !authzExempt.has(key) &&
        !calls.has("hasScope") &&
        !calls.has("isSessionAuth")
      ) {
        violations.push(`${key}: missing hasScope() or isSessionAuth() authorization check`);
      }
      if (MUTATING_METHODS.has(method) && !calls.has("flushSupabaseSyncs")) {
        violations.push(`${key}: mutating handler missing flushSupabaseSyncs() call`);
      }
    }
  }

  assert.ok(checkedHandlers >= 35, `Expected >= 35 /api/v1 handlers, checked ${checkedHandlers}`);
  assert.deepEqual(
    violations,
    [],
    `API v1 per-handler contract violations:\n${violations.join("\n")}`
  );
});

test("isValidGeoJsonGeometry validates GeoJSON (including wrapped longitudes & Array.filter safety) and rejects malformed inputs", () => {
  assert.equal(
    isValidGeoJsonGeometry({ type: "Point", coordinates: [121.47, 31.23] }),
    true
  );
  // Wrapped MapLibre world copy longitude (e.g. East Asia -> North America, lng = 237.5)
  assert.equal(
    isValidGeoJsonGeometry({
      type: "Polygon",
      coordinates: [
        [
          [237.5, 37.7],
          [237.6, 37.7],
          [237.6, 37.8],
          [237.5, 37.8],
          [237.5, 37.7],
        ],
      ],
    }),
    true
  );
  // Safe as a callback to Array.prototype.filter (index >= 5 must not be treated as recursion depth)
  const collections = Array.from({ length: 8 }, () => ({
    type: "GeometryCollection",
    geometries: [],
  }));
  assert.equal(collections.filter(isValidGeoJsonGeometry).length, 8);

  // Invalid cases: unclosed ring, out-of-bounds latitude, NaN, Feature wrapper, null, unknown type
  assert.equal(
    isValidGeoJsonGeometry({
      type: "Polygon",
      coordinates: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      ],
    }),
    false
  );
  assert.equal(
    isValidGeoJsonGeometry({ type: "Point", coordinates: [121.47, 95] }),
    false
  );
  assert.equal(
    isValidGeoJsonGeometry({ type: "Point", coordinates: [Number.NaN, 31] }),
    false
  );
  assert.equal(
    isValidGeoJsonGeometry({
      type: "Feature",
      geometry: { type: "Point", coordinates: [0, 0] },
      properties: {},
    }),
    false
  );
  assert.equal(isValidGeoJsonGeometry(null), false);
  assert.equal(
    isValidGeoJsonGeometry({ type: "FakeType", coordinates: [] }),
    false
  );
});

test("POST /api/v1/roi-geometries handles null/invalid payloads, persists valid & wrapped ROIs, and isolates CHAT2GEO_DATA_DIR across switches", async () => {
  const tmpDirA = fs.mkdtempSync(path.join(os.tmpdir(), "chat2geo-test-a-"));
  const tmpDirB = fs.mkdtempSync(path.join(os.tmpdir(), "chat2geo-test-b-"));
  const prevDir = process.env.CHAT2GEO_DATA_DIR;
  const prevSupaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevSupaKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  process.env.CHAT2GEO_DATA_DIR = tmpDirA;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  try {
    const store = await import("../lib/backend/store.ts");
    const route = await import("../app/api/v1/roi-geometries/route.ts");

    const userId = "11111111-1111-4111-8111-111111111111";
    const { plaintextKey } = store.createApiKey(userId, {
      name: "roi-contract-test",
      scopes: ["roi:read", "roi:write"],
      ownerRole: "USER",
      ownerTier: "Essentials",
    });
    const authHeaders = {
      "content-type": "application/json",
      authorization: `Bearer ${plaintextKey}`,
    };

    // 1. JSON null body must return 400 INVALID_INPUT (not throw TypeError)
    const nullRes = await route.POST(
      new Request("http://localhost/api/v1/roi-geometries", {
        method: "POST",
        headers: authHeaders,
        body: "null",
      })
    );
    const nullJson = await nullRes.json();
    assert.equal(nullRes.status, 400);
    assert.equal(nullJson?.error?.code, "INVALID_INPUT");

    // 2. Invalid GeoJSON must return 400 INVALID_INPUT
    const badRes = await route.POST(
      new Request("http://localhost/api/v1/roi-geometries", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          name: "Bad ROI",
          geometry: { type: "NotAGeometry", coordinates: [] },
        }),
      })
    );
    const badJson = await badRes.json();
    assert.equal(badRes.status, 400);
    assert.equal(badJson?.error?.code, "INVALID_INPUT");

    // 3. Valid ROI drawn on a wrapped MapLibre world copy (lng = 237.5) persists in tmpDirA
    const validRes = await route.POST(
      new Request("http://localhost/api/v1/roi-geometries", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          name: "Wrapped SF ROI",
          geometry: {
            type: "Polygon",
            coordinates: [
              [
                [237.5, 37.7],
                [237.55, 37.7],
                [237.55, 37.75],
                [237.5, 37.75],
                [237.5, 37.7],
              ],
            ],
          },
        }),
      })
    );
    const validJson = await validRes.json();
    assert.equal(validRes.status, 201);
    assert.equal(validJson?.roi_geometry?.name, "Wrapped SF ROI");
    assert.ok(
      fs.existsSync(path.join(tmpDirA, "store.json")),
      "Expected store.json to be persisted inside tmpDirA"
    );

    // 4. Switching CHAT2GEO_DATA_DIR dynamically isolates the store cleanly
    process.env.CHAT2GEO_DATA_DIR = tmpDirB;
    assert.equal(
      store.listRoiGeometries(userId).length,
      0,
      "Switching CHAT2GEO_DATA_DIR should isolate ROI records from tmpDirA"
    );
  } finally {
    if (prevDir === undefined) delete process.env.CHAT2GEO_DATA_DIR;
    else process.env.CHAT2GEO_DATA_DIR = prevDir;
    if (prevSupaUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevSupaUrl;
    if (prevSupaKey !== undefined) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevSupaKey;
    fs.rmSync(tmpDirA, { recursive: true, force: true });
    fs.rmSync(tmpDirB, { recursive: true, force: true });
  }
});
