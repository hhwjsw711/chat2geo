import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { getActiveChatTurn } from "@/lib/backend/protocol-store";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const active = getActiveChatTurn(ctx.userId, id);
  if (!active) {
    return NextResponse.json({ activeTurn: null }, { status: 404 });
  }
  return NextResponse.json({ activeTurn: active });
}
