import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import {
  createPaddleTransaction,
  getPaddleConfig,
  resolvePaddlePriceId,
} from "@/lib/billing/paddle";

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json(
      { error: "结账需要通过已登录的用户会话进行操作。" },
      { status: 401 }
    );
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const config = getPaddleConfig();
  if (!config) {
    return NextResponse.json(
      {
        error: "尚未配置 Paddle 计费服务（请设置 PADDLE_API_KEY 及价格 ID 环境变量）。",
        code: "PADDLE_NOT_CONFIGURED",
      },
      { status: 501 }
    );
  }

  const body = (await request.json().catch(() => null)) as {
    plan?: string;
    creditPack?: number;
    credits?: number;
  } | null;

  const rawPlan = typeof body?.plan === "string" ? body.plan.trim().toLowerCase() : "";
  const normalizedPlan: "Essentials" | "Pro" | undefined =
    rawPlan === "essentials" ? "Essentials" : rawPlan === "pro" ? "Pro" : undefined;

  const rawCredits =
    typeof body?.creditPack === "number"
      ? body.creditPack
      : typeof body?.credits === "number"
        ? body.credits
        : undefined;
  const normalizedCreditPack: 50 | 200 | 500 | undefined =
    rawCredits === 50 || rawCredits === 200 || rawCredits === 500
      ? rawCredits
      : undefined;

  if (!normalizedPlan && !normalizedCreditPack) {
    return NextResponse.json(
      { error: "请提供有效的套餐（入门版 'Essentials' | 专业版 'Pro'）或点数包（50 | 200 | 500）。" },
      { status: 400 }
    );
  }

  const priceId = resolvePaddlePriceId({
    plan: normalizedPlan,
    creditPack: normalizedCreditPack,
  });
  if (!priceId) {
    return NextResponse.json(
      {
        error: `缺少 ${normalizedPlan === "Essentials" ? "入门版" : normalizedPlan === "Pro" ? "专业版" : `${normalizedCreditPack} 点数包`} 对应的 Paddle 价格 ID 环境变量配置。`,
        code: "PADDLE_PRICE_NOT_CONFIGURED",
      },
      { status: 501 }
    );
  }

  const origin = new URL(request.url).origin;
  const successUrl = `${origin}/usage?checkout=success`;

  try {
    const tx = await createPaddleTransaction({
      config,
      priceId,
      userId: ctx.userId,
      email: ctx.email,
      plan: normalizedPlan,
      creditPack: normalizedCreditPack,
      successUrl,
    });
    return NextResponse.json({
      mode: "paddle",
      transactionId: tx.transactionId,
      checkoutUrl: tx.checkoutUrl,
      successUrl,
      status: tx.status,
      environment: tx.environment,
      clientToken: config.clientToken,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "初始化 Paddle 结账失败，请稍后重试。",
      },
      { status: 502 }
    );
  }
}
