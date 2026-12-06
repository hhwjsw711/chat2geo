import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import {
  listIncomingProjectShares,
  updateProjectShareStatus,
} from "@/lib/backend/protocol-store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "未授权，请先登录" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  return NextResponse.json({ shares: listIncomingProjectShares(ctx.email) });
}

export async function PATCH(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "未授权，请先登录" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const body = (await request.json().catch(() => null)) as {
    id?: string;
    status?: "accepted" | "revoked";
  } | null;
  if (!body?.id || (body.status !== "accepted" && body.status !== "revoked")) {
    return NextResponse.json(
      { error: "请提供 id 以及有效的 status（'accepted' 或 'revoked'）" },
      { status: 400 }
    );
  }
  const updated = updateProjectShareStatus(body.id, body.status, ctx.userId, ctx.email);
  if (!updated) return NextResponse.json({ error: "未找到该分享记录" }, { status: 404 });
  return NextResponse.json({ share: updated });
}
