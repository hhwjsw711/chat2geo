"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDateIcon } from "@/components/icons/georetina-icons";
import { useButtonsStore } from "@/stores/use-buttons-store";
import { useUserStore } from "@/stores/use-user-profile-store";
import type { BackendUsageSummary } from "@/lib/backend/types";
import {
  computeLicensePeriodStats,
  formatBytes,
  formatFullDateUtc,
  formatShortMonthDayUtc,
} from "@/lib/utils/date-format";

function calcPct(used: number, limit: number): number {
  if (limit <= 0) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

function getStorageBadge(mode?: BackendUsageSummary["storageMode"]): {
  label: string;
  backendText: string;
  tone: "emerald" | "amber";
} {
  switch (mode) {
    case "supabase":
      return {
        label: "Live Backend · Supabase",
        backendText: "Supabase PostgreSQL",
        tone: "emerald",
      };
    case "supabase-partial":
      return {
        label: "Live Backend · Supabase (v2 migration pending)",
        backendText: "Supabase + Local Cache",
        tone: "amber",
      };
    case "ephemeral-tmp":
      return {
        label: "Ephemeral Serverless Cache",
        backendText: "Ephemeral Tmp Store",
        tone: "amber",
      };
    default:
      return {
        label: "Live Backend · Self-Hosted Local",
        backendText: "Local JSON Store",
        tone: "emerald",
      };
  }
}

export default function UsagePage() {
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const storeLicenseStart = useUserStore((s) => s.licenseStartDate);
  const storeLicenseEnd = useUserStore((s) => s.licenseEndDate);

  const [usage, setUsage] = useState<BackendUsageSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  const loadUsage = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/v1/usage");
      if (!res.ok) {
        setLoadError(`Unable to load usage telemetry (HTTP ${res.status}).`);
        return;
      }
      const data = (await res.json()) as { usage?: BackendUsageSummary };
      if (data.usage) {
        setUsage(data.usage);
      }
    } catch {
      setLoadError("Network error while loading usage telemetry.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setMounted(true);
    void loadUsage();
  }, []);

  const plan = usage?.plan ?? (isLoading ? "Loading" : "Essentials");
  const normalizedPlan = plan.toLowerCase();
  const isTrialView = normalizedPlan === "trial";
  const licenseStart = usage?.licenseStart || storeLicenseStart || "";
  const licenseEnd = usage?.licenseEnd || storeLicenseEnd || "";

  const periodStats = mounted
    ? computeLicensePeriodStats(licenseStart, licenseEnd)
    : null;

  const analysisUsed = usage?.analysisCreditsUsed ?? 0;
  const analysisLimit = usage?.analysisCreditsLimit ?? 0;
  const analysisPct = calcPct(analysisUsed, analysisLimit);

  const messagesUsed = usage?.messagesUsed ?? 0;
  const messagesLimit = usage?.messagesLimit ?? 0;
  const messagesPct = calcPct(messagesUsed, messagesLimit);

  const exportUsed = usage?.exportCreditsUsed ?? 0;
  const exportLimit = usage?.exportCreditsLimit ?? 0;
  const exportPct = calcPct(exportUsed, exportLimit);
  const exportAvailable = exportLimit > 0;

  const storageBytesUsed = usage?.storageBytesUsed ?? 0;
  const storageLimitBytes = usage?.storageLimitBytes ?? 0;
  const storagePct = calcPct(storageBytesUsed, storageLimitBytes);
  const storageRemainingBytes = Math.max(0, storageLimitBytes - storageBytesUsed);

  const kbUsed = usage?.knowledgeBaseDocsCount ?? 0;
  const kbLimit = usage?.knowledgeBaseDocsLimit ?? 0;
  const kbPct = calcPct(kbUsed, kbLimit);
  const kbAvailable = kbLimit > 0;

  const chatSharesUsed = usage?.chatSharesCount ?? 0;
  const chatSharesLimit = usage?.chatSharesLimit ?? 0;
  const chatSharesPct = calcPct(chatSharesUsed, chatSharesLimit);
  const chatSharesAvailable = chatSharesLimit > 0;

  const apiRequests = usage?.apiRequestsCount ?? 0;
  const apiKeysCount = usage?.apiKeysCount ?? 0;
  const maxAreaSqKm = usage?.maxAreaSqKm ?? 0;
  const storageBadge = getStorageBadge(usage?.storageMode);

  return (
    <main className="min-w-0 grow">
      <div
        className="flex h-screen min-w-0 grow flex-col overflow-y-auto text-foreground transition-all duration-300"
        style={{
          backgroundColor: "hsl(var(--background-chat-area))",
          marginLeft: isSidebarCollapsed
            ? "var(--sidebar-collapsed-width)"
            : "var(--sidebar-expanded-width)",
        }}
      >
        <div className="container mx-auto flex min-h-full max-w-6xl flex-col px-6 pt-10 pb-12">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h1 className="text-2xl text-foreground font-bold">
              Usage &amp; Plan Details
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                storageBadge.tone === "amber"
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  storageBadge.tone === "amber" ? "bg-amber-500" : "bg-emerald-500"
                }`}
              />
              {isLoading ? "Syncing telemetry..." : storageBadge.label}
            </span>
          </div>
          <p className="text-muted-foreground text-sm mb-4">
            Monitor your usage and plan limits across all features
          </p>
          <div
            data-orientation="horizontal"
            role="none"
            className="shrink-0 h-px w-full mt-1 mb-3 bg-border"
          />

          {loadError && (
            <div className="mb-4 flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void loadUsage()}
                className="cursor-pointer rounded-md border border-destructive/40 px-3 py-1 text-xs font-medium hover:bg-destructive/10"
              >
                Retry
              </button>
            </div>
          )}

          {isLoading && !usage ? (
            <div className="space-y-6">
              <div className="h-44 w-full animate-pulse rounded-lg bg-muted/50" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="h-36 animate-pulse rounded-xl bg-muted/50"
                  />
                ))}
              </div>
            </div>
          ) : (
          <div className="space-y-6">
            {/* Subscription Overview Card */}
            <div
              className="rounded-lg p-6"
              style={{
                backgroundColor: "hsl(var(--background-sidebar))",
                border: "1px solid hsl(var(--sidebar-border))",
              }}
            >
              <div className="flex items-center justify-between gap-4 mb-5">
                <div>
                  <h2 className="text-base font-semibold text-foreground">
                    Subscription Overview
                  </h2>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    Your current plan and billing period
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                  <div className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))]">
                    <span className="text-xs font-semibold tracking-wide text-foreground capitalize">
                      {plan} Plan
                    </span>
                  </div>
                  <div className="inline-flex shrink-0 items-center rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-semibold tracking-wide text-blue-600 dark:text-blue-300">
                    {isTrialView ? "Free Trial" : "Active"}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 divide-y md:divide-y-0 md:divide-x divide-[hsl(var(--sidebar-border))]">
                <div className="md:pr-6 pb-4 md:pb-0">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-2">
                    {isTrialView ? "Trial Period" : "Billing Period"}
                  </div>
                  <div className="text-lg font-semibold text-foreground mb-2 tabular-nums">
                    {periodStats
                      ? periodStats.isExpired
                        ? "Period ended"
                        : `${periodStats.daysRemaining} ${
                            periodStats.daysRemaining === 1 ? "day" : "days"
                          } remaining`
                      : "—"}
                  </div>
                  <div className="w-full bg-foreground/10 rounded-full h-2">
                    <div
                      className="bg-foreground rounded-full h-full transition-all duration-300 ease-in-out"
                      style={{
                        width: `${periodStats ? periodStats.elapsedPercent : 0}%`,
                      }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground mt-2 tabular-nums">
                    <span>
                      {formatShortMonthDayUtc(periodStats?.startIso || licenseStart)}
                    </span>
                    <span>
                      {formatShortMonthDayUtc(periodStats?.endIso || licenseEnd)}
                    </span>
                  </div>
                </div>

                <div className="md:px-6 py-4 md:py-0">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-2">
                    License Start
                  </div>
                  <div className="flex items-center gap-2">
                    <CalendarDateIcon
                      size={16}
                      strokeWidth={1.5}
                      className="text-muted-foreground shrink-0"
                    />
                    <div className="text-lg font-semibold text-foreground tabular-nums">
                      {formatFullDateUtc(periodStats?.startIso || licenseStart)}
                    </div>
                  </div>
                </div>

                <div className="md:pl-6 pt-4 md:pt-0">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-2">
                    License End
                  </div>
                  <div className="flex items-center gap-2">
                    <CalendarDateIcon
                      size={16}
                      strokeWidth={1.5}
                      className="text-muted-foreground shrink-0"
                    />
                    <div className="text-lg font-semibold text-foreground tabular-nums">
                      {formatFullDateUtc(periodStats?.endIso || licenseEnd)}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Feature Usage Card */}
            <div
              className="rounded-lg p-6"
              style={{
                backgroundColor: "hsl(var(--background-sidebar))",
                border: "1px solid hsl(var(--sidebar-border))",
              }}
            >
              <div className="mb-5">
                <h2 className="text-base font-semibold text-foreground">
                  Feature Usage
                </h2>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Current usage for this billing period
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:auto-rows-fr lg:grid-cols-3">
                {/* 1. Analysis credits */}
                <div className="flex h-full flex-col rounded-xl border border-[hsl(var(--sidebar-border))] bg-background/30 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 truncate text-sm font-medium text-foreground">
                      Analysis credits
                    </h3>
                    <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                      {analysisPct}%
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {analysisUsed} of {analysisLimit} credits
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="w-full bg-foreground/10 rounded-full h-2">
                      <div
                        className="bg-foreground rounded-full h-full transition-all duration-300 ease-in-out"
                        style={{ width: `${analysisPct}%` }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span>
                        {Math.max(0, analysisLimit - analysisUsed)} remaining
                      </span>
                    </div>
                    <Link
                      href="/billing/analysis-credits"
                      className="mt-3 inline-flex h-8 w-full items-center justify-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                    >
                      Add credits
                    </Link>
                  </div>
                </div>

                {/* 2. Messages */}
                <div className="flex h-full flex-col rounded-xl border border-[hsl(var(--sidebar-border))] bg-background/30 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 truncate text-sm font-medium text-foreground">
                      Messages
                    </h3>
                    <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                      {messagesPct}%
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {messagesUsed} of {messagesLimit}
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="w-full bg-foreground/10 rounded-full h-2">
                      <div
                        className="bg-foreground rounded-full h-full transition-all duration-300 ease-in-out"
                        style={{ width: `${messagesPct}%` }}
                      />
                    </div>
                    <div className="mt-2 text-[11px] text-muted-foreground">
                      {Math.max(0, messagesLimit - messagesUsed)} remaining
                    </div>
                  </div>
                </div>

                {/* 3. Export credits */}
                <div
                  className={`flex h-full flex-col rounded-xl border border-[hsl(var(--sidebar-border))] bg-background/30 p-4 ${
                    exportAvailable ? "" : "opacity-60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3
                      className={`min-w-0 truncate text-sm font-medium ${
                        exportAvailable
                          ? "text-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      Export credits
                    </h3>
                    {exportAvailable ? (
                      <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                        {exportPct}%
                      </span>
                    ) : (
                      <div className="inline-flex items-center rounded-full font-semibold border border-border bg-secondary text-secondary-foreground shrink-0 px-2 py-0.5 text-[10px]">
                        Not Available
                      </div>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {exportUsed} credits of {exportLimit} credits
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="w-full bg-foreground/10 rounded-full h-2">
                      <div
                        className={`${
                          exportAvailable
                            ? "bg-foreground"
                            : "bg-muted-foreground/40"
                        } rounded-full h-full transition-all duration-300 ease-in-out`}
                        style={{ width: `${exportPct}%` }}
                      />
                    </div>
                    <div className="mt-2 text-[11px] text-muted-foreground">
                      {exportAvailable
                        ? `${Math.max(0, exportLimit - exportUsed)} remaining`
                        : "Not available on your plan"}
                    </div>
                  </div>
                </div>

                {/* 4. Cloud storage */}
                <div className="flex h-full flex-col rounded-xl border border-[hsl(var(--sidebar-border))] bg-background/30 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 truncate text-sm font-medium text-foreground">
                      Cloud storage
                    </h3>
                    <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                      {storagePct}%
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {formatBytes(storageBytesUsed)} of{" "}
                    {formatBytes(storageLimitBytes)}
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="w-full bg-foreground/10 rounded-full h-2">
                      <div
                        className="bg-foreground rounded-full h-full transition-all duration-300 ease-in-out"
                        style={{ width: `${storagePct}%` }}
                      />
                    </div>
                    <div className="mt-2 text-[11px] text-muted-foreground">
                      {formatBytes(storageRemainingBytes)} remaining
                    </div>
                  </div>
                </div>

                {/* 5. Knowledge-base documents */}
                <div
                  className={`flex h-full flex-col rounded-xl border border-[hsl(var(--sidebar-border))] bg-background/30 p-4 ${
                    kbAvailable ? "" : "opacity-60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3
                      className={`min-w-0 truncate text-sm font-medium ${
                        kbAvailable ? "text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      Knowledge-base documents
                    </h3>
                    {kbAvailable ? (
                      <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                        {kbPct}%
                      </span>
                    ) : (
                      <div className="inline-flex items-center rounded-full font-semibold border border-border bg-secondary text-secondary-foreground shrink-0 px-2 py-0.5 text-[10px]">
                        Not Available
                      </div>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {kbUsed} of {kbLimit}
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="w-full bg-foreground/10 rounded-full h-2">
                      <div
                        className={`${
                          kbAvailable ? "bg-foreground" : "bg-muted-foreground/40"
                        } rounded-full h-full transition-all duration-300 ease-in-out`}
                        style={{ width: `${kbPct}%` }}
                      />
                    </div>
                    <div className="mt-2 text-[11px] text-muted-foreground">
                      {kbAvailable
                        ? `${Math.max(0, kbLimit - kbUsed)} remaining`
                        : "Not available on your plan"}
                    </div>
                  </div>
                </div>

                {/* 6. Chat shares (restored from GeoRetina harvested DOM) */}
                <div
                  className={`flex h-full flex-col rounded-xl border border-[hsl(var(--sidebar-border))] bg-background/30 p-4 ${
                    chatSharesAvailable ? "" : "opacity-60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3
                      className={`min-w-0 truncate text-sm font-medium ${
                        chatSharesAvailable
                          ? "text-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      Chat shares
                    </h3>
                    {chatSharesAvailable ? (
                      <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                        {chatSharesPct}%
                      </span>
                    ) : (
                      <div className="inline-flex items-center rounded-full font-semibold border border-border bg-secondary text-secondary-foreground shrink-0 px-2 py-0.5 text-[10px]">
                        Not Available
                      </div>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {chatSharesUsed} of {chatSharesLimit} shared reports
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="w-full bg-foreground/10 rounded-full h-2">
                      <div
                        className={`${
                          chatSharesAvailable
                            ? "bg-foreground"
                            : "bg-muted-foreground/40"
                        } rounded-full h-full transition-all duration-300 ease-in-out`}
                        style={{ width: `${chatSharesPct}%` }}
                      />
                    </div>
                    <div className="mt-2 text-[11px] text-muted-foreground">
                      {chatSharesAvailable
                        ? `${Math.max(0, chatSharesLimit - chatSharesUsed)} remaining`
                        : "Not available on your plan"}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Plan Limits Card */}
            <div
              className="rounded-lg p-6"
              style={{
                backgroundColor: "hsl(var(--background-sidebar))",
                border: "1px solid hsl(var(--sidebar-border))",
              }}
            >
              <div className="mb-5">
                <h2 className="text-base font-semibold text-foreground">
                  Plan Limits
                </h2>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Per-operation and maximum limits for your plan
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8">
                <div className="flex justify-between items-center py-2.5 border-b border-[hsl(var(--sidebar-border))]">
                  <span className="text-sm text-muted-foreground">
                    Max analysis area
                  </span>
                  <span className="text-sm font-semibold text-foreground tabular-nums">
                    {maxAreaSqKm.toLocaleString()} km²
                  </span>
                </div>
                <div className="flex justify-between items-center py-2.5 border-b border-[hsl(var(--sidebar-border))]">
                  <span className="text-sm text-muted-foreground">
                    API &amp; MCP requests
                  </span>
                  <span className="text-sm font-semibold text-foreground tabular-nums">
                    {apiRequests} ({apiKeysCount}{" "}
                    {apiKeysCount === 1 ? "key" : "keys"})
                  </span>
                </div>
                <div className="flex justify-between items-center py-2.5 border-b border-[hsl(var(--sidebar-border))]">
                  <span className="text-sm text-muted-foreground">
                    Storage backend
                  </span>
                  <span className="text-sm font-semibold text-foreground">
                    {storageBadge.backendText}
                  </span>
                </div>
                <div className="flex justify-between items-center py-2.5 border-b border-[hsl(var(--sidebar-border))]">
                  <span className="text-sm text-muted-foreground">
                    API keys &amp; MCP management
                  </span>
                  <Link
                    href="/api-keys"
                    className="text-sm font-semibold text-foreground underline-offset-2 hover:underline"
                  >
                    Manage keys
                  </Link>
                </div>
              </div>
            </div>
          </div>
          )}

          <div aria-hidden="true" className="shrink-0 h-10" />
        </div>
      </div>
    </main>
  );
}
