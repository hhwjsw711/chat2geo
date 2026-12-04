import crypto from "crypto";
import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import {
  addChatReport,
  createAnalysisJob,
  createTask,
  getUsageSummary,
  incrementUsage,
  listTasks,
  updateAnalysisJob,
  updateTask,
} from "@/lib/backend/store";
import {
  executeGeospatialAnalysis,
  type AnalysisTypeId,
} from "@/lib/geospatial/analysis-engine";

export const maxDuration = 60;

export async function POST(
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
  const rateLimited = enforceRateLimit(`${ctx.userId}:analyses`, 30);
  if (rateLimited) return rateLimited;

  const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier);
  if (
    usage.analysisCreditsLimit >= 0 &&
    usage.analysisCreditsUsed >= usage.analysisCreditsLimit
  ) {
    return NextResponse.json(
      {
        error: `Analysis credit quota exceeded (${usage.analysisCreditsUsed}/${usage.analysisCreditsLimit}).`,
      },
      { status: 402 }
    );
  }

  const { id } = await context.params;
  const task = listTasks(ctx.userId).find((t) => t.id === id);
  if (!task) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }

  const jobId = crypto.randomUUID();
  const startedAt = new Date().toISOString();

  createAnalysisJob({
    id: jobId,
    userId: ctx.userId,
    analysisType: task.analysisType,
    title: task.title,
    status: "running",
    progress: 30,
    engine: "osm-turf",
    params: { location: task.location, prompt: task.prompt },
    createdAt: startedAt,
  });

  const startMs = Date.now();
  try {
    const result = await executeGeospatialAnalysis({
      analysisType: (task.analysisType as AnalysisTypeId) || "lulc_dynamic_world",
      locationQuery: task.location || undefined,
      prompt: task.prompt,
    });

    addChatReport(ctx.userId, null, result.report);
    incrementUsage(ctx.userId, { analysisCredits: 1 });

    const completedAt = new Date().toISOString();
    const durationSeconds = Math.max(
      1,
      Math.round((Date.now() - startMs) / 1000)
    );

    updateAnalysisJob(jobId, {
      status: "succeeded",
      progress: 100,
      engine: result.engine,
      title: result.title,
      stats: {
        summary: result.summaryParagraph,
        table: result.table,
        chart: result.chart,
        kpis: result.kpis,
        attributions: result.attributions,
      },
      layerData: result.layer,
      reportId: result.report.id,
      completedAt,
    });

    const updatedTask = updateTask(ctx.userId, task.id, {
      lastRunAt: completedAt,
      outcome: "succeeded",
      durationSeconds,
      lastResultSummary: result.summaryParagraph,
      lastJobId: jobId,
      status: task.kind === "run" ? "completed" : task.status,
    });

    // If this was a recurring schedule, also log a completed run entry so it appears in the Completed tab
    let runRecord = null;
    if (task.kind === "schedule") {
      runRecord = createTask(ctx.userId, {
        title: task.title,
        prompt: task.prompt,
        analysisType: task.analysisType,
        location: task.location,
        kind: "run",
        projectId: task.projectId,
        durationSeconds,
        status: "completed",
        outcome: "succeeded",
        lastResultSummary: result.summaryParagraph,
        lastJobId: jobId,
      });
      runRecord = updateTask(ctx.userId, runRecord.id, {
        lastRunAt: completedAt,
        durationSeconds,
      });
    }
    await flushSupabaseSyncs();

    return NextResponse.json({
      task: updatedTask,
      runRecord,
      jobId,
      durationSeconds,
      reportId: result.report.id,
      reportSlug: result.report.slug,
      summary: result.summaryParagraph,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Task execution failed";
    const failedAt = new Date().toISOString();
    const durationSeconds = Math.max(
      1,
      Math.round((Date.now() - startMs) / 1000)
    );
    updateAnalysisJob(jobId, {
      status: "failed",
      progress: 100,
      errorMessage: msg,
      completedAt: failedAt,
    });
    updateTask(ctx.userId, task.id, {
      lastRunAt: failedAt,
      outcome: "failed",
      durationSeconds,
      lastResultSummary: msg,
      lastJobId: jobId,
      status: task.kind === "run" ? "completed" : task.status,
    });
    if (task.kind === "schedule") {
      const failedRun = createTask(ctx.userId, {
        title: task.title,
        prompt: task.prompt,
        analysisType: task.analysisType,
        location: task.location,
        kind: "run",
        projectId: task.projectId,
        durationSeconds,
        status: "completed",
        outcome: "failed",
        lastResultSummary: msg,
        lastJobId: jobId,
      });
      updateTask(ctx.userId, failedRun.id, {
        lastRunAt: failedAt,
        durationSeconds,
      });
    }
    await flushSupabaseSyncs();
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
