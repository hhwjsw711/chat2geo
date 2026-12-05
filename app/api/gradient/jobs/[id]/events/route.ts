import { resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { getAnalysisJob } from "@/lib/backend/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) return new Response("Unauthorized", { status: 401 });
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const job = getAnalysisJob(ctx.userId, id);
  if (!job) return new Response("Not Found", { status: 404 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(
          `event: progress\ndata: ${JSON.stringify({
            jobId: job.id,
            status: job.status === "succeeded" ? "completed" : job.status,
            percentage: job.progress,
            summary: job.stats?.summary ?? null,
          })}\n\n`
        )
      );
      controller.enqueue(
        encoder.encode(
          `event: done\ndata: ${JSON.stringify({ jobId: job.id, status: job.status })}\n\n`
        )
      );
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
