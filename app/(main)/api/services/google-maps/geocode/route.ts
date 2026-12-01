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
    // pass the key's permission check.
    // Prefer the deployment's canonical public URL (VERCEL_URL is injected
    // by Vercel; fall back to the incoming request origin, then BASE_URL).
    // Do NOT rely on new URL(request.url).origin: behind serverless proxies
    // it can resolve to the internal host rather than the public domain.
    const deploymentOrigin = process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : request.headers.get("origin") ||
        (process.env.BASE_URL || "http://localhost:3000");

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Origin: deploymentOrigin,
        Referer: `${deploymentOrigin}/`,
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
    });

    // Read the body as text first: Tianditu (or an intermediate CDN/WAF)
    // may answer with an HTML block page instead of JSON, which would
    // otherwise throw an opaque SyntaxError. Log enough to identify the
    // upstream response, then fail gracefully.
    const rawBody = await response.text();
    let data: TiandituGeocodeResponse;
    try {
      data = JSON.parse(rawBody) as TiandituGeocodeResponse;
    } catch {
      console.error(
        `[geocode] upstream returned non-JSON: HTTP ${response.status}, content-type=${response.headers.get("content-type")}, body[0..200]=${rawBody.slice(0, 200)}`
      );
      return NextResponse.json(
        {
          error:
            "Geocoding upstream returned an unexpected response (HTML block page or gateway error).",
        },
        { status: 502 }
      );
    }

    // Surface the upstream status for observability.
    console.log(
      `[geocode] upstream HTTP ${response.status}, tianditu status=${data.status}, msg=${data.msg}`
    );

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
