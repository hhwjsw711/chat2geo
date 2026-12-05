import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, enforceRateLimit } from "@/lib/backend/api-response";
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
  const turn = getChatTurn(ctx.userId, chatId, turnId);
  if (!turn) return apiV1Error("NOT_FOUND", "Chat turn not found.", 404);

  const updated = updateChatTurnStatus(ctx.userId, turnId, "completed");
  await flushSupabaseSyncs();

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({
            type: "data-chat-turn",
            transient: true,
            data: { turnId: turn.id, state: updated?.status ?? "completed" },
          })}\n\n`
        )
      );
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
