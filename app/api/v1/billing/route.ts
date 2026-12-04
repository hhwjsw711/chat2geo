import { hasScope, isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import {
  flushSupabaseSyncs,
  getUsageSummary,
  isUsingEphemeralTmpStore,
  updateSelfHostedBilling,
} from "@/lib/backend/store";
import { resolveStorageRuntimeMode } from "@/lib/backend/supabase-sync";

const VALID_PLANS = new Set(["Trial", "Essentials", "Pro", "Enterprise"] as const);
const ALLOWED_CREDIT_PACKS = new Set([50, 200, 500]);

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

  const checkoutConfigured = Boolean(
    process.env.STRIPE_SECRET_KEY || process.env.PADDLE_API_KEY
  );
  const canSelfManage =
    !checkoutConfigured &&
    (ctx.role === "ADMIN" || process.env.ALLOW_SELF_HOSTED_BILLING === "true");

  return apiV1Json(
    {
      billing: {
        mode: checkoutConfigured ? "hosted" : "self-hosted",
        canSelfManage,
        stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
        paddleConfigured: Boolean(process.env.PADDLE_API_KEY),
        userEmail: ctx.email,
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
            messagesLimit: 10,
            analysisCreditsLimit: 10,
            maxAreaSqKm: 20,
            knowledgeBaseDocsLimit: 0,
            storageLimitMb: 256,
          },
          {
            id: "essentials",
            name: "Essentials",
            priceMonthlyUsd: 69,
            messagesLimit: 100,
            analysisCreditsLimit: 50,
            maxAreaSqKm: 50,
            knowledgeBaseDocsLimit: 0,
            storageLimitMb: 1024,
          },
          {
            id: "pro",
            name: "Pro",
            priceMonthlyUsd: 169,
            messagesLimit: 300,
            analysisCreditsLimit: 200,
            maxAreaSqKm: 250,
            knowledgeBaseDocsLimit: 50,
            storageLimitMb: 10240,
          },
          {
            id: "enterprise",
            name: "Enterprise",
            priceMonthlyUsd: null,
            messagesLimit: 2000,
            analysisCreditsLimit: 1000,
            maxAreaSqKm: 2500,
            knowledgeBaseDocsLimit: 200,
            storageLimitMb: 51200,
          },
        ],
      },
    },
    { rateKey: ctx.userId }
  );
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session is required.", 401);
  }
  if (!isSessionAuth(ctx)) {
    return apiV1Error(
      "FORBIDDEN",
      "Billing updates require an interactive user session.",
      403,
      { rateKey: ctx.userId }
    );
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const checkoutConfigured = Boolean(
    process.env.STRIPE_SECRET_KEY || process.env.PADDLE_API_KEY
  );
  if (checkoutConfigured) {
    return apiV1Error(
      "CHECKOUT_REQUIRED",
      "External payment gateway is configured; complete checkout via hosted payment webhook.",
      402,
      { rateKey: ctx.userId }
    );
  }

  const allowSelfHostedBilling =
    ctx.role === "ADMIN" || process.env.ALLOW_SELF_HOSTED_BILLING === "true";
  if (!allowSelfHostedBilling) {
    return apiV1Error(
      "FORBIDDEN",
      "Self-hosted plan & credit overrides require ADMIN privileges or ALLOW_SELF_HOSTED_BILLING=true.",
      403,
      { rateKey: ctx.userId }
    );
  }

  let body: { action?: string; plan?: string; credits?: number };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiV1Error("INVALID_JSON", "Invalid JSON body.", 400, {
      rateKey: ctx.userId,
    });
  }

  if (body.action === "switch_plan") {
    const normalizedPlan =
      body.plan === "trial" || body.plan === "Trial"
        ? "Trial"
        : body.plan === "essentials" || body.plan === "Essentials"
          ? "Essentials"
          : body.plan === "pro" || body.plan === "Pro"
            ? "Pro"
            : body.plan === "enterprise" || body.plan === "Enterprise"
              ? "Enterprise"
              : null;

    if (!normalizedPlan || !VALID_PLANS.has(normalizedPlan)) {
      return apiV1Error(
        "INVALID_PLAN",
        "plan must be one of Trial, Essentials, Pro, or Enterprise.",
        400,
        { rateKey: ctx.userId }
      );
    }

    updateSelfHostedBilling(ctx.userId, { plan: normalizedPlan });
  } else if (body.action === "add_credits") {
    const credits = Number(body.credits);
    if (!Number.isInteger(credits) || !ALLOWED_CREDIT_PACKS.has(credits)) {
      return apiV1Error(
        "INVALID_CREDITS",
        "credits must be one of 50, 200, or 500.",
        400,
        { rateKey: ctx.userId }
      );
    }
    updateSelfHostedBilling(ctx.userId, { addAnalysisCredits: credits });
  } else {
    return apiV1Error(
      "INVALID_ACTION",
      "action must be 'switch_plan' or 'add_credits'.",
      400,
      { rateKey: ctx.userId }
    );
  }

  await flushSupabaseSyncs();

  const storageMode = await resolveStorageRuntimeMode(isUsingEphemeralTmpStore());
  const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier, {
    licenseStart: ctx.licenseStart,
    licenseEnd: ctx.licenseEnd,
    storageMode,
  });

  return apiV1Json(
    {
      mode: "self-hosted",
      usage,
    },
    { rateKey: ctx.userId }
  );
}
