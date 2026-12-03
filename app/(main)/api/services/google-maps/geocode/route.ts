import { NextResponse } from "next/server";
import { geocodeLocation } from "@/lib/geospatial/geocoder";

export async function POST(request: Request) {
  let address = "";
  let limit = 5;
  try {
    const body = (await request.json()) as { address?: string; limit?: number };
    address = body.address?.trim() ?? "";
    if (typeof body.limit === "number") limit = body.limit;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!address) {
    return NextResponse.json({ error: "Address is required" }, { status: 400 });
  }

  const origin =
    request.headers.get("origin") ||
    (process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : process.env.BASE_URL || "http://localhost:3000");

  try {
    const places = await geocodeLocation(address, { origin, limit });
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
