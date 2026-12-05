import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { getAnalysisJob, getChatSession } from "@/lib/backend/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const job = getAnalysisJob(ctx.userId, id);
  if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });

  const chat = job.chatId ? getChatSession(ctx.userId, job.chatId) : null;
  const statusMap: Record<string, string> = {
    queued: "pending",
    running: "running",
    succeeded: "completed",
    failed: "failed",
    cancelled: "cancelled",
  };

  return NextResponse.json({
    inputContext: {
      userId: job.userId,
      organizationId: null,
      chatId: job.chatId ?? null,
      roiGeometry: chat?.roiPolygon ?? null,
      roiName: chat?.roiName ?? null,
      roiSource: "generated",
    },
    jobId: job.id,
    toolCallId: `tooluse_${job.id.slice(0, 16)}`,
    status: statusMap[job.status] ?? job.status,
    analysisType: job.analysisType,
    progress: {
      percentage: job.progress,
      currentStep:
        job.status === "succeeded"
          ? "Analysis completed"
          : job.status === "failed"
            ? job.errorMessage || "Analysis failed"
            : "Processing geospatial analysis",
      estimatedCompletion: null,
    },
    eventStreamReady: true,
    pollAfterMs: job.status === "succeeded" || job.status === "failed" ? 0 : 2500,
  });
}
