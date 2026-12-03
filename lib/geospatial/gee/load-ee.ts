// Central lazy loader for the @google/earthengine package.
//
// Why this exists: several GEE modules are "use server" Server Actions.
// Next.js bundles Server Actions through a separate pipeline where
// `serverExternalPackages` is not honored, so a static
// `import ee from "@google/earthengine"` gets the Closure-compiled CJS
// bundle inlined into the action chunk, which crashes Vercel's build
// ("Cannot read properties of undefined (reading 'prototype')").
//
// `lazyEe()` returns a Proxy that defers the actual require to the first
// property access, so importing this module (and the "use server" modules
// that use `const ee = lazyEe()`) never triggers the package load at build
// time (page data collection), yet call sites can keep using the plain
// `ee.xxx` syntax unchanged.
//
// Resolution strategy at runtime (in order):
//   1. `__non_webpack_require__` — webpack's official escape hatch,
//      honored by Turbopack as well (available in dev/bundled runtimes).
//   2. An eval'd reference to the ambient CommonJS `require` — the
//      compiled server output is CommonJS, so the lambda's module scope
//      has a real `require` bound to its own node_modules; obtaining it
//      through eval keeps the call invisible to static bundler analysis
//      (a plain literal `require` identifier would be rewritten to a
//      MODULE_NOT_FOUND stub). The package files themselves ship with
//      the function via outputFileTracingIncludes.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type EarthEngine = any;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cached: EarthEngine | null = null;

// Obtain the module-scoped CJS require through eval: statically invisible
// to the bundler, but at runtime the eval'd expression evaluates in this
// module's scope where `require` refers to the CJS loader of the compiled
// output. Falls back to undefined in ESM-native contexts (browser/tests),
// which is fine — those contexts never reach a GEE call.
// eslint-disable-next-line no-eval
const evalRequire: ((id: string) => unknown) | undefined = eval(
  "typeof require === 'function' ? require : undefined"
);

function resolveEe(): EarthEngine {
  if (!cached) {
    const req =
      ((globalThis as Record<string, unknown>).__non_webpack_require__ as
        | ((id: string) => unknown)
        | undefined) || evalRequire;
    if (!req) {
      throw new Error(
        "Cannot resolve @google/earthengine: no CommonJS require available in this runtime."
      );
    }
    cached = req("@google/earthengine");
  }
  return cached;
}

/**
 * A lazily-initialized stand-in for the `ee` default export. Property
 * access triggers the actual package require (cached afterwards).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyEe(): EarthEngine {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new Proxy(
    {},
    {
      // IMPORTANT: return property values UNBOUND. A previous version
      // bound functions via value.bind(real), but Function.prototype.bind
      // does NOT copy static properties — binding ee.Reducer silently
      // stripped its static methods (ee.Reducer.frequencyHistogram,
      // .max, ...), which crashed analyses at runtime with
      // "Reducer.frequencyHistogram is not a function". The ee API is a
      // tree of standalone API-table functions that do not rely on
      // `this`, matching upstream's direct static usage (ee.Geometry,
      // ee.ImageCollection, ee.Reducer.xxx).
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      get(_target: any, prop: string | symbol) {
        const real = resolveEe();
        return Reflect.get(real, prop, real);
      },
    }
  ) as EarthEngine;
}
