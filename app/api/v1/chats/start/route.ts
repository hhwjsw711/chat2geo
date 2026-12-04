import crypto from "crypto";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import {
  addChatLayer,
  addChatReport,
  appendChatMessage,
  assertRoiWithinAreaLimit,
  createAnalysisJob,
  getUsageSummary,
  incrementUsage,
  updateAnalysisJob,
  upsertChatSession,
} from "@/lib/backend/store";
import {
  executeGeospatialAnalysis,
  type AnalysisTypeId,
} from "@/lib/geospatial/analysis-engine";
import { formatClockNow } from "@/lib/utils/date-format";

export const maxDuration = 60;

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "chats:write")) {
    return apiV1Error("FORBIDDEN", "API key lacks required 'chats:write' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(`${ctx.userId}:chat`, 30);
  if (rateLimited) return rateLimited;

  let body: {
    title?: string;
    project_id?: string;
    project_name?: string;
    prompt?: string;
    message?: string;
    analysis_type?: AnalysisTypeId;
    location?: string;
    geometry?: GeoJSON.Geometry;
    start_date?: string;
    end_date?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiV1Error("INVALID_JSON", "Request body must be valid JSON.", 400, {
      rateKey: ctx.userId,
    });
  }

  const chatId = crypto.randomUUID();
  const prompt = (body.prompt || body.message || "").trim();
  const title =
    (body.title || "").trim() ||
    (prompt ? (prompt.length > 52 ? `${prompt.slice(0, 49)}...` : prompt) : "Untitled Chat");

  if (prompt) {
    if (!hasScope(ctx, "analyses:write")) {
      return apiV1Error(
        "FORBIDDEN",
        "API key lacks required 'analyses:write' scope to execute analysis.",
        403,
        { rateKey: ctx.userId }
      );
    }
    const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier);
    if (
      ctx.role !== "ADMIN" &&
      usage.messagesLimit >= 0 &&
      usage.messagesUsed >= usage.messagesLimit
    ) {
      return apiV1Error(
        "QUOTA_EXCEEDED",
        `Monthly message quota exceeded (${usage.messagesUsed}/${usage.messagesLimit}).`,
        402,
        { rateKey: ctx.userId }
      );
    }
    if (
      ctx.role !== "ADMIN" &&
      usage.analysisCreditsLimit >= 0 &&
      usage.analysisCreditsUsed >= usage.analysisCreditsLimit
    ) {
      return apiV1Error(
        "QUOTA_EXCEEDED",
        `Analysis credit quota exceeded (${usage.analysisCreditsUsed}/${usage.analysisCreditsLimit}).`,
        402,
        { rateKey: ctx.userId }
      );
    }
    if (body.geometry) {
      const areaCheck = assertRoiWithinAreaLimit(body.geometry, usage, ctx.role);
      if (!areaCheck.ok) {
        return apiV1Error("AREA_LIMIT_EXCEEDED", areaCheck.message, 402, {
          rateKey: ctx.userId,
          details: {
            area_sq_km: areaCheck.areaSqKm,
            max_area_sq_km: areaCheck.maxAreaSqKm,
          },
        });
      }
    }
  }

  const session = upsertChatSession(ctx.userId, {
    id: chatId,
    projectId: body.project_id,
    projectName: body.project_name,
    title,
  });

  if (!prompt) {
    await flushSupabaseSyncs();
    return apiV1Json({ chat: session }, { status: 201, rateKey: ctx.userId });
  }

  const nowClock = formatClockNow();
  appendChatMessage(ctx.userId, chatId, {
    id: crypto.randomUUID(),
    role: "user",
    timestamp: nowClock,
    text: prompt,
  });
  incrementUsage(ctx.userId, { messages: 1 });

  const analysisType: AnalysisTypeId = body.analysis_type || "lulc_dynamic_world";
  const jobId = crypto.randomUUID();
  createAnalysisJob({
    id: jobId,
    userId: ctx.userId,
    chatId,
    analysisType,
    title: `${analysisType} — ${body.location || title}`,
    status: "running",
    progress: 25,
    engine: "osm-turf",
    params: { location: body.location, startDate: body.start_date, endDate: body.end_date },
    createdAt: new Date().toISOString(),
  });

  try {
    const result = await executeGeospatialAnalysis({
      analysisType,
      locationQuery: body.location,
      roiGeometry: body.geometry,
      startDate: body.start_date,
      endDate: body.end_date,
      prompt,
    });

    addChatLayer(ctx.userId, chatId, result.layer);
    addChatReport(ctx.userId, chatId, result.report);
    incrementUsage(ctx.userId, { analysisCredits: 1 });

    const completedJob = updateAnalysisJob(jobId, {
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
      completedAt: new Date().toISOString(),
    });

    const assistantMsg = {
      id: crypto.randomUUID(),
      role: "assistant" as const,
      timestamp: formatClockNow(),
      text: "",
      introParagraph: result.summaryParagraph,
      tableLead: result.tableLead,
      table: result.table,
      contextHeading: result.contextHeading,
      contextBullets: result.contextBullets,
      chart: result.chart,
      closingParagraph: result.closingParagraph,
      attributions: result.attributions,
      feedback: null,
    };
    appendChatMessage(ctx.userId, chatId, assistantMsg);

    const updatedChat = upsertChatSession(ctx.userId, {
      id: chatId,
      roiName: result.regionName,
      roiPolygon: result.roiPolygon,
    });
    await flushSupabaseSyncs();

    return apiV1Json(
      {
        chat: updatedChat,
        job: completedJob,
        message: assistantMsg,
        report_id: result.report.id,
        assets: {
          geojson: `/api/v1/analysis-assets/${jobId}/geojson`,
          csv: `/api/v1/analysis-assets/${jobId}/csv`,
          report_html: `/api/v1/analysis-assets/${jobId}/report-html`,
          metadata: `/api/v1/analysis-assets/${jobId}/metadata`,
        },
      },
      { status: 201, rateKey: ctx.userId }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Initial chat analysis failed";
    updateAnalysisJob(jobId, {
      status: "failed",
      progress: 100,
      errorMessage: msg,
      completedAt: new Date().toISOString(),
    });
    await flushSupabaseSyncs();
    return apiV1Error("ANALYSIS_FAILED", msg, 422, {
      rateKey: ctx.userId,
      details: { chat_id: chatId, job_id: jobId },
    });
  }
}
