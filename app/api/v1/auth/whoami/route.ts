import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    user_id: ctx.userId,
    email: ctx.email,
    name: ctx.name,
    role: ctx.role,
    subscription_tier: ctx.tier,
    auth_method: ctx.authMethod,
    api_key_id: ctx.apiKeyId ?? null,
  });
}
