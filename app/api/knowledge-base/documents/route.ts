import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import {
  createDocument,
  listDocumentGroups,
  listDocuments,
} from "@/lib/backend/store";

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
      return {
        text: String(parsed?.text || "").trim() || `PDF Document: ${file.name}`,
        pages: Math.max(1, Number(parsed?.numpages || 1)),
        typeLabel: "PDF",
      };
    } catch {
      return {
        text: `Uploaded PDF document (${file.name}, ${buffer.length} bytes).`,
        pages: 1,
        typeLabel: "PDF",
      };
    }
  }

  if (ext === "docx") {
    try {
      const mammoth = await import("mammoth");
      const extracted = await mammoth.extractRawText({ buffer });
      const text = (extracted.value || "").trim();
      return {
        text: text || `DOCX Document: ${file.name}`,
        pages: Math.max(1, Math.ceil(text.length / 2400)),
        typeLabel: "DOCX",
      };
    } catch {
      return {
        text: `Uploaded DOCX document (${file.name}).`,
        pages: 1,
        typeLabel: "DOCX",
      };
    }
  }

  const text = buffer.toString("utf8").trim();
  const typeLabel = ext.toUpperCase();
  return {
    text: text || `Document: ${file.name}`,
    pages: Math.max(1, Math.ceil(text.length / 2400)),
    typeLabel,
  };
}

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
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

  const contentType = request.headers.get("content-type") || "";

  // Multipart file upload
  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const file = formData.get("file");
    const groupId = formData.get("groupId");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "File is required" }, { status: 400 });
    }

    const extracted = await extractTextFromUploadedFile(file);
    const created = createDocument(ctx.userId, {
      name: file.name,
      type: extracted.typeLabel,
      mimeType: file.type || "application/octet-stream",
      ownerName: ctx.name,
      pages: extracted.pages,
      sizeBytes: file.size,
      contentText: extracted.text,
      groupId: typeof groupId === "string" && groupId ? groupId : null,
    });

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
          preview: created.contentText.slice(0, 220),
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        },
      },
      { status: 201 }
    );
  }

  // JSON direct text/note document upload
  let body: { name?: string; content?: string; type?: string; groupId?: string | null };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  if (!body.name?.trim() || !body.content?.trim()) {
    return NextResponse.json(
      { error: "Document name and content are required" },
      { status: 400 }
    );
  }

  const created = createDocument(ctx.userId, {
    name: body.name.trim(),
    type: (body.type || "TXT").toUpperCase(),
    mimeType: "text/plain",
    ownerName: ctx.name,
    pages: Math.max(1, Math.ceil(body.content.length / 2400)),
    sizeBytes: Buffer.byteLength(body.content, "utf8"),
    contentText: body.content,
    groupId: body.groupId ?? null,
  });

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
        preview: created.contentText.slice(0, 220),
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      },
    },
    { status: 201 }
  );
}
