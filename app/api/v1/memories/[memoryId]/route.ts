import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { deleteMemory } from "@/lib/backend/store";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ memoryId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { memoryId } = await context.params;
  const deleted = deleteMemory(ctx.userId, memoryId);
  if (!deleted) {
    return NextResponse.json({ error: "Memory not found" }, { status: 404 });
  }
  return NextResponse.json({ deleted: true, id: memoryId });
}
