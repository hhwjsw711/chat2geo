import { NextRequest, NextResponse } from "next/server";
import {
  fetchBasemapTile,
  isValidBasemapType,
} from "@/lib/geospatial/google-map-tiles";

export const runtime = "nodejs";

function isCrossSiteHotlink(request: NextRequest): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite === "cross-site") {
    return true;
  }
  const referer = request.headers.get("referer");
  const host = request.headers.get("host");
  if (referer && host) {
    try {
      const refUrl = new URL(referer);
      if (refUrl.host !== host && !refUrl.hostname.endsWith("localhost") && refUrl.hostname !== "127.0.0.1") {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ type: string }> }
) {
  if (isCrossSiteHotlink(request)) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const { type } = await context.params;
  if (!isValidBasemapType(type)) {
    return NextResponse.json(
      { error: "Invalid basemap type. Expected satellite, roadmap, or hybrid." },
      { status: 400 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const z = Number.parseInt(sp.get("z") ?? "", 10);
  const x = Number.parseInt(sp.get("x") ?? "", 10);
  const y = Number.parseInt(sp.get("y") ?? "", 10);

  if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y)) {
    return NextResponse.json(
      { error: "Missing or invalid tile coordinates z, x, y." },
      { status: 400 }
    );
  }

  const maxCoord = Math.pow(2, z) - 1;
  if (z < 0 || z > 22 || x < 0 || x > maxCoord || y < 0 || y > maxCoord) {
    return new NextResponse(null, { status: 404 });
  }

  const lang = sp.get("lang");
  const tile = await fetchBasemapTile(type, z, x, y, { language: lang });

  if (tile.status !== 200 || tile.body.byteLength === 0) {
    return new NextResponse(null, {
      status: tile.status === 404 ? 404 : 502,
      headers: {
        "X-Basemap-Provider": tile.provider,
        "Cache-Control": "public, max-age=300",
      },
    });
  }

  return new NextResponse(tile.body, {
    status: 200,
    headers: {
      "Content-Type": tile.contentType,
      "Cache-Control":
        "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
      "X-Basemap-Provider": tile.provider,
    },
  });
}
