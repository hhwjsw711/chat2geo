import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { getUsageSummary, isUsingEphemeralTmpStore } from "@/lib/backend/store";
import { resolveStorageRuntimeMode } from "@/lib/backend/supabase-sync";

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

  const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY);

  return apiV1Json(
    {
      billing: {
        mode: stripeConfigured ? "stripe" : "self-hosted",
        stripeConfigured,
        currentPlan: usage.plan,
        role: usage.role,
        tier: ctx.tier,
        licenseStart: usage.licenseStart,
        licenseEnd: usage.licenseEnd,
        credits: {
          messagesUsed: usage.messagesUsed,
          messagesLimit: usage.messagesLimit,
          analysisCreditsUsed: usage.analysisCreditsUsed,
          analysisCreditsLimit: usage.analysisCreditsLimit,
          exportCreditsUsed: usage.exportCreditsUsed,
          exportCreditsLimit: usage.exportCreditsLimit,
          storageBytesUsed: usage.storageBytesUsed,
          storageLimitBytes: usage.storageLimitBytes,
          knowledgeBaseDocsCount: usage.knowledgeBaseDocsCount,
          knowledgeBaseDocsLimit: usage.knowledgeBaseDocsLimit,
          maxAreaSqKm: usage.maxAreaSqKm,
        },
        plans: [
          {
            id: "trial",
            name: "Trial",
            priceMonthlyUsd: 0,
            messagesLimit: 25,
            analysisCreditsLimit: 10,
            maxAreaSqKm: 100,
            knowledgeBaseDocsLimit: 5,
            storageLimitMb: 20,
          },
          {
            id: "essentials",
            name: "Essentials",
            priceMonthlyUsd: 49,
            messagesLimit: 100,
            analysisCreditsLimit: 50,
            maxAreaSqKm: 250,
            knowledgeBaseDocsLimit: 20,
            storageLimitMb: 50,
          },
          {
            id: "pro",
            name: "Pro",
            priceMonthlyUsd: 199,
            messagesLimit: 500,
            analysisCreditsLimit: 300,
            maxAreaSqKm: 2500,
            knowledgeBaseDocsLimit: 100,
            storageLimitMb: 500,
          },
          {
            id: "enterprise",
            name: "Enterprise",
            priceMonthlyUsd: null,
            messagesLimit: -1,
            analysisCreditsLimit: -1,
            maxAreaSqKm: -1,
            knowledgeBaseDocsLimit: -1,
            storageLimitMb: -1,
          },
        ],
      },
    },
    { rateKey: ctx.userId }
  );
}
