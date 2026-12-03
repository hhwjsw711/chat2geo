import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { createTask, listTasks } from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const tasks = listTasks(ctx.userId);
  return NextResponse.json({ tasks });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

  return NextResponse.json({ task }, { status: 201 });
}
