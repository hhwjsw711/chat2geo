import type { NextConfig } from "next";
import { version } from "./package.json";

// Full runtime dependency closure of the GEE stack for serverless tracing:
// the direct packages plus every transitive dependency (including nested
// node_modules such as googleapis -> google-auth-library@7 and
// googleapis-common -> ...), otherwise the deployed function throws
// MODULE_NOT_FOUND at require time, package by package.
// Closure size ~100MB, within the 250MB serverless limit.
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
