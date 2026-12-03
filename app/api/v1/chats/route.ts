import crypto from "crypto";
import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import {
  deleteChatSessionsBulk,
  listChats,
  moveChatsToProject,
  upsertChatSession,
} from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "chats:read")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const projectId = searchParams.get("projectId");
  const limit = Math.min(
    100,
    Math.max(1, Number(searchParams.get("limit") || 50) || 50)
  );
  const offset = Math.max(0, Number(searchParams.get("offset") || 0) || 0);

  const all = listChats(ctx.userId).filter(
    (c) => !projectId || c.projectId === projectId
  );
  const sliced = all.slice(offset, offset + limit).map((c) => ({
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

  return NextResponse.json({
    chats: sliced,
    pagination: {
      total: all.length,
      limit,
      offset,
      hasMore: offset + limit < all.length,
    },
  });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "chats:write")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }

  let body: {
    id?: string;
    title?: string;
    projectId?: string;
    projectName?: string;
  };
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

  // Include both flat official API v1 fields and { chat } for backward compatibility
  return NextResponse.json(
    {
      id: chat.id,
      title: chat.title,
      projectId: chat.projectId,
      userId: chat.userId,
      createdAt: chat.createdAt,
      chat,
    },
    { status: 201 }
  );
}

export async function PATCH(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "chats:write")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }

  let body: { chatIds?: string[]; projectId?: string; chatId?: string; title?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Rename single chat
  if (body.chatId && typeof body.title === "string" && body.title.trim()) {
    const updated = upsertChatSession(ctx.userId, {
      id: body.chatId,
      title: body.title.trim().slice(0, 180),
    });
    return NextResponse.json({ chat: updated });
  }

  // Bulk move chats to another project
  if (Array.isArray(body.chatIds) && body.chatIds.length > 0 && body.projectId) {
    const result = moveChatsToProject(ctx.userId, body.chatIds, body.projectId);
    if (!result) {
      return NextResponse.json(
        { error: "Target project not found" },
        { status: 404 }
      );
    }
    return NextResponse.json({
      movedCount: result.movedCount,
      projectId: result.project.id,
      projectName: result.project.name,
    });
  }

  return NextResponse.json(
    { error: "Provide chatIds + projectId, or chatId + title" },
    { status: 400 }
  );
}

export async function DELETE(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "chats:write")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }

  let body: { chatIds?: string[]; ids?: string[] };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const ids = Array.isArray(body.chatIds)
    ? body.chatIds
    : Array.isArray(body.ids)
      ? body.ids
      : [];
  if (ids.length === 0) {
    return NextResponse.json(
      { error: "chatIds array is required" },
      { status: 400 }
    );
  }

  const deletedCount = deleteChatSessionsBulk(ctx.userId, ids);
  return NextResponse.json({ deleted: true, deletedCount, ids });
}
