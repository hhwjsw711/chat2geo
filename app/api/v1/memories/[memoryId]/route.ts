import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { deleteMemory, flushSupabaseSyncs } from "@/lib/backend/store";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ memoryId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "需要有效的登录会话或 API 密钥。", 401);
  }
  if (!hasScope(ctx, "chats:write") && !hasScope(ctx, "write")) {
    return apiV1Error("FORBIDDEN", "权限范围不足。", 403, { rateKey: ctx.userId });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { memoryId } = await context.params;
  const deleted = deleteMemory(ctx.userId, memoryId);
  if (!deleted) {
    return apiV1Error("NOT_FOUND", "未找到该条记忆。", 404, { rateKey: ctx.userId });
  }
  await flushSupabaseSyncs();
  return apiV1Json({ deleted: true, id: memoryId }, { rateKey: ctx.userId });
}
