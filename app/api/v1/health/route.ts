import { NextResponse } from "next/server";
import { hasSupabaseBackend } from "@/lib/backend/store";
import { getLlmProviderInfo } from "@/lib/ai/provider";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "chat2geo-georetina-api-v1",
    version: "2.0.0",
    timestamp: new Date().toISOString(),
    engines: {
      storage: hasSupabaseBackend() ? "supabase" : "local-json",
      llm: getLlmProviderInfo(),
      geeConfigured: Boolean(process.env.GCP_SERVICE_ACCOUNT_KEY),
      openDataEngines: ["nominatim", "overpass-turf", "open-meteo-era5", "open-meteo-cams"],
    },
  });
}
