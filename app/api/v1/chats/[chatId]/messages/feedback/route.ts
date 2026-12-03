import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { updateChatMessageFeedback } from "@/lib/backend/store";

export async function POST(
  request: Request,
  context: { params: Promise<{ chatId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "chats:write")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }

  const { chatId } = await context.params;
  let body: { messageId?: string; feedback?: "up" | "down" | null };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.messageId) {
    return NextResponse.json(
      { error: "messageId is required" },
      { status: 400 }
    );
  }

  const feedback =
    body.feedback === "up" || body.feedback === "down" ? body.feedback : null;
  const updated = updateChatMessageFeedback(
    ctx.userId,
    chatId,
    body.messageId,
    feedback
  );

  return NextResponse.json({
    persisted: updated,
    chatId,
    messageId: body.messageId,
    feedback,
  });
}
