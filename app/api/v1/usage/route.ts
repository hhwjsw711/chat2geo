import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { getUsageSummary, isUsingEphemeralTmpStore } from "@/lib/backend/store";
import { resolveStorageRuntimeMode } from "@/lib/backend/supabase-sync";
import { buildRefUsagePayload } from "@/lib/backend/usage-payload";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "usage:read")) {
    return apiV1Error("FORBIDDEN", "Insufficient scope: usage:read required", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const storageMode = await resolveStorageRuntimeMode(isUsingEphemeralTmpStore());
  const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier, {
    licenseStart: ctx.licenseStart,
    licenseEnd: ctx.licenseEnd,
    storageMode,
  });
  const refPayload = buildRefUsagePayload(usage, ctx);
  return apiV1Json({ usage, ...refPayload }, { rateKey: ctx.userId });
}
