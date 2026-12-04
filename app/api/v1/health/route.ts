import { resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Json } from "@/lib/backend/api-response";
import { isUsingEphemeralTmpStore } from "@/lib/backend/store";
import { resolveStorageRuntimeMode } from "@/lib/backend/supabase-sync";
import { getLlmProviderInfo } from "@/lib/ai/provider";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  const storageMode = await resolveStorageRuntimeMode(isUsingEphemeralTmpStore());

  // Unauthenticated health probe returns minimal safe status without disclosing internal provider/model configuration
  if (!ctx) {
    return apiV1Json({
      status: "ok",
      service: "georetina-api-v1",
      version: "2.0.0",
      timestamp: new Date().toISOString(),
    });
  }

  return apiV1Json(
    {
      status: "ok",
      service: "georetina-api-v1",
      version: "2.0.0",
      timestamp: new Date().toISOString(),
      engines: {
        storage: storageMode,
        supabaseMigrationNeeded: storageMode === "supabase-partial",
        llm: getLlmProviderInfo(),
        geeConfigured: Boolean(process.env.GCP_SERVICE_ACCOUNT_KEY),
        openDataEngines: [
          "nominatim",
          "overpass-turf",
          "open-meteo-era5",
          "open-meteo-cams",
          "open-meteo-forecast",
        ],
      },
    },
    { rateKey: ctx.userId }
  );
}
