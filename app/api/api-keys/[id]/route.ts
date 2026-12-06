import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import { revokeApiKey } from "@/lib/backend/store";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "未授权，请先登录。" }, { status: 401 });
  }
  if (!isSessionAuth(ctx)) {
    return NextResponse.json(
      { error: "不能使用 API 密钥吊销 API 密钥，请通过已登录的用户会话操作。" },
      { status: 403 }
    );
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const revoked = revokeApiKey(ctx.userId, id);
  if (!revoked) {
    return NextResponse.json({ error: "未找到指定的 API 密钥。" }, { status: 404 });
  }
  await flushSupabaseSyncs();
  return NextResponse.json({
    revoked: true,
    id: revoked.id,
    revokedAt: revoked.revokedAt,
  });
}
