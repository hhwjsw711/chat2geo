import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import {
  createProject,
  flushSupabaseSyncs,
  listProjects,
} from "@/lib/backend/store";

function toRefProject(p: ReturnType<typeof listProjects>[number]) {
  return {
    id: p.id,
    organization_id: null,
    owner_user_id: p.userId,
    name: p.name,
    description: p.description,
    icon_emoji: p.icon ?? null,
    visibility: p.visibility,
    status: "active",
    is_default: p.isSystemDefault,
    created_at: p.createdAt,
    updated_at: p.updatedAt,
    archived_at: null,
  };
}

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  return NextResponse.json({
    projects: listProjects(ctx.userId).map(toRefProject),
  });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const body = (await request.json().catch(() => null)) as {
    name?: string;
    description?: string;
    icon_emoji?: string;
    icon?: string;
  } | null;
  if (!body?.name || typeof body.name !== "string") {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }
  const created = createProject(ctx.userId, {
    name: body.name.trim(),
    description: body.description?.trim() || "",
    icon: body.icon_emoji || body.icon,
  });
  await flushSupabaseSyncs();
  return NextResponse.json({ project: toRefProject(created) }, { status: 201 });
}
