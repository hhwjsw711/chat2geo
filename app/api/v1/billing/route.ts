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
    return apiV1Error("UNAUTHORIZED", "需要有效的登录会话或 API 密钥。", 401);
  }
  if (!hasScope(ctx, "usage:read")) {
    return apiV1Error("FORBIDDEN", "权限范围不足：需要 usage:read 权限", 403, {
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
    return apiV1Error("UNAUTHORIZED", "需要有效的登录会话。", 401);
  }
  if (!isSessionAuth(ctx)) {
    return apiV1Error(
      "FORBIDDEN",
      "更新计费信息需要交互式用户登录会话。",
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
      "已启用外部支付网关，请通过托管结账流程完成支付。",
      402,
      { rateKey: ctx.userId }
    );
  }

  const allowSelfHostedBilling =
    ctx.role === "ADMIN" || process.env.ALLOW_SELF_HOSTED_BILLING === "true";
  if (!allowSelfHostedBilling) {
    return apiV1Error(
      "FORBIDDEN",
      "自托管模式下的套餐与额度调整需要管理员权限或开启 ALLOW_SELF_HOSTED_BILLING=true。",
      403,
      { rateKey: ctx.userId }
    );
  }

  let body: { action?: string; plan?: string; credits?: number };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiV1Error("INVALID_JSON", "请求体 JSON 格式无效。", 400, {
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
        "套餐类型无效，可选值：Trial、Essentials、Pro 或 Enterprise。",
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
        "额度包数量必须为 50、200 或 500。",
        400,
        { rateKey: ctx.userId }
      );
    }
    updateSelfHostedBilling(ctx.userId, { addAnalysisCredits: credits });
  } else {
    return apiV1Error(
      "INVALID_ACTION",
      "action 必须为 'switch_plan' 或 'add_credits'。",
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
