import { NextResponse } from "next/server";
import { ANALYSIS_CATALOG } from "@/lib/geospatial/analysis-engine";
import { getLlmProviderInfo } from "@/lib/ai/provider";
import { hasSupabaseBackend } from "@/lib/backend/store";

export async function GET() {
  return NextResponse.json({
    api_version: "v1",
    modes: ["core", "super"],
    mcp_endpoint: "/api/mcp",
    analyses: ANALYSIS_CATALOG,
    features: {
      streaming_chat: true,
      report_composer: true,
      knowledge_base_rag: true,
      saved_memory: true,
      scheduled_tasks: true,
      studio_geoprocessing: true,
      supabase_connected: hasSupabaseBackend(),
      gee_connected: Boolean(process.env.GCP_SERVICE_ACCOUNT_KEY),
      llm_provider: getLlmProviderInfo(),
    },
  });
}
