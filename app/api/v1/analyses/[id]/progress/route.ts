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
  if (!hasScope(ctx, "analyses:read")) {
    return apiV1Error("FORBIDDEN", "Insufficient scope: analyses:read required", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const job = getAnalysisJob(ctx.userId, id);
  if (!job) {
    return apiV1Error("NOT_FOUND", "Analysis job not found", 404, { rateKey: ctx.userId });
  }
  return apiV1Json(
    {
      id: job.id,
      status: job.status,
      progress: job.progress,
      engine: job.engine,
      completed_at: job.completedAt ?? null,
      error_message: job.errorMessage ?? null,
    },
    { rateKey: ctx.userId }
  );
}
