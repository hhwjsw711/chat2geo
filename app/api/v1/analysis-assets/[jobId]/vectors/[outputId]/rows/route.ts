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

  const url = new URL(request.url);
  const offset = Math.max(0, Number.parseInt(url.searchParams.get("offset") || "0", 10) || 0);
  const limit = Math.max(
    1,
    Math.min(1000, Number.parseInt(url.searchParams.get("limit") || "100", 10) || 100)
  );
  const geojson = buildJobGeoJson(job);
  const allRows = geojson.features.map((feature, index) => ({
    feature_index: index,
    geometry_type: feature.geometry?.type ?? null,
    ...(feature.properties ?? {}),
  }));
  const paged = allRows.slice(offset, offset + limit);

  return apiV1Json(
    {
      job_id: job.id,
      output_id: outputId,
      rows: paged,
      offset,
      limit,
      total: allRows.length,
    },
    { rateKey: ctx.userId }
  );
}
