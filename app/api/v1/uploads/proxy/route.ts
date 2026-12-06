import crypto from "crypto";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/store";
import { getUploadGrant, storeUploadGrantPayload } from "@/lib/backend/protocol-store";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function PUT(request: Request) {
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

  const url = new URL(request.url);
  const uploadId = url.searchParams.get("uploadId") || "";
  const token = url.searchParams.get("token") || "";
  const grant = getUploadGrant(ctx.userId, uploadId);
  if (!grant || !token || !constantTimeEquals(grant.grantToken, token)) {
    return apiV1Error("INVALID_GRANT", "Upload grant not found or token mismatch.", 404, {
      rateKey: ctx.userId,
    });
  }

  const contentLength = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES) {
    return apiV1Error("PAYLOAD_TOO_LARGE", "Upload exceeds the 20 MB maximum size limit.", 413, {
      rateKey: ctx.userId,
    });
  }

  const buffer = Buffer.from(await request.arrayBuffer());
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    return apiV1Error("PAYLOAD_TOO_LARGE", "Upload exceeds the 20 MB maximum size limit.", 413, {
      rateKey: ctx.userId,
    });
  }

  const isText =
    grant.contentType.startsWith("text/") ||
    grant.contentType.includes("json") ||
    /\.(geojson|json|csv|txt|md|kml|wkt)$/i.test(grant.fileName);

  const updated = storeUploadGrantPayload(ctx.userId, uploadId, {
    dataBase64: buffer.toString("base64"),
    contentText: isText ? buffer.toString("utf8").replace(/\u0000/g, "") : undefined,
    sizeBytes: buffer.byteLength,
  });
  await flushSupabaseSyncs();

  return apiV1Json(
    {
      upload_id: uploadId,
      status: updated?.status ?? "uploaded",
      size_bytes: buffer.byteLength,
    },
    { rateKey: ctx.userId }
  );
}
