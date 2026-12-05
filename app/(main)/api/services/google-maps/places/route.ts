import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { autocompletePlaces } from "@/lib/geospatial/geocoder";

export const maxDuration = 15;

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    !hasScope(ctx, "roi:read") &&
    !hasScope(ctx, "chats:read") &&
    !hasScope(ctx, "read")
  ) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(`${ctx.userId}:places`, 120);
  if (rateLimited) return rateLimited;

  let input = "";
  let limit = 6;
  let language: string | undefined;
  try {
    const body = (await request.json()) as {
      input?: string;
      query?: string;
      limit?: number;
      language?: string;
    };
    input = (body.input ?? body.query ?? "").trim();
    if (typeof body.limit === "number") {
      limit = Math.min(8, Math.max(1, Math.floor(body.limit)));
    }
    if (typeof body.language === "string" && body.language.trim()) {
      language = body.language.trim().slice(0, 16);
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!input || input.length > 240) {
    return NextResponse.json({ suggestions: [] }, { status: 200 });
  }

  try {
    const suggestions = await autocompletePlaces(input, { limit, language });
    return NextResponse.json({ suggestions });
  } catch (error) {
    console.error("[places] error:", error);
    return NextResponse.json(
      { error: "Failed to autocomplete places", suggestions: [] },
      { status: 500 }
    );
  }
}
