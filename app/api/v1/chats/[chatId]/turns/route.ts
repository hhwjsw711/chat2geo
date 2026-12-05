import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { getChatSession } from "@/lib/backend/store";
import { listChatTurns } from "@/lib/backend/protocol-store";

export async function GET(
  request: Request,
  context: { params: Promise<{ chatId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  if (!hasScope(ctx, "chats:read")) return apiV1Error("FORBIDDEN", "Missing scope: chats:read", 403);
  const limited = enforceRateLimit(ctx.userId);
  if (limited) return limited;

  const { chatId } = await context.params;
  const chat = getChatSession(ctx.userId, chatId);
  if (!chat) return apiV1Error("NOT_FOUND", "Chat session not found.", 404);

  return apiV1Json({ chatId, turns: listChatTurns(ctx.userId, chatId) });
}
