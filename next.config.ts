import type { NextConfig } from "next";
import { version } from "./package.json";

// Full runtime dependency closure of the GEE stack for serverless tracing.
// Computed by a fixpoint program that recursively expands every package
// reachable from the GEE roots — including nested node_modules (googleapis
// and googleapis-common embed google-auth-library@7, which embeds
// lru-cache@6 and gtoken@5 in turn) and every TOP-LEVEL package those
// nested instances resolve upward to (Node resolution walks up the
// node_modules chain). Verified complete: 65 package paths, zero
// unresolved dependencies. Closure ~100MB, within the 250MB limit.
//
// Re-run checklist if package.json changes: expand from the roots below
// until no new package appears; add any new top-level entries here.
const geeClosure = [
  // --- roots and their internal node_modules (glob covers nested) ---
  "./node_modules/@google/**",
  "./node_modules/googleapis/**",
  "./node_modules/google-auth-library/**",
  "./node_modules/googleapis-common/**",
  // ee@1.7.53 depends on xmlhttprequest-ssl; keep the legacy
  // xmlhttprequest glob as harmless insurance for older trees:
  "./node_modules/xmlhttprequest/**",
  "./node_modules/xmlhttprequest-ssl/**",
  // --- shared top-level packages used by both the @6/@7 (nested) and
  //     current (top-level) dependency generations ---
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
  "./node_modules/debug/**",
  // --- deps of the EMBEDDED google-auth-library@7 generation (v6/v7-era
  //     packages resolved upward from the nested node_modules) ---
  "./node_modules/arrify/**",
  "./node_modules/fast-text-encoding/**",
  "./node_modules/lru-cache/**",
  "./node_modules/yallist/**", // lru-cache@6 (embedded)
  "./node_modules/google-p12-pem/**", // gtoken@5 (embedded)
  "./node_modules/node-forge/**", // google-p12-pem
  "./node_modules/abort-controller/**", // gaxios@4 (embedded)
  "./node_modules/event-target-shim/**", // abort-controller@3
  // --- remaining lockfile-closure leaves (qs / json-bigint ranges) ---
  "./node_modules/bignumber.js/**",
  "./node_modules/call-bind/**",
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
    "pdf-parse",
  ],

  // The GEE package is loaded dynamically at runtime (see
  // lib/geospatial/gee/load-ee.ts), so the bundler's automatic output
  // tracing cannot see the dependency. Explicitly include the full
  // runtime dependency closure in every serverless route that invokes GEE.
  outputFileTracingIncludes: {
    "/api/v2/chat": geeClosure,
    "/api/v1/analyses": geeClosure,
    "/api/v1/chats/start": geeClosure,
    "/api/v1/chats/[chatId]/messages": geeClosure,
    "/api/tasks/[id]/run": geeClosure,
    "/api/cron/run-due-tasks": geeClosure,
    "/api/mcp": geeClosure,
    "/": geeClosure,
    "/chat/[id]": geeClosure,
    "/api/knowledge-base/documents": ["./node_modules/pdf-parse/**"],
  },

  // 2) Put it in NEXT_PUBLIC_APP_VERSION
  env: {
    NEXT_PUBLIC_APP_VERSION: version,
  },
};

export default nextConfig;
