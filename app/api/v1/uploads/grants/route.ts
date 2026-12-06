import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/store";
import { createUploadGrant, MAX_UPLOAD_BYTES } from "@/lib/backend/protocol-store";

export async function POST(request: Request) {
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

  const body = (await request.json().catch(() => null)) as {
    file_name?: string;
    fileName?: string;
    name?: string;
    content_type?: string;
    contentType?: string;
    size_bytes?: number;
    sizeBytes?: number;
  } | null;

  const fileName = (body?.file_name || body?.fileName || body?.name || "").trim();
  if (!fileName) {
    return apiV1Error("INVALID_INPUT", "缺少必需字段 'file_name'。", 400, {
      rateKey: ctx.userId,
    });
  }
  const sizeBytes = Number(body?.size_bytes ?? body?.sizeBytes ?? 0);
  if (!Number.isFinite(sizeBytes) || sizeBytes < 0 || sizeBytes > MAX_UPLOAD_BYTES) {
    return apiV1Error(
      "FILE_TOO_LARGE",
      `size_bytes 必须在 0 至 ${MAX_UPLOAD_BYTES} 字节之间。`,
      400,
      {
        rateKey: ctx.userId,
      }
    );
  }

  const contentType =
    (body?.content_type || body?.contentType || "application/octet-stream").trim();

  const grant = createUploadGrant({
    userId: ctx.userId,
    fileName,
    contentType,
    sizeBytes,
  });
  await flushSupabaseSyncs();

  const origin = new URL(request.url).origin;
  const uploadUrl = `${origin}/api/v1/uploads/proxy?uploadId=${encodeURIComponent(
    grant.id
  )}&token=${encodeURIComponent(grant.grantToken)}`;

  return apiV1Json(
    {
      upload_id: grant.id,
      upload_url: uploadUrl,
      method: "PUT",
      headers: {
        "Content-Type": grant.contentType,
      },
      expires_in_seconds: 900,
      finalize_url: `/api/v1/uploads/${grant.id}/finalize`,
      status: grant.status,
    },
    { status: 201, rateKey: ctx.userId }
  );
}
