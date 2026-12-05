import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { listRoiGeometries } from "@/lib/backend/store";
import { listUploadGrants } from "@/lib/backend/protocol-store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const rois = listRoiGeometries(ctx.userId).map((r) => ({
    id: r.id,
    name: r.name,
    kind: "roi",
    source: r.source,
    areaSqKm: r.areaSqKm,
    createdAt: r.createdAt,
  }));
  const uploads = listUploadGrants(ctx.userId)
    .filter((u) => u.status === "finalized")
    .map((u) => ({
      id: u.id,
      name: u.fileName,
      kind: "upload",
      source: "uploaded",
      sizeBytes: u.sizeBytes,
      createdAt: u.createdAt,
    }));

  return NextResponse.json({ sources: [...rois, ...uploads] });
}
