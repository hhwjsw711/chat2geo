import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { deleteChatSession, getChatSession } from "@/lib/backend/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ chatId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { chatId } = await context.params;
  const session = getChatSession(ctx.userId, chatId);
  if (!session) {
    return NextResponse.json({ error: "Chat session not found" }, { status: 404 });
  }
  return NextResponse.json({
    session,
    messages: session.messages,
    layers: session.layers,
    reports: session.reports,
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ chatId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { chatId } = await context.params;
  const deleted = deleteChatSession(ctx.userId, chatId);
  if (!deleted) {
    return NextResponse.json({ error: "Chat session not found" }, { status: 404 });
  }
  return NextResponse.json({ deleted: true, chatId });
}
