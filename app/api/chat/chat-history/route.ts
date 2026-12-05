import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import {
  DEFAULT_PROJECT_ID,
  listAnalysisJobs,
  listChats,
} from "@/lib/backend/store";
import { getJobConfirmation } from "@/lib/backend/protocol-store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const url = new URL(request.url);
  const unassigned = url.searchParams.get("unassigned") === "1";
  const includeCount = url.searchParams.get("includeCount") === "1";
  const includeRunning = url.searchParams.get("includeRunning") === "1";
  const projectId = url.searchParams.get("projectId");
  const limitParam = Number(url.searchParams.get("limit") || "50");
  const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(200, limitParam) : 50;

  const jobs = listAnalysisJobs(ctx.userId);
  const runningByChat = new Set(
    jobs
      .filter((j) => j.chatId && (j.status === "queued" || j.status === "running"))
      .map((j) => j.chatId as string)
  );
  const awaitingByChat = new Set(
    jobs
      .filter(
        (j) =>
          j.chatId &&
          getJobConfirmation(ctx.userId, j.id)?.status === "pending"
      )
      .map((j) => j.chatId as string)
  );

  let chats = listChats(ctx.userId);
  if (projectId) {
    chats = chats.filter((c) => c.projectId === projectId);
  } else if (unassigned) {
    chats = chats.filter((c) => !c.projectId || c.projectId === "unassigned");
  }

  const mapped = chats.slice(0, limit).map((c) => ({
    id: c.id,
    chatTitle: c.title,
    createdAt: c.createdAt,
    project_id: c.projectId || DEFAULT_PROJECT_ID,
    canMove: true,
    isScheduledRun: false,
    hasRunningAnalysisJob: runningByChat.has(c.id),
    hasAwaitingConfirmationAnalysisJob: awaitingByChat.has(c.id),
    unseenAnalysisResult: null,
  }));

  if (includeRunning && !includeCount) {
    return NextResponse.json(mapped);
  }

  return NextResponse.json({
    chats: mapped,
    count: chats.length,
    awaitingConfirmationChatIds: [...awaitingByChat],
  });
}
