import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import {
  createDocument,
  flushSupabaseSyncs,
  prepareDocumentChunksWithEmbeddings,
} from "@/lib/backend/store";
import { finalizeUploadGrant, getUploadGrant } from "@/lib/backend/protocol-store";

export async function POST(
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
  const grant = getUploadGrant(ctx.userId, uploadId);
  if (!grant) {
    return apiV1Error("UPLOAD_NOT_FOUND", `Upload grant '${uploadId}' was not found.`, 404, {
      rateKey: ctx.userId,
    });
  }

  const finalized = finalizeUploadGrant(ctx.userId, uploadId);
  const contentText =
    grant.contentText ||
    `[Uploaded asset: ${grant.fileName} (${grant.contentType}, ${grant.sizeBytes} bytes)]`;
  const ext = grant.fileName.includes(".")
    ? grant.fileName.split(".").pop()!.toLowerCase()
    : "txt";
  const { chunks } = await prepareDocumentChunksWithEmbeddings(
    grant.fileName,
    contentText
  );

  const doc = createDocument(ctx.userId, {
    name: grant.fileName,
    type: ext,
    mimeType: grant.contentType,
    ownerName: ctx.email || "GeoRetina User",
    sizeBytes: grant.sizeBytes,
    contentText,
    pages: 1,
    chunks,
  });
  await flushSupabaseSyncs();

  return apiV1Json(
    {
      upload: {
        id: doc.id,
        name: doc.name,
        type: doc.type,
        mime_type: doc.mimeType,
        size_bytes: doc.sizeBytes,
        status: finalized?.status ?? "finalized",
        download_url: `/api/v1/uploads/${doc.id}/download`,
        finalized_at: finalized?.finalizedAt ?? new Date().toISOString(),
      },
    },
    { rateKey: ctx.userId }
  );
}
