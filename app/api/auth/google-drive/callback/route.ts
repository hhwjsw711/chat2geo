import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { flushSupabaseSyncs, upsertUserIntegration } from "@/lib/backend/store";
import {
  computeAccessTokenCookieMaxAge,
  exchangeAuthorizationCode,
  fetchGoogleAccountEmail,
  getGoogleDriveOAuthConfig,
  verifyOAuthState,
} from "@/lib/integrations/oauth";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  if (oauthError) {
    return NextResponse.redirect(
      `${origin}/integrations?error=${encodeURIComponent(`google_drive_${oauthError}`)}`
    );
  }

  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.redirect(`${origin}/login?next=/integrations`);
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("google_drive_oauth_state")?.value;
  if (!code || !verifyOAuthState(state, expectedState)) {
    return NextResponse.redirect(`${origin}/integrations?error=google_drive_invalid_state`);
  }

  const config = getGoogleDriveOAuthConfig(origin);
  if (!config) {
    return NextResponse.redirect(`${origin}/integrations?error=google_drive_not_configured`);
  }

  try {
    const token = await exchangeAuthorizationCode(config, code);
    const email = await fetchGoogleAccountEmail(token.access_token);
    upsertUserIntegration(
      ctx.userId,
      "google_drive",
      true,
      email || "Google Drive OAuth"
    );
    await flushSupabaseSyncs();

    const response = NextResponse.redirect(`${origin}/integrations?connected=google-drive`);
    response.cookies.delete("google_drive_oauth_state");
    response.cookies.set("google_drive_access_token", token.access_token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: computeAccessTokenCookieMaxAge(token.expires_in),
    });
    if (token.refresh_token) {
      response.cookies.set("google_drive_refresh_token", token.refresh_token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 30 * 86_400,
      });
    }
    return response;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "oauth_exchange_failed";
    return NextResponse.redirect(
      `${origin}/integrations?error=${encodeURIComponent(msg)}`
    );
  }
}
