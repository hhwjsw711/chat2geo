import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import {
  listUserIntegrations,
  upsertUserIntegration,
} from "@/lib/backend/store";
import type { BackendIntegrationRecord } from "@/lib/backend/types";

const VALID_PROVIDERS = new Set<BackendIntegrationRecord["provider"]>([
  "google_drive",
  "onedrive",
  "arcgis_online",
]);

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cookieStore = await cookies();
  const hasArcgisCookie = Boolean(cookieStore.get("arcgis_access_token")?.value);
  const esriOAuthConfigured = Boolean(
    process.env.ESRI_CLIENT_ID && process.env.ESRI_CLIENT_SECRET
  );

  const items = listUserIntegrations(ctx.userId).map((item) => {
    if (item.provider === "arcgis_online" && hasArcgisCookie) {
      return {
        ...item,
        connected: true,
        accountLabel: item.accountLabel || "ArcGIS Online OAuth",
        oauthReady: esriOAuthConfigured,
      };
    }
    return {
      ...item,
      oauthReady:
        item.provider === "arcgis_online" ? esriOAuthConfigured : false,
    };
  });

  return NextResponse.json({ integrations: items });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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
  if (!connected && provider === "arcgis_online") {
    (await cookies()).delete("arcgis_access_token");
  }

  const updated = upsertUserIntegration(
    ctx.userId,
    provider,
    connected,
    body.accountLabel?.trim() || ctx.email
  );

  return NextResponse.json({ integration: updated });
}
