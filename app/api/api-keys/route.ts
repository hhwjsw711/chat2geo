import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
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

  const keys = listApiKeys(ctx.userId).map((k) => ({
    id: k.id,
    name: k.name,
    keyPrefix: k.keyPrefix,
    scopes: k.scopes,
    requestCount: k.requestCount,
    lastUsedAt: k.lastUsedAt ?? null,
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
      activeKeys: keys.filter((k) => !k.revokedAt).length,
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

  let body: { name?: string; scopes?: string[] };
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

  const { record, plaintextKey } = createApiKey(ctx.userId, {
    name: body.name.trim().slice(0, 120),
    scopes: sanitizeApiKeyScopes(body.scopes),
    ownerRole: ctx.role,
    ownerTier: ctx.tier,
  });

  return NextResponse.json(
    {
      apiKey: {
        id: record.id,
        name: record.name,
        keyPrefix: record.keyPrefix,
        scopes: record.scopes,
        requestCount: record.requestCount,
        lastUsedAt: record.lastUsedAt,
        revokedAt: record.revokedAt,
        createdAt: record.createdAt,
      },
      plaintextKey,
    },
    { status: 201 }
  );
}
