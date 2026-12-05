import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/store";
import {
  getChatTurnByRequestId,
  updateChatTurnStatus,
} from "@/lib/backend/protocol-store";

export async function POST(
  request: Request,
  context: { params: Promise<{ requestId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  if (!hasScope(ctx, "chats:write")) return apiV1Error("FORBIDDEN", "Missing scope: chats:write", 403);
  const limited = enforceRateLimit(ctx.userId);
  if (limited) return limited;

  const { requestId } = await context.params;
  const existing = getChatTurnByRequestId(ctx.userId, requestId);
  if (!existing) return apiV1Error("NOT_FOUND", "Chat turn request not found.", 404);

  const turn = updateChatTurnStatus(ctx.userId, requestId, "cancelled");
  await flushSupabaseSyncs();
  return apiV1Json({ turn });
}
