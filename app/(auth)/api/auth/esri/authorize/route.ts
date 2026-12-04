import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";

export async function GET(req: NextRequest) {
  const ctx = await resolveRequestContext(req);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthenticated!" }, { status: 401 });
  }

  const clientId = process.env.ARCGIS_CLIENT_ID || process.env.ESRI_CLIENT_ID;
  const clientSecret =
    process.env.ARCGIS_CLIENT_SECRET || process.env.ESRI_CLIENT_SECRET;
  const origin = new URL(req.url).origin;
  const redirectUri =
    process.env.ARCGIS_REDIRECT_URI ||
    process.env.ESRI_REDIRECT_URI ||
    `${origin}/api/auth/esri/callback`;

  if (!clientId || !clientSecret) {
    return NextResponse.json(
      { error: "ArcGIS Online OAuth is not configured on this server." },
      { status: 503 }
    );
  }

  const state = crypto.randomBytes(24).toString("hex");
  const authorizationUrl =
    `https://www.arcgis.com/sharing/rest/oauth2/authorize` +
    `?client_id=${encodeURIComponent(clientId)}` +
    `&response_type=code` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&state=${encodeURIComponent(state)}`;

  const response = NextResponse.redirect(authorizationUrl);
  response.cookies.set("arcgis_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  });
  return response;
}
