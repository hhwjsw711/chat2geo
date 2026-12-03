import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { getReportById } from "@/lib/backend/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ reportId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { reportId } = await context.params;
  const found = getReportById(ctx.userId, reportId);
  if (!found) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }
  return NextResponse.json({
    id: found.report.id,
    slug: found.report.slug,
    category: found.report.category,
    title: found.report.title,
    subtitle: found.report.subtitle,
    chat_id: found.chatId ?? null,
    created_at: found.report.createdAt,
  });
}
