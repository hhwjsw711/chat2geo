import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, buildApiHeaders, enforceRateLimit, newRequestId } from "@/lib/backend/api-response";
import { getAnalysisJob } from "@/lib/backend/store";
import { buildJobCsv } from "@/lib/backend/analysis-assets";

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

  const csv = buildJobCsv(job);
  const headers = buildApiHeaders(newRequestId(), ctx.userId);
  const safeId = outputId.replace(/[^a-zA-Z0-9._-]/g, "_");
  return new Response(csv, {
    status: 200,
    headers: {
      ...headers,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeId}.csv"`,
    },
  });
}
