import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { getAnalysisJob, listAnalysisJobs } from "@/lib/backend/store";
import { getJobConfirmation } from "@/lib/backend/protocol-store";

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

  const confirmation = getJobConfirmation(ctx.userId, id);
  const related = listAnalysisJobs(ctx.userId)
    .filter((candidate) => {
      if (candidate.id === job.id) return false;
      if (confirmation?.replacementJobId && candidate.id === confirmation.replacementJobId) {
        return true;
      }
      return Boolean(job.chatId && candidate.chatId === job.chatId && candidate.createdAt > job.createdAt);
    })
    .map((candidate) => ({
      id: candidate.id,
      analysis_type: candidate.analysisType,
      title: candidate.title,
      status: candidate.status,
      progress: candidate.progress,
      created_at: candidate.createdAt,
      completed_at: candidate.completedAt ?? null,
    }));

  return apiV1Json(
    {
      job_id: job.id,
      continuations: related,
      total: related.length,
    },
    { rateKey: ctx.userId }
  );
}
