import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { deleteProject, updateProject } from "@/lib/backend/store";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "write")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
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
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const updated = updateProject(ctx.userId, id, {
    name: body.name,
    description: body.description,
    icon: body.icon,
    visibility: body.visibility,
  });
  if (!updated) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }
  return NextResponse.json({ project: updated });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "write")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
  const { id } = await context.params;
  const deleted = deleteProject(ctx.userId, id);
  if (!deleted) {
    return NextResponse.json(
      { error: "Project not found or cannot delete default workspace" },
      { status: 400 }
    );
  }
  return NextResponse.json({ deleted: true, id });
}
