import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { searchKnowledgeBaseLocal } from "@/lib/backend/store";

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: { query?: string; limit?: number };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const query = (body.query || "").trim();
  if (!query) {
    return NextResponse.json({ hits: [] });
  }
  const hits = searchKnowledgeBaseLocal(ctx.userId, query, body.limit ?? 5);
  return NextResponse.json({ hits });
}
