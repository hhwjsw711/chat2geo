"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ApiDocBookIcon,
  ApiKeyOutlineIcon,
  ChevronRightIcon,
  PlusIcon,
} from "@/components/icons/georetina-icons";
import { useButtonsStore } from "@/stores/use-buttons-store";

type ApiKeysTab = "management" | "monitoring";

export default function ApiKeysPage() {
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const [activeTab, setActiveTab] = useState<ApiKeysTab>("management");

  const sidebarOffset = isSidebarCollapsed
    ? "var(--sidebar-collapsed-width)"
    : "var(--sidebar-expanded-width)";

  const tabButtonClass =
    "inline-flex cursor-pointer items-center justify-center whitespace-nowrap px-3 py-1.5 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground group/tab gap-1.5 rounded-md border border-transparent data-[state=active]:border-foreground/[0.12] data-[state=active]:shadow-none dark:data-[state=active]:bg-foreground/10 data-[state=inactive]:hover:bg-foreground/5 data-[state=inactive]:hover:text-foreground";

  return (
    <>
      <div
        className="flex flex-col min-h-screen grow transition-all duration-300 text-foreground"
        style={{
          backgroundColor: "hsl(var(--background-chat-area))",
          marginLeft: sidebarOffset,
        }}
      >
        <div className="container mx-auto max-w-6xl flex flex-col pt-10 pb-3 px-6">
          <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h1 className="mb-2 text-2xl font-bold text-foreground">
                API Keys
              </h1>
              <p className="text-sm text-muted-foreground">
                Manage your API keys and monitor usage for GeoRetina AI API v1
              </p>
            </div>
            <Link
              href="/api-keys/docs"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-2 self-start rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <ApiDocBookIcon size={16} strokeWidth={1.5} />
              API documentation
            </Link>
          </div>

          <div
            data-orientation="horizontal"
            role="none"
            className="shrink-0 h-px w-full mt-1 mb-5 bg-border"
          />

          <div
            dir="ltr"
            data-orientation="horizontal"
            className="flex flex-col"
          >
            <div
              role="tablist"
              aria-orientation="horizontal"
              className="inline-flex h-10 items-center justify-center border border-border bg-muted p-1 text-muted-foreground mb-5 self-start rounded-lg"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "management"}
                data-state={activeTab === "management" ? "active" : "inactive"}
                onClick={() => setActiveTab("management")}
                className={tabButtonClass}
              >
                My API Keys
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "monitoring"}
                data-state={activeTab === "monitoring" ? "active" : "inactive"}
                onClick={() => setActiveTab("monitoring")}
                className={tabButtonClass}
              >
                Usage Statistics
              </button>
            </div>

            {activeTab === "management" && (
              <div role="tabpanel" className="mt-0 pb-6">
                <div className="space-y-6">
                  <div
                    className="rounded-lg p-6"
                    style={{
                      backgroundColor: "hsl(var(--background-sidebar))",
                      border: "1px solid hsl(var(--sidebar-border))",
                    }}
                  >
                    <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <h2 className="text-base font-semibold text-foreground">
                          Your API Keys{" "}
                          <span className="font-normal text-muted-foreground">
                            (0)
                          </span>
                        </h2>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          Manage your GeoRetina AI API keys for external
                          integrations
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-center justify-center py-12 text-center">
                      <ApiKeyOutlineIcon
                        size={40}
                        strokeWidth={1.5}
                        className="mb-4 text-muted-foreground"
                      />
                      <h3 className="mb-1 text-base font-semibold text-foreground">
                        No API keys yet
                      </h3>
                      <p className="mb-6 max-w-sm text-sm text-muted-foreground">
                        Create your first API key to start making external API
                        requests to GeoRetina AI.
                      </p>
                      <button
                        type="button"
                        disabled
                        className="btn-gradient inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-background transition-all disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <PlusIcon size={16} strokeWidth={1.5} />
                        Create API Key
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Centered Upgrade Gate Overlay */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="api-keys-upgrade-gate-title"
        className="fixed top-0 right-0 bottom-0 z-50 flex items-center justify-center bg-background/50 backdrop-blur-[2px] transition-all duration-300"
        style={{ left: sidebarOffset }}
      >
        <div className="mx-6 w-full max-w-md rounded-xl border border-border bg-background p-8 text-center shadow-lg">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full btn-gradient text-background">
            <ApiKeyOutlineIcon size={22} strokeWidth={1.5} />
          </div>
          <h2
            id="api-keys-upgrade-gate-title"
            className="mb-2 text-lg font-semibold"
          >
            API keys are not available on your plan
          </h2>
          <p className="mb-6 text-sm text-muted-foreground">
            Automate GeoRetina AI with API access, personal API keys, and
            metered request limits on a paid Pro plan.
          </p>
          <Link
            href="/billing/renew"
            className="btn-gradient inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-background transition-all"
          >
            <span>Upgrade to Pro</span>
            <ChevronRightIcon size={14} strokeWidth={1.5} />
          </Link>
          <div className="mt-3">
            <Link
              href="/api-keys/docs"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <ApiDocBookIcon size={14} strokeWidth={1.5} />
              <span>View API documentation</span>
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
