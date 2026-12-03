import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { deleteRoiGeometry, getRoiGeometry } from "@/lib/backend/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "roi:read")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
  const { id } = await context.params;
  const roi = getRoiGeometry(ctx.userId, id);
  if (!roi) {
    return NextResponse.json(
      { error: "ROI geometry not found" },
      { status: 404 }
    );
  }
  return NextResponse.json({ roiGeometry: roi });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "roi:write")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
  const { id } = await context.params;
  const deleted = deleteRoiGeometry(ctx.userId, id);
  if (!deleted) {
    return NextResponse.json(
      { error: "ROI geometry not found" },
      { status: 404 }
    );
  }
  return NextResponse.json({ deleted: true, id });
}
