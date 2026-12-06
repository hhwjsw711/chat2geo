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
    return apiV1Error("UNAUTHORIZED", "需要有效的登录会话或 API 密钥。", 401);
  }
  if (!hasScope(ctx, "vectors:read") && !hasScope(ctx, "chats:read") && !hasScope(ctx, "read")) {
    return apiV1Error("FORBIDDEN", "API 密钥缺少 'vectors:read' 或 'chats:read' 权限范围。", 403, {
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
    return apiV1Error("UNAUTHORIZED", "需要有效的登录会话或 API 密钥。", 401);
  }
  if (!hasScope(ctx, "vectors:write") && !hasScope(ctx, "chats:write") && !hasScope(ctx, "write")) {
    return apiV1Error("FORBIDDEN", "API 密钥缺少 'vectors:write' 权限范围。", 403, {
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
      return apiV1Error("INVALID_MULTIPART", "multipart/form-data 请求体格式无效。", 400, {
        rateKey: ctx.userId,
      });
    }
    const file = form.get("file");
    if (!(file instanceof File)) {
      return apiV1Error("MISSING_FILE", "缺少必需的 multipart 字段 'file'。", 400, {
        rateKey: ctx.userId,
      });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return apiV1Error("FILE_TOO_LARGE", "上传文件大小不能超过 20 MB。", 413, {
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
        `不支持的文件扩展名 '.${extLower}'。允许的格式：${Array.from(ALLOWED_UPLOAD_EXTENSIONS).join(", ")}。`,
        415,
        { rateKey: ctx.userId }
      );
    }
    mimeType = file.type || "application/octet-stream";
    sizeBytes = file.size;
    if (BINARY_EXTENSIONS.has(extLower)) {
      contentText = `[二进制地理空间/文档文件：${fileName}（${extLower.toUpperCase()}，${sizeBytes} 字节）]`;
    } else {
      contentText = stripNullBytes(await file.text());
    }
  } else {
    let body: { name?: string; mime_type?: string; content?: string; geojson?: unknown };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return apiV1Error("INVALID_JSON", "请提供 multipart/form-data 或有效的 JSON 请求体。", 400, {
        rateKey: ctx.userId,
      });
    }
    fileName = (body.name || "").trim();
    if (!fileName) {
      return apiV1Error("MISSING_NAME", "缺少必需字段 'name'。", 400, {
        rateKey: ctx.userId,
      });
    }
    const extLower = fileName.includes(".")
      ? fileName.split(".").pop()!.toLowerCase()
      : "";
    if (extLower && !ALLOWED_UPLOAD_EXTENSIONS.has(extLower)) {
      return apiV1Error(
        "UNSUPPORTED_FILE_TYPE",
        `不支持的文件扩展名 '.${extLower}'。`,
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
      return apiV1Error("FILE_TOO_LARGE", "上传文件大小不能超过 20 MB。", 413, {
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
      `文档数量配额已用尽（${usage.knowledgeBaseDocsCount}/${usage.knowledgeBaseDocsLimit}）。`,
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
      "上传此文件将超出工作区存储空间配额。",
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
