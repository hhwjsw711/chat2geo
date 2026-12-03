import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { createProject, listChats, listProjects } from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const projects = listProjects(ctx.userId);
  const chats = listChats(ctx.userId);

  const enriched = projects.map((p) => ({
    ...p,
    chats: chats
      .filter((c) => c.projectId === p.id)
      .map((c) => ({
        id: c.id,
        title: c.title,
        updatedAt: c.updatedAt,
      })),
  }));

  return NextResponse.json({ projects: enriched });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { name?: string; description?: string; visibility?: "private" | "shared" };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.name?.trim()) {
    return NextResponse.json({ error: "Project name is required" }, { status: 400 });
  }

  const project = createProject(ctx.userId, {
    name: body.name,
    description: body.description,
    visibility: body.visibility,
  });

  return NextResponse.json({ project: { ...project, chats: [] } }, { status: 201 });
}
