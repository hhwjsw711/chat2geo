import crypto from "crypto";
import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import {
  addChatReport,
  createAnalysisJob,
  incrementUsage,
  listAnalysisJobs,
  updateAnalysisJob,
} from "@/lib/backend/store";
import {
  executeGeospatialAnalysis,
  type AnalysisTypeId,
} from "@/lib/geospatial/analysis-engine";

export const maxDuration = 60;

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const jobs = listAnalysisJobs(ctx.userId);
  return NextResponse.json({ analyses: jobs });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    analysis_type?: AnalysisTypeId;
    analysisType?: AnalysisTypeId;
    location?: string;
    roi_name?: string;
    geometry?: GeoJSON.Geometry;
    start_date?: string;
    end_date?: string;
    chat_id?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const analysisType: AnalysisTypeId =
    body.analysis_type || body.analysisType || "lulc_dynamic_world";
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

    return NextResponse.json(
      {
        analysis: completed,
        report_id: result.report.id,
        layer: result.layer,
      },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Analysis failed";
    updateAnalysisJob(jobId, {
      status: "failed",
      progress: 100,
      errorMessage: msg,
      completedAt: new Date().toISOString(),
    });
    return NextResponse.json({ error: msg, id: jobId }, { status: 500 });
  }
}
