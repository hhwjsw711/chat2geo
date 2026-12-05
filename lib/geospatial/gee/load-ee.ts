// Lazy Proxy loader for @google/earthengine (static imports crash Next.js
// Server Actions builds; enforced by ESLint + tests/load-ee.test.mjs).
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
