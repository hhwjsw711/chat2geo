import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { clearMemories, createMemory, listMemories } from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const memories = listMemories(ctx.userId);
  return NextResponse.json({ memories });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: { content?: string; category?: string; sourceChatId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.content?.trim()) {
    return NextResponse.json({ error: "Memory content is required" }, { status: 400 });
  }
  const memory = createMemory(ctx.userId, {
    content: body.content,
    category: body.category,
    sourceChatId: body.sourceChatId,
  });
  return NextResponse.json({ memory }, { status: 201 });
}

export async function DELETE(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const removed = clearMemories(ctx.userId);
  return NextResponse.json({ cleared: true, removed });
}
