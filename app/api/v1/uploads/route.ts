import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import {
  createDocument,
  getUsageSummary,
  listDocuments,
  prepareDocumentChunksWithEmbeddings,
} from "@/lib/backend/store";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB
const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  "geojson",
  "json",
  "csv",
  "txt",
  "md",
  "kml",
  "wkt",
  "pdf",
  "docx",
  "tif",
  "tiff",
  "zip",
  "gpkg",
]);
const BINARY_EXTENSIONS = new Set(["pdf", "docx", "tif", "tiff", "zip", "gpkg"]);

function stripNullBytes(text: string): string {
  return text.replace(/\u0000/g, "");
}

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "vectors:read") && !hasScope(ctx, "chats:read") && !hasScope(ctx, "read")) {
    return apiV1Error("FORBIDDEN", "API key lacks 'vectors:read' or 'chats:read' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const docs = listDocuments(ctx.userId);
  return apiV1Json(
    {
      uploads: docs.map((d) => ({
        id: d.id,
        name: d.name,
        type: d.type,
        mime_type: d.mimeType,
        size_bytes: d.sizeBytes,
        pages: d.pages,
        created_at: d.createdAt,
      })),
      total: docs.length,
    },
    { rateKey: ctx.userId }
  );
}

export async function POST(request: Request) {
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

  const contentType = request.headers.get("content-type") || "";
  let fileName = "";
  let mimeType = "application/octet-stream";
  let contentText = "";
  let sizeBytes = 0;

  if (contentType.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return apiV1Error("INVALID_MULTIPART", "Malformed multipart/form-data payload.", 400, {
        rateKey: ctx.userId,
      });
    }
    const file = form.get("file");
    if (!(file instanceof File)) {
      return apiV1Error("MISSING_FILE", "Multipart field 'file' is required.", 400, {
        rateKey: ctx.userId,
      });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return apiV1Error("FILE_TOO_LARGE", "Maximum upload size is 20 MB.", 413, {
        rateKey: ctx.userId,
      });
    }
    fileName = (file.name || "uploaded-asset").trim();
    const extLower = fileName.includes(".")
      ? fileName.split(".").pop()!.toLowerCase()
      : "";
    if (extLower && !ALLOWED_UPLOAD_EXTENSIONS.has(extLower)) {
      return apiV1Error(
        "UNSUPPORTED_FILE_TYPE",
        `Unsupported file extension '.${extLower}'. Allowed: ${Array.from(ALLOWED_UPLOAD_EXTENSIONS).join(", ")}.`,
        415,
        { rateKey: ctx.userId }
      );
    }
    mimeType = file.type || "application/octet-stream";
    sizeBytes = file.size;
    if (BINARY_EXTENSIONS.has(extLower)) {
      contentText = `[Binary geospatial/document asset: ${fileName} (${extLower.toUpperCase()}, ${sizeBytes} bytes)]`;
    } else {
      contentText = stripNullBytes(await file.text());
    }
  } else {
    let body: { name?: string; mime_type?: string; content?: string; geojson?: unknown };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return apiV1Error("INVALID_JSON", "Provide multipart/form-data or valid JSON body.", 400, {
        rateKey: ctx.userId,
      });
    }
    fileName = (body.name || "").trim();
    if (!fileName) {
      return apiV1Error("MISSING_NAME", "Field 'name' is required.", 400, {
        rateKey: ctx.userId,
      });
    }
    const extLower = fileName.includes(".")
      ? fileName.split(".").pop()!.toLowerCase()
      : "";
    if (extLower && !ALLOWED_UPLOAD_EXTENSIONS.has(extLower)) {
      return apiV1Error(
        "UNSUPPORTED_FILE_TYPE",
        `Unsupported file extension '.${extLower}'.`,
        415,
        { rateKey: ctx.userId }
      );
    }
    contentText = stripNullBytes(
      typeof body.content === "string"
        ? body.content
        : body.geojson
        ? JSON.stringify(body.geojson)
        : ""
    );
    sizeBytes = Buffer.byteLength(contentText, "utf8");
    if (sizeBytes > MAX_UPLOAD_BYTES) {
      return apiV1Error("FILE_TOO_LARGE", "Maximum upload size is 20 MB.", 413, {
        rateKey: ctx.userId,
      });
    }
    mimeType = body.mime_type || (body.geojson ? "application/geo+json" : "text/plain");
  }

  const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier);
  if (
    ctx.role !== "ADMIN" &&
    usage.knowledgeBaseDocsLimit >= 0 &&
    usage.knowledgeBaseDocsCount >= usage.knowledgeBaseDocsLimit
  ) {
    return apiV1Error(
      "QUOTA_EXCEEDED",
      `Document quota exceeded (${usage.knowledgeBaseDocsCount}/${usage.knowledgeBaseDocsLimit}).`,
      402,
      { rateKey: ctx.userId }
    );
  }
  if (
    ctx.role !== "ADMIN" &&
    usage.storageLimitBytes >= 0 &&
    usage.storageBytesUsed + sizeBytes > usage.storageLimitBytes
  ) {
    return apiV1Error(
      "STORAGE_QUOTA_EXCEEDED",
      "Uploading this file would exceed your workspace storage quota.",
      402,
      { rateKey: ctx.userId }
    );
  }

  const ext = fileName.split(".").pop()?.toUpperCase() || "FILE";
  const estimatedPages = Math.max(1, Math.ceil(contentText.length / 3000));
  const prepared = await prepareDocumentChunksWithEmbeddings(
    fileName,
    contentText
  );
  const created = createDocument(ctx.userId, {
    name: fileName,
    type: ext,
    mimeType,
    ownerName: ctx.name,
    pages: estimatedPages,
    sizeBytes,
    contentText,
    chunks: prepared.chunks,
  });
  await flushSupabaseSyncs();

  return apiV1Json(
    {
      upload: {
        id: created.id,
        name: created.name,
        type: created.type,
        mime_type: created.mimeType,
        size_bytes: created.sizeBytes,
        embedded: prepared.embedded,
        embedding_model: prepared.embeddingModel,
        created_at: created.createdAt,
      },
    },
    { status: 201, rateKey: ctx.userId }
  );
}
