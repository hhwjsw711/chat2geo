import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import {
  computeAccessTokenCookieMaxAge,
  executeWithOAuthToken,
  getGoogleDriveOAuthConfig,
  listGoogleDriveFiles,
  type OAuthTokenResponse,
  uploadFileToGoogleDrive,
} from "@/lib/integrations/oauth";

function applyTokenCookies(
  response: NextResponse,
  options: { refreshed?: OAuthTokenResponse; clearAccessToken?: boolean }
): NextResponse {
  if (options.clearAccessToken) {
    response.cookies.delete("google_drive_access_token");
  }
  if (!options.refreshed) return response;
  response.cookies.set("google_drive_access_token", options.refreshed.access_token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: computeAccessTokenCookieMaxAge(options.refreshed.expires_in),
  });
  if (options.refreshed.refresh_token) {
    response.cookies.set("google_drive_refresh_token", options.refreshed.refresh_token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 30 * 86_400,
    });
  }
  return response;
}

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const cookieStore = await cookies();
  const result = await executeWithOAuthToken({
    existingAccessToken: cookieStore.get("google_drive_access_token")?.value,
    refreshToken: cookieStore.get("google_drive_refresh_token")?.value,
    config: getGoogleDriveOAuthConfig(new URL(request.url).origin),
    notConnectedMessage: "Google Drive is not connected for this session.",
    fallbackErrorMessage: "Failed to list Google Drive files",
    run: (token) => listGoogleDriveFiles(token),
  });

  if (!result.ok) {
    return applyTokenCookies(
      NextResponse.json(
        { error: result.error, ...(result.code ? { code: result.code } : {}) },
        { status: result.status }
      ),
      result
    );
  }

  return applyTokenCookies(
    NextResponse.json({ provider: "google-drive", files: result.data }),
    result
  );
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const body = (await request.json().catch(() => null)) as {
    name?: string;
    mimeType?: string;
    content?: string;
  } | null;
  if (!body || typeof body.name !== "string" || !body.name.trim() || typeof body.content !== "string") {
    return NextResponse.json({ error: "name and content are required" }, { status: 400 });
  }

  const filePayload = {
    name: body.name.trim(),
    mimeType: body.mimeType || "application/geo+json",
    content: body.content,
  };

  const cookieStore = await cookies();
  const result = await executeWithOAuthToken({
    existingAccessToken: cookieStore.get("google_drive_access_token")?.value,
    refreshToken: cookieStore.get("google_drive_refresh_token")?.value,
    config: getGoogleDriveOAuthConfig(new URL(request.url).origin),
    notConnectedMessage: "Google Drive is not connected for this session.",
    fallbackErrorMessage: "Failed to export file to Google Drive",
    run: (token) => uploadFileToGoogleDrive(token, filePayload),
  });

  if (!result.ok) {
    return applyTokenCookies(
      NextResponse.json(
        { error: result.error, ...(result.code ? { code: result.code } : {}) },
        { status: result.status }
      ),
      result
    );
  }

  return applyTokenCookies(
    NextResponse.json({ provider: "google-drive", file: result.data }, { status: 201 }),
    result
  );
}
