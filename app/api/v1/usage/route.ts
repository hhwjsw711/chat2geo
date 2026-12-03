import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { getUsageSummary } from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier);
  return NextResponse.json({ usage });
}
