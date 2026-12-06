import { NextRequest, NextResponse } from "next/server";
import {
  fetchBasemapViewport,
  isValidBasemapType,
} from "@/lib/geospatial/google-map-tiles";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ type: string }> }
) {
  const { type } = await context.params;
  if (!isValidBasemapType(type)) {
    return NextResponse.json(
      { error: "Invalid basemap type. Expected satellite, roadmap, or hybrid." },
      { status: 400 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const zoom = Number.parseFloat(sp.get("zoom") ?? "2");
  const north = Number.parseFloat(sp.get("north") ?? "85");
  const south = Number.parseFloat(sp.get("south") ?? "-85");
  const east = Number.parseFloat(sp.get("east") ?? "180");
  const west = Number.parseFloat(sp.get("west") ?? "-180");
  const lang = sp.get("lang");

  const result = await fetchBasemapViewport(type, {
    zoom: Number.isFinite(zoom) ? zoom : 2,
    north: Number.isFinite(north) ? north : 85,
    south: Number.isFinite(south) ? south : -85,
    east: Number.isFinite(east) ? east : 180,
    west: Number.isFinite(west) ? west : -180,
    language: lang,
  });

  return NextResponse.json(result, {
    status: 200,
    headers: {
      "Cache-Control": "public, max-age=300, s-maxage=300",
      "X-Basemap-Provider": result.provider,
    },
  });
}
