import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { markChatViewed } from "@/lib/backend/protocol-store";

export async function POST(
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
  const viewedAt = markChatViewed(ctx.userId, id);
  return NextResponse.json({ viewedAt });
}
