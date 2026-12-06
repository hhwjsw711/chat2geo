"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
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
import { formatPlanLabelZh } from "@/lib/utils/plan-labels";

function calcPct(used: number, limit: number): number {
  if (limit <= 0) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

function formatStorageGb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 GB";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb < 0.01) return `${formatBytes(bytes)}`;
  return `${Number(gb.toFixed(2))} GB`;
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
        setLoadError(`无法加载用量数据（HTTP ${res.status}）。`);
        return;
      }
      const data = (await res.json()) as { usage?: BackendUsageSummary };
      if (data.usage) {
        setUsage(data.usage);
      }
    } catch {
      setLoadError("加载用量数据时发生网络错误。");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setMounted(true);
    void loadUsage();
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("checkout") === "success") {
        toast.success("支付已完成，正在同步您的套餐与积分。");
        void useUserStore.getState().fetchAndSetUsage();
        params.delete("checkout");
        const nextUrl = `${window.location.pathname}${
          params.toString() ? `?${params.toString()}` : ""
        }`;
        window.history.replaceState({}, "", nextUrl);
      }
    }
  }, []);

  const plan = usage?.plan ?? (isLoading ? "Loading" : "Essentials");
  const normalizedPlan = plan.trim().toLowerCase();
  const isTrialView = normalizedPlan === "trial";
  const displayPlanLabel =
    plan === "Loading"
      ? "加载中..."
      : isTrialView
      ? "入门版套餐"
      : `${formatPlanLabelZh(plan)}套餐`;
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
            用量与套餐详情
          </h1>
          <p className="text-muted-foreground text-sm mb-4">
            查看各项功能的实时用量与套餐配额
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
                重试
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
              <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                <div>
                  <h2 className="text-base font-semibold text-foreground">
                    订阅概览
                  </h2>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    当前套餐及计费周期
                  </p>
                </div>
                <div className="flex min-w-0 flex-wrap items-center justify-start gap-2 sm:justify-end">
                  <div className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))]">
                    <span className="whitespace-nowrap text-xs font-semibold tracking-wide text-foreground">
                      {displayPlanLabel}
                    </span>
                  </div>
                  <div className="inline-flex shrink-0 items-center rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-semibold tracking-wide whitespace-nowrap text-blue-600 dark:text-blue-300">
                    {isTrialView ? "试用中" : "生效中"}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 divide-y md:divide-y-0 md:divide-x divide-[hsl(var(--sidebar-border))]">
                <div className="md:pr-6 pb-4 md:pb-0">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-2">
                    {isTrialView ? "试用周期" : "计费周期"}
                  </div>
                  <div className="text-lg font-semibold text-foreground mb-2 tabular-nums">
                    {periodStats
                      ? periodStats.isExpired
                        ? "周期已结束"
                        : `剩余 ${periodStats.daysRemaining} 天`
                      : "—"}
                  </div>
                  <div className="w-full bg-foreground/10 rounded-full h-2">
                    <div
                      className="bg-foreground rounded-full h-full georetina-spring-ticker georetina-bar-fill"
                      style={{
                        width: `${periodStats ? periodStats.elapsedPercent : 0}%`,
                      }}
                    />
                  </div>
                  <div className="flex justify-between gap-2 text-xs text-muted-foreground mt-2 tabular-nums">
                    <span className="whitespace-nowrap">
                      {formatShortMonthDayUtc(periodStats?.startIso || licenseStart)}
                    </span>
                    <span className="whitespace-nowrap">
                      {formatShortMonthDayUtc(periodStats?.endIso || licenseEnd)}
                    </span>
                  </div>
                </div>

                <div className="md:px-6 py-4 md:py-0">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-2">
                    许可生效日期
                  </div>
                  <div className="flex items-center gap-2">
                    <CalendarDateIcon
                      size={16}
                      strokeWidth={1.5}
                      className="text-muted-foreground shrink-0"
                    />
                    <div className="text-base sm:text-lg font-semibold text-foreground tabular-nums whitespace-nowrap">
                      {formatFullDateUtc(periodStats?.startIso || licenseStart)}
                    </div>
                  </div>
                </div>

                <div className="md:pl-6 pt-4 md:pt-0">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-2">
                    许可到期日期
                  </div>
                  <div className="flex items-center gap-2">
                    <CalendarDateIcon
                      size={16}
                      strokeWidth={1.5}
                      className="text-muted-foreground shrink-0"
                    />
                    <div className="text-base sm:text-lg font-semibold text-foreground tabular-nums whitespace-nowrap">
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
                  功能用量
                </h2>
                <p className="text-sm text-muted-foreground mt-0.5">
                  本计费周期内的当前用量
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:auto-rows-fr lg:grid-cols-3">
                {/* 1. Analysis credits */}
                <div className="flex h-full flex-col rounded-xl border border-[hsl(var(--sidebar-border))] bg-background/30 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 truncate text-sm font-medium text-foreground">
                      分析积分
                    </h3>
                    <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                      {analysisPct}%
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    已用 {analysisUsed} / {analysisLimit} 积分
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="w-full bg-foreground/10 rounded-full h-2">
                      <div
                        className="bg-foreground rounded-full h-full georetina-spring-ticker georetina-bar-fill"
                        style={{ width: `${analysisPct}%` }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span>
                        剩余 {Math.max(0, analysisLimit - analysisUsed)} 积分
                      </span>
                    </div>
                    <Link
                      href="/billing/analysis-credits"
                      className="mt-3 inline-flex h-8 w-full items-center justify-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                    >
                      增购积分
                    </Link>
                  </div>
                </div>

                {/* 2. Messages */}
                <div className="flex h-full flex-col rounded-xl border border-[hsl(var(--sidebar-border))] bg-background/30 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 truncate text-sm font-medium text-foreground">
                      对话消息
                    </h3>
                    <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                      {messagesPct}%
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    已用 {messagesUsed} / {messagesLimit} 条
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="w-full bg-foreground/10 rounded-full h-2">
                      <div
                        className="bg-foreground rounded-full h-full georetina-spring-ticker georetina-bar-fill"
                        style={{ width: `${messagesPct}%` }}
                      />
                    </div>
                    <div className="mt-2 text-[11px] text-muted-foreground">
                      剩余 {Math.max(0, messagesLimit - messagesUsed)} 条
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
                      导出积分
                    </h3>
                    {exportAvailable ? (
                      <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                        {exportPct}%
                      </span>
                    ) : (
                      <div className="inline-flex items-center rounded-full font-semibold border border-border bg-secondary text-secondary-foreground shrink-0 px-2 py-0.5 text-[10px]">
                        不可用
                      </div>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    已用 {exportUsed} / {exportLimit} 积分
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
                        ? `剩余 ${Math.max(0, exportLimit - exportUsed)} 积分`
                        : "当前套餐不包含此功能"}
                    </div>
                  </div>
                </div>

                {/* 4. Cloud storage */}
                <div className="flex h-full flex-col rounded-xl border border-[hsl(var(--sidebar-border))] bg-background/30 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 truncate text-sm font-medium text-foreground">
                      云端存储
                    </h3>
                    <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                      {storagePct}%
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    已用 {formatStorageGb(storageBytesUsed)} /{" "}
                    {formatStorageGb(storageLimitBytes)}
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="w-full bg-foreground/10 rounded-full h-2">
                      <div
                        className="bg-foreground rounded-full h-full georetina-spring-ticker georetina-bar-fill"
                        style={{ width: `${storagePct}%` }}
                      />
                    </div>
                    <div className="mt-2 text-[11px] text-muted-foreground">
                      剩余 {formatStorageGb(storageRemainingBytes)}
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
                      知识库文档
                    </h3>
                    {kbAvailable ? (
                      <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                        {kbPct}%
                      </span>
                    ) : (
                      <div className="inline-flex items-center rounded-full font-semibold border border-border bg-secondary text-secondary-foreground shrink-0 px-2 py-0.5 text-[10px]">
                        不可用
                      </div>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    已用 {kbUsed} / {kbLimit} 篇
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
                        ? `剩余 ${Math.max(0, kbLimit - kbUsed)} 篇`
                        : "当前套餐不包含此功能"}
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
                      对话分享
                    </h3>
                    {chatSharesAvailable ? (
                      <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                        {chatSharesPct}%
                      </span>
                    ) : (
                      <div className="inline-flex items-center rounded-full font-semibold border border-border bg-secondary text-secondary-foreground shrink-0 px-2 py-0.5 text-[10px]">
                        不可用
                      </div>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    已用 {chatSharesUsed} / {chatSharesLimit} 次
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
                        ? `剩余 ${Math.max(0, chatSharesLimit - chatSharesUsed)} 次`
                        : "当前套餐不包含此功能"}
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
                  套餐限额
                </h2>
                <p className="text-sm text-muted-foreground mt-0.5">
                  当前套餐的单次操作与最大额度限制
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8">
                <div className="flex justify-between items-center py-2.5 border-b border-[hsl(var(--sidebar-border))] last:border-0">
                  <span className="text-sm text-muted-foreground">
                    最大分析面积
                  </span>
                  <span className="text-sm font-semibold text-foreground tabular-nums">
                    {maxAreaSqKm.toLocaleString("zh-CN")} km²
                  </span>
                </div>
                <div className="flex justify-between items-center py-2.5 border-b border-[hsl(var(--sidebar-border))] last:border-0">
                  <span className="text-sm text-muted-foreground">
                    API 与 MCP 请求
                  </span>
                  <span className="text-sm font-semibold text-foreground tabular-nums">
                    {apiRequests} 次（{apiKeysCount} 个密钥）
                  </span>
                </div>
                <div className="flex justify-between items-center py-2.5 border-b border-[hsl(var(--sidebar-border))] md:border-b-0">
                  <span className="text-sm text-muted-foreground">
                    存储后端
                  </span>
                  <span className="text-sm font-semibold text-foreground">
                    {usage?.storageMode === "supabase"
                      ? "Supabase PostgreSQL"
                      : usage?.storageMode === "supabase-partial"
                      ? "Supabase + 本地缓存"
                      : usage?.storageMode === "ephemeral-tmp"
                      ? "临时目录存储"
                      : "本地 JSON 存储"}
                  </span>
                </div>
                <div className="flex justify-between items-center py-2.5">
                  <span className="text-sm text-muted-foreground">
                    API 密钥与 MCP 管理
                  </span>
                  <Link
                    href="/api-keys"
                    className="text-sm font-semibold text-foreground underline-offset-2 hover:underline"
                  >
                    管理密钥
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
