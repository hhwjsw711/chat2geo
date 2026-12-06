import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import {
  clearMemories,
  createMemory,
  flushSupabaseSyncs,
  listMemories,
} from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "需要有效的登录会话或 API 密钥。", 401);
  }
  if (!hasScope(ctx, "chats:read") && !hasScope(ctx, "read")) {
    return apiV1Error("FORBIDDEN", "权限范围不足。", 403, { rateKey: ctx.userId });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const memories = listMemories(ctx.userId);
  return apiV1Json({ memories }, { rateKey: ctx.userId });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "需要有效的登录会话或 API 密钥。", 401);
  }
  if (!hasScope(ctx, "chats:write") && !hasScope(ctx, "write")) {
    return apiV1Error("FORBIDDEN", "权限范围不足。", 403, { rateKey: ctx.userId });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  let body: { content?: string; category?: string; sourceChatId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiV1Error("INVALID_JSON", "请求体 JSON 格式无效。", 400, { rateKey: ctx.userId });
  }
  if (!body.content?.trim()) {
    return apiV1Error("INVALID_INPUT", "记忆内容不能为空。", 400, {
      rateKey: ctx.userId,
    });
  }
  const memory = createMemory(ctx.userId, {
    content: body.content,
    category: body.category,
    sourceChatId: body.sourceChatId,
  });
  await flushSupabaseSyncs();
  return apiV1Json({ memory }, { status: 201, rateKey: ctx.userId });
}

export async function DELETE(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "需要有效的登录会话或 API 密钥。", 401);
  }
  if (!hasScope(ctx, "chats:write") && !hasScope(ctx, "write")) {
    return apiV1Error("FORBIDDEN", "权限范围不足。", 403, { rateKey: ctx.userId });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const removed = clearMemories(ctx.userId);
  await flushSupabaseSyncs();
  return apiV1Json({ cleared: true, removed }, { rateKey: ctx.userId });
}
