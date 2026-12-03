import { NextResponse } from "next/server";
import { ANALYSIS_CATALOG } from "@/lib/geospatial/analysis-engine";

export async function GET() {
  return NextResponse.json({
    catalog: ANALYSIS_CATALOG,
    total: ANALYSIS_CATALOG.length,
  });
}
