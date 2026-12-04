import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import {
  deleteDocument,
  getDocument,
  updateDocument,
  userOwnsDocumentGroup,
} from "@/lib/backend/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "read")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const doc = getDocument(ctx.userId, id);
  if (!doc) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }
  return NextResponse.json({
    document: {
      id: doc.id,
      groupId: doc.groupId,
      name: doc.name,
      type: doc.type,
      mimeType: doc.mimeType,
      ownerName: doc.ownerName,
      pages: doc.pages,
      sizeBytes: doc.sizeBytes,
      chunkCount: doc.chunks.length,
      preview: doc.contentText.slice(0, 220),
      contentText: doc.contentText,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "write")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  let body: { name?: string; groupId?: string | null };
  try {
    body = (await request.json()) as { name?: string; groupId?: string | null };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (
    body.groupId !== undefined &&
    body.groupId !== null &&
    body.groupId !== "" &&
    !userOwnsDocumentGroup(ctx.userId, body.groupId)
  ) {
    return NextResponse.json(
      { error: "Target document group not found" },
      { status: 404 }
    );
  }

  const { id } = await context.params;
  const updated = updateDocument(ctx.userId, id, {
    name: typeof body.name === "string" ? body.name : undefined,
    groupId: body.groupId,
  });
  if (!updated) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }
  await flushSupabaseSyncs();
  return NextResponse.json({
    document: {
      id: updated.id,
      groupId: updated.groupId,
      name: updated.name,
      type: updated.type,
      mimeType: updated.mimeType,
      ownerName: updated.ownerName,
      pages: updated.pages,
      sizeBytes: updated.sizeBytes,
      chunkCount: updated.chunks.length,
      preview: updated.contentText.slice(0, 220),
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    },
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "write")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const deleted = deleteDocument(ctx.userId, id);
  if (!deleted) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }
  await flushSupabaseSyncs();
  return NextResponse.json({ deleted: true, id });
}
