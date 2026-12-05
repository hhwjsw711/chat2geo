import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs, getAnalysisJob } from "@/lib/backend/store";
import { getJobConfirmation, upsertJobConfirmation } from "@/lib/backend/protocol-store";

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
  return apiV1Json(
    {
      job_id: job.id,
      required: false,
      status: confirmation?.status ?? (job.status === "succeeded" ? "confirmed" : "pending"),
      summary: confirmation?.summary ?? `Execute ${job.analysisType} (${job.title})`,
      params: confirmation?.params ?? job.params,
      replacement_job_id: confirmation?.replacementJobId ?? null,
      updated_at: confirmation?.updatedAt ?? job.createdAt,
    },
    { rateKey: ctx.userId }
  );
}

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
  const job = getAnalysisJob(ctx.userId, id);
  if (!job) {
    return apiV1Error("JOB_NOT_FOUND", `Analysis job '${id}' was not found.`, 404, {
      rateKey: ctx.userId,
    });
  }

  const body = (await request.json().catch(() => ({}))) as {
    decision?: string;
    action?: string;
    approved?: boolean;
    summary?: string;
    params?: Record<string, unknown>;
  };

  const decision = (body.decision || body.action || "").toLowerCase();
  const status =
    body.approved === false || decision === "reject" || decision === "cancel"
      ? "rejected"
      : "confirmed";

  const record = upsertJobConfirmation({
    userId: ctx.userId,
    jobId: job.id,
    status,
    summary: body.summary ?? `Job ${status} by user`,
    params: body.params ?? (job.params as Record<string, unknown>),
  });
  await flushSupabaseSyncs();

  return apiV1Json(
    {
      job_id: job.id,
      status: record.status,
      summary: record.summary,
      params: record.params,
      updated_at: record.updatedAt,
    },
    { rateKey: ctx.userId }
  );
}
