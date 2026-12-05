import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs, getAnalysisJob } from "@/lib/backend/store";

export async function POST(
  request: Request,
  context: { params: Promise<{ jobId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "analyses:read") && !hasScope(ctx, "analyses:write") && !hasScope(ctx, "jobs:read")) {
    return apiV1Error("FORBIDDEN", "API key lacks 'analyses:read' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { jobId } = await context.params;
  const job = getAnalysisJob(ctx.userId, jobId);
  if (!job) {
    return apiV1Error("JOB_NOT_FOUND", `Analysis job '${jobId}' was not found.`, 404, {
      rateKey: ctx.userId,
    });
  }

  await flushSupabaseSyncs();
  const refreshedAt = new Date().toISOString();
  return apiV1Json(
    {
      job_id: job.id,
      refreshed_at: refreshedAt,
      expires_in_seconds: 3600,
      tile_urls: job.layerData?.tileUrl
        ? [{ output_id: "primary", tile_url: job.layerData.tileUrl }]
        : [],
    },
    { rateKey: ctx.userId }
  );
}
