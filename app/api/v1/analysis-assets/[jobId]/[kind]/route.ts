import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, buildApiHeaders, enforceRateLimit, newRequestId } from "@/lib/backend/api-response";
import {
  flushSupabaseSyncs,
  getAnalysisJob,
  getReportById,
  getUsageSummary,
  incrementUsage,
} from "@/lib/backend/store";
import { renderReportToStandaloneHtml } from "@/lib/geospatial/report-composer";
import { formatPlanLabelZh } from "@/lib/utils/plan-labels";

const EXPORT_BILLABLE_KINDS = new Set(["geojson", "csv", "report-html"]);

export async function GET(
  request: Request,
  context: { params: Promise<{ jobId: string; kind: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "analyses:read") && !hasScope(ctx, "jobs:read")) {
    return apiV1Error("FORBIDDEN", "API key lacks 'analyses:read' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { jobId, kind } = await context.params;
  const job = getAnalysisJob(ctx.userId, jobId);
  if (!job) {
    return apiV1Error("JOB_NOT_FOUND", `Analysis job '${jobId}' was not found.`, 404, {
      rateKey: ctx.userId,
    });
  }

  const requestId = newRequestId();
  const baseHeaders = buildApiHeaders(requestId, ctx.userId);
  const safeBaseName =
    job.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60)
      .replace(/-+$/g, "") || job.id;

  if (EXPORT_BILLABLE_KINDS.has(kind) && ctx.role !== "ADMIN") {
    const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier);
    if (usage.exportCreditsLimit <= 0) {
      return apiV1Error(
        "PLAN_UPGRADE_REQUIRED",
        `当前${formatPlanLabelZh(usage.plan)}套餐暂不支持成果导出，请升级至入门版或专业版。`,
        403,
        { rateKey: ctx.userId, requestId }
      );
    }
    if (usage.exportCreditsUsed >= usage.exportCreditsLimit) {
      return apiV1Error(
        "QUOTA_EXCEEDED",
        `导出积分已用完（${usage.exportCreditsUsed}/${usage.exportCreditsLimit}）。`,
        402,
        { rateKey: ctx.userId, requestId }
      );
    }
  }

  if (kind === "geojson") {
    const geojson = job.layerData?.geojson ?? {
      type: "FeatureCollection",
      features: job.layerData?.bounds
        ? [
            {
              type: "Feature",
              properties: {
                jobId: job.id,
                title: job.title,
                engine: job.engine,
                tileUrl: job.layerData.tileUrl ?? null,
              },
              geometry: {
                type: "Polygon",
                coordinates: [
                  [
                    [job.layerData.bounds[0][0], job.layerData.bounds[0][1]],
                    [job.layerData.bounds[1][0], job.layerData.bounds[0][1]],
                    [job.layerData.bounds[1][0], job.layerData.bounds[1][1]],
                    [job.layerData.bounds[0][0], job.layerData.bounds[1][1]],
                    [job.layerData.bounds[0][0], job.layerData.bounds[0][1]],
                  ],
                ],
              },
            },
          ]
        : [],
    };
    incrementUsage(ctx.userId, { exportCredits: 1 });
    await flushSupabaseSyncs();
    return new Response(JSON.stringify(geojson, null, 2), {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Type": "application/geo+json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeBaseName}.geojson"`,
      },
    });
  }

  if (kind === "csv") {
    const table = job.stats?.table;
    if (!table) {
      return apiV1Error("ASSET_UNAVAILABLE", "No tabular summary exists for this job.", 404, {
        rateKey: ctx.userId,
        requestId,
      });
    }
    const esc = (cell: string) =>
      /[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
    const csv = [
      table.headers.map(esc).join(","),
      ...table.rows.map((r) => r.map(esc).join(",")),
    ].join("\n");
    incrementUsage(ctx.userId, { exportCredits: 1 });
    await flushSupabaseSyncs();
    return new Response(csv, {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeBaseName}.csv"`,
      },
    });
  }

  if (kind === "report-html") {
    const reportEntry = job.reportId ? getReportById(ctx.userId, job.reportId) : null;
    if (!reportEntry) {
      return apiV1Error("ASSET_UNAVAILABLE", "No report HTML exists for this job.", 404, {
        rateKey: ctx.userId,
        requestId,
      });
    }
    const html = renderReportToStandaloneHtml(reportEntry.report);
    incrementUsage(ctx.userId, { exportCredits: 1 });
    await flushSupabaseSyncs();
    return new Response(html, {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data: https:;",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `attachment; filename="${safeBaseName}-report.html"`,
      },
    });
  }

  if (kind === "metadata") {
    return new Response(
      JSON.stringify(
        {
          id: job.id,
          analysis_type: job.analysisType,
          title: job.title,
          status: job.status,
          engine: job.engine,
          params: job.params,
          attributions: job.stats?.attributions ?? [],
          kpis: job.stats?.kpis ?? [],
          created_at: job.createdAt,
          completed_at: job.completedAt ?? null,
        },
        null,
        2
      ),
      {
        status: 200,
        headers: {
          ...baseHeaders,
          "Content-Type": "application/json; charset=utf-8",
        },
      }
    );
  }

  return apiV1Error(
    "INVALID_ASSET_KIND",
    `Unsupported asset kind '${kind}'. Supported values: geojson, csv, report-html, metadata.`,
    400,
    { rateKey: ctx.userId, requestId }
  );
}
