import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import {
  createProject,
  flushSupabaseSyncs,
  listChats,
  listProjects,
} from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "projects:read") && !hasScope(ctx, "chats:read") && !hasScope(ctx, "read")) {
    return apiV1Error("FORBIDDEN", "API key lacks required projects:read scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const projects = listProjects(ctx.userId);
  const chats = listChats(ctx.userId);

  const enriched = projects.map((p) => ({
    ...p,
    organization_id: null,
    owner_user_id: p.userId,
    icon_emoji: p.icon ?? null,
    status: "active",
    is_default: p.isSystemDefault,
    created_at: p.createdAt,
    updated_at: p.updatedAt,
    archived_at: null,
    chats: chats
      .filter((c) => c.projectId === p.id)
      .map((c) => ({
        id: c.id,
        title: c.title,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      })),
  }));

  await flushSupabaseSyncs();
  return apiV1Json({ projects: enriched }, { rateKey: ctx.userId });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "projects:write") && !hasScope(ctx, "chats:write") && !hasScope(ctx, "write")) {
    return apiV1Error("FORBIDDEN", "API key lacks required projects:write scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  let body: {
    name?: string;
    description?: string;
    icon?: string;
    visibility?: "private" | "shared";
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiV1Error("INVALID_JSON", "Invalid JSON body.", 400, { rateKey: ctx.userId });
  }

  if (!body.name?.trim()) {
    return apiV1Error("INVALID_INPUT", "Project name is required.", 400, {
      rateKey: ctx.userId,
    });
  }

  const project = createProject(ctx.userId, {
    name: body.name,
    description: body.description,
    icon: body.icon,
    visibility: body.visibility,
  });
  await flushSupabaseSyncs();

  return apiV1Json(
    { project: { ...project, chats: [] } },
    { status: 201, rateKey: ctx.userId }
  );
}
