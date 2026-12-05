import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import {
  buildAuthorizeRedirectUrl,
  generateOAuthState,
  getOneDriveOAuthConfig,
} from "@/lib/integrations/oauth";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Interactive session required" }, { status: 401 });
  }

  const origin = new URL(request.url).origin;
  const config = getOneDriveOAuthConfig(origin);
  if (!config) {
    return NextResponse.redirect(
      `${origin}/integrations?error=onedrive_not_configured`
    );
  }

  const state = generateOAuthState();
  const redirectUrl = buildAuthorizeRedirectUrl(config, state);
  const response = NextResponse.redirect(redirectUrl);
  response.cookies.set("onedrive_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return response;
}
