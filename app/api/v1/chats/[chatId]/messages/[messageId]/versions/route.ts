import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs, getChatSession } from "@/lib/backend/store";
import {
  createMessageVersion,
  listMessageVersions,
} from "@/lib/backend/protocol-store";

export async function GET(
  request: Request,
  context: { params: Promise<{ chatId: string; messageId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  if (!hasScope(ctx, "chats:read")) return apiV1Error("FORBIDDEN", "Missing scope: chats:read", 403);
  const limited = enforceRateLimit(ctx.userId);
  if (limited) return limited;

  const { chatId, messageId } = await context.params;
  const chat = getChatSession(ctx.userId, chatId);
  if (!chat) return apiV1Error("NOT_FOUND", "Chat session not found.", 404);

  const versions = listMessageVersions(ctx.userId, chatId, messageId);
  return apiV1Json({ chatId, messageId, versions });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ chatId: string; messageId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  if (!hasScope(ctx, "chats:write")) return apiV1Error("FORBIDDEN", "Missing scope: chats:write", 403);
  const limited = enforceRateLimit(ctx.userId);
  if (limited) return limited;

  const { chatId, messageId } = await context.params;
  const chat = getChatSession(ctx.userId, chatId);
  if (!chat) return apiV1Error("NOT_FOUND", "Chat session not found.", 404);

  const body = (await request.json().catch(() => null)) as { content?: string } | null;
  if (!body || typeof body.content !== "string" || !body.content.trim()) {
    return apiV1Error("INVALID_INPUT", "content is required.", 400);
  }

  const version = createMessageVersion({
    userId: ctx.userId,
    chatId,
    messageId,
    content: body.content.trim(),
  });
  await flushSupabaseSyncs();
  return apiV1Json({ version }, { status: 201 });
}
