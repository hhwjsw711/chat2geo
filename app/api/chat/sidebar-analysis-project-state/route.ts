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

  const jobs = listAnalysisJobs(ctx.userId);
  const chats = new Map(listChats(ctx.userId).map((c) => [c.id, c]));
  const awaitingConfirmationChatIdsByProject: Record<string, string[]> = {};
  let hasActiveAnalysisJobs = false;

  for (const job of jobs) {
    if (job.status === "queued" || job.status === "running") {
      hasActiveAnalysisJobs = true;
    }
    if (job.chatId && getJobConfirmation(ctx.userId, job.id)?.status === "pending") {
      const projId = chats.get(job.chatId)?.projectId || DEFAULT_PROJECT_ID;
      const list = awaitingConfirmationChatIdsByProject[projId] ?? [];
      if (!list.includes(job.chatId)) list.push(job.chatId);
      awaitingConfirmationChatIdsByProject[projId] = list;
    }
  }

  return NextResponse.json({
    awaitingConfirmationChatIdsByProject,
    hasActiveAnalysisJobs,
  });
}
