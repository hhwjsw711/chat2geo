import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { listUserIntegrations } from "@/lib/backend/store";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const apps = listUserIntegrations(ctx.userId)
    .filter((i) => i.connected)
    .map((i) => ({
      id: i.provider,
      name:
        i.provider === "arcgis_online"
          ? "ArcGIS Online"
          : i.provider === "google_drive"
            ? "Google Drive"
            : "Microsoft OneDrive",
      accountLabel: i.accountLabel ?? null,
      connectedAt: i.connectedAt ?? i.updatedAt,
    }));

  return NextResponse.json({ apps });
}
