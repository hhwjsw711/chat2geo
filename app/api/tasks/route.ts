import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import { createTask, getUsageSummary, listTasks } from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "analyses:read")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const tasks = listTasks(ctx.userId);
  return NextResponse.json({
    tasks,
    generatedAt: new Date().toISOString(),
    limit: 150,
  });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "analyses:write")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  if (ctx.role !== "ADMIN") {
    const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier);
    if (usage.plan === "Trial") {
      return NextResponse.json(
        {
          error:
            "Scheduled tasks require an Essentials, Pro, or Enterprise plan. Please upgrade to automate analyses.",
        },
        { status: 403 }
      );
    }
  }

  let body: {
    title?: string;
    prompt?: string;
    analysisType?: string;
    location?: string;
    kind?: "run" | "schedule";
    cronExpression?: string;
    projectId?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.title?.trim() || !body.prompt?.trim()) {
    return NextResponse.json(
      { error: "Title and prompt are required" },
      { status: 400 }
    );
  }

  const task = createTask(ctx.userId, {
    title: body.title,
    prompt: body.prompt,
    analysisType: body.analysisType,
    location: body.location,
    kind: body.kind ?? "schedule",
    cronExpression: body.cronExpression,
    projectId: body.projectId,
  });
  await flushSupabaseSyncs();

  return NextResponse.json({ task }, { status: 201 });
}
