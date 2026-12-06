import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import {
  createDocumentGroup,
  getUsageSummary,
  listDocumentGroups,
} from "@/lib/backend/store";
import { formatPlanLabelZh } from "@/lib/utils/plan-labels";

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

  return NextResponse.json({ groups: listDocumentGroups(ctx.userId) });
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

  if (ctx.role !== "ADMIN") {
    const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier);
    if (usage.knowledgeBaseDocsLimit <= 0) {
      return NextResponse.json(
        {
          error: `当前${formatPlanLabelZh(usage.plan)}套餐暂不支持知识库功能，请升级至专业版或企业版。`,
        },
        { status: 403 }
      );
    }
  }

  let body: { name?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.name?.trim()) {
    return NextResponse.json({ error: "Group name is required" }, { status: 400 });
  }
  const group = createDocumentGroup(ctx.userId, body.name);
  await flushSupabaseSyncs();
  return NextResponse.json({ group }, { status: 201 });
}
