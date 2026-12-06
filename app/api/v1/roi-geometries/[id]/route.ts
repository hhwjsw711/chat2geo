import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import {
  deleteRoiGeometry,
  flushSupabaseSyncs,
  getRoiGeometry,
} from "@/lib/backend/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

  const { id } = await context.params;
  const roi = getRoiGeometry(ctx.userId, id);
  if (!roi) {
    return apiV1Error("NOT_FOUND", "未找到该兴趣区几何图形。", 404, {
      rateKey: ctx.userId,
    });
  }
  return apiV1Json({ roi_geometry: roi, roiGeometry: roi }, { rateKey: ctx.userId });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

  const { id } = await context.params;
  const deleted = deleteRoiGeometry(ctx.userId, id);
  if (!deleted) {
    return apiV1Error("NOT_FOUND", "未找到该兴趣区几何图形。", 404, {
      rateKey: ctx.userId,
    });
  }
  await flushSupabaseSyncs();
  return apiV1Json({ deleted: true, id }, { rateKey: ctx.userId });
}
