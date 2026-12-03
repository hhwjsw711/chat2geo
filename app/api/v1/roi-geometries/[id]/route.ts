import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { deleteRoiGeometry } from "@/lib/backend/store";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const deleted = deleteRoiGeometry(ctx.userId, id);
  if (!deleted) {
    return NextResponse.json({ error: "ROI geometry not found" }, { status: 404 });
  }
  return NextResponse.json({ deleted: true, id });
}
