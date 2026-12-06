import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { flushSupabaseSyncs, upsertUserIntegration } from "@/lib/backend/store";
import { computeAccessTokenCookieMaxAge } from "@/lib/integrations/oauth";

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(req: NextRequest) {
  const ctx = await resolveRequestContext(req);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthenticated!" }, { status: 401 });
  }

  const { searchParams, origin } = new URL(req.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state") ?? "";
  const expectedState = req.cookies.get("arcgis_oauth_state")?.value ?? "";

  if (!expectedState || !safeCompare(state, expectedState)) {
    return NextResponse.json(
      { error: "Invalid or missing OAuth state parameter" },
      { status: 400 }
    );
  }

  if (!code) {
    return NextResponse.json(
      { error: "Authorization code is missing" },
      { status: 400 }
    );
  }

  const clientId = process.env.ARCGIS_CLIENT_ID || process.env.ESRI_CLIENT_ID;
  const clientSecret =
    process.env.ARCGIS_CLIENT_SECRET || process.env.ESRI_CLIENT_SECRET;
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

  const params = new URLSearchParams();
  params.append("client_id", clientId);
  params.append("client_secret", clientSecret);
  params.append("grant_type", "authorization_code");
  params.append("code", code);
  params.append("redirect_uri", redirectUri);
  params.append("f", "json");

  try {
    const tokenResponse = await fetch(
      "https://www.arcgis.com/sharing/rest/oauth2/token",
      {
        method: "POST",
        body: params,
        signal: AbortSignal.timeout(15_000),
      }
    );

    const tokenData = await tokenResponse.json();
    if (tokenData.error || !tokenData.access_token) {
      throw new Error(tokenData.error?.message || "Missing ArcGIS access token");
    }

    const accountLabel =
      typeof tokenData.username === "string" && tokenData.username.trim()
        ? `${tokenData.username.trim()} (ArcGIS Online)`
        : ctx.email;

    upsertUserIntegration(ctx.userId, "arcgis_online", true, accountLabel);
    await flushSupabaseSyncs();

    const response = NextResponse.redirect(
      `${origin}/integrations?connected=arcgis_online`
    );

    response.cookies.delete("arcgis_oauth_state");
    response.cookies.set("arcgis_access_token", tokenData.access_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: computeAccessTokenCookieMaxAge(Number(tokenData.expires_in) || 1800),
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("Error during OAuth2 callback:", error);
    return NextResponse.json(
      { error: "Failed to exchange authorization code for token" },
      { status: 500 }
    );
  }
}
