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
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "chats:read") && !hasScope(ctx, "read")) {
    return apiV1Error("FORBIDDEN", "Insufficient scope.", 403, { rateKey: ctx.userId });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const memories = listMemories(ctx.userId);
  return apiV1Json({ memories }, { rateKey: ctx.userId });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "chats:write") && !hasScope(ctx, "write")) {
    return apiV1Error("FORBIDDEN", "Insufficient scope.", 403, { rateKey: ctx.userId });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  let body: { content?: string; category?: string; sourceChatId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiV1Error("INVALID_JSON", "Invalid JSON body.", 400, { rateKey: ctx.userId });
  }
  if (!body.content?.trim()) {
    return apiV1Error("INVALID_INPUT", "Memory content is required.", 400, {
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
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "chats:write") && !hasScope(ctx, "write")) {
    return apiV1Error("FORBIDDEN", "Insufficient scope.", 403, { rateKey: ctx.userId });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const removed = clearMemories(ctx.userId);
  await flushSupabaseSyncs();
  return apiV1Json({ cleared: true, removed }, { rateKey: ctx.userId });
}
