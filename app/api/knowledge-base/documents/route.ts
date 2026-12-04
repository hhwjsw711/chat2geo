import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import {
  attachDocumentChunkEmbeddings,
  createDocument,
  getUsageSummary,
  listDocumentGroups,
  listDocuments,
  userOwnsDocumentGroup,
} from "@/lib/backend/store";
import { embedTexts } from "@/lib/ai/embeddings";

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
          `Could not extract readable text from PDF "${file.name}". Scanned/image-only PDFs are not supported without OCR.`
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
        `Failed to parse PDF "${file.name}". The file may be encrypted, corrupted, or malformed.`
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
          `Could not extract readable text from DOCX "${file.name}".`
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
        `Failed to parse DOCX "${file.name}". Ensure it is a valid Word (.docx) document.`
      );
    }
  }

  const text = buffer.toString("utf8").replace(/\u0000/g, "").trim();
  if (!text) {
    throw new DocumentParseError(
      `Uploaded file "${file.name}" does not contain readable UTF-8 text.`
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
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "read")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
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
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "write")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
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
        error: `Knowledge Base document limit reached (${usage.knowledgeBaseDocsLimit} documents).`,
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
        { error: "Malformed multipart/form-data payload" },
        { status: 400 }
      );
    }

    const file = formData.get("file");
    const rawGroupId = formData.get("groupId");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "File is required" }, { status: 400 });
    }

    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "File size must be between 1 byte and 10 MB" },
        { status: 413 }
      );
    }

    if (
      usage.storageLimitBytes >= 0 &&
      usage.storageBytesUsed + file.size > usage.storageLimitBytes
    ) {
      return NextResponse.json(
        { error: "Uploading this file would exceed your workspace storage quota." },
        { status: 402 }
      );
    }

    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return NextResponse.json(
        {
          error: `Unsupported file type ".${ext}". Allowed: PDF, DOCX, TXT, MD, CSV, JSON, GeoJSON.`,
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
        { error: "Target document group not found" },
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
        { error: `Failed to process "${file.name}".` },
        { status: 422 }
      );
    }
    const created = createDocument(ctx.userId, {
      name: file.name.slice(0, 200),
      type: extracted.typeLabel,
      mimeType: file.type || "application/octet-stream",
      ownerName: ctx.name,
      pages: extracted.pages,
      sizeBytes: file.size,
      contentText: extracted.text,
      groupId,
    });

    const embeddedUpload = await embedTexts(
      created.chunks.slice(0, 80).map((c) => `${created.name}\n${c.content}`)
    );
    if (embeddedUpload) {
      attachDocumentChunkEmbeddings(
        ctx.userId,
        created.id,
        embeddedUpload.vectors,
        `${embeddedUpload.provider}/${embeddedUpload.model}`
      );
    }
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
          embedded: Boolean(embeddedUpload),
          embeddingModel: embeddedUpload
            ? `${embeddedUpload.provider}/${embeddedUpload.model}`
            : null,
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
      { error: "Invalid request payload" },
      { status: 400 }
    );
  }

  if (!body.name?.trim() || !body.content?.trim()) {
    return NextResponse.json(
      { error: "Document name and content are required" },
      { status: 400 }
    );
  }

  const contentBytes = Buffer.byteLength(body.content, "utf8");
  if (contentBytes > MAX_JSON_CONTENT_BYTES) {
    return NextResponse.json(
      { error: "Document content exceeds 2 MB limit" },
      { status: 413 }
    );
  }
  if (
    usage.storageLimitBytes >= 0 &&
    usage.storageBytesUsed + contentBytes > usage.storageLimitBytes
  ) {
    return NextResponse.json(
      { error: "Saving this document would exceed your workspace storage quota." },
      { status: 402 }
    );
  }

  const groupId = body.groupId?.trim() || null;
  if (groupId && !userOwnsDocumentGroup(ctx.userId, groupId)) {
    return NextResponse.json(
      { error: "Target document group not found" },
      { status: 404 }
    );
  }

  const created = createDocument(ctx.userId, {
    name: body.name.trim().slice(0, 200),
    type: (body.type || "TXT").toUpperCase().slice(0, 16),
    mimeType: "text/plain",
    ownerName: ctx.name,
    pages: Math.max(1, Math.ceil(body.content.length / 2400)),
    sizeBytes: contentBytes,
    contentText: body.content,
    groupId,
  });

  const embeddedNote = await embedTexts(
    created.chunks.slice(0, 80).map((c) => `${created.name}\n${c.content}`)
  );
  if (embeddedNote) {
    attachDocumentChunkEmbeddings(
      ctx.userId,
      created.id,
      embeddedNote.vectors,
      `${embeddedNote.provider}/${embeddedNote.model}`
    );
  }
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
        embedded: Boolean(embeddedNote),
        embeddingModel: embeddedNote
          ? `${embeddedNote.provider}/${embeddedNote.model}`
          : null,
        preview: created.contentText.slice(0, 220),
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      },
    },
    { status: 201 }
  );
}
