import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  fetchAllDueScheduledTasksFromSupabase,
  fetchUserRoleFromSupabase,
  flushSupabaseSyncs,
} from "@/lib/backend/supabase-sync";
import {
  addChatReport,
  computeNextRunFromCron,
  createAnalysisJob,
  createTask,
  getUsageSummary,
  hydrateUserStoreIfNeeded,
  incrementUsage,
  listDueScheduledTasks,
  updateAnalysisJob,
  updateTask,
} from "@/lib/backend/store";
import type { BackendTask } from "@/lib/backend/types";
import {
  executeGeospatialAnalysis,
  type AnalysisTypeId,
} from "@/lib/geospatial/analysis-engine";

export const maxDuration = 60;

function timingSafeBearerMatch(headerValue: string, secret: string): boolean {
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(headerValue, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Vercel Cron / External Scheduler endpoint for executing due recurring tasks.
 * Protected by CRON_SECRET header (or local dev without CRON_SECRET).
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization") || "";
  if (cronSecret) {
    if (!timingSafeBearerMatch(authHeader, cronSecret)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "CRON_SECRET must be configured in production" },
      { status: 503 }
    );
  }

  const now = new Date();
  const [remoteDue, localDue] = await Promise.all([
    fetchAllDueScheduledTasksFromSupabase(now.toISOString(), 10),
    Promise.resolve(listDueScheduledTasks(now)),
  ]);

  const mergedMap = new Map<string, BackendTask>();
  for (const t of remoteDue) mergedMap.set(t.id, t);
  for (const t of localDue) {
    if (!mergedMap.has(t.id)) mergedMap.set(t.id, t);
  }
  const due = Array.from(mergedMap.values()).slice(0, 5);
  const results: Array<{ taskId: string; status: string; jobId?: string }> = [];

  for (const task of due) {
    // Hydrate user store from Supabase so usage & tasks exist locally in serverless cold starts
    await hydrateUserStoreIfNeeded(task.userId, true);
    const userRole = await fetchUserRoleFromSupabase(task.userId);
    const role = userRole?.role ?? "USER";
    const tier = userRole?.tier ?? "Essentials";

    const usage = getUsageSummary(task.userId, role, tier, {
      licenseStart: userRole?.licenseStart,
      licenseEnd: userRole?.licenseEnd,
    });
    if (
      role !== "ADMIN" &&
      usage.analysisCreditsLimit >= 0 &&
      usage.analysisCreditsUsed >= usage.analysisCreditsLimit
    ) {
      results.push({ taskId: task.id, status: "skipped_quota" });
      continue;
    }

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
        locationQuery: task.location || undefined,
        prompt: task.prompt,
      });

      addChatReport(task.userId, task.lastChatId ?? null, outcome.report);
      const completedAt = new Date().toISOString();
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
          completedAt,
        },
        task.userId
      );

      const durationSeconds = Math.max(
        1,
        Math.round((Date.now() - startedAt) / 1000)
      );
      const finishedNow = new Date();
      updateTask(task.userId, task.id, {
        outcome: "succeeded",
        durationSeconds,
        lastRunAt: completedAt,
        nextRunAt: computeNextRunFromCron(task.cronExpression, finishedNow),
        lastResultSummary: outcome.summaryParagraph,
        lastJobId: jobId,
      });

      // Log a completed run record so cron executions appear in the Tasks Completed tab
      const runRecord = createTask(task.userId, {
        title: task.title,
        prompt: task.prompt,
        analysisType: task.analysisType,
        location: task.location,
        kind: "run",
        projectId: task.projectId,
        durationSeconds,
        status: "completed",
        outcome: "succeeded",
        lastResultSummary: outcome.summaryParagraph,
        lastJobId: jobId,
      });
      updateTask(task.userId, runRecord.id, {
        lastRunAt: completedAt,
        durationSeconds,
      });

      incrementUsage(task.userId, { analysisCredits: 1 });
      results.push({ taskId: task.id, status: "succeeded", jobId });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Scheduled execution failed";
      const failedAt = new Date().toISOString();
      const durationSeconds = Math.max(
        1,
        Math.round((Date.now() - startedAt) / 1000)
      );
      updateAnalysisJob(
        jobId,
        {
          status: "failed",
          progress: 100,
          errorMessage: msg,
          completedAt: failedAt,
        },
        task.userId
      );
      const failedNow = new Date();
      updateTask(task.userId, task.id, {
        outcome: "failed",
        durationSeconds,
        lastRunAt: failedAt,
        nextRunAt: computeNextRunFromCron(task.cronExpression, failedNow),
        lastResultSummary: `Run failed: ${msg}`,
        lastJobId: jobId,
      });
      createTask(task.userId, {
        title: task.title,
        prompt: task.prompt,
        analysisType: task.analysisType,
        location: task.location,
        kind: "run",
        projectId: task.projectId,
        durationSeconds,
        status: "completed",
        outcome: "failed",
        lastResultSummary: `Run failed: ${msg}`,
        lastJobId: jobId,
      });
      results.push({ taskId: task.id, status: "failed", jobId });
    }
  }

  await flushSupabaseSyncs();

  return NextResponse.json({
    checkedAt: new Date().toISOString(),
    executedCount: results.length,
    results,
  });
}
