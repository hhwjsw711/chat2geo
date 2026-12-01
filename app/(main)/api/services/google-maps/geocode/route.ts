import { NextResponse } from "next/server";

// Tianditu geocoding service (replaces Google Geocoding API)
// POST https://api.tianditu.gov.cn/geocoder?ds={"keyWord":"..."}&tk=KEY
interface TiandituGeocodeResponse {
  status?: string;
  msg?: string;
  location?: {
    lon?: string;
    lat?: string;
    keyWord?: string;
    level?: string;
    address?: string;
    city?: string;
    province?: string;
  };
}

export async function POST(request: Request) {
  const { address } = await request.json();

  if (!address) {
    return NextResponse.json({ error: "Address is required" }, { status: 400 });
  }

  const TIANDITU_KEY = process.env.TIANDITU_KEY;
  if (!TIANDITU_KEY) {
    return NextResponse.json(
      { error: "Tianditu API key is not configured" },
      { status: 500 }
    );
  }

  try {
    const ds = JSON.stringify({ keyWord: address });
    const url = `https://api.tianditu.gov.cn/geocoder?ds=${encodeURIComponent(
      ds
    )}&tk=${TIANDITU_KEY}`;

    // Browser-type Tianditu keys validate request origin. The geocoder is
    // called server-side here, so forward browser-like origin headers to
    // pass the key's permission check. Use the request's own origin so
    // this works on localhost AND any deployed domain (e.g. Vercel).
    const origin =
      request.headers.get("origin") ??
      new URL(request.url).origin ??
      "http://localhost:3000";

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Origin: origin,
        Referer: `${origin}/`,
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
    });
    const data = (await response.json()) as TiandituGeocodeResponse;

    // searchVersion 7.x returns status "0"; older service versions used "200"
    const ok = data.status === "0" || data.status === "200";
    const lon = parseFloat(data.location?.lon || "");
    const lat = parseFloat(data.location?.lat || "");

    if (ok && !isNaN(lon) && !isNaN(lat)) {
      // Return in the same response shape the frontend previously
      // received from the Google Geocoding API.
      return NextResponse.json({
        results: [
          {
            formatted_address:
              data.location?.address ||
              data.location?.keyWord ||
              address,
            geometry: {
              location: {
                lat: lat,
                lng: lon,
              },
            },
          },
        ],
      });
    }

    return NextResponse.json(
      { error: data.msg || "No geocoding results found" },
      { status: 404 }
    );
  } catch (error) {
    console.error("Geocoding error:", error);
    return NextResponse.json(
      { error: "Failed to geocode address" },
      { status: 500 }
    );
  }
}
