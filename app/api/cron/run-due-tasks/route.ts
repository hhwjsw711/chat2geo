import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  addChatReport,
  computeNextRunFromCron,
  createAnalysisJob,
  incrementUsage,
  listDueScheduledTasks,
  updateAnalysisJob,
  updateTask,
} from "@/lib/backend/store";
import {
  executeGeospatialAnalysis,
  type AnalysisTypeId,
} from "@/lib/geospatial/analysis-engine";

export const maxDuration = 60;

/**
 * Vercel Cron / External Scheduler endpoint for executing due recurring tasks.
 * Protected by CRON_SECRET header (or local dev without CRON_SECRET).
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization") || "";
  if (cronSecret) {
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "CRON_SECRET must be configured in production" },
      { status: 503 }
    );
  }

  const due = listDueScheduledTasks(new Date()).slice(0, 5);
  const results: Array<{ taskId: string; status: string; jobId?: string }> = [];

  for (const task of due) {
    const startedAt = Date.now();
    const jobId = crypto.randomUUID();
    createAnalysisJob({
      id: jobId,
      userId: task.userId,
      chatId: task.lastChatId ?? null,
      analysisType: task.analysisType,
      title: task.title,
      status: "running",
      progress: 15,
      engine: "hybrid",
      params: { location: task.location, prompt: task.prompt, trigger: "cron" },
      createdAt: new Date().toISOString(),
    });

    try {
      const outcome = await executeGeospatialAnalysis({
        analysisType: task.analysisType as AnalysisTypeId,
        locationQuery: task.location,
        prompt: task.prompt,
      });

      addChatReport(task.userId, task.lastChatId ?? null, outcome.report);
      updateAnalysisJob(
        jobId,
        {
          status: "succeeded",
          progress: 100,
          engine: outcome.engine,
          stats: {
            summary: outcome.summaryParagraph,
            table: outcome.table,
            chart: outcome.chart,
            kpis: outcome.kpis,
            attributions: outcome.attributions,
          },
          layerData: outcome.layer,
          reportId: outcome.report.id,
          completedAt: new Date().toISOString(),
        },
        task.userId
      );

      const durationSeconds = Math.max(
        1,
        Math.round((Date.now() - startedAt) / 1000)
      );
      const now = new Date();
      updateTask(task.userId, task.id, {
        outcome: "succeeded",
        durationSeconds,
        lastRunAt: now.toISOString(),
        nextRunAt: computeNextRunFromCron(task.cronExpression, now),
        lastResultSummary: outcome.summaryParagraph,
        lastJobId: jobId,
      });
      incrementUsage(task.userId, { analysisCredits: 2 });
      results.push({ taskId: task.id, status: "succeeded", jobId });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Scheduled execution failed";
      updateAnalysisJob(
        jobId,
        {
          status: "failed",
          progress: 100,
          errorMessage: msg,
          completedAt: new Date().toISOString(),
        },
        task.userId
      );
      const now = new Date();
      updateTask(task.userId, task.id, {
        outcome: "failed",
        lastRunAt: now.toISOString(),
        nextRunAt: computeNextRunFromCron(task.cronExpression, now),
        lastResultSummary: `Run failed: ${msg}`,
        lastJobId: jobId,
      });
      results.push({ taskId: task.id, status: "failed", jobId });
    }
  }

  return NextResponse.json({
    checkedAt: new Date().toISOString(),
    executedCount: results.length,
    results,
  });
}
