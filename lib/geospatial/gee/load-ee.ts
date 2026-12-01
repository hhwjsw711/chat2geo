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
//      honored by Turbopack as well.
//   2. A dynamically-evaluated `require("...")` — invisible to static
//      bundler analysis, resolves from the deployed node_modules at
//      runtime (the package is included via outputFileTracingIncludes).
//   3. The ambient `require` (dev/test contexts).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type EarthEngine = any;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cached: EarthEngine | null = null;

function resolveEe(): EarthEngine {
  if (!cached) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nonWebpackRequire: any =
      (globalThis as Record<string, unknown>).__non_webpack_require__ ||
      // Dynamic require expression the bundler cannot rewrite; resolves
      // from the runtime's own module system.
      // eslint-disable-next-line @typescript-eslint/no-implied-eval
      new Function('return require("@google/earthengine")') ||
      require;
    cached = nonWebpackRequire("@google/earthengine");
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
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      get(_target: any, prop: string | symbol, receiver: any) {
        const real = resolveEe();
        const value = Reflect.get(real, prop, real);
        return typeof value === "function" ? value.bind(real) : value;
      },
    }
  ) as EarthEngine;
}
