import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { isValidGeoJsonGeometry } from "@/lib/geospatial/geojson-validation";
import {
  assertRoiWithinAreaLimit,
  createRoiGeometry,
  flushSupabaseSyncs,
  getUsageSummary,
  listRoiGeometries,
} from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "需要有效的登录会话或 API 密钥。", 401);
  }
  if (!hasScope(ctx, "roi:read")) {
    return apiV1Error("FORBIDDEN", "API 密钥缺少 'roi:read' 权限范围。", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const rois = listRoiGeometries(ctx.userId);
  return apiV1Json({ roi_geometries: rois }, { rateKey: ctx.userId });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "需要有效的登录会话或 API 密钥。", 401);
  }
  if (!hasScope(ctx, "roi:write")) {
    return apiV1Error("FORBIDDEN", "API 密钥缺少 'roi:write' 权限范围。", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiV1Error("INVALID_JSON", "请求体 JSON 格式无效。", 400, { rateKey: ctx.userId });
  }
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return apiV1Error("INVALID_INPUT", "请求体必须是 JSON 对象。", 400, {
      rateKey: ctx.userId,
    });
  }
  const body = rawBody as {
    name?: string;
    geometry?: unknown;
    chatId?: string;
    source?: "drawn" | "uploaded" | "geocoded" | "generated" | "api";
  };
  if (!isValidGeoJsonGeometry(body.geometry)) {
    return apiV1Error("INVALID_INPUT", "需要有效的 GeoJSON 几何图形。", 400, {
      rateKey: ctx.userId,
    });
  }
  const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier);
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
  const roi = createRoiGeometry(ctx.userId, {
    name: body.name || "API 兴趣区",
    geometry: body.geometry,
    areaSqKm: areaCheck.areaSqKm,
    source: body.source ?? "api",
    chatId: body.chatId ?? null,
  });
  await flushSupabaseSyncs();
  return apiV1Json({ roi_geometry: roi }, { status: 201, rateKey: ctx.userId });
}
