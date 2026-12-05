import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { lazyEe } from "../lib/geospatial/gee/load-ee.ts";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

function walkSourceFiles(entries) {
  const results = [];
  for (const relEntry of entries) {
    const absEntry = path.join(REPO_ROOT, relEntry);
    if (!fs.existsSync(absEntry)) continue;
    const stat = fs.statSync(absEntry);
    if (stat.isFile()) {
      results.push(absEntry);
      continue;
    }
    const stack = [absEntry];
    while (stack.length > 0) {
      const dir = stack.pop();
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (/\.(ts|tsx|js|mjs|cjs)$/.test(entry.name)) {
          results.push(full);
        }
      }
    }
  }
  return results;
}

function findDirectEarthEngineRefs(filePath, content) {
  const scriptKind = filePath.endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true,
    scriptKind
  );
  const hits = [];

  function visit(node) {
    // import ... from "@google/earthengine" (single-line or multiline)
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      node.moduleSpecifier.text === "@google/earthengine"
    ) {
      hits.push("import declaration");
    }
    // export ... from "@google/earthengine"
    if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      node.moduleSpecifier.text === "@google/earthengine"
    ) {
      hits.push("export-from declaration");
    }
    // require("@google/earthengine") or dynamic import("@google/earthengine")
    if (ts.isCallExpression(node) && node.arguments.length >= 1) {
      const firstArg = node.arguments[0];
      if (
        ts.isStringLiteralLike(firstArg) &&
        firstArg.text === "@google/earthengine"
      ) {
        if (
          ts.isIdentifier(node.expression) &&
          node.expression.text === "require"
        ) {
          hits.push("require() call");
        } else if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
          hits.push("dynamic import() call");
        }
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sf);
  return hits;
}

test("lazyEe defers require until property access and preserves static methods (unbound Proxy)", () => {
  const prevReq = globalThis.__non_webpack_require__;
  let requireCount = 0;

  function FakeReducer() {
    return { kind: "reducer" };
  }
  FakeReducer.frequencyHistogram = () => "histogram-ok";
  FakeReducer.max = () => "max-ok";

  const fakeEe = {
    Reducer: FakeReducer,
    Number: (v) => v,
  };

  globalThis.__non_webpack_require__ = (id) => {
    assert.equal(id, "@google/earthengine");
    requireCount += 1;
    return fakeEe;
  };

  try {
    const ee = lazyEe();
    assert.equal(requireCount, 0, "lazyEe() must not load @google/earthengine eagerly");

    // Static methods on function namespaces (like ee.Reducer.frequencyHistogram)
    // must survive Proxy lookup (regression guard against Function.prototype.bind).
    assert.equal(typeof ee.Reducer, "function");
    assert.equal(typeof ee.Reducer.frequencyHistogram, "function");
    assert.equal(ee.Reducer.frequencyHistogram(), "histogram-ok");
    assert.equal(ee.Reducer.max(), "max-ok");
    assert.equal(requireCount, 1, "resolved @google/earthengine should be cached");
  } finally {
    if (prevReq === undefined) {
      delete globalThis.__non_webpack_require__;
    } else {
      globalThis.__non_webpack_require__ = prevReq;
    }
  }
});

test("no source file outside load-ee.ts imports, re-exports, or requires @google/earthengine", () => {
  const files = walkSourceFiles([
    "app",
    "components",
    "features",
    "lib",
    "stores",
    "utils",
    "middleware.ts",
  ]);
  const violations = [];

  for (const file of files) {
    const rel = path.relative(REPO_ROOT, file);
    if (rel === path.join("lib", "geospatial", "gee", "load-ee.ts")) continue;
    const content = fs.readFileSync(file, "utf8");
    const hits = findDirectEarthEngineRefs(file, content);
    if (hits.length > 0) {
      violations.push(`${rel} (${hits.join(", ")})`);
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Direct @google/earthengine references found outside load-ee.ts: ${violations.join(", ")}`
  );
});
