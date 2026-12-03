import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { ANALYSIS_CATALOG } from "@/lib/geospatial/analysis-engine";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "analyses:read")) {
    return apiV1Error("FORBIDDEN", "API key lacks 'analyses:read' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  return apiV1Json(
    {
      catalog: ANALYSIS_CATALOG,
      total: ANALYSIS_CATALOG.length,
    },
    { rateKey: ctx.userId }
  );
}
