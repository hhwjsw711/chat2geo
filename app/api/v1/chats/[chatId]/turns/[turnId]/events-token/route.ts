import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { getChatTurn } from "@/lib/backend/protocol-store";

export async function GET(
  request: Request,
  context: { params: Promise<{ chatId: string; turnId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  if (!hasScope(ctx, "chats:read")) return apiV1Error("FORBIDDEN", "Missing scope: chats:read", 403);
  const limited = enforceRateLimit(ctx.userId);
  if (limited) return limited;

  const { chatId, turnId } = await context.params;
  const turn = getChatTurn(ctx.userId, chatId, turnId);
  if (!turn) return apiV1Error("NOT_FOUND", "Chat turn not found.", 404);

  const origin = new URL(request.url).origin;
  return apiV1Json({
    turnId: turn.id,
    chatId,
    token: turn.eventsToken,
    eventsUrl: `${origin}/api/v1/chats/${encodeURIComponent(chatId)}/turns/${encodeURIComponent(turn.id)}/finalize/stream?token=${encodeURIComponent(turn.eventsToken)}`,
  });
}
