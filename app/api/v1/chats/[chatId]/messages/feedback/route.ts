import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import { updateChatMessageFeedback } from "@/lib/backend/store";

export async function POST(
  request: Request,
  context: { params: Promise<{ chatId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "chats:write")) {
    return apiV1Error("FORBIDDEN", "Insufficient scope: chats:write required", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { chatId } = await context.params;
  let body: { messageId?: string; feedback?: "up" | "down" | null };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiV1Error("INVALID_JSON", "Invalid JSON body", 400, { rateKey: ctx.userId });
  }

  if (!body.messageId) {
    return apiV1Error("BAD_REQUEST", "messageId is required", 400, { rateKey: ctx.userId });
  }

  const feedback =
    body.feedback === "up" || body.feedback === "down" ? body.feedback : null;
  const updated = updateChatMessageFeedback(
    ctx.userId,
    chatId,
    body.messageId,
    feedback
  );
  await flushSupabaseSyncs();

  return apiV1Json(
    {
      persisted: updated,
      chatId,
      messageId: body.messageId,
      feedback,
    },
    { rateKey: ctx.userId }
  );
}
