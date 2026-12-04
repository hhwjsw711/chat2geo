import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { geocodeLocation } from "@/lib/geospatial/geocoder";

export const maxDuration = 20;

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasScope(ctx, "roi:read") && !hasScope(ctx, "chats:read") && !hasScope(ctx, "read")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(`${ctx.userId}:geocode`, 60);
  if (rateLimited) return rateLimited;

  let address = "";
  let limit = 5;
  try {
    const body = (await request.json()) as { address?: string; limit?: number };
    address = body.address?.trim() ?? "";
    if (typeof body.limit === "number") {
      limit = Math.min(10, Math.max(1, Math.floor(body.limit)));
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!address || address.length > 240) {
    return NextResponse.json(
      { error: "Address is required (max 240 chars)" },
      { status: 400 }
    );
  }

  // Always derive Origin from trusted server configuration (never forward untrusted client Origin header)
  const trustedOrigin = process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : process.env.BASE_URL || "http://localhost:3000";

  try {
    const places = await geocodeLocation(address, {
      origin: trustedOrigin,
      limit,
    });
    if (places.length === 0) {
      return NextResponse.json(
        { error: "No geocoding results found", results: [] },
        { status: 404 }
      );
    }

    return NextResponse.json({
      results: places.map((place) => ({
        name: place.name,
        formatted_address: place.displayName,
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
      { error: "Failed to geocode address" },
      { status: 500 }
    );
  }
}
