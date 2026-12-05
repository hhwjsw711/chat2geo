import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, buildApiHeaders, enforceRateLimit, newRequestId } from "@/lib/backend/api-response";
import { getAnalysisJob } from "@/lib/backend/store";
import { buildFigureSvg } from "@/lib/backend/analysis-assets";

export async function GET(
  request: Request,
  context: { params: Promise<{ jobId: string; figureId: string; format: string }> }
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

  const { jobId, figureId, format } = await context.params;
  const job = getAnalysisJob(ctx.userId, jobId);
  if (!job) {
    return apiV1Error("JOB_NOT_FOUND", `Analysis job '${jobId}' was not found.`, 404, {
      rateKey: ctx.userId,
    });
  }

  const fmt = format.toLowerCase();
  const headers = buildApiHeaders(newRequestId(), ctx.userId);
  const svg = buildFigureSvg(job, figureId);

  if (fmt === "svg" || fmt === "png" || fmt === "webp") {
    return new Response(svg, {
      status: 200,
      headers: {
        ...headers,
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Content-Disposition": `inline; filename="${job.id}-${figureId}.svg"`,
      },
    });
  }

  return new Response(
    JSON.stringify({
      job_id: job.id,
      figure_id: figureId,
      format: fmt,
      title: job.title,
      metrics: job.stats?.kpis ?? [],
    }),
    {
      status: 200,
      headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
    }
  );
}
