import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { ANALYSIS_CATALOG } from "@/lib/geospatial/analysis-engine";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "analyses:read")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
  return NextResponse.json({
    catalog: ANALYSIS_CATALOG,
    total: ANALYSIS_CATALOG.length,
  });
}
