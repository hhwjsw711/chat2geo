import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { deleteDocument, flushSupabaseSyncs, getDocument } from "@/lib/backend/store";
import { deleteUploadGrant, getUploadGrant } from "@/lib/backend/protocol-store";

export async function GET(
  request: Request,
  context: { params: Promise<{ uploadId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "vectors:read") && !hasScope(ctx, "chats:read") && !hasScope(ctx, "read")) {
    return apiV1Error("FORBIDDEN", "API key lacks 'vectors:read' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { uploadId } = await context.params;
  const doc = getDocument(ctx.userId, uploadId);
  if (doc) {
    return apiV1Json(
      {
        upload: {
          id: doc.id,
          name: doc.name,
          type: doc.type,
          mime_type: doc.mimeType,
          size_bytes: doc.sizeBytes,
          pages: doc.pages,
          status: "finalized",
          download_url: `/api/v1/uploads/${doc.id}/download`,
          created_at: doc.createdAt,
        },
      },
      { rateKey: ctx.userId }
    );
  }

  const grant = getUploadGrant(ctx.userId, uploadId);
  if (grant) {
    return apiV1Json(
      {
        upload: {
          id: grant.id,
          name: grant.fileName,
          mime_type: grant.contentType,
          size_bytes: grant.sizeBytes,
          status: grant.status,
          download_url: `/api/v1/uploads/${grant.id}/download`,
          created_at: grant.createdAt,
          finalized_at: grant.finalizedAt ?? null,
        },
      },
      { rateKey: ctx.userId }
    );
  }

  return apiV1Error("UPLOAD_NOT_FOUND", `Upload '${uploadId}' was not found.`, 404, {
    rateKey: ctx.userId,
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ uploadId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "vectors:write") && !hasScope(ctx, "chats:write") && !hasScope(ctx, "write")) {
    return apiV1Error("FORBIDDEN", "API key lacks 'vectors:write' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { uploadId } = await context.params;
  const deletedDoc = deleteDocument(ctx.userId, uploadId);
  const deletedGrant = deleteUploadGrant(ctx.userId, uploadId);
  if (!deletedDoc && !deletedGrant) {
    return apiV1Error("UPLOAD_NOT_FOUND", `Upload '${uploadId}' was not found.`, 404, {
      rateKey: ctx.userId,
    });
  }
  await flushSupabaseSyncs();
  return apiV1Json({ deleted: true, id: uploadId }, { rateKey: ctx.userId });
}
