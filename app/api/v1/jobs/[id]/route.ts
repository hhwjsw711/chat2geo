import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { getAnalysisJob } from "@/lib/backend/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "jobs:read") && !hasScope(ctx, "analyses:read")) {
    return apiV1Error("FORBIDDEN", "API key lacks 'jobs:read' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const job = getAnalysisJob(ctx.userId, id);
  if (!job) {
    return apiV1Error("JOB_NOT_FOUND", `Analysis job '${id}' was not found.`, 404, {
      rateKey: ctx.userId,
    });
  }

  return apiV1Json(
    {
      job: {
        id: job.id,
        chat_id: job.chatId ?? null,
        analysis_type: job.analysisType,
        title: job.title,
        status: job.status,
        progress: job.progress,
        engine: job.engine,
        params: job.params,
        stats: job.stats ?? null,
        report_id: job.reportId ?? null,
        error_message: job.errorMessage ?? null,
        created_at: job.createdAt,
        completed_at: job.completedAt ?? null,
      },
      assets:
        job.status === "succeeded"
          ? {
              geojson: `/api/v1/analysis-assets/${job.id}/geojson`,
              csv: `/api/v1/analysis-assets/${job.id}/csv`,
              report_html: `/api/v1/analysis-assets/${job.id}/report-html`,
              metadata: `/api/v1/analysis-assets/${job.id}/metadata`,
            }
          : null,
    },
    { rateKey: ctx.userId }
  );
}
