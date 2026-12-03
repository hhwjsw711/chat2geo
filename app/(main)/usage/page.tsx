"use client";

import React from "react";
import Link from "next/link";
import { CalendarDateIcon } from "@/components/icons/georetina-icons";
import { useButtonsStore } from "@/stores/use-buttons-store";
import { useUserStore } from "@/stores/use-user-profile-store";

function formatShortMonthDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y || 2026, (m || 12) - 1, d || 3);
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
    }).format(date);
  } catch {
    return iso;
  }
}

function formatFullDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y || 2026, (m || 12) - 1, d || 3);
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(date);
  } catch {
    return iso;
  }
}

export default function UsagePage() {
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const licenseStart = useUserStore((s) => s.licenseStartDate) || "2026-12-03";
  const licenseEnd = useUserStore((s) => s.licenseEndDate) || "2026-12-17";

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
          <h1 className="text-2xl text-foreground font-bold mb-2">
            Usage &amp; Plan Details
          </h1>
          <p className="text-muted-foreground text-sm mb-4">
            Monitor your usage and plan limits across all features
          </p>
          <div
            data-orientation="horizontal"
            role="none"
            className="shrink-0 h-px w-full mt-1 mb-3 bg-border"
          />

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
                      essentials Plan
                    </span>
                  </div>
                  <div className="inline-flex shrink-0 items-center rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-semibold tracking-wide text-blue-600 dark:text-blue-300">
                    Trial
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 divide-y md:divide-y-0 md:divide-x divide-[hsl(var(--sidebar-border))]">
                <div className="md:pr-6 pb-4 md:pb-0">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-2">
                    Trial Period
                  </div>
                  <div className="text-lg font-semibold text-foreground mb-2">
                    15 days remaining
                  </div>
                  <div className="w-full bg-foreground/10 rounded-full h-2">
                    <div
                      className="bg-foreground rounded-full h-full transition-all duration-300 ease-in-out"
                      style={{ width: "1%" }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground mt-2">
                    <span suppressHydrationWarning>
                      {formatShortMonthDay(licenseStart)}
                    </span>
                    <span suppressHydrationWarning>
                      {formatShortMonthDay(licenseEnd)}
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
                    <div
                      suppressHydrationWarning
                      className="text-lg font-semibold text-foreground"
                    >
                      {formatFullDate(licenseStart)}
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
                    <div
                      suppressHydrationWarning
                      className="text-lg font-semibold text-foreground"
                    >
                      {formatFullDate(licenseEnd)}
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
                      0%
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    0 of 10 credits
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="w-full bg-foreground/10 rounded-full h-2">
                      <div
                        className="bg-foreground rounded-full h-full transition-all duration-300 ease-in-out"
                        style={{ width: "0%" }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span>10 remaining</span>
                    </div>
                    <Link
                      href="/billing/renew"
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
                      0%
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    0 of 10
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="w-full bg-foreground/10 rounded-full h-2">
                      <div
                        className="bg-foreground rounded-full h-full transition-all duration-300 ease-in-out"
                        style={{ width: "0%" }}
                      />
                    </div>
                    <div className="mt-2 text-[11px] text-muted-foreground">
                      10 remaining
                    </div>
                  </div>
                </div>

                {/* 3. Export credits (Not Available) */}
                <div className="flex h-full flex-col rounded-xl border border-[hsl(var(--sidebar-border))] bg-background/30 p-4 opacity-60">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 truncate text-sm font-medium text-muted-foreground">
                      Export credits
                    </h3>
                    <div className="inline-flex items-center rounded-full font-semibold border border-border bg-secondary text-secondary-foreground shrink-0 px-2 py-0.5 text-[10px]">
                      Not Available
                    </div>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    0 credits of 0 credits
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="w-full bg-foreground/10 rounded-full h-2">
                      <div
                        className="bg-muted-foreground/40 rounded-full h-full transition-all duration-300 ease-in-out"
                        style={{ width: "0%" }}
                      />
                    </div>
                    <div className="mt-2 text-[11px] text-muted-foreground">
                      Not available on your plan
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
                      0%
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    0 GB of 0.25 GB
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="w-full bg-foreground/10 rounded-full h-2">
                      <div
                        className="bg-foreground rounded-full h-full transition-all duration-300 ease-in-out"
                        style={{ width: "0%" }}
                      />
                    </div>
                    <div className="mt-2 text-[11px] text-muted-foreground">
                      0.25 GB remaining
                    </div>
                  </div>
                </div>

                {/* 5. Knowledge-base documents (Not Available) */}
                <div className="flex h-full flex-col rounded-xl border border-[hsl(var(--sidebar-border))] bg-background/30 p-4 opacity-60">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 truncate text-sm font-medium text-muted-foreground">
                      Knowledge-base documents
                    </h3>
                    <div className="inline-flex items-center rounded-full font-semibold border border-border bg-secondary text-secondary-foreground shrink-0 px-2 py-0.5 text-[10px]">
                      Not Available
                    </div>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    0 of 0
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="w-full bg-foreground/10 rounded-full h-2">
                      <div
                        className="bg-muted-foreground/40 rounded-full h-full transition-all duration-300 ease-in-out"
                        style={{ width: "0%" }}
                      />
                    </div>
                    <div className="mt-2 text-[11px] text-muted-foreground">
                      Not available on your plan
                    </div>
                  </div>
                </div>

                {/* 6. Chat shares (Not Available) */}
                <div className="flex h-full flex-col rounded-xl border border-[hsl(var(--sidebar-border))] bg-background/30 p-4 opacity-60">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 truncate text-sm font-medium text-muted-foreground">
                      Chat shares
                    </h3>
                    <div className="inline-flex items-center rounded-full font-semibold border border-border bg-secondary text-secondary-foreground shrink-0 px-2 py-0.5 text-[10px]">
                      Not Available
                    </div>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    0 of 0
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="w-full bg-foreground/10 rounded-full h-2">
                      <div
                        className="bg-muted-foreground/40 rounded-full h-full transition-all duration-300 ease-in-out"
                        style={{ width: "0%" }}
                      />
                    </div>
                    <div className="mt-2 text-[11px] text-muted-foreground">
                      Not available on your plan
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
                <div className="flex justify-between items-center py-2.5 border-b border-[hsl(var(--sidebar-border))] last:border-0">
                  <span className="text-sm text-muted-foreground">
                    Max analysis area
                  </span>
                  <span className="text-sm font-semibold text-foreground tabular-nums">
                    20 km²
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div aria-hidden="true" className="shrink-0 h-10" />
        </div>
      </div>
    </main>
  );
}
