import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import {
  getOneDriveOAuthConfig,
  listOneDriveFiles,
  type OAuthTokenResponse,
  refreshOAuthAccessToken,
  uploadFileToOneDrive,
} from "@/lib/integrations/oauth";

async function resolveOneDriveAccessToken(request: Request): Promise<{
  accessToken: string | null;
  refreshed?: OAuthTokenResponse;
}> {
  const cookieStore = await cookies();
  const existing = cookieStore.get("onedrive_access_token")?.value;
  if (existing) return { accessToken: existing };

  const refreshToken = cookieStore.get("onedrive_refresh_token")?.value;
  if (!refreshToken) return { accessToken: null };

  const config = getOneDriveOAuthConfig(new URL(request.url).origin);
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
  response.cookies.set("onedrive_access_token", refreshed.access_token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.max(300, Number(refreshed.expires_in ?? 3600)),
  });
  if (refreshed.refresh_token) {
    response.cookies.set("onedrive_refresh_token", refreshed.refresh_token, {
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

  const { accessToken, refreshed } = await resolveOneDriveAccessToken(request);
  if (!accessToken) {
    return NextResponse.json(
      { error: "Microsoft OneDrive is not connected for this session.", code: "OAUTH_REQUIRED" },
      { status: 401 }
    );
  }

  try {
    const files = await listOneDriveFiles(accessToken);
    return applyRefreshedCookies(
      NextResponse.json({ provider: "microsoft-onedrive", files }),
      refreshed
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list OneDrive files" },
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

  const { accessToken, refreshed } = await resolveOneDriveAccessToken(request);
  if (!accessToken) {
    return NextResponse.json(
      { error: "Microsoft OneDrive is not connected for this session.", code: "OAUTH_REQUIRED" },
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
    const file = await uploadFileToOneDrive(accessToken, {
      name: body.name.trim(),
      mimeType: body.mimeType || "application/geo+json",
      content: body.content,
    });
    return applyRefreshedCookies(
      NextResponse.json({ provider: "microsoft-onedrive", file }, { status: 201 }),
      refreshed
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to export file to OneDrive" },
      { status: 502 }
    );
  }
}
