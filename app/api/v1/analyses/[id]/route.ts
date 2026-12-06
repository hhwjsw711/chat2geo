import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { getAnalysisJob } from "@/lib/backend/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "需要有效的登录会话或 API 密钥。", 401);
  }
  if (!hasScope(ctx, "analyses:read")) {
    return apiV1Error("FORBIDDEN", "权限范围不足：需要 analyses:read 权限", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const job = getAnalysisJob(ctx.userId, id);
  if (!job) {
    return apiV1Error("NOT_FOUND", "未找到该分析任务", 404, { rateKey: ctx.userId });
  }
  return apiV1Json({ analysis: job }, { rateKey: ctx.userId });
}
