import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { getUsageSummary, isUsingEphemeralTmpStore } from "@/lib/backend/store";
import { resolveStorageRuntimeMode } from "@/lib/backend/supabase-sync";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "usage:read")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
  const storageMode = await resolveStorageRuntimeMode(isUsingEphemeralTmpStore());
  const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier, {
    licenseStart: ctx.licenseStart,
    licenseEnd: ctx.licenseEnd,
    storageMode,
  });
  return NextResponse.json({ usage });
}
