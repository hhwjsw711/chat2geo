import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import { deleteProject, flushSupabaseSyncs, updateProject } from "@/lib/backend/store";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "需要有效的登录会话或 API 密钥。", 401);
  }
  if (!hasScope(ctx, "projects:write") && !hasScope(ctx, "chats:write") && !hasScope(ctx, "write")) {
    return apiV1Error("FORBIDDEN", "权限范围不足。", 403, { rateKey: ctx.userId });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  let body: {
    name?: string;
    description?: string;
    icon?: string;
    visibility?: "private" | "shared";
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiV1Error("INVALID_JSON", "请求体 JSON 格式无效。", 400, { rateKey: ctx.userId });
  }

  const updated = updateProject(ctx.userId, id, {
    name: body.name,
    description: body.description,
    icon: body.icon,
    visibility: body.visibility,
  });
  if (!updated) {
    return apiV1Error("NOT_FOUND", "未找到该项目。", 404, { rateKey: ctx.userId });
  }
  await flushSupabaseSyncs();
  return apiV1Json({ project: updated }, { rateKey: ctx.userId });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "需要有效的登录会话或 API 密钥。", 401);
  }
  if (!hasScope(ctx, "projects:write") && !hasScope(ctx, "chats:write") && !hasScope(ctx, "write")) {
    return apiV1Error("FORBIDDEN", "权限范围不足。", 403, { rateKey: ctx.userId });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const deleted = deleteProject(ctx.userId, id);
  if (!deleted) {
    return apiV1Error(
      "INVALID_OPERATION",
      "未找到该项目，或无法删除默认工作区。",
      400,
      { rateKey: ctx.userId }
    );
  }
  await flushSupabaseSyncs();
  return apiV1Json({ deleted: true, id }, { rateKey: ctx.userId });
}
