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
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  return NextResponse.json({ shares: listIncomingProjectShares(ctx.email) });
}

export async function PATCH(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const body = (await request.json().catch(() => null)) as {
    id?: string;
    status?: "accepted" | "revoked";
  } | null;
  if (!body?.id || (body.status !== "accepted" && body.status !== "revoked")) {
    return NextResponse.json(
      { error: "id and status ('accepted' | 'revoked') are required" },
      { status: 400 }
    );
  }
  const updated = updateProjectShareStatus(body.id, body.status, ctx.userId, ctx.email);
  if (!updated) return NextResponse.json({ error: "Share not found" }, { status: 404 });
  return NextResponse.json({ share: updated });
}
