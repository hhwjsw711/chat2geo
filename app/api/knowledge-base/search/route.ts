import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { searchKnowledgeBaseHybrid } from "@/lib/backend/store";
import { getEmbeddingProviderInfo } from "@/lib/ai/embeddings";

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "未授权，请先登录。" }, { status: 401 });
  }
  if (!hasScope(ctx, "read")) {
    return NextResponse.json({ error: "当前 API 密钥权限不足" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  let body: { query?: string; limit?: number };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "无效的 JSON 请求体。" }, { status: 400 });
  }
  const query = (body.query || "").trim();
  if (!query) {
    return NextResponse.json({ hits: [] });
  }
  const limit = Math.min(20, Math.max(1, Math.floor(Number(body.limit) || 5)));
  const hits = await searchKnowledgeBaseHybrid(ctx.userId, query, limit);
  const providerInfo = getEmbeddingProviderInfo();
  return NextResponse.json({
    hits,
    mode: hits[0]?.mode ?? (providerInfo ? "hybrid-vector" : "bm25-lexical"),
    provider: providerInfo ? `${providerInfo.provider}/${providerInfo.model}` : null,
  });
}
