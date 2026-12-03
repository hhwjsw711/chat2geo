import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { deleteProject, updateProject } from "@/lib/backend/store";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  let body: { name?: string; description?: string; visibility?: "private" | "shared" };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const updated = updateProject(ctx.userId, id, body);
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
