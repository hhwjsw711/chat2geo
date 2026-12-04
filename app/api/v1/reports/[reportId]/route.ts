import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import {
  getReportById,
  getUsageSummary,
  updateReportVisibility,
} from "@/lib/backend/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ reportId: string }> }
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

  const { reportId } = await context.params;
  const found = getReportById(ctx.userId, reportId);
  if (!found) {
    return apiV1Error("NOT_FOUND", "Report not found", 404, { rateKey: ctx.userId });
  }
  return apiV1Json(
    {
      id: found.report.id,
      slug: found.report.slug,
      category: found.report.category,
      title: found.report.title,
      subtitle: found.report.subtitle,
      chat_id: found.chatId ?? null,
      is_public: Boolean(found.isPublic),
      share_token: found.shareToken ?? null,
      created_at: found.report.createdAt,
    },
    { rateKey: ctx.userId }
  );
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ reportId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "analyses:write")) {
    return apiV1Error("FORBIDDEN", "Insufficient scope: analyses:write required", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  let body: { is_public?: boolean; isPublic?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiV1Error("INVALID_JSON", "Invalid JSON body", 400, { rateKey: ctx.userId });
  }

  const isPublic =
    typeof body.is_public === "boolean"
      ? body.is_public
      : typeof body.isPublic === "boolean"
        ? body.isPublic
        : undefined;

  if (typeof isPublic !== "boolean") {
    return apiV1Error("BAD_REQUEST", "is_public boolean is required", 400, {
      rateKey: ctx.userId,
    });
  }

  const { reportId } = await context.params;
  const existing = getReportById(ctx.userId, reportId);
  if (!existing) {
    return apiV1Error("NOT_FOUND", "Report not found", 404, { rateKey: ctx.userId });
  }

  if (isPublic && !existing.isPublic && ctx.role !== "ADMIN") {
    const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier);
    if (usage.chatSharesLimit <= 0) {
      return apiV1Error(
        "PLAN_UPGRADE_REQUIRED",
        `Public report sharing is not available on the ${usage.plan} plan. Upgrade to Essentials or Pro to share reports.`,
        403,
        { rateKey: ctx.userId }
      );
    }
    if (usage.chatSharesCount >= usage.chatSharesLimit) {
      return apiV1Error(
        "QUOTA_EXCEEDED",
        `Shared reports limit reached (${usage.chatSharesCount}/${usage.chatSharesLimit}). Unpublish an existing report or upgrade your plan.`,
        402,
        { rateKey: ctx.userId }
      );
    }
  }

  const updated = updateReportVisibility(ctx.userId, reportId, isPublic);
  if (!updated) {
    return apiV1Error("NOT_FOUND", "Report not found", 404, { rateKey: ctx.userId });
  }
  await flushSupabaseSyncs();

  const shareUrl = updated.isPublic
    ? `/reports/${updated.report.slug}${updated.shareToken ? `?token=${encodeURIComponent(updated.shareToken)}` : ""}`
    : null;

  return apiV1Json(
    {
      id: updated.report.id,
      slug: updated.report.slug,
      is_public: Boolean(updated.isPublic),
      share_token: updated.shareToken ?? null,
      share_url: shareUrl,
    },
    { rateKey: ctx.userId }
  );
}
