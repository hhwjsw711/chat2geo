import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { getAnalysisJob } from "@/lib/backend/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const job = getAnalysisJob(ctx.userId, id);
  if (!job) {
    return NextResponse.json({ error: "Analysis job not found" }, { status: 404 });
  }
  return NextResponse.json({
    id: job.id,
    status: job.status,
    progress: job.progress,
    engine: job.engine,
    completed_at: job.completedAt ?? null,
    error_message: job.errorMessage ?? null,
  });
}
