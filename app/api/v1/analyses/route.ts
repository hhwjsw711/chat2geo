import crypto from "crypto";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import {
  addChatReport,
  assertRoiWithinAreaLimit,
  createAnalysisJob,
  getUsageSummary,
  incrementUsage,
  listAnalysisJobs,
  updateAnalysisJob,
} from "@/lib/backend/store";
import {
  ANALYSIS_CATALOG,
  executeGeospatialAnalysis,
  type AnalysisTypeId,
} from "@/lib/geospatial/analysis-engine";

export const maxDuration = 60;

const VALID_TYPES = new Set<string>(ANALYSIS_CATALOG.map((c) => c.id));

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "analyses:read")) {
    return apiV1Error("FORBIDDEN", "API key lacks 'analyses:read' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const jobs = listAnalysisJobs(ctx.userId);
  return apiV1Json({ analyses: jobs, total: jobs.length }, { rateKey: ctx.userId });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "analyses:write")) {
    return apiV1Error("FORBIDDEN", "API key lacks 'analyses:write' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(`${ctx.userId}:analyses`, 30);
  if (rateLimited) return rateLimited;

  let body: {
    analysis_type?: string;
    analysisType?: string;
    location?: string;
    roi_name?: string;
    geometry?: GeoJSON.Geometry;
    start_date?: string;
    end_date?: string;
    start_date_2?: string;
    end_date_2?: string;
    chat_id?: string;
    unit_system?: "metric" | "imperial";
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiV1Error("INVALID_JSON", "Request body must be valid JSON.", 400, {
      rateKey: ctx.userId,
    });
  }

  const rawType = body.analysis_type || body.analysisType || "lulc_dynamic_world";
  if (!VALID_TYPES.has(rawType)) {
    return apiV1Error(
      "INVALID_ANALYSIS_TYPE",
      `Unsupported analysis_type '${rawType}'. Check GET /api/v1/analyses/catalog for valid IDs.`,
      400,
      { rateKey: ctx.userId }
    );
  }

  const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier);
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

  const analysisType = rawType as AnalysisTypeId;

  const jobId = crypto.randomUUID();
  createAnalysisJob({
    id: jobId,
    userId: ctx.userId,
    chatId: body.chat_id ?? null,
    analysisType,
    title: `${analysisType} — ${body.location || body.roi_name || "ROI"}`,
    status: "running",
    progress: 20,
    engine: "osm-turf",
    params: {
      location: body.location,
      startDate: body.start_date,
      endDate: body.end_date,
    },
    createdAt: new Date().toISOString(),
  });

  try {
    const result = await executeGeospatialAnalysis({
      analysisType,
      locationQuery: body.location,
      roiName: body.roi_name,
      roiGeometry: body.geometry,
      startDate: body.start_date,
      endDate: body.end_date,
      startDate2: body.start_date_2,
      endDate2: body.end_date_2,
      unitSystem: body.unit_system,
    });

    addChatReport(ctx.userId, body.chat_id ?? null, result.report);
    incrementUsage(ctx.userId, { analysisCredits: 1 });

    const completed = updateAnalysisJob(jobId, {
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
    await flushSupabaseSyncs();

    return apiV1Json(
      {
        analysis: completed,
        report_id: result.report.id,
        layer: result.layer,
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
    const msg = err instanceof Error ? err.message : "Analysis failed";
    updateAnalysisJob(jobId, {
      status: "failed",
      progress: 100,
      errorMessage: msg,
      completedAt: new Date().toISOString(),
    });
    await flushSupabaseSyncs();
    return apiV1Error("ANALYSIS_FAILED", msg, 422, {
      rateKey: ctx.userId,
      details: { job_id: jobId },
    });
  }
}
