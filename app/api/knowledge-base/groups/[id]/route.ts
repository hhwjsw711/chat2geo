import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import {
  deleteDocumentGroup,
  renameDocumentGroup,
} from "@/lib/backend/store";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "未授权，请先登录。" }, { status: 401 });
  }
  if (!hasScope(ctx, "write")) {
    return NextResponse.json({ error: "当前 API 密钥权限不足" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  let body: { name?: string };
  try {
    body = (await request.json()) as { name?: string };
  } catch {
    return NextResponse.json({ error: "无效的 JSON 请求体。" }, { status: 400 });
  }
  if (!body.name?.trim()) {
    return NextResponse.json(
      { error: "请填写分组名称。" },
      { status: 400 }
    );
  }
  const updated = renameDocumentGroup(ctx.userId, id, body.name.trim());
  if (!updated) {
    return NextResponse.json({ error: "未找到指定分组。" }, { status: 404 });
  }
  await flushSupabaseSyncs();
  return NextResponse.json({ group: updated });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "未授权，请先登录。" }, { status: 401 });
  }
  if (!hasScope(ctx, "write")) {
    return NextResponse.json({ error: "当前 API 密钥权限不足" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const deleted = deleteDocumentGroup(ctx.userId, id);
  if (!deleted) {
    return NextResponse.json({ error: "未找到指定分组。" }, { status: 404 });
  }
  await flushSupabaseSyncs();
  return NextResponse.json({ deleted: true, id });
}
