import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { flushSupabaseSyncs, upsertUserIntegration } from "@/lib/backend/store";
import {
  computeAccessTokenCookieMaxAge,
  exchangeAuthorizationCode,
  fetchOneDriveAccountEmail,
  getOneDriveOAuthConfig,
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
      `${origin}/integrations?error=${encodeURIComponent(`onedrive_${oauthError}`)}`
    );
  }

  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.redirect(`${origin}/login?next=/integrations`);
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("onedrive_oauth_state")?.value;
  if (!code || !verifyOAuthState(state, expectedState)) {
    return NextResponse.redirect(`${origin}/integrations?error=onedrive_invalid_state`);
  }

  const config = getOneDriveOAuthConfig(origin);
  if (!config) {
    return NextResponse.redirect(`${origin}/integrations?error=onedrive_not_configured`);
  }

  try {
    const token = await exchangeAuthorizationCode(config, code);
    const email = await fetchOneDriveAccountEmail(token.access_token);
    upsertUserIntegration(
      ctx.userId,
      "onedrive",
      true,
      email || "Microsoft OneDrive OAuth"
    );
    await flushSupabaseSyncs();

    const response = NextResponse.redirect(`${origin}/integrations?connected=microsoft-onedrive`);
    response.cookies.delete("onedrive_oauth_state");
    response.cookies.set("onedrive_access_token", token.access_token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: computeAccessTokenCookieMaxAge(token.expires_in),
    });
    if (token.refresh_token) {
      response.cookies.set("onedrive_refresh_token", token.refresh_token, {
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
