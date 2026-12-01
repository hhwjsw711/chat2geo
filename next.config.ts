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

  // 2) Put it in NEXT_PUBLIC_APP_VERSION
  env: {
    NEXT_PUBLIC_APP_VERSION: version,
  },
};

export default nextConfig;
