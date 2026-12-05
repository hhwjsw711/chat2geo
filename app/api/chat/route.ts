import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { createChatTurn, updateChatTurnStatus } from "@/lib/backend/protocol-store";
import { POST as handleV2Chat } from "@/app/(main)/api/v2/chat/route";

/**
 * Original GeoRetina AI POST /api/chat endpoint.
 * Emits AI SDK UI Message Stream SSE frames (`data-chat-turn`, `data-conversation-version`)
 * when Accept includes text/event-stream or protocol="ui-stream", while forwarding JSON/stream
 * requests cleanly to the unified chat + geospatial analysis handler.
 */
export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Session authentication required" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const rawBody = await request.text();
  let parsed: { chatId?: string; id?: string; protocol?: string } = {};
  try {
    parsed = JSON.parse(rawBody) as typeof parsed;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const chatId = parsed.chatId || parsed.id || crypto.randomUUID();
  const turn = createChatTurn({ chatId, userId: ctx.userId, status: "streaming" });
  const forwardedReq = new Request(request.url, {
    method: "POST",
    headers: request.headers,
    body: rawBody,
  });

  const acceptHeader = request.headers.get("accept") ?? "";
  const wantsUiStream =
    parsed.protocol === "ui-stream" || acceptHeader.includes("text/event-stream");

  const upstream = await handleV2Chat(forwardedReq);
  if (!wantsUiStream) {
    updateChatTurnStatus(ctx.userId, turn.id, upstream.ok ? "completed" : "failed");
    return upstream;
  }

  const encoder = new TextEncoder();
  const payload = await upstream.text();
  updateChatTurnStatus(ctx.userId, turn.id, upstream.ok ? "completed" : "failed");

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({
            type: "data-chat-turn",
            transient: true,
            data: { turnId: turn.id, state: "streaming" },
          })}\n\n`
        )
      );
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({
            type: "data-conversation-version",
            transient: true,
            data: { chatId, version: turn.conversationVersion },
          })}\n\n`
        )
      );
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({
            type: "data-chat-result",
            data: (() => {
              try {
                return JSON.parse(payload);
              } catch {
                return { text: payload };
              }
            })(),
          })}\n\n`
        )
      );
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({
            type: "data-chat-turn",
            transient: true,
            data: { turnId: turn.id, state: upstream.ok ? "completed" : "failed" },
          })}\n\n`
        )
      );
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });

  return new Response(stream, {
    status: upstream.status,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "x-vercel-ai-ui-message-stream": "v1",
    },
  });
}
