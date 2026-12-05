import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);
const NODE_MODULES = path.join(REPO_ROOT, "node_modules");

function walkFiles(dir, predicate, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, predicate, out);
    } else if (predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

function readPkgJson(pkgDir) {
  const pkgFile = path.join(pkgDir, "package.json");
  if (!fs.existsSync(pkgFile)) return null;
  return JSON.parse(fs.readFileSync(pkgFile, "utf8"));
}

function resolveDepDir(depName, fromDir) {
  let cursor = fromDir;
  while (cursor.startsWith(REPO_ROOT)) {
    const candidate = path.join(cursor, "node_modules", depName);
    if (fs.existsSync(path.join(candidate, "package.json"))) {
      return candidate;
    }
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  return null;
}

function computeTopLevelClosure(roots) {
  const visitedDirs = new Set();
  const topLevelPackages = new Set();
  const queue = [];

  for (const root of roots) {
    const dir = path.join(NODE_MODULES, root);
    if (fs.existsSync(path.join(dir, "package.json"))) {
      queue.push(dir);
    }
  }

  while (queue.length > 0) {
    const pkgDir = queue.shift();
    if (visitedDirs.has(pkgDir)) continue;
    visitedDirs.add(pkgDir);

    const relFromNm = path.relative(NODE_MODULES, pkgDir);
    const parts = relFromNm.split(path.sep);
    const topPkg = parts[0].startsWith("@")
      ? `${parts[0]}/${parts[1]}`
      : parts[0];
    topLevelPackages.add(topPkg);

    const pkg = readPkgJson(pkgDir);
    if (!pkg) continue;

    const deps = Object.keys(pkg.dependencies ?? {});
    for (const dep of deps) {
      const resolved = resolveDepDir(dep, pkgDir);
      if (resolved && !visitedDirs.has(resolved)) {
        queue.push(resolved);
      }
    }
  }

  return topLevelPackages;
}

function parseNextConfigSource() {
  return fs.readFileSync(path.join(REPO_ROOT, "next.config.ts"), "utf8");
}

function extractStringArray(source, anchorRegex) {
  const match = source.match(anchorRegex);
  assert.ok(match, `Could not locate block matching ${anchorRegex}`);
  return Array.from(match[1].matchAll(/"([^"]+)"/g), (m) => m[1]);
}

function routePathFromAppFile(filePath) {
  const rel = path.relative(path.join(REPO_ROOT, "app"), filePath);
  const segments = rel
    .split(path.sep)
    .slice(0, -1)
    .filter((seg) => !(seg.startsWith("(") && seg.endsWith(")")));
  return "/" + segments.join("/");
}

test("next.config.ts geeClosure covers the full runtime dependency closure of @google/earthengine", () => {
  const source = parseNextConfigSource();
  const globs = extractStringArray(source, /const geeClosure = \[([\s\S]*?)\];/);
  const coveredTopLevel = new Set(
    globs.map((g) => g.replace(/^\.\/node_modules\//, "").replace(/\/\*\*$/, ""))
  );

  const closure = computeTopLevelClosure([
    "@google/earthengine",
    "googleapis",
    "google-auth-library",
    "googleapis-common",
    "xmlhttprequest-ssl",
  ]);

  const missing = [];
  for (const pkg of closure) {
    const scope = pkg.startsWith("@") ? pkg.split("/")[0] : null;
    if (!coveredTopLevel.has(pkg) && !(scope && coveredTopLevel.has(scope))) {
      missing.push(pkg);
    }
  }

  assert.deepEqual(
    missing.sort(),
    [],
    `next.config.ts geeClosure is missing runtime dependencies: ${missing.join(", ")}`
  );
});

test("next.config.ts serverExternalPackages externalizes CJS geospatial & PDF packages", () => {
  const source = parseNextConfigSource();
  const externals = new Set(
    extractStringArray(source, /serverExternalPackages:\s*\[([\s\S]*?)\]/)
  );
  for (const required of [
    "@google/earthengine",
    "google-auth-library",
    "googleapis",
    "pdf-parse",
  ]) {
    assert.ok(
      externals.has(required),
      `serverExternalPackages must include "${required}"`
    );
  }
});

test("every API route invoking GEE / executeGeospatialAnalysis is traced in outputFileTracingIncludes", () => {
  const source = parseNextConfigSource();
  const tracingMatch = source.match(
    /outputFileTracingIncludes:\s*\{([\s\S]*?)\n\s*\},/
  );
  assert.ok(tracingMatch, "outputFileTracingIncludes block missing in next.config.ts");

  const tracedRoutes = new Set(
    Array.from(
      tracingMatch[1].matchAll(/"([^"]+)":\s*geeClosure/g),
      (m) => m[1]
    )
  );

  const routeFiles = walkFiles(path.join(REPO_ROOT, "app"), (f) =>
    f.endsWith(`${path.sep}route.ts`)
  );

  const untraced = [];
  for (const routeFile of routeFiles) {
    const content = fs.readFileSync(routeFile, "utf8");
    const invokesGee =
      content.includes("executeGeospatialAnalysis") ||
      content.includes("gee-engine") ||
      content.includes("load-ee");
    if (!invokesGee) continue;

    const routeUrl = routePathFromAppFile(routeFile);
    if (!tracedRoutes.has(routeUrl)) {
      untraced.push(`${routeUrl} (${path.relative(REPO_ROOT, routeFile)})`);
    }
  }

  assert.deepEqual(
    untraced,
    [],
    `Routes invoking GEE missing from next.config.ts outputFileTracingIncludes: ${untraced.join(", ")}`
  );
});
