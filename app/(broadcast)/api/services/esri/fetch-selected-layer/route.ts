import { NextRequest, NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";

const ALLOWED_ARCGIS_HOST = /(^|\.)(arcgis\.com|arcgisonline\.com|esri\.com)$/i;

function validateArcgisLayerUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    if (!ALLOWED_ARCGIS_HOST.test(parsed.hostname)) return null;
    // Strip trailing slashes and disallow query injection in base URL
    if (parsed.search || parsed.hash) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const ctx = await resolveRequestContext(req);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthenticated!" }, { status: 401 });
  }

  const token = req.cookies.get("arcgis_access_token")?.value;
  if (!token) {
    return NextResponse.json(
      { error: "Access token is missing" },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(req.url);
  const rawLayerUrl = searchParams.get("layerUrl");
  if (!rawLayerUrl) {
    return NextResponse.json(
      { error: "Layer URL is missing" },
      { status: 400 }
    );
  }

  const validatedUrl = validateArcgisLayerUrl(rawLayerUrl);
  if (!validatedUrl) {
    return NextResponse.json(
      {
        error:
          "Invalid layerUrl: only HTTPS ArcGIS Online / Esri service endpoints (*.arcgis.com, *.arcgisonline.com, *.esri.com) are permitted.",
      },
      { status: 400 }
    );
  }

  try {
    const cleanBase = validatedUrl.toString().replace(/\/+$/, "");
    const queryUrl = `${cleanBase}/0/query?f=pgeojson&where=1=1`;
    const response = await fetch(queryUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `Failed to import layer: ${response.statusText}` },
        { status: 502 }
      );
    }

    const layerData = await response.json();
    return NextResponse.json(layerData);
  } catch (error) {
    console.error("Error importing AGOL layer:", error);
    return NextResponse.json(
      { error: "Failed to import layer" },
      { status: 500 }
    );
  }
}
