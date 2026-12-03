import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { createApiKey, getUsageSummary, listApiKeys } from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
  const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier);

  return NextResponse.json({
    apiKeys: keys,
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
  let body: { name?: string; scopes?: string[] };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.name?.trim()) {
    return NextResponse.json({ error: "API key name is required" }, { status: 400 });
  }

  const { record, plaintextKey } = createApiKey(ctx.userId, {
    name: body.name,
    scopes: body.scopes,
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
