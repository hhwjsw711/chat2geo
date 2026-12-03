import crypto from "crypto";
import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { listChats, upsertChatSession } from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const chats = listChats(ctx.userId).map((c) => ({
    id: c.id,
    title: c.title,
    projectId: c.projectId,
    projectName: c.projectName,
    roiName: c.roiName ?? null,
    messageCount: c.messages.length,
    layerCount: c.layers.length,
    reportCount: c.reports.length,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  }));
  return NextResponse.json({ chats });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { id?: string; title?: string; projectId?: string; projectName?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const chat = upsertChatSession(ctx.userId, {
    id: body.id || crypto.randomUUID(),
    title: body.title || "New Analysis",
    projectId: body.projectId,
    projectName: body.projectName,
  });

  return NextResponse.json({ chat }, { status: 201 });
}
