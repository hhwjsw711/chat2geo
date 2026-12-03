"use client";

import React, { useState } from "react";
import toast from "react-hot-toast";
import {
  CheckCircleIcon,
  CircleXIcon,
} from "@/components/icons/georetina-icons";
import { useButtonsStore } from "@/stores/use-buttons-store";

interface IntegrationProvider {
  id: string;
  name: string;
  description: string;
  logo: string;
}

const PROVIDERS: IntegrationProvider[] = [
  {
    id: "arcgis-online",
    name: "ArcGIS Online",
    description:
      "Import ArcGIS layers and export GeoRetina AI layers to ArcGIS Online.",
    logo: "/vendors-logos/arcgis-online.svg",
  },
  {
    id: "google-drive",
    name: "Google Drive",
    description:
      "Import selected geospatial files and export layers, drafted reports or analysis files to Drive.",
    logo: "/vendors-logos/google-drive.svg",
  },
  {
    id: "microsoft-onedrive",
    name: "Microsoft OneDrive",
    description:
      "Import geospatial files and export layers, reports or analysis files to OneDrive and SharePoint.",
    logo: "/vendors-logos/microsoft-onedrive.svg",
  },
];

export default function IntegrationsPage() {
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const [connected, setConnected] = useState<Record<string, boolean>>({});

  const toggleConnect = (provider: IntegrationProvider) => {
    setConnected((prev) => {
      const next = !prev[provider.id];
      toast.success(
        next
          ? `Connected to ${provider.name}`
          : `Disconnected from ${provider.name}`
      );
      return { ...prev, [provider.id]: next };
    });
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
            const isConnected = Boolean(connected[provider.id]);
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
                          Not connected
                        </span>
                      </>
                    )}
                  </span>

                  <div className="flex items-center">
                    <button
                      type="button"
                      onClick={() => toggleConnect(provider)}
                      className={
                        isConnected
                          ? "rounded-full border border-border bg-background px-4 py-1.5 text-sm font-medium text-foreground transition-all hover:bg-hover"
                          : "btn-gradient rounded-full px-4 py-1.5 text-sm font-medium text-background transition-all"
                      }
                    >
                      {isConnected ? "Disconnect" : "Connect"}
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
