import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import {
  getGoogleDriveOAuthConfig,
  listGoogleDriveFiles,
  type OAuthTokenResponse,
  refreshOAuthAccessToken,
  uploadFileToGoogleDrive,
} from "@/lib/integrations/oauth";

async function resolveGoogleDriveAccessToken(request: Request): Promise<{
  accessToken: string | null;
  refreshed?: OAuthTokenResponse;
}> {
  const cookieStore = await cookies();
  const existing = cookieStore.get("google_drive_access_token")?.value;
  if (existing) return { accessToken: existing };

  const refreshToken = cookieStore.get("google_drive_refresh_token")?.value;
  if (!refreshToken) return { accessToken: null };

  const config = getGoogleDriveOAuthConfig(new URL(request.url).origin);
  if (!config) return { accessToken: null };

  try {
    const refreshed = await refreshOAuthAccessToken(config, refreshToken);
    return { accessToken: refreshed.access_token, refreshed };
  } catch {
    return { accessToken: null };
  }
}

function applyRefreshedCookies(response: NextResponse, refreshed?: OAuthTokenResponse): NextResponse {
  if (!refreshed) return response;
  response.cookies.set("google_drive_access_token", refreshed.access_token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.max(300, Number(refreshed.expires_in ?? 3600)),
  });
  if (refreshed.refresh_token) {
    response.cookies.set("google_drive_refresh_token", refreshed.refresh_token, {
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

  const { accessToken, refreshed } = await resolveGoogleDriveAccessToken(request);
  if (!accessToken) {
    return NextResponse.json(
      { error: "Google Drive is not connected for this session.", code: "OAUTH_REQUIRED" },
      { status: 401 }
    );
  }

  try {
    const files = await listGoogleDriveFiles(accessToken);
    return applyRefreshedCookies(NextResponse.json({ provider: "google-drive", files }), refreshed);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list Google Drive files" },
      { status: 502 }
    );
  }
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const { accessToken, refreshed } = await resolveGoogleDriveAccessToken(request);
  if (!accessToken) {
    return NextResponse.json(
      { error: "Google Drive is not connected for this session.", code: "OAUTH_REQUIRED" },
      { status: 401 }
    );
  }

  const body = (await request.json().catch(() => null)) as {
    name?: string;
    mimeType?: string;
    content?: string;
  } | null;
  if (!body || typeof body.name !== "string" || typeof body.content !== "string") {
    return NextResponse.json({ error: "name and content are required" }, { status: 400 });
  }

  try {
    const file = await uploadFileToGoogleDrive(accessToken, {
      name: body.name.trim(),
      mimeType: body.mimeType || "application/geo+json",
      content: body.content,
    });
    return applyRefreshedCookies(
      NextResponse.json({ provider: "google-drive", file }, { status: 201 }),
      refreshed
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to export file to Google Drive" },
      { status: 502 }
    );
  }
}
