import type { NextConfig } from "next";
import { version } from "./package.json";

// Full runtime dependency closure of the GEE stack for serverless tracing:
// computed by graph traversal of package-lock.json from the GEE roots
// (43 packages), cross-checked against the runtime require stack observed
// on Vercel. Includes nested node_modules (googleapis and
// googleapis-common both embed google-auth-library@7) and the TOP-LEVEL
// packages that the nested @7 instances resolve upward to (Node module
// resolution walks up the node_modules chain): arrify,
// fast-text-encoding, lru-cache. Closure size ~100MB, within the 250MB
// serverless function limit.
const geeClosure = [
  "./node_modules/@google/**",
  "./node_modules/googleapis/**",
  "./node_modules/google-auth-library/**",
  "./node_modules/googleapis-common/**",
  "./node_modules/xmlhttprequest/**",
  "./node_modules/gaxios/**",
  "./node_modules/gcp-metadata/**",
  "./node_modules/gtoken/**",
  "./node_modules/jws/**",
  "./node_modules/jwa/**",
  "./node_modules/https-proxy-agent/**",
  "./node_modules/agent-base/**",
  "./node_modules/node-fetch/**",
  "./node_modules/extend/**",
  "./node_modules/qs/**",
  "./node_modules/url-template/**",
  "./node_modules/uuid/**",
  "./node_modules/json-bigint/**",
  "./node_modules/is-stream/**",
  "./node_modules/safe-buffer/**",
  "./node_modules/buffer-equal-constant-time/**",
  "./node_modules/ecdsa-sig-formatter/**",
  "./node_modules/base64-js/**",
  // transitive deps of the embedded google-auth-library@7 (resolved
  // upward from the nested node_modules to the top level):
  "./node_modules/arrify/**",
  "./node_modules/fast-text-encoding/**",
  "./node_modules/lru-cache/**",
  // remaining lockfile-closure leaves (bignumber.js, side-channel and
  // friends appear when resolving json-bigint / qs dependency ranges):
  "./node_modules/bignumber.js/**",
  "./node_modules/call-bind/**",
  "./node_modules/debug/**",
  "./node_modules/define-data-property/**",
  "./node_modules/es-define-property/**",
  "./node_modules/es-errors/**",
  "./node_modules/function-bind/**",
  "./node_modules/get-intrinsic/**",
  "./node_modules/gopd/**",
  "./node_modules/has-property-descriptors/**",
  "./node_modules/has-proto/**",
  "./node_modules/has-symbols/**",
  "./node_modules/hasown/**",
  "./node_modules/ms/**",
  "./node_modules/object-inspect/**",
  "./node_modules/set-function-length/**",
  "./node_modules/side-channel/**",
  "./node_modules/tr46/**",
  "./node_modules/webidl-conversions/**",
  "./node_modules/whatwg-url/**",
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: {
    serverActions: {
      bodySizeLimit: "20mb",
    },
  },

  // Keep CJS geospatial packages out of the webpack server bundle.
  // @google/earthengine is a Closure-compiled CJS bundle that breaks when
  // inlined into server chunks during page data collection on Vercel
  // (TypeError: Cannot read properties of undefined (reading 'prototype')).
  // Marking them external makes the server require them from node_modules
  // at runtime instead.
  serverExternalPackages: [
    "@google/earthengine",
    "google-auth-library",
    "googleapis",
    "xmlhttprequest",
  ],

  // The GEE package is loaded dynamically at runtime (see
  // lib/geospatial/gee/load-ee.ts), so the bundler's automatic output
  // tracing cannot see the dependency. Explicitly include the full
  // runtime dependency closure in the serverless deployment files.
  // Coverage: the GEE API routes, the chat route (LLM tools authenticate
  // GEE), and all pages (Next broadcasts "/" to every route trace).
  outputFileTracingIncludes: {
    "/api/gee/**": geeClosure,
    "/api/chat": geeClosure,
    "/": geeClosure,
    "/chat/[id]": geeClosure,
  },

  // 2) Put it in NEXT_PUBLIC_APP_VERSION
  env: {
    NEXT_PUBLIC_APP_VERSION: version,
  },
};

export default nextConfig;
