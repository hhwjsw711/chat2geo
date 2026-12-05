import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, buildApiHeaders, enforceRateLimit, newRequestId } from "@/lib/backend/api-response";
import { getDocument } from "@/lib/backend/store";
import { getUploadGrant } from "@/lib/backend/protocol-store";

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
    const safeName = doc.name.replace(/["\r\n]/g, "_");
    return new Response(doc.contentText, {
      status: 200,
      headers: {
        ...headers,
        "Content-Type": doc.mimeType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${safeName}"`,
      },
    });
  }

  const grant = getUploadGrant(ctx.userId, uploadId);
  if (grant) {
    const safeName = grant.fileName.replace(/["\r\n]/g, "_");
    const body = grant.dataBase64
      ? Buffer.from(grant.dataBase64, "base64")
      : Buffer.from(grant.contentText ?? "", "utf8");
    return new Response(body, {
      status: 200,
      headers: {
        ...headers,
        "Content-Type": grant.contentType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${safeName}"`,
      },
    });
  }

  return apiV1Error("UPLOAD_NOT_FOUND", `Upload '${uploadId}' was not found.`, 404, {
    rateKey: ctx.userId,
  });
}
