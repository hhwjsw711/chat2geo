import crypto from "crypto";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import {
  addChatLayer,
  addChatReport,
  appendChatMessage,
  assertRoiWithinAreaLimit,
  deleteChatSession,
  getChatSession,
  getUsageSummary,
  incrementUsage,
  truncateChatMessagesFrom,
} from "@/lib/backend/store";
import {
  executeGeospatialAnalysis,
  type AnalysisTypeId,
} from "@/lib/geospatial/analysis-engine";
import { formatClockNow } from "@/lib/utils/date-format";

export const maxDuration = 60;

export async function GET(
  request: Request,
  context: { params: Promise<{ chatId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "chats:read")) {
    return apiV1Error("FORBIDDEN", "Insufficient scope: chats:read required", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { chatId } = await context.params;
  const session = getChatSession(ctx.userId, chatId);
  if (!session) {
    return apiV1Error("NOT_FOUND", "Chat session not found", 404, { rateKey: ctx.userId });
  }
  return apiV1Json(
    {
      session,
      messages: session.messages,
      layers: session.layers,
      reports: session.reports,
    },
    { rateKey: ctx.userId }
  );
}

export async function POST(
  request: Request,
  context: { params: Promise<{ chatId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "chats:write")) {
    return apiV1Error("FORBIDDEN", "Insufficient scope: chats:write required", 403, {
      rateKey: ctx.userId,
    });
  }
  if (!hasScope(ctx, "analyses:write")) {
    return apiV1Error("FORBIDDEN", "Insufficient scope: analyses:write required", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(`${ctx.userId}:chat`, 30);
  if (rateLimited) return rateLimited;

  const { chatId } = await context.params;
  const session = getChatSession(ctx.userId, chatId);
  if (!session) {
    return apiV1Error("NOT_FOUND", "Chat session not found", 404, { rateKey: ctx.userId });
  }

  let body: {
    message?: string;
    prompt?: string;
    analysisType?: AnalysisTypeId;
    analysis_type?: AnalysisTypeId;
    location?: string;
    geometry?: GeoJSON.Geometry;
    startDate?: string;
    endDate?: string;
    start_date?: string;
    end_date?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiV1Error("INVALID_JSON", "Invalid JSON body", 400, { rateKey: ctx.userId });
  }

  const promptText = String(body.message || body.prompt || "").trim();
  if (!promptText) {
    return apiV1Error("BAD_REQUEST", "message is required", 400, { rateKey: ctx.userId });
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

  const effectiveGeometry = body.geometry ?? session.roiPolygon;
  if (effectiveGeometry) {
    const areaCheck = assertRoiWithinAreaLimit(effectiveGeometry, usage, ctx.role);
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

  const userMessageId = crypto.randomUUID();
  appendChatMessage(ctx.userId, chatId, {
    id: userMessageId,
    role: "user",
    timestamp: formatClockNow(),
    text: promptText,
  });

  const analysisType: AnalysisTypeId =
    body.analysisType || body.analysis_type || "lulc_dynamic_world";

  try {
    const output = await executeGeospatialAnalysis({
      analysisType,
      locationQuery: body.location || session.roiName || undefined,
      roiGeometry: effectiveGeometry,
      startDate: body.startDate || body.start_date,
      endDate: body.endDate || body.end_date,
      prompt: promptText,
    });

    addChatLayer(ctx.userId, chatId, output.layer);
    addChatReport(ctx.userId, chatId, output.report);

    const assistantMessageId = crypto.randomUUID();
    const assistantMessage = {
      id: assistantMessageId,
      role: "assistant" as const,
      timestamp: formatClockNow(),
      text: "",
      introParagraph: output.summaryParagraph,
      tableLead: output.tableLead,
      table: output.table,
      contextHeading: output.contextHeading,
      contextBullets: output.contextBullets,
      chart: output.chart,
      closingParagraph: output.closingParagraph,
      attributions: output.attributions,
      feedback: null,
    };
    appendChatMessage(ctx.userId, chatId, assistantMessage);
    incrementUsage(ctx.userId, { messages: 1, analysisCredits: 1 });
    await flushSupabaseSyncs();

    return apiV1Json(
      {
        chatId,
        userMessageId,
        assistantMessage,
        report: {
          id: output.report.id,
          slug: output.report.slug,
          title: output.report.title,
        },
        layer: output.layer,
        kpis: output.kpis,
      },
      { status: 201, rateKey: ctx.userId }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Follow-up analysis failed";
    await flushSupabaseSyncs();
    return apiV1Error("ANALYSIS_FAILED", msg, 422, { rateKey: ctx.userId });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ chatId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "chats:write")) {
    return apiV1Error("FORBIDDEN", "Insufficient scope: chats:write required", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { chatId } = await context.params;
  const { searchParams } = new URL(request.url);
  const fromMessageId = searchParams.get("fromMessageId")?.trim();

  if (fromMessageId) {
    const res = truncateChatMessagesFrom(ctx.userId, chatId, fromMessageId);
    await flushSupabaseSyncs();
    return apiV1Json(
      { truncated: true, chatId, removedCount: res.removedCount },
      { rateKey: ctx.userId }
    );
  }

  const deleted = deleteChatSession(ctx.userId, chatId);
  if (!deleted) {
    return apiV1Error("NOT_FOUND", "Chat session not found", 404, { rateKey: ctx.userId });
  }
  await flushSupabaseSyncs();
  return apiV1Json({ deleted: true, chatId }, { rateKey: ctx.userId });
}
