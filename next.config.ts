import type { NextConfig } from "next";
import { version } from "./package.json";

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
  // tracing cannot see the dependency. Explicitly include it (and its
  // runtime deps) in the serverless deployment files, otherwise the
  // deployed function throws MODULE_NOT_FOUND for '@google/earthengine'.
  // Coverage: the GEE API routes, the chat route (LLM tools authenticate
  // GEE), and the pages that host the "use server" GEE Server Actions
  // (extract-values-from-gee-layer is invoked from the chat map UI).
  outputFileTracingIncludes: {
    "/api/gee/**": [
      "./node_modules/@google/earthengine/**",
      "./node_modules/google-auth-library/**",
      "./node_modules/googleapis/**",
      "./node_modules/xmlhttprequest/**",
    ],
    "/api/chat": [
      "./node_modules/@google/earthengine/**",
      "./node_modules/google-auth-library/**",
      "./node_modules/googleapis/**",
      "./node_modules/xmlhttprequest/**",
    ],
    "/": [
      "./node_modules/@google/earthengine/**",
      "./node_modules/google-auth-library/**",
      "./node_modules/googleapis/**",
      "./node_modules/xmlhttprequest/**",
    ],
    "/chat/[id]": [
      "./node_modules/@google/earthengine/**",
      "./node_modules/google-auth-library/**",
      "./node_modules/googleapis/**",
      "./node_modules/xmlhttprequest/**",
    ],
  },

  // 2) Put it in NEXT_PUBLIC_APP_VERSION
  env: {
    NEXT_PUBLIC_APP_VERSION: version,
  },
};

export default nextConfig;
