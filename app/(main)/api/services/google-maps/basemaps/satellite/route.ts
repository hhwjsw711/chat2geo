import { NextRequest, NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";

function parseBoundedInt(raw: string | null, min: number, max: number): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

// Tianditu satellite imagery tiles (img_w layer) — proxied server-side so TIANDITU_KEY is never exposed in redirects
export async function GET(request: NextRequest) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthenticated!" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const z = parseBoundedInt(searchParams.get("z"), 0, 22);
  const maxCoord = z !== null ? Math.pow(2, z) - 1 : 0;
  const x = z !== null ? parseBoundedInt(searchParams.get("x"), 0, maxCoord) : null;
  const y = z !== null ? parseBoundedInt(searchParams.get("y"), 0, maxCoord) : null;

  if (x === null || y === null || z === null) {
    return NextResponse.json(
      { error: "Invalid tile coordinates" },
      { status: 400 }
    );
  }

  const TIANDITU_KEY = process.env.TIANDITU_KEY;
  if (!TIANDITU_KEY) {
    return NextResponse.json(
      { error: "Tianditu API key is not configured" },
      { status: 500 }
    );
  }

  const subdomain = (x + y + z) % 8;
  const tileUrl = `https://t${subdomain}.tianditu.gov.cn/img_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=img&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&tk=${encodeURIComponent(TIANDITU_KEY)}`;

  try {
    const upstream = await fetch(tileUrl, {
      signal: AbortSignal.timeout(8000),
      headers: {
        Referer: process.env.BASE_URL || "https://chat2geo.vercel.app",
      },
    });
    if (!upstream.ok) {
      return NextResponse.json(
        { error: "Upstream tile unavailable" },
        { status: 502 }
      );
    }
    const bytes = await upstream.arrayBuffer();
    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, s-maxage=86400",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to proxy satellite tile" },
      { status: 502 }
    );
  }
}
