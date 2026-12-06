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
    return apiV1Error("UNAUTHORIZED", "需要有效的登录会话或 API 密钥。", 401);
  }
  if (!hasScope(ctx, "vectors:write") && !hasScope(ctx, "chats:write") && !hasScope(ctx, "write")) {
    return apiV1Error("FORBIDDEN", "API 密钥缺少 'vectors:write' 权限范围。", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { uploadId } = await context.params;
  const grant = getUploadGrant(ctx.userId, uploadId);
  if (!grant) {
    return apiV1Error("UPLOAD_NOT_FOUND", `未找到上传授权 '${uploadId}'。`, 404, {
      rateKey: ctx.userId,
    });
  }

  const finalized = finalizeUploadGrant(ctx.userId, uploadId);
  const contentText =
    grant.contentText ||
    `[已上传文件：${grant.fileName}（${grant.contentType}，${grant.sizeBytes} 字节）]`;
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
    ownerName: ctx.email || "Chat2Geo 用户",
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
