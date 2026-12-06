import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, buildApiHeaders, enforceRateLimit, newRequestId } from "@/lib/backend/api-response";
import { getDocument } from "@/lib/backend/store";
import { getUploadGrant } from "@/lib/backend/protocol-store";

function buildAttachmentDisposition(rawName: string, fallbackBase: string): string {
  const safeFallback =
    fallbackBase.replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "download";
  const cleaned = rawName.replace(/[\r\n"]/g, "_").trim() || safeFallback;
  const lastDot = cleaned.lastIndexOf(".");
  const rawExt = lastDot > 0 ? cleaned.slice(lastDot + 1) : "";
  const safeExt = /^[A-Za-z0-9]{1,16}$/.test(rawExt) ? `.${rawExt}` : "";
  const rawStem = safeExt ? cleaned.slice(0, lastDot) : cleaned;
  const safeStem = rawStem
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._-]+|[._-]+$/g, "");
  const asciiFallback = `${safeStem || safeFallback}${safeExt}`;
  const encodedUtf8 = encodeURIComponent(cleaned).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}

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
  const headers = buildApiHeaders(newRequestId(), ctx.userId);

  const doc = getDocument(ctx.userId, uploadId);
  if (doc) {
    return new Response(doc.contentText, {
      status: 200,
      headers: {
        ...headers,
        "Content-Type": doc.mimeType || "application/octet-stream",
        "Content-Disposition": buildAttachmentDisposition(doc.name, `upload-${uploadId}`),
      },
    });
  }

  const grant = getUploadGrant(ctx.userId, uploadId);
  if (grant) {
    const body = grant.dataBase64
      ? Buffer.from(grant.dataBase64, "base64")
      : Buffer.from(grant.contentText ?? "", "utf8");
    return new Response(body, {
      status: 200,
      headers: {
        ...headers,
        "Content-Type": grant.contentType || "application/octet-stream",
        "Content-Disposition": buildAttachmentDisposition(grant.fileName, `upload-${uploadId}`),
      },
    });
  }

  return apiV1Error("UPLOAD_NOT_FOUND", `Upload '${uploadId}' was not found.`, 404, {
    rateKey: ctx.userId,
  });
}
