import { NextRequest, NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";

export async function GET(req: NextRequest) {
  const ctx = await resolveRequestContext(req);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthenticated!" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const accessToken = req.cookies.get("arcgis_access_token")?.value;

  if (!accessToken) {
    return NextResponse.json(
      {
        error: "No access token found. User needs to authenticate with ArcGIS.",
      },
      { status: 401 }
    );
  }

  const encodedToken = encodeURIComponent(accessToken);
  const portalUrl = `https://www.arcgis.com/sharing/rest/portals/self?f=json&token=${encodedToken}`;

  try {
    const portalResponse = await fetch(portalUrl, {
      signal: AbortSignal.timeout(15_000),
    });
    const portalData = await portalResponse.json();

    if (!portalResponse.ok) {
      throw new Error("Failed to fetch organization ID");
    }
    const orgId = typeof portalData.id === "string" ? portalData.id : "";
    if (!orgId) {
      throw new Error("Organization ID not found in portalData");
    }

    const q = encodeURIComponent(`orgid:${orgId} (type:"Feature Service")`);
    const searchUrl = `https://www.arcgis.com/sharing/rest/search?q=${q}&f=json&token=${encodedToken}`;
    const servicesResponse = await fetch(searchUrl, {
      signal: AbortSignal.timeout(15_000),
    });

    if (!servicesResponse.ok) {
      throw new Error(
        `Failed to fetch services from ArcGIS: ${servicesResponse.statusText}`
      );
    }

    const servicesData = await servicesResponse.json();

    return NextResponse.json(servicesData);
  } catch (error) {
    console.error("Error fetching layers or feature services:", error);
    return NextResponse.json(
      { error: "Failed to retrieve services or organization information" },
      { status: 500 }
    );
  }
}
