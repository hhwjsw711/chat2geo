import crypto from "crypto";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { createAnalysisJob, flushSupabaseSyncs, getAnalysisJob } from "@/lib/backend/store";
import { upsertJobConfirmation } from "@/lib/backend/protocol-store";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "analyses:write") && !hasScope(ctx, "write")) {
    return apiV1Error("FORBIDDEN", "API key lacks 'analyses:write' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const original = getAnalysisJob(ctx.userId, id);
  if (!original) {
    return apiV1Error("JOB_NOT_FOUND", `Analysis job '${id}' was not found.`, 404, {
      rateKey: ctx.userId,
    });
  }

  const body = (await request.json().catch(() => ({}))) as {
    title?: string;
    params?: Record<string, unknown>;
    summary?: string;
  };

  const replacementJob = createAnalysisJob({
    ...original,
    id: crypto.randomUUID(),
    title: body.title?.trim() || `${original.title} (Replacement)`,
    params: {
      ...(original.params as Record<string, unknown>),
      ...(body.params ?? {}),
    },
    createdAt: new Date().toISOString(),
  });

  const confirmation = upsertJobConfirmation({
    userId: ctx.userId,
    jobId: original.id,
    status: "replaced",
    summary: body.summary ?? `Replaced by job ${replacementJob.id}`,
    params: replacementJob.params as Record<string, unknown>,
    replacementJobId: replacementJob.id,
  });
  await flushSupabaseSyncs();

  return apiV1Json(
    {
      original_job_id: original.id,
      replacement_job_id: replacementJob.id,
      status: confirmation.status,
      job: {
        id: replacementJob.id,
        analysis_type: replacementJob.analysisType,
        title: replacementJob.title,
        status: replacementJob.status,
        params: replacementJob.params,
        created_at: replacementJob.createdAt,
      },
    },
    { status: 201, rateKey: ctx.userId }
  );
}
