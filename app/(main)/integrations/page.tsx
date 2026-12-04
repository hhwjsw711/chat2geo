"use client";

import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  CheckCircleIcon,
  CircleXIcon,
} from "@/components/icons/georetina-icons";
import { useButtonsStore } from "@/stores/use-buttons-store";
import {
  type IntegrationStatusItem,
  useWorkspaceStore,
} from "@/stores/use-workspace-store";

interface IntegrationProvider {
  id: IntegrationStatusItem["provider"];
  name: string;
  description: string;
  logo: string;
}

const PROVIDERS: IntegrationProvider[] = [
  {
    id: "arcgis_online",
    name: "ArcGIS Online",
    description:
      "Import ArcGIS layers and export GeoRetina AI layers to ArcGIS Online.",
    logo: "/vendors-logos/arcgis-online.svg",
  },
  {
    id: "google_drive",
    name: "Google Drive",
    description:
      "Import selected geospatial files and export layers, drafted reports or analysis files to Drive.",
    logo: "/vendors-logos/google-drive.svg",
  },
  {
    id: "onedrive",
    name: "Microsoft OneDrive",
    description:
      "Import geospatial files and export layers, reports or analysis files to OneDrive and SharePoint.",
    logo: "/vendors-logos/microsoft-onedrive.svg",
  },
];

export default function IntegrationsPage() {
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const integrations = useWorkspaceStore((s) => s.integrations);
  const hydrateIntegrationsFromServer = useWorkspaceStore(
    (s) => s.hydrateIntegrationsFromServer
  );
  const setIntegrationState = useWorkspaceStore((s) => s.setIntegrationState);
  const [busyProvider, setBusyProvider] = useState<string | null>(null);

  useEffect(() => {
    void hydrateIntegrationsFromServer();
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const connectedProvider = params.get("connected");
      const errorMsg = params.get("error");
      if (connectedProvider === "arcgis_online") {
        toast.success("Connected to ArcGIS Online via OAuth");
        params.delete("connected");
        const nextUrl = `${window.location.pathname}${
          params.toString() ? `?${params.toString()}` : ""
        }`;
        window.history.replaceState({}, "", nextUrl);
      } else if (errorMsg) {
        toast.error(errorMsg);
        params.delete("error");
        const nextUrl = `${window.location.pathname}${
          params.toString() ? `?${params.toString()}` : ""
        }`;
        window.history.replaceState({}, "", nextUrl);
      }
    }
  }, [hydrateIntegrationsFromServer]);

  const toggleConnect = async (provider: IntegrationProvider) => {
    const current = integrations[provider.id];
    const isConnected = Boolean(current?.connected);

    // If ArcGIS Online OAuth is configured on server and we are connecting, launch real OAuth flow
    if (!isConnected && provider.id === "arcgis_online" && current?.oauthReady) {
      window.location.href = "/api/auth/esri/authorize";
      return;
    }

    if (!isConnected) {
      if (provider.id === "arcgis_online") {
        toast.error(
          "ArcGIS Online OAuth is not configured on this server. Set ARCGIS_CLIENT_ID & ARCGIS_CLIENT_SECRET in environment variables to enable live connection."
        );
      } else {
        toast.error(
          `${provider.name} OAuth connector is not available in this self-hosted edition. Export files locally (HTML / GeoJSON / GeoTIFF) instead.`
        );
      }
      return;
    }

    setBusyProvider(provider.id);
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: provider.id,
          connected: !isConnected,
        }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        toast.error(errData.error || `Failed to update ${provider.name}`);
        return;
      }
      const data = (await res.json()) as {
        integration?: IntegrationStatusItem;
      };
      const nextItem: IntegrationStatusItem = data.integration ?? {
        provider: provider.id,
        connected: !isConnected,
      };
      setIntegrationState(provider.id, {
        ...nextItem,
        oauthReady: current?.oauthReady,
      });
      toast.success(
        nextItem.connected
          ? `Connected to ${provider.name}`
          : `Disconnected from ${provider.name}`
      );
    } finally {
      setBusyProvider(null);
    }
  };

  return (
    <section
      className="flex h-screen min-w-0 grow flex-col overflow-y-auto text-foreground transition-all duration-300"
      style={{
        backgroundColor: "hsl(var(--background-chat-area))",
        marginLeft: isSidebarCollapsed
          ? "var(--sidebar-collapsed-width)"
          : "var(--sidebar-expanded-width)",
      }}
    >
      <div className="container mx-auto flex min-h-full max-w-6xl flex-col px-6 pt-10 pb-12">
        <section>
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-2xl text-foreground font-bold mb-2">
                Integrations
              </h1>
              <p className="text-muted-foreground text-sm mb-4">
                Connect your preferred services and data sources
              </p>
            </div>
          </div>
          <div
            data-orientation="horizontal"
            role="none"
            className="shrink-0 h-px w-full mt-1 mb-3 bg-border"
          />
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {PROVIDERS.map((provider) => {
            const state = integrations[provider.id];
            const isConnected = Boolean(state?.connected);
            const oauthReady = Boolean(state?.oauthReady);
            const isBusy = busyProvider === provider.id;
            return (
              <div
                key={provider.id}
                className="rounded-lg p-6 transition-colors hover:shadow-md flex flex-col h-full"
                style={{
                  backgroundColor: "hsl(var(--background-sidebar))",
                  border: "1px solid hsl(var(--sidebar-border))",
                }}
              >
                <div className="flex flex-col items-center text-center flex-1">
                  <div className="w-16 h-16 flex items-center justify-center mb-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      alt={provider.name}
                      loading="lazy"
                      width={64}
                      height={64}
                      decoding="async"
                      className="max-w-full max-h-full object-contain"
                      src={provider.logo}
                    />
                  </div>
                  <div className="flex-1 mb-4">
                    <h3 className="font-semibold mb-2">{provider.name}</h3>
                    <p className="text-sm text-muted-foreground">
                      {provider.description}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-center gap-3 mt-auto">
                  <span className="flex items-center text-sm mr-3">
                    {isConnected ? (
                      <>
                        <CheckCircleIcon
                          size={16}
                          strokeWidth={1.5}
                          className="text-emerald-600 dark:text-emerald-400 mr-2"
                        />
                        <span className="text-emerald-600 dark:text-emerald-400">
                          Connected
                          {state?.accountLabel ? ` · ${state.accountLabel}` : ""}
                        </span>
                      </>
                    ) : (
                      <>
                        <CircleXIcon
                          size={16}
                          strokeWidth={1.5}
                          className="text-muted-foreground mr-2"
                        />
                        <span className="text-muted-foreground">
                          {oauthReady ? "Not connected" : "OAuth credentials required"}
                        </span>
                      </>
                    )}
                  </span>

                  <div className="flex items-center">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => toggleConnect(provider)}
                      className={
                        isConnected
                          ? "cursor-pointer rounded-full border border-border bg-background px-4 py-1.5 text-sm font-medium text-foreground transition-all hover:bg-hover disabled:opacity-50"
                          : oauthReady
                          ? "btn-gradient cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium text-background transition-all disabled:opacity-50"
                          : "cursor-pointer rounded-full border border-border bg-muted/60 px-4 py-1.5 text-sm font-medium text-muted-foreground transition-all hover:bg-muted disabled:opacity-50"
                      }
                    >
                      {isBusy
                        ? "Updating..."
                        : isConnected
                        ? "Disconnect"
                        : oauthReady
                        ? "Connect with OAuth"
                        : "Requires OAuth Setup"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
