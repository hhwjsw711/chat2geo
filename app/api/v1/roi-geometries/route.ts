import * as turf from "@turf/turf";
import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { createRoiGeometry, listRoiGeometries } from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rois = listRoiGeometries(ctx.userId);
  return NextResponse.json({ roi_geometries: rois });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: { name?: string; geometry?: GeoJSON.Geometry; chatId?: string; source?: "drawn" | "uploaded" | "geocoded" | "generated" | "api" };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.geometry) {
    return NextResponse.json({ error: "GeoJSON geometry is required" }, { status: 400 });
  }
  let areaSqKm = 0;
  try {
    areaSqKm = turf.area({ type: "Feature", geometry: body.geometry, properties: {} }) / 1_000_000;
  } catch {
    areaSqKm = 0;
  }
  const roi = createRoiGeometry(ctx.userId, {
    name: body.name || "API Region of Interest",
    geometry: body.geometry,
    areaSqKm,
    source: body.source ?? "api",
    chatId: body.chatId ?? null,
  });
  return NextResponse.json({ roi_geometry: roi }, { status: 201 });
}
