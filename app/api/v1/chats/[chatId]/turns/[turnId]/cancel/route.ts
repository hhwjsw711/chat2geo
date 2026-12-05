import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/store";
import { getChatTurn, updateChatTurnStatus } from "@/lib/backend/protocol-store";

export async function POST(
  request: Request,
  context: { params: Promise<{ chatId: string; turnId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  if (!hasScope(ctx, "chats:write")) return apiV1Error("FORBIDDEN", "Missing scope: chats:write", 403);
  const limited = enforceRateLimit(ctx.userId);
  if (limited) return limited;

  const { chatId, turnId } = await context.params;
  const existing = getChatTurn(ctx.userId, chatId, turnId);
  if (!existing) return apiV1Error("NOT_FOUND", "Chat turn not found.", 404);

  const turn = updateChatTurnStatus(ctx.userId, turnId, "cancelled");
  await flushSupabaseSyncs();
  return apiV1Json({ turn });
}
