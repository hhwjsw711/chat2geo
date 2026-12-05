import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { isValidGeoJsonGeometry } from "../lib/geospatial/geojson-validation.ts";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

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

test("all /api/v1 routes enforce auth, rate-limiting, scopes, and flushSupabaseSyncs on mutations", () => {
  const routes = walkRoutes(path.join(REPO_ROOT, "app", "api", "v1")).sort();
  assert.ok(routes.length >= 20, "Expected /api/v1 routes to be discovered");

  const rateLimitExempt = new Set(["app/api/v1/health/route.ts"]);
  const scopeExempt = new Set([
    "app/api/v1/health/route.ts",
    "app/api/v1/auth/whoami/route.ts",
    "app/api/v1/capabilities/route.ts",
  ]);

  const violations = [];
  for (const file of routes) {
    const rel = path.relative(REPO_ROOT, file);
    const src = fs.readFileSync(file, "utf8");

    if (!src.includes("resolveRequestContext")) {
      violations.push(`${rel}: missing resolveRequestContext`);
    }
    if (!rateLimitExempt.has(rel) && !src.includes("enforceRateLimit")) {
      violations.push(`${rel}: missing enforceRateLimit`);
    }
    if (!scopeExempt.has(rel) && !src.includes("hasScope")) {
      violations.push(`${rel}: missing hasScope`);
    }
    const isMutating = /export\s+async\s+function\s+(POST|PATCH|PUT|DELETE)\b/.test(
      src
    );
    if (isMutating && !src.includes("flushSupabaseSyncs")) {
      violations.push(`${rel}: mutating route missing flushSupabaseSyncs()`);
    }
  }

  assert.deepEqual(violations, [], `API v1 contract violations:\n${violations.join("\n")}`);
});

test("isValidGeoJsonGeometry validates RFC 7946 geometries and rejects malformed inputs", () => {
  assert.equal(
    isValidGeoJsonGeometry({ type: "Point", coordinates: [121.47, 31.23] }),
    true
  );
  assert.equal(
    isValidGeoJsonGeometry({
      type: "Polygon",
      coordinates: [
        [
          [121.45, 31.2],
          [121.48, 31.2],
          [121.48, 31.23],
          [121.45, 31.23],
          [121.45, 31.2],
        ],
      ],
    }),
    true
  );
  assert.equal(
    isValidGeoJsonGeometry({ type: "GeometryCollection", geometries: [] }),
    true
  );

  // Invalid cases: unclosed ring, out-of-bounds coords, NaN, Feature wrapper, unknown type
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
    isValidGeoJsonGeometry({ type: "Point", coordinates: [200, 31] }),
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
  assert.equal(
    isValidGeoJsonGeometry({ type: "FakeType", coordinates: [] }),
    false
  );
});

test("POST /api/v1/roi-geometries rejects invalid GeoJSON geometry inside an isolated store dir", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chat2geo-test-"));
  const prevDir = process.env.CHAT2GEO_DATA_DIR;
  process.env.CHAT2GEO_DATA_DIR = tmpDir;
  try {
    const route = await import("../app/api/v1/roi-geometries/route.ts");
    const req = new Request("http://localhost/api/v1/roi-geometries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Bad ROI",
        geometry: { type: "NotAGeometry", coordinates: [] },
      }),
    });
    const res = await route.POST(req);
    const json = await res.json();
    assert.equal(res.status, 400);
    assert.equal(json?.error?.code, "INVALID_INPUT");
  } finally {
    if (prevDir === undefined) delete process.env.CHAT2GEO_DATA_DIR;
    else process.env.CHAT2GEO_DATA_DIR = prevDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
