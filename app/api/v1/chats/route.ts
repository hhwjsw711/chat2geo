import crypto from "crypto";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import {
  deleteChatSessionsBulk,
  getChatSession,
  listChats,
  moveChatsToProject,
  upsertChatSession,
} from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "chats:read")) {
    return apiV1Error("FORBIDDEN", "Insufficient scope: chats:read required", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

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

  return apiV1Json(
    {
      chats: sliced,
      pagination: {
        total: all.length,
        limit,
        offset,
        hasMore: offset + limit < all.length,
      },
    },
    { rateKey: ctx.userId }
  );
}

export async function POST(request: Request) {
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
  await flushSupabaseSyncs();

  return apiV1Json(
    {
      id: chat.id,
      title: chat.title,
      projectId: chat.projectId,
      userId: chat.userId,
      createdAt: chat.createdAt,
      chat,
    },
    { status: 201, rateKey: ctx.userId }
  );
}

export async function PATCH(request: Request) {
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

  let body: { chatIds?: string[]; projectId?: string; chatId?: string; title?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiV1Error("INVALID_JSON", "Invalid JSON body", 400, { rateKey: ctx.userId });
  }

  // Rename single chat
  if (body.chatId && typeof body.title === "string" && body.title.trim()) {
    const existing = getChatSession(ctx.userId, body.chatId);
    if (!existing) {
      return apiV1Error("NOT_FOUND", "Chat session not found", 404, {
        rateKey: ctx.userId,
      });
    }
    const updated = upsertChatSession(ctx.userId, {
      id: body.chatId,
      title: body.title.trim().slice(0, 180),
    });
    await flushSupabaseSyncs();
    return apiV1Json({ chat: updated }, { rateKey: ctx.userId });
  }

  // Bulk move chats to another project
  if (Array.isArray(body.chatIds) && body.chatIds.length > 0 && body.projectId) {
    const result = moveChatsToProject(ctx.userId, body.chatIds, body.projectId);
    if (!result) {
      return apiV1Error("NOT_FOUND", "Target project not found", 404, {
        rateKey: ctx.userId,
      });
    }
    await flushSupabaseSyncs();
    return apiV1Json(
      {
        movedCount: result.movedCount,
        projectId: result.project.id,
        projectName: result.project.name,
      },
      { rateKey: ctx.userId }
    );
  }

  return apiV1Error(
    "BAD_REQUEST",
    "Provide chatIds + projectId, or chatId + title",
    400,
    { rateKey: ctx.userId }
  );
}

export async function DELETE(request: Request) {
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

  let body: { chatIds?: string[]; ids?: string[]; id?: string; chatId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiV1Error("INVALID_JSON", "Invalid JSON body", 400, { rateKey: ctx.userId });
  }

  const ids = Array.isArray(body.chatIds)
    ? body.chatIds
    : Array.isArray(body.ids)
      ? body.ids
      : typeof body.chatId === "string" && body.chatId.trim()
        ? [body.chatId.trim()]
        : typeof body.id === "string" && body.id.trim()
          ? [body.id.trim()]
          : [];
  if (ids.length === 0) {
    return apiV1Error("BAD_REQUEST", "chatIds array (or id/chatId) is required", 400, {
      rateKey: ctx.userId,
    });
  }

  const deletedCount = deleteChatSessionsBulk(ctx.userId, ids);
  await flushSupabaseSyncs();
  return apiV1Json({ deleted: true, deletedCount, ids }, { rateKey: ctx.userId });
}
