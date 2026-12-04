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

  const PROVIDER_META: Record<
    BackendIntegrationRecord["provider"],
    {
      id: string;
      name: string;
      shortName: string;
      description: string;
      category: "gis" | "storage";
      icon: string;
      capabilities: string[];
    }
  > = {
    arcgis_online: {
      id: "arcgis",
      name: "ArcGIS Online",
      shortName: "ArcGIS",
      description:
        "Import ArcGIS layers and export GeoRetina AI layers to ArcGIS Online.",
      category: "gis",
      icon: "/vendors-logos/arcgis-online.svg",
      capabilities: ["vector:import", "vector:export", "raster:export"],
    },
    google_drive: {
      id: "google-drive",
      name: "Google Drive",
      shortName: "Drive",
      description:
        "Import selected geospatial files and export layers, drafted reports or analysis files to Drive.",
      category: "storage",
      icon: "/vendors-logos/google-drive.svg",
      capabilities: [
        "vector:import",
        "vector:export",
        "raster:export",
        "report:export",
        "file:export",
      ],
    },
    onedrive: {
      id: "microsoft-onedrive",
      name: "Microsoft OneDrive",
      shortName: "OneDrive",
      description:
        "Import geospatial files and export layers, reports or analysis files to OneDrive and SharePoint.",
      category: "storage",
      icon: "/vendors-logos/microsoft-onedrive.svg",
      capabilities: [
        "vector:import",
        "vector:export",
        "raster:export",
        "report:export",
        "file:export",
      ],
    },
  };

  const providers = (
    ["arcgis_online", "google_drive", "onedrive"] as const
  ).map((key) => {
    const meta = PROVIDER_META[key];
    const match = items.find((item) => item.provider === key);
    return {
      ...meta,
      connections:
        match?.connected
          ? [
              {
                id: `${meta.id}-default`,
                label: match.accountLabel || meta.name,
                connectedAt: match.connectedAt || match.updatedAt,
              },
            ]
          : [],
    };
  });

  return NextResponse.json({ integrations: items, providers });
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
