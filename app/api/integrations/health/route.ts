import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { getUsageSummary, listUserIntegrations } from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "未授权，请先登录。" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier, {
    licenseStart: ctx.licenseStart,
    licenseEnd: ctx.licenseEnd,
  });
  if (usage.plan === "Trial") {
    return NextResponse.json(
      {
        success: false,
        error: "免费试用账号暂不支持外部数据集成，请升级套餐后使用。",
        code: "TRIAL_INTEGRATION_ACCESS_DENIED",
      },
      { status: 403 }
    );
  }

  const integrations = listUserIntegrations(ctx.userId);
  return NextResponse.json({
    success: true,
    checkedAt: new Date().toISOString(),
    providers: integrations.map((i) => ({
      provider: i.provider,
      connected: i.connected,
      healthy: i.connected,
    })),
  });
}
