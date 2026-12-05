import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { listProjects } from "@/lib/backend/store";
import {
  createProjectShare,
  listOutgoingProjectShares,
  updateProjectShareStatus,
} from "@/lib/backend/protocol-store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  return NextResponse.json({ shares: listOutgoingProjectShares(ctx.userId) });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const body = (await request.json().catch(() => null)) as {
    projectId?: string;
    recipientEmail?: string;
    permission?: "viewer" | "editor";
  } | null;
  if (!body?.projectId || !body?.recipientEmail) {
    return NextResponse.json(
      { error: "projectId and recipientEmail are required" },
      { status: 400 }
    );
  }
  const project = listProjects(ctx.userId).find((p) => p.id === body.projectId);
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }
  const share = createProjectShare({
    projectId: project.id,
    projectName: project.name,
    ownerUserId: ctx.userId,
    ownerEmail: ctx.email,
    recipientEmail: body.recipientEmail,
    permission: body.permission === "editor" ? "editor" : "viewer",
  });
  return NextResponse.json({ share }, { status: 201 });
}

export async function DELETE(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const shareId = new URL(request.url).searchParams.get("id");
  if (!shareId) {
    return NextResponse.json({ error: "Share id is required" }, { status: 400 });
  }
  const updated = updateProjectShareStatus(shareId, "revoked", ctx.userId, ctx.email);
  if (!updated) return NextResponse.json({ error: "Share not found" }, { status: 404 });
  return NextResponse.json({ share: updated });
}
