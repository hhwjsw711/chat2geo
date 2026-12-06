import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import {
  apiV1Error,
  apiV1Json,
  buildApiHeaders,
  enforceRateLimit,
  newRequestId,
} from "@/lib/backend/api-response";
import {
  flushSupabaseSyncs,
  getReportById,
  getUsageSummary,
  incrementUsage,
} from "@/lib/backend/store";
import { formatPlanLabelZh } from "@/lib/utils/plan-labels";

export async function GET(
  request: Request,
  context: { params: Promise<{ reportId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "analyses:read")) {
    return apiV1Error("FORBIDDEN", "Insufficient scope: analyses:read required", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { reportId } = await context.params;
  const found = getReportById(ctx.userId, reportId);
  if (!found) {
    return apiV1Error("NOT_FOUND", "Report not found", 404, { rateKey: ctx.userId });
  }
  const { searchParams } = new URL(request.url);
  if (searchParams.get("format") === "markdown") {
    if (ctx.role !== "ADMIN") {
      const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier);
      if (usage.exportCreditsLimit <= 0) {
        return apiV1Error(
          "PLAN_UPGRADE_REQUIRED",
          `当前${formatPlanLabelZh(usage.plan)}套餐暂不支持报告导出，请升级至入门版或专业版。`,
          403,
          { rateKey: ctx.userId }
        );
      }
      if (usage.exportCreditsUsed >= usage.exportCreditsLimit) {
        return apiV1Error(
          "QUOTA_EXCEEDED",
          `导出积分已用完（${usage.exportCreditsUsed}/${usage.exportCreditsLimit}）。`,
          402,
          { rateKey: ctx.userId }
        );
      }
    }
    const r = found.report;
    const metaLine = r.metadata.map((m) => `${m.label}: ${m.value}`).join(" | ");
    const lines: string[] = [
      `# ${r.title}`,
      r.subtitle ? `_${r.subtitle}_` : "",
      "",
      `> ${metaLine}${r.createdAt ? ` | Generated: ${r.createdAt}` : ""}`,
      "",
      ...(r.kpis.length > 0
        ? [
            "## Key Metrics",
            ...r.kpis.map(
              (k) =>
                `- **${k.label}**: ${k.value}${k.unit ? ` ${k.unit}` : ""}${k.description ? ` — ${k.description}` : ""}`
            ),
            "",
          ]
        : []),
      ...r.sections.flatMap((s) => [
        `## ${s.heading}`,
        ...s.paragraphs,
        "",
      ]),
      ...(r.attributions.length > 0
        ? [`_Sources: ${r.attributions.join(", ")}_`]
        : []),
    ];
    incrementUsage(ctx.userId, { exportCredits: 1 });
    await flushSupabaseSyncs();
    return new NextResponse(lines.join("\n"), {
      status: 200,
      headers: {
        ...buildApiHeaders(newRequestId(), ctx.userId),
        "Content-Type": "text/markdown; charset=utf-8",
      },
    });
  }
  return apiV1Json(
    {
      report: found.report,
    },
    { rateKey: ctx.userId }
  );
}
