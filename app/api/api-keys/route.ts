import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { flushSupabaseSyncs } from "@/lib/backend/supabase-sync";
import {
  createApiKey,
  getUsageSummary,
  listApiKeys,
  sanitizeApiKeyScopes,
} from "@/lib/backend/store";
import { ALLOWED_API_KEY_SCOPES } from "@/lib/backend/types";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSessionAuth(ctx)) {
    return NextResponse.json(
      { error: "API key management requires an interactive user session" },
      { status: 403 }
    );
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const keys = listApiKeys(ctx.userId).map((k) => ({
    id: k.id,
    name: k.name,
    keyPrefix: k.keyPrefix,
    scopes: k.scopes,
    requestCount: k.requestCount,
    lastUsedAt: k.lastUsedAt ?? null,
    expiresAt: k.expiresAt ?? null,
    revokedAt: k.revokedAt ?? null,
    createdAt: k.createdAt,
  }));
  const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier, {
    licenseStart: ctx.licenseStart,
    licenseEnd: ctx.licenseEnd,
  });

  return NextResponse.json({
    apiKeys: keys,
    availableScopes: ALLOWED_API_KEY_SCOPES,
    stats: {
      totalKeys: keys.length,
      activeKeys: keys.filter(
        (k) =>
          !k.revokedAt &&
          !(k.expiresAt && Date.parse(k.expiresAt) <= Date.now())
      ).length,
      totalRequests: usage.apiRequestsCount,
      mcpEndpoint: "/api/mcp",
    },
  });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSessionAuth(ctx)) {
    return NextResponse.json(
      { error: "API keys cannot be created using another API key" },
      { status: 403 }
    );
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier, {
    licenseStart: ctx.licenseStart,
    licenseEnd: ctx.licenseEnd,
  });
  if (ctx.role !== "ADMIN" && usage.plan === "Trial") {
    return NextResponse.json(
      {
        error:
          "API keys are not available on the Trial plan. Upgrade to Essentials or higher.",
        code: "PLAN_UPGRADE_REQUIRED",
      },
      { status: 403 }
    );
  }

  let body: { name?: string; scopes?: string[]; expiresAt?: string | null; expiresInDays?: number | null };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.name?.trim()) {
    return NextResponse.json(
      { error: "API key name is required" },
      { status: 400 }
    );
  }

  let expiresAt: string | null = null;
  if (typeof body.expiresAt === "string" && body.expiresAt.trim()) {
    const parsed = Date.parse(body.expiresAt);
    if (!Number.isFinite(parsed) || parsed <= Date.now()) {
      return NextResponse.json(
        { error: "expiresAt must be a valid future ISO timestamp" },
        { status: 400 }
      );
    }
    expiresAt = new Date(parsed).toISOString();
  } else if (typeof body.expiresInDays === "number" && body.expiresInDays > 0) {
    const days = Math.min(3650, Math.max(1, Math.floor(body.expiresInDays)));
    expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
  }

  const { record, plaintextKey } = createApiKey(ctx.userId, {
    name: body.name.trim().slice(0, 120),
    scopes: sanitizeApiKeyScopes(body.scopes),
    ownerRole: ctx.role,
    ownerTier: ctx.tier,
    expiresAt,
  });
  await flushSupabaseSyncs();

  return NextResponse.json(
    {
      apiKey: {
        id: record.id,
        name: record.name,
        keyPrefix: record.keyPrefix,
        scopes: record.scopes,
        requestCount: record.requestCount,
        lastUsedAt: record.lastUsedAt,
        expiresAt: record.expiresAt ?? null,
        revokedAt: record.revokedAt,
        createdAt: record.createdAt,
      },
      plaintextKey,
    },
    { status: 201 }
  );
}
