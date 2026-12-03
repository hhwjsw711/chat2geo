import * as turf from "@turf/turf";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import {
  createRoiGeometry,
  flushSupabaseSyncs,
  listRoiGeometries,
} from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "roi:read")) {
    return apiV1Error("FORBIDDEN", "API key lacks 'roi:read' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const rois = listRoiGeometries(ctx.userId);
  return apiV1Json({ roi_geometries: rois }, { rateKey: ctx.userId });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "roi:write")) {
    return apiV1Error("FORBIDDEN", "API key lacks 'roi:write' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  let body: {
    name?: string;
    geometry?: GeoJSON.Geometry;
    chatId?: string;
    source?: "drawn" | "uploaded" | "geocoded" | "generated" | "api";
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiV1Error("INVALID_JSON", "Invalid JSON body.", 400, { rateKey: ctx.userId });
  }
  if (!body.geometry) {
    return apiV1Error("INVALID_INPUT", "GeoJSON geometry is required.", 400, {
      rateKey: ctx.userId,
    });
  }
  let areaSqKm = 0;
  try {
    areaSqKm =
      turf.area({ type: "Feature", geometry: body.geometry, properties: {} }) /
      1_000_000;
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
  await flushSupabaseSyncs();
  return apiV1Json({ roi_geometry: roi }, { status: 201, rateKey: ctx.userId });
}
