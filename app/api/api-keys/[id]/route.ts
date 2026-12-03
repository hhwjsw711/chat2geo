import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { revokeApiKey } from "@/lib/backend/store";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSessionAuth(ctx)) {
    return NextResponse.json(
      { error: "API keys cannot be revoked using an API key" },
      { status: 403 }
    );
  }
  const { id } = await context.params;
  const revoked = revokeApiKey(ctx.userId, id);
  if (!revoked) {
    return NextResponse.json({ error: "API key not found" }, { status: 404 });
  }
  return NextResponse.json({
    revoked: true,
    id: revoked.id,
    revokedAt: revoked.revokedAt,
  });
}
