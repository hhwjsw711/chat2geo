import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import { deleteTask, updateTask, type AllowedTaskPatch } from "@/lib/backend/store";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "analyses:write")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Explicitly whitelist mutable task fields to prevent mass assignment (blocks userId/id/kind)
  const safePatch: AllowedTaskPatch = {};
  if (typeof body.title === "string") safePatch.title = body.title;
  if (typeof body.prompt === "string") safePatch.prompt = body.prompt;
  if (typeof body.location === "string") safePatch.location = body.location;
  if (typeof body.analysisType === "string") safePatch.analysisType = body.analysisType;
  if (
    body.status === "active" ||
    body.status === "completed" ||
    body.status === "paused"
  ) {
    safePatch.status = body.status;
  }
  if (
    body.outcome === "succeeded" ||
    body.outcome === "failed" ||
    body.outcome === "cancelled" ||
    body.outcome === null
  ) {
    safePatch.outcome = body.outcome;
  }
  if (typeof body.cronExpression === "string" || body.cronExpression === null) {
    safePatch.cronExpression = body.cronExpression;
  }

  const updated = updateTask(ctx.userId, id, safePatch);
  if (!updated) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }
  await flushSupabaseSyncs();
  return NextResponse.json({ task: updated });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "analyses:write")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const deleted = deleteTask(ctx.userId, id);
  if (!deleted) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }
  await flushSupabaseSyncs();
  return NextResponse.json({ deleted: true, id });
}
