import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import {
  flushSupabaseSyncs,
  listUserIntegrations,
  upsertUserIntegration,
} from "@/lib/backend/store";
import type { BackendIntegrationRecord } from "@/lib/backend/types";

const VALID_PROVIDERS = new Set<BackendIntegrationRecord["provider"]>([
  "google_drive",
  "onedrive",
  "arcgis_online",
]);

function isProviderOAuthConfigured(provider: BackendIntegrationRecord["provider"]): boolean {
  if (provider === "arcgis_online") {
    return Boolean(
      (process.env.ARCGIS_CLIENT_ID || process.env.ESRI_CLIENT_ID) &&
        (process.env.ARCGIS_CLIENT_SECRET || process.env.ESRI_CLIENT_SECRET)
    );
  }
  // Google Drive and OneDrive OAuth handlers are not included in this self-hosted edition.
  return false;
}

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Session authentication required" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const cookieStore = await cookies();
  const hasArcgisCookie = Boolean(cookieStore.get("arcgis_access_token")?.value);

  const items = listUserIntegrations(ctx.userId).map((item) => {
    const oauthReady = isProviderOAuthConfigured(item.provider);
    if (item.provider === "arcgis_online") {
      return {
        ...item,
        connected: Boolean(item.connected && (hasArcgisCookie || oauthReady)),
        accountLabel:
          item.accountLabel || (hasArcgisCookie ? "ArcGIS Online OAuth" : undefined),
        oauthReady,
        oauthConfigured: oauthReady,
      };
    }
    return {
      ...item,
      connected: false,
      oauthReady: false,
      oauthConfigured: false,
    };
  });

  return NextResponse.json({ integrations: items });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Session authentication required" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  let body: {
    provider?: string;
    connected?: boolean;
    accountLabel?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const provider = body.provider as BackendIntegrationRecord["provider"];
  if (!VALID_PROVIDERS.has(provider)) {
    return NextResponse.json(
      { error: "Invalid integration provider" },
      { status: 400 }
    );
  }

  const connected = Boolean(body.connected);
  if (connected) {
    if (provider === "arcgis_online" && isProviderOAuthConfigured(provider)) {
      return NextResponse.json(
        {
          error:
            "Connections must be established through the ArcGIS Online OAuth flow (/api/auth/esri/authorize).",
          code: "OAUTH_FLOW_REQUIRED",
        },
        { status: 400 }
      );
    }
    return NextResponse.json(
      {
        error: `OAuth connector for ${provider} is not configured on this server.`,
        code: "OAUTH_NOT_CONFIGURED",
      },
      { status: 501 }
    );
  }

  if (provider === "arcgis_online") {
    (await cookies()).delete("arcgis_access_token");
  }

  const updated = upsertUserIntegration(
    ctx.userId,
    provider,
    false,
    undefined
  );
  await flushSupabaseSyncs();

  return NextResponse.json({ integration: updated });
}
