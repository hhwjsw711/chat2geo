import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { listOneDriveFiles, uploadFileToOneDrive } from "@/lib/integrations/oauth";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const cookieStore = await cookies();
  const accessToken = cookieStore.get("onedrive_access_token")?.value;
  if (!accessToken) {
    return NextResponse.json(
      { error: "Microsoft OneDrive is not connected for this session.", code: "OAUTH_REQUIRED" },
      { status: 401 }
    );
  }

  try {
    const files = await listOneDriveFiles(accessToken);
    return NextResponse.json({ provider: "microsoft-onedrive", files });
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

  const cookieStore = await cookies();
  const accessToken = cookieStore.get("onedrive_access_token")?.value;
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
    return NextResponse.json({ provider: "microsoft-onedrive", file }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to export file to OneDrive" },
      { status: 502 }
    );
  }
}
