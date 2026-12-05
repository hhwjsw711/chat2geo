import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import {
  createTask,
  flushSupabaseSyncs,
  getUsageSummary,
  listTasks,
} from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier, {
    licenseStart: ctx.licenseStart,
    licenseEnd: ctx.licenseEnd,
  });
  const schedules = listTasks(ctx.userId).filter((t) => t.kind === "schedule");
  return NextResponse.json({
    schedules,
    canSchedule: usage.plan !== "Trial",
  });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const body = (await request.json().catch(() => null)) as {
    title?: string;
    prompt?: string;
    analysisType?: string;
    location?: string;
    cronExpression?: string;
    projectId?: string;
  } | null;
  if (!body?.title || !body?.prompt) {
    return NextResponse.json(
      { error: "title and prompt are required" },
      { status: 400 }
    );
  }
  const schedule = createTask(ctx.userId, {
    title: body.title,
    prompt: body.prompt,
    analysisType: body.analysisType || "lulc_dynamic_world",
    location: body.location || "Custom ROI",
    kind: "schedule",
    cronExpression: body.cronExpression || "0 9 * * 1",
    projectId: body.projectId ?? null,
  });
  await flushSupabaseSyncs();
  return NextResponse.json({ schedule }, { status: 201 });
}
