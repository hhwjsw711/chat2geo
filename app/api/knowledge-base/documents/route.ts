import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import {
  createDocument,
  getUsageSummary,
  listDocumentGroups,
  listDocuments,
  prepareDocumentChunksWithEmbeddings,
  userOwnsDocumentGroup,
} from "@/lib/backend/store";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_JSON_CONTENT_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_EXTENSIONS = new Set([
  "pdf",
  "docx",
  "txt",
  "md",
  "csv",
  "json",
  "geojson",
]);

class DocumentParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentParseError";
  }
}

async function extractTextFromUploadedFile(
  file: File
): Promise<{ text: string; pages: number; typeLabel: string }> {
  const ext = (file.name.split(".").pop() || "txt").toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());

  if (ext === "pdf") {
    try {
      // Lazy require pdf-parse/lib/pdf-parse.js to avoid test-file read bug in Next/Turbopack
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const pdfParse = require("pdf-parse/lib/pdf-parse.js");
      const parsed = await pdfParse(buffer);
      const text = String(parsed?.text || "").trim();
      if (!text) {
        throw new DocumentParseError(
          `无法从 PDF 文件「${file.name}」中提取可读文本。暂不支持未经 OCR 处理的扫描件或纯图片 PDF。`
        );
      }
      return {
        text,
        pages: Math.max(1, Number(parsed?.numpages || 1)),
        typeLabel: "PDF",
      };
    } catch (err) {
      if (err instanceof DocumentParseError) throw err;
      throw new DocumentParseError(
        `解析 PDF 文件「${file.name}」失败，文件可能已加密、损坏或格式异常。`
      );
    }
  }

  if (ext === "docx") {
    try {
      const mammoth = await import("mammoth");
      const extracted = await mammoth.extractRawText({ buffer });
      const text = (extracted.value || "").trim();
      if (!text) {
        throw new DocumentParseError(
          `无法从 DOCX 文件「${file.name}」中提取可读文本。`
        );
      }
      return {
        text,
        pages: Math.max(1, Math.ceil(text.length / 2400)),
        typeLabel: "DOCX",
      };
    } catch (err) {
      if (err instanceof DocumentParseError) throw err;
      throw new DocumentParseError(
        `解析 DOCX 文件「${file.name}」失败，请确认该文件为有效的 Word（.docx）文档。`
      );
    }
  }

  const text = buffer.toString("utf8").replace(/\u0000/g, "").trim();
  if (!text) {
    throw new DocumentParseError(
      `上传的文件「${file.name}」不包含可读的 UTF-8 文本内容。`
    );
  }
  const typeLabel = ext.toUpperCase();
  return {
    text,
    pages: Math.max(1, Math.ceil(text.length / 2400)),
    typeLabel,
  };
}

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "未授权，请先登录。" }, { status: 401 });
  }
  if (!hasScope(ctx, "read")) {
    return NextResponse.json({ error: "当前 API 密钥权限不足" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { searchParams } = new URL(request.url);
  const groupId = searchParams.get("groupId");
  const groups = listDocumentGroups(ctx.userId);
  const docs = listDocuments(ctx.userId, groupId).map((d) => ({
    id: d.id,
    groupId: d.groupId,
    name: d.name,
    type: d.type,
    mimeType: d.mimeType,
    ownerName: d.ownerName,
    pages: d.pages,
    sizeBytes: d.sizeBytes,
    chunkCount: d.chunks.length,
    preview: d.contentText.slice(0, 220),
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  }));

  return NextResponse.json({ documents: docs, groups });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "未授权，请先登录。" }, { status: 401 });
  }
  if (!hasScope(ctx, "write")) {
    return NextResponse.json({ error: "当前 API 密钥权限不足" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  // Enforce per-user document quota (limit >= 0 means capped, -1 means unlimited)
  const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier);
  if (
    usage.knowledgeBaseDocsLimit >= 0 &&
    usage.knowledgeBaseDocsCount >= usage.knowledgeBaseDocsLimit
  ) {
    return NextResponse.json(
      {
        error: `知识库文档数量已达上限（最多 ${usage.knowledgeBaseDocsLimit} 份文档）。`,
      },
      { status: 402 }
    );
  }

  const contentType = request.headers.get("content-type") || "";

  // Multipart file upload
  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "无效的 multipart/form-data 表单数据。" },
        { status: 400 }
      );
    }

    const file = formData.get("file");
    const rawGroupId = formData.get("groupId");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "请上传文件。" }, { status: 400 });
    }

    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "文件大小必须在 1 字节至 10 MB 之间。" },
        { status: 413 }
      );
    }

    if (
      usage.storageLimitBytes >= 0 &&
      usage.storageBytesUsed + file.size > usage.storageLimitBytes
    ) {
      return NextResponse.json(
        { error: "上传此文件将超出您的工作区存储空间配额。" },
        { status: 402 }
      );
    }

    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return NextResponse.json(
        {
          error: `不支持的文件类型「.${ext}」。支持的格式：PDF、DOCX、TXT、MD、CSV、JSON、GeoJSON。`,
        },
        { status: 415 }
      );
    }

    const groupId =
      typeof rawGroupId === "string" && rawGroupId.trim()
        ? rawGroupId.trim()
        : null;
    if (groupId && !userOwnsDocumentGroup(ctx.userId, groupId)) {
      return NextResponse.json(
        { error: "未找到目标文档分组。" },
        { status: 404 }
      );
    }

    let extracted: { text: string; pages: number; typeLabel: string };
    try {
      extracted = await extractTextFromUploadedFile(file);
    } catch (err) {
      if (err instanceof DocumentParseError) {
        return NextResponse.json({ error: err.message }, { status: 422 });
      }
      return NextResponse.json(
        { error: `处理文件「${file.name}」失败。` },
        { status: 422 }
      );
    }
    const docName = file.name.slice(0, 200);
    const preparedUpload = await prepareDocumentChunksWithEmbeddings(
      docName,
      extracted.text
    );
    const created = createDocument(ctx.userId, {
      name: docName,
      type: extracted.typeLabel,
      mimeType: file.type || "application/octet-stream",
      ownerName: ctx.name,
      pages: extracted.pages,
      sizeBytes: file.size,
      contentText: extracted.text,
      groupId,
      chunks: preparedUpload.chunks,
    });
    await flushSupabaseSyncs();

    return NextResponse.json(
      {
        document: {
          id: created.id,
          groupId: created.groupId,
          name: created.name,
          type: created.type,
          mimeType: created.mimeType,
          ownerName: created.ownerName,
          pages: created.pages,
          sizeBytes: created.sizeBytes,
          chunkCount: created.chunks.length,
          embedded: preparedUpload.embedded,
          embeddingModel: preparedUpload.embeddingModel,
          preview: created.contentText.slice(0, 220),
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        },
      },
      { status: 201 }
    );
  }

  // JSON direct text/note document upload
  let body: {
    name?: string;
    content?: string;
    type?: string;
    groupId?: string | null;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "请求参数格式无效" },
      { status: 400 }
    );
  }

  if (!body.name?.trim() || !body.content?.trim()) {
    return NextResponse.json(
      { error: "请填写文档名称和内容" },
      { status: 400 }
    );
  }

  const contentBytes = Buffer.byteLength(body.content, "utf8");
  if (contentBytes > MAX_JSON_CONTENT_BYTES) {
    return NextResponse.json(
      { error: "文档内容超过 2 MB 上限" },
      { status: 413 }
    );
  }
  if (
    usage.storageLimitBytes >= 0 &&
    usage.storageBytesUsed + contentBytes > usage.storageLimitBytes
  ) {
    return NextResponse.json(
      { error: "保存此文档将超出工作区存储空间配额。" },
      { status: 402 }
    );
  }

  const groupId = body.groupId?.trim() || null;
  if (groupId && !userOwnsDocumentGroup(ctx.userId, groupId)) {
    return NextResponse.json(
      { error: "未找到目标文档分组" },
      { status: 404 }
    );
  }

  const noteName = body.name.trim().slice(0, 200);
  const preparedNote = await prepareDocumentChunksWithEmbeddings(
    noteName,
    body.content
  );
  const created = createDocument(ctx.userId, {
    name: noteName,
    type: (body.type || "TXT").toUpperCase().slice(0, 16),
    mimeType: "text/plain",
    ownerName: ctx.name,
    pages: Math.max(1, Math.ceil(body.content.length / 2400)),
    sizeBytes: contentBytes,
    contentText: body.content,
    groupId,
    chunks: preparedNote.chunks,
  });
  await flushSupabaseSyncs();

  return NextResponse.json(
    {
      document: {
        id: created.id,
        groupId: created.groupId,
        name: created.name,
        type: created.type,
        mimeType: created.mimeType,
        ownerName: created.ownerName,
        pages: created.pages,
        sizeBytes: created.sizeBytes,
        chunkCount: created.chunks.length,
        embedded: preparedNote.embedded,
        embeddingModel: preparedNote.embeddingModel,
        preview: created.contentText.slice(0, 220),
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      },
    },
    { status: 201 }
  );
}
