import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";
import {
  deleteDocument,
  deleteRoiGeometry,
  flushSupabaseSyncs,
  getDocument,
  getRoiGeometry,
} from "@/lib/backend/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "vectors:read") && !hasScope(ctx, "roi:read") && !hasScope(ctx, "read")) {
    return apiV1Error("FORBIDDEN", "API key lacks 'vectors:read' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const roi = getRoiGeometry(ctx.userId, id);
  if (roi) {
    return apiV1Json(
      {
        vector: {
          id: roi.id,
          name: roi.name,
          source: "roi_geometry",
          area_sq_km: roi.areaSqKm,
          geometry: roi.geometry,
          created_at: roi.createdAt,
          updated_at: roi.createdAt,
        },
      },
      { rateKey: ctx.userId }
    );
  }

  const doc = getDocument(ctx.userId, id);
  if (doc) {
    let parsedGeoJson: unknown = null;
    try {
      parsedGeoJson = JSON.parse(doc.contentText);
    } catch {
      parsedGeoJson = null;
    }
    return apiV1Json(
      {
        vector: {
          id: doc.id,
          name: doc.name,
          source: "upload",
          mime_type: doc.mimeType,
          size_bytes: doc.sizeBytes,
          geometry: parsedGeoJson,
          created_at: doc.createdAt,
        },
      },
      { rateKey: ctx.userId }
    );
  }

  return apiV1Error("VECTOR_NOT_FOUND", `Vector '${id}' was not found.`, 404, {
    rateKey: ctx.userId,
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  if (!hasScope(ctx, "vectors:write") && !hasScope(ctx, "roi:write") && !hasScope(ctx, "write")) {
    return apiV1Error("FORBIDDEN", "API key lacks 'vectors:write' scope.", 403, {
      rateKey: ctx.userId,
    });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { id } = await context.params;
  const deletedRoi = deleteRoiGeometry(ctx.userId, id);
  const deletedDoc = deletedRoi ? false : deleteDocument(ctx.userId, id);
  if (!deletedRoi && !deletedDoc) {
    return apiV1Error("VECTOR_NOT_FOUND", `Vector '${id}' was not found.`, 404, {
      rateKey: ctx.userId,
    });
  }
  await flushSupabaseSyncs();
  return apiV1Json({ deleted: true, id }, { rateKey: ctx.userId });
}
