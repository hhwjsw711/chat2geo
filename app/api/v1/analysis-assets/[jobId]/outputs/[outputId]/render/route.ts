import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { getAnalysisJob } from "@/lib/backend/store";
import { buildJobGeoJson } from "@/lib/backend/analysis-assets";

export async function GET(
  request: Request,
  context: { params: Promise<{ jobId: string; outputId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "analyses:read") && !hasScope(ctx, "jobs:read")) {
    return apiV1Error("FORBIDDEN", "API key lacks 'analyses:read' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { jobId, outputId } = await context.params;
  const job = getAnalysisJob(ctx.userId, jobId);
  if (!job) {
    return apiV1Error("JOB_NOT_FOUND", `Analysis job '${jobId}' was not found.`, 404, {
      rateKey: ctx.userId,
    });
  }

  return apiV1Json(
    {
      job_id: job.id,
      output_id: outputId,
      render_type: job.layerData?.tileUrl ? "raster_tiles" : "geojson",
      tile_url: job.layerData?.tileUrl ?? null,
      bounds: job.layerData?.bounds ?? null,
      legend: job.layerData?.legend ?? null,
      geojson: job.layerData?.tileUrl ? null : buildJobGeoJson(job),
      expires_in_seconds: 3600,
    },
    { rateKey: ctx.userId }
  );
}
