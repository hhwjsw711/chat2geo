import { resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { isUsingEphemeralTmpStore } from "@/lib/backend/store";
import { resolveStorageRuntimeMode } from "@/lib/backend/supabase-sync";
import { ANALYSIS_CATALOG } from "@/lib/geospatial/analysis-engine";
import { getLlmProviderInfo } from "@/lib/ai/provider";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  const rateKey = ctx?.userId || "public";
  const rateLimited = enforceRateLimit(rateKey);
  if (rateLimited) return rateLimited;

  const storageMode = await resolveStorageRuntimeMode(isUsingEphemeralTmpStore());

  return apiV1Json(
    {
      api_version: "v1",
      modes: ["core", "super"],
      mcp_endpoint: "/api/mcp",
      endpoints: [
        "/api/v1/health",
        "/api/v1/capabilities",
        "/api/v1/auth/whoami",
        "/api/v1/chats",
        "/api/v1/chats/start",
        "/api/v1/chats/{chatId}/messages",
        "/api/v1/chats/{chatId}/messages/{messageId}/versions",
        "/api/v1/chats/{chatId}/messages/feedback",
        "/api/v1/chats/{chatId}/turns",
        "/api/v1/chats/{chatId}/turns/{turnId}",
        "/api/v1/chats/{chatId}/turns/{turnId}/cancel",
        "/api/v1/chats/{chatId}/turns/{turnId}/events-token",
        "/api/v1/chats/{chatId}/turns/{turnId}/finalize/stream",
        "/api/v1/chat-turns/{requestId}",
        "/api/v1/chat-turns/{requestId}/cancel",
        "/api/v1/analyses",
        "/api/v1/analyses/catalog",
        "/api/v1/analyses/{id}",
        "/api/v1/analyses/{id}/progress",
        "/api/v1/jobs/{id}",
        "/api/v1/jobs/{jobId}/confirmation",
        "/api/v1/jobs/{jobId}/confirmation/replacement",
        "/api/v1/jobs/{jobId}/continuations",
        "/api/v1/analysis-assets/{jobId}/{kind}",
        "/api/v1/analysis-assets/{jobId}/figures/{figureId}/{format}",
        "/api/v1/analysis-assets/{jobId}/files/{outputId}",
        "/api/v1/analysis-assets/{jobId}/outputs/{outputId}",
        "/api/v1/analysis-assets/{jobId}/outputs/{outputId}/render",
        "/api/v1/analysis-assets/{jobId}/rasters/{outputId}",
        "/api/v1/analysis-assets/{jobId}/refresh-tile-urls",
        "/api/v1/analysis-assets/{jobId}/tables/{outputId}/download",
        "/api/v1/analysis-assets/{jobId}/tables/{outputId}/rows",
        "/api/v1/analysis-assets/{jobId}/vector-exports/{vectorExportId}/geojson",
        "/api/v1/analysis-assets/{jobId}/vector-render-access",
        "/api/v1/analysis-assets/{jobId}/vectors/{outputId}/rows",
        "/api/v1/uploads",
        "/api/v1/uploads/grants",
        "/api/v1/uploads/{uploadId}",
        "/api/v1/uploads/{uploadId}/download",
        "/api/v1/uploads/{uploadId}/finalize",
        "/api/v1/vectors/{id}",
        "/api/v1/roi-geometries",
        "/api/v1/roi-geometries/{id}",
        "/api/v1/projects",
        "/api/v1/projects/{id}",
        "/api/v1/memories",
        "/api/v1/memories/{memoryId}",
        "/api/v1/reports/{reportId}",
        "/api/v1/reports/{reportId}/content",
        "/api/v1/usage",
        "/api/v1/billing",
        "/api/tasks",
        "/api/tasks/{id}",
        "/api/tasks/{id}/run",
        "/api/knowledge-base/documents",
        "/api/knowledge-base/documents/{id}",
        "/api/knowledge-base/groups",
        "/api/knowledge-base/groups/{id}",
        "/api/knowledge-base/search",
        "/api/api-keys",
        "/api/api-keys/{id}",
        "/api/integrations",
        "/api/mcp",
      ],
      analyses: ANALYSIS_CATALOG,
      total_analyses: ANALYSIS_CATALOG.length,
      features: {
        streaming_chat: true,
        report_composer: true,
        knowledge_base_rag: true,
        saved_memory: true,
        scheduled_tasks: true,
        studio_geoprocessing: true,
        terrain_3d: true,
        weather_forecast: true,
        storage_mode: storageMode,
        supabase_v2_ready: storageMode === "supabase",
        ...(ctx
          ? {
              gee_connected: Boolean(process.env.GCP_SERVICE_ACCOUNT_KEY),
              llm_provider: getLlmProviderInfo(),
            }
          : {}),
      },
    },
    { rateKey }
  );
}
