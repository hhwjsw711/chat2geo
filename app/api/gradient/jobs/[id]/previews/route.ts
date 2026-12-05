import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { getAnalysisJob } from "@/lib/backend/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const job = getAnalysisJob(ctx.userId, id);
  if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });

  const previews = job.layerData
    ? [
        {
          id: job.layerData.id,
          name: job.layerData.name,
          tileUrl: job.layerData.tileUrl ?? null,
          bounds: job.layerData.bounds ?? null,
          legend: job.layerData.legend ?? [],
        },
      ]
    : [];

  return NextResponse.json({ jobId: job.id, previews });
}
