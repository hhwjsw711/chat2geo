import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { getPaddleCustomerId, setPaddleCustomerId } from "@/lib/backend/protocol-store";
import {
  createPaddlePortalSession,
  findPaddleCustomerIdByEmail,
  getPaddleConfig,
} from "@/lib/billing/paddle";

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "需要通过已登录的用户会话进行操作。" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const config = getPaddleConfig();
  if (!config) {
    return NextResponse.json(
      { error: "尚未配置 Paddle 计费服务。", code: "PADDLE_NOT_CONFIGURED" },
      { status: 501 }
    );
  }

  let customerId = getPaddleCustomerId(ctx.userId);
  if (!customerId && ctx.email) {
    customerId = await findPaddleCustomerIdByEmail(config, ctx.email).catch(() => null);
    if (customerId) {
      setPaddleCustomerId(ctx.userId, customerId);
    }
  }
  if (!customerId) {
    return NextResponse.json(
      { error: "当前账号尚未找到有效的 Paddle 客户资料。" },
      { status: 404 }
    );
  }

  try {
    const portal = await createPaddlePortalSession(config, customerId);
    return NextResponse.json(portal);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "打开 Paddle 账单门户失败，请稍后重试。" },
      { status: 502 }
    );
  }
}
