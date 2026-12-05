import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { lazyEe } from "../lib/geospatial/gee/load-ee.ts";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

function walkSourceFiles(dirs) {
  const results = [];
  for (const relDir of dirs) {
    const absDir = path.join(REPO_ROOT, relDir);
    if (!fs.existsSync(absDir)) continue;
    const stack = [absDir];
    while (stack.length > 0) {
      const dir = stack.pop();
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) {
          results.push(full);
        }
      }
    }
  }
  return results;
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

test("no source file outside load-ee.ts statically imports or requires @google/earthengine", () => {
  const files = walkSourceFiles([
    "app",
    "components",
    "features",
    "lib",
    "stores",
    "utils",
  ]);
  const violations = [];
  const forbidden =
    /(?:^|\n)\s*import\s+[^;\n]*["']@google\/earthengine["']|require\(\s*["']@google\/earthengine["']\s*\)/;

  for (const file of files) {
    const rel = path.relative(REPO_ROOT, file);
    if (rel === path.join("lib", "geospatial", "gee", "load-ee.ts")) continue;
    const content = fs.readFileSync(file, "utf8");
    if (forbidden.test(content)) {
      violations.push(rel);
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Static @google/earthengine usage found outside load-ee.ts: ${violations.join(", ")}`
  );
});
