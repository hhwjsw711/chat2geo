import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import {
  geocodeLocation,
  geocodePlaceById,
  type GeocodedPlace,
} from "@/lib/geospatial/geocoder";

export const maxDuration = 20;

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "未授权，请先登录。" }, { status: 401 });
  }
  if (!hasScope(ctx, "roi:read") && !hasScope(ctx, "chats:read") && !hasScope(ctx, "read")) {
    return NextResponse.json({ error: "当前 API 密钥权限不足" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(`${ctx.userId}:geocode`, 60);
  if (rateLimited) return rateLimited;

  let address = "";
  let placeId = "";
  let limit = 5;
  let language = "zh-CN";
  try {
    const body = (await request.json()) as {
      address?: string;
      placeId?: string;
      limit?: number;
      language?: string;
    };
    address = body.address?.trim() ?? "";
    placeId = body.placeId?.trim() ?? "";
    if (typeof body.limit === "number") {
      limit = Math.min(10, Math.max(1, Math.floor(body.limit)));
    }
    if (typeof body.language === "string" && body.language.trim()) {
      language = body.language.trim().slice(0, 16);
    }
  } catch {
    return NextResponse.json({ error: "无效的 JSON 请求体。" }, { status: 400 });
  }

  if ((!address && !placeId) || address.length > 240 || placeId.length > 240) {
    return NextResponse.json(
      { error: "请提供地址或地点 ID（最多 240 个字符）。" },
      { status: 400 }
    );
  }

  try {
    let places: GeocodedPlace[] = [];
    if (placeId) {
      const byId = await geocodePlaceById(placeId, { language });
      if (byId) {
        places = [byId];
      }
    }
    if (places.length === 0 && address) {
      places = await geocodeLocation(address, { limit, language });
    }
    if (places.length === 0) {
      return NextResponse.json(
        { error: "未找到匹配的地理编码结果。", results: [] },
        { status: 404 }
      );
    }

    return NextResponse.json({
      results: places.map((place) => ({
        name: place.name,
        formatted_address: place.displayName,
        place_id: place.placeId,
        source: place.source,
        bounds: place.bounds,
        polygon: place.polygon,
        geometry: {
          location: {
            lat: place.lat,
            lng: place.lng,
          },
        },
      })),
    });
  } catch (error) {
    console.error("[geocode] error:", error);
    return NextResponse.json(
      { error: "地址地理编码失败，请稍后重试。" },
      { status: 500 }
    );
  }
}
