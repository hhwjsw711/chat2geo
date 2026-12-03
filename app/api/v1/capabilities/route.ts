import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { isUsingEphemeralTmpStore } from "@/lib/backend/store";
import { resolveStorageRuntimeMode } from "@/lib/backend/supabase-sync";
import { ANALYSIS_CATALOG } from "@/lib/geospatial/analysis-engine";
import { getLlmProviderInfo } from "@/lib/ai/provider";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  const storageMode = await resolveStorageRuntimeMode(isUsingEphemeralTmpStore());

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
      storage_mode: storageMode,
      supabase_v2_ready: storageMode === "supabase",
      ...(ctx
        ? {
            gee_connected: Boolean(process.env.GCP_SERVICE_ACCOUNT_KEY),
            llm_provider: getLlmProviderInfo(),
          }
        : {}),
    },
  });
}
