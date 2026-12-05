import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import {
  buildAuthorizeRedirectUrl,
  generateOAuthState,
  getGoogleDriveOAuthConfig,
} from "@/lib/integrations/oauth";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Interactive session required" }, { status: 401 });
  }

  const origin = new URL(request.url).origin;
  const config = getGoogleDriveOAuthConfig(origin);
  if (!config) {
    return NextResponse.redirect(
      `${origin}/integrations?error=google_drive_not_configured`
    );
  }

  const state = generateOAuthState();
  const redirectUrl = buildAuthorizeRedirectUrl(config, state);
  const response = NextResponse.redirect(redirectUrl);
  response.cookies.set("google_drive_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return response;
}
