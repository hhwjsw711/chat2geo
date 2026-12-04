import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { getUsageSummary } from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  }
  if (!hasScope(ctx, "usage:read")) {
    return NextResponse.json(
      { error: "Insufficient scope: usage:read required" },
      { status: 403 }
    );
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const summary = getUsageSummary(ctx.userId, ctx.role, ctx.tier, {
    licenseStart: ctx.licenseStart,
    licenseEnd: ctx.licenseEnd,
  });

  const isAdmin = ctx.role === "ADMIN";

  return NextResponse.json({
    limits: {
      maxAreaSqKm: summary.maxAreaSqKm,
      maxMessages: summary.messagesLimit,
      maxGeospatialAnalysisRequests: summary.analysisCreditsLimit,
    },
    currentUsage: {
      messages: summary.messagesUsed,
      geospatialAnalysisRequests: summary.analysisCreditsUsed,
    },
    canUse: {
      sendMessage:
        isAdmin ||
        summary.messagesLimit < 0 ||
        summary.messagesUsed < summary.messagesLimit,
      performAnalysis:
        isAdmin ||
        summary.analysisCreditsLimit < 0 ||
        summary.analysisCreditsUsed < summary.analysisCreditsLimit,
    },
    units: {
      maxAreaSqKm: "km²",
      maxMessages: "count",
      maxGeospatialAnalysisRequests: "count",
    },
  });
}
