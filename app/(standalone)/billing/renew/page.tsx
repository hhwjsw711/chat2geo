"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  BackToLoginDoorIcon,
  CheckThickIcon,
  ChevronRightIcon,
} from "@/components/icons/georetina-icons";
import { useUserStore } from "@/stores/use-user-profile-store";
import type { BackendUsageSummary } from "@/lib/backend/types";
import { formatShortDateUtc } from "@/lib/utils/date-format";
import { formatPlanLabelZh } from "@/lib/utils/plan-labels";
import { openPaddleTransactionCheckout } from "@/lib/billing/paddle-client";

const ESSENTIALS_FEATURES = [
  "每月 50 点分析积分",
  "每月 100 条 AI 对话消息",
  "1 GB 云端存储",
  "10 个项目",
  "Core 模式与 Super 模式智能体",
  "单次最大 50 km² 研究区（ROI）",
  "邮件技术支持",
];

const PRO_FEATURES = [
  "每月 200 点分析积分",
  "每月 300 条 AI 对话消息",
  "10 GB 云端存储",
  "50 个项目",
  "单次最大 250 km² 研究区（ROI）",
  "Core 模式与 Super 模式智能体",
  "高级知识库",
  "优先邮件技术支持",
];

const ENTERPRISE_FEATURES = [
  "包含专业版全部功能",
  "支持用户开通与授权管理的 API 访问",
  "定制分析积分与 AI 对话额度",
  "定制云端存储与分析区域上限",
  "支持企业采购与开票流程",
  "专属技术支持与 SLA 服务协议",
];

export default function BillingRenewPage() {
  const router = useRouter();
  const storeEmail = useUserStore((s) => s.userEmail);
  const storeLicenseEnd = useUserStore((s) => s.licenseEndDate);

  const [usage, setUsage] = useState<BackendUsageSummary | null>(null);
  const [billingMeta, setBillingMeta] = useState<{
    mode?: string;
    canSelfManage?: boolean;
    stripeConfigured?: boolean;
    paddleConfigured?: boolean;
    userEmail?: string;
    tier?: string;
  } | null>(null);
  const [updatingPlan, setUpdatingPlan] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/v1/usage")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch("/api/v1/billing")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([usageData, billingData]) => {
      if (usageData?.usage) setUsage(usageData.usage as BackendUsageSummary);
      if (billingData?.billing) {
        setBillingMeta(billingData.billing);
      }
    });
  }, []);

  const userEmail = billingMeta?.userEmail || storeEmail || "已登录账号";
  const rawPlan = usage?.plan ?? "Essentials";
  const currentPlan =
    rawPlan.toLowerCase() === "trial"
      ? billingMeta?.tier || "Essentials"
      : rawPlan;
  const currentPlanLabel = formatPlanLabelZh(currentPlan);
  const licenseEnd = usage?.licenseEnd || storeLicenseEnd || "";
  const isEssentialsCurrent =
    currentPlan.toLowerCase() === "essentials" ||
    currentPlan.toLowerCase() === "essential";
  const isProCurrent = currentPlan.toLowerCase() === "pro";
  const isEnterpriseCurrent = currentPlan.toLowerCase() === "enterprise";

  const billingFooterLabel = billingMeta?.stripeConfigured
    ? "由 Stripe 提供安全结账"
    : billingMeta?.paddleConfigured
    ? "由 Paddle 提供安全结账"
    : billingMeta?.canSelfManage
    ? "由 Paddle 提供安全结账（已启用自托管管理员回退模式）"
    : "由 Paddle 提供安全结账";

  const handleCheckout = async (planId: "Essentials" | "Pro", planLabel: string) => {
    setUpdatingPlan(planId);
    try {
      const paddleRes = await fetch("/api/billing/paddle/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemType: "plan",
          plan: planId.toLowerCase(),
        }),
      });
      const paddleData = (await paddleRes.json().catch(() => ({}))) as {
        mode?: string;
        transactionId?: string;
        checkoutUrl?: string;
        successUrl?: string;
        clientToken?: string | null;
        environment?: "sandbox" | "production";
        error?: string;
        code?: string;
      };

      if (paddleRes.ok && paddleData.mode === "paddle" && paddleData.transactionId) {
        const opened = await openPaddleTransactionCheckout({
          transactionId: paddleData.transactionId,
          clientToken: paddleData.clientToken,
          environment: paddleData.environment,
          checkoutUrl: paddleData.checkoutUrl,
          successUrl: paddleData.successUrl,
        });
        if (opened) {
          toast.success(`已打开 ${planLabel} 的 Paddle 结账窗口。`);
          return;
        }
        toast.error("Paddle 结账弹窗未能初始化，请检查 NEXT_PUBLIC_PADDLE_CLIENT_TOKEN 配置。");
        return;
      }

      if (paddleData.code !== "PADDLE_NOT_CONFIGURED") {
        toast.error(
          paddleData.error ||
            `无法发起 ${planLabel} 的 Paddle 结账（HTTP ${paddleRes.status}）。`
        );
        return;
      }

      const res = await fetch("/api/v1/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "switch_plan", plan: planId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        usage?: BackendUsageSummary;
        error?: { message?: string };
      };
      if (res.ok && data.usage) {
        setUsage(data.usage);
        void useUserStore.getState().fetchAndSetUsage();
        toast.success(`已将工作区套餐切换为 ${planLabel}。`);
      } else {
        toast.error(
          data.error?.message ||
            `无法切换至 ${planLabel}。请配置 PADDLE_API_KEY 与 PADDLE_PRICE_${planId.toUpperCase()} 以启用线上 Paddle 支付。`
        );
      }
    } catch {
      toast.error("更新订阅套餐时发生网络错误。");
    } finally {
      setUpdatingPlan(null);
    }
  };

  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-zinc-50 px-4 pb-16 pt-8 text-zinc-900 dark:bg-[hsl(240_2%_11%)] dark:text-zinc-50 sm:px-6 lg:px-8">
      {/* Light mode dot grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-20 dark:hidden"
        style={{
          backgroundImage:
            "radial-gradient(currentcolor 1px, transparent 1.4px)",
          backgroundSize: "22px 22px",
          color: "rgba(0, 0, 0, 0.07)",
          maskImage:
            "radial-gradient(80% 70% at 50% 30%, black 35%, transparent 90%)",
          WebkitMaskImage:
            "radial-gradient(80% 70% at 50% 30%, black 35%, transparent 90%)",
        }}
      />
      {/* Dark mode dot grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-20 hidden dark:block"
        style={{
          backgroundImage:
            "radial-gradient(currentcolor 1px, transparent 1.4px)",
          backgroundSize: "22px 22px",
          color: "rgba(255, 255, 255, 0.08)",
          maskImage:
            "radial-gradient(80% 70% at 50% 30%, black 35%, transparent 90%)",
          WebkitMaskImage:
            "radial-gradient(80% 70% at 50% 30%, black 35%, transparent 90%)",
        }}
      />
      {/* Top shimmer hairline & ambient glow orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-px bg-gradient-to-r from-transparent via-zinc-300/70 to-transparent dark:via-white/10"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-96 bg-gradient-to-b from-white/60 via-transparent to-transparent dark:from-white/[0.03] dark:to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-32 -z-10 h-[28rem] w-[40rem] -translate-x-1/2 rounded-full bg-amber-400/15 blur-3xl dark:bg-amber-400/10"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-72 -z-10 h-80 w-96 -translate-x-1/2 rounded-full bg-amber-500/10 blur-2xl dark:bg-amber-500/[0.08]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-32 top-1/3 -z-10 h-96 w-96 rounded-full bg-blue-400/5 blur-3xl dark:bg-blue-500/[0.06]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-32 top-1/2 -z-10 h-96 w-96 rounded-full bg-violet-400/5 blur-3xl dark:bg-violet-500/[0.06]"
      />

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-12">
        {/* Top Header + Account Info Card */}
        <section className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="flex max-w-2xl flex-col gap-5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => router.push("/usage")}
                className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none disabled:pointer-events-none disabled:opacity-30 border hover:text-accent-foreground h-9 px-3 w-full border-zinc-200/80 bg-white/60 text-zinc-700 hover:border-zinc-300 hover:bg-white dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/15 dark:hover:bg-white/5 sm:w-auto"
              >
                <BackToLoginDoorIcon
                  size={16}
                  strokeWidth={1.5}
                  className="h-4 w-4 -scale-x-100"
                  aria-hidden="true"
                />
                返回工作区
              </button>
            </div>

            <div className="space-y-3">
              <h1 className="text-balance text-2xl font-bold leading-tight tracking-tight sm:text-3xl sm:leading-tight">
                续订您的 Chat2Geo 套餐
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
                欢迎回来。您可以续订当前的{" "}
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {currentPlanLabel}
                </span>{" "}
                套餐，或选择其他版本。
              </p>
            </div>
          </div>

          <aside className="shrink-0 rounded-xl border border-zinc-200/80 bg-white/70 px-4 py-3 text-sm shadow-[0_1px_2px_rgba(0,0,0,0.02)] backdrop-blur-sm dark:border-white/[0.08] dark:bg-white/[0.03] dark:shadow-[0_1px_0_rgba(255,255,255,0.03)_inset]">
            <div className="flex flex-col gap-0.5 md:items-end">
              <span className="font-medium text-zinc-900 dark:text-zinc-50">
                {userEmail}
              </span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                <span className="font-medium text-zinc-700 dark:text-zinc-300">
                  {currentPlanLabel}
                </span>
                {licenseEnd ? ` · 到期日 ${formatShortDateUtc(licenseEnd)}` : ""}
              </span>
            </div>
            <div className="mt-3 border-t border-zinc-200/70 pt-3 text-xs text-zinc-500 dark:border-white/[0.08] dark:text-zinc-400 md:text-right">
              <p>有疑问或支付遇到问题？</p>
              <a
                href="mailto:contact@chat2geo.com"
                className="mt-1 inline-flex font-medium text-zinc-900 underline-offset-4 transition-colors hover:text-zinc-700 hover:underline dark:text-zinc-50 dark:hover:text-zinc-200"
              >
                contact@chat2geo.com
              </a>
            </div>
          </aside>
        </section>

        {/* Pricing Tiers Grid */}
        <section className="flex flex-col gap-6">
          <div className="grid items-start gap-5 md:gap-6 lg:grid-cols-3">
            {/* Tier 1: Essentials */}
            <div className="group/card relative flex flex-col overflow-hidden rounded-2xl border p-7 transition-all duration-300 bg-white dark:bg-[hsl(240_3%_17%)] border-zinc-200/80 dark:border-white/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-[0_1px_0_rgba(255,255,255,0.03)_inset,0_8px_24px_-12px_rgba(0,0,0,0.5)] hover:-translate-y-0.5 hover:border-zinc-300 dark:hover:border-white/10 hover:shadow-md dark:hover:shadow-[0_1px_0_rgba(255,255,255,0.04)_inset,0_14px_30px_-12px_rgba(0,0,0,0.6)]">
              <div className="relative flex flex-1 flex-col">
                {isEssentialsCurrent && (
                  <div className="absolute right-5 top-5 z-10 flex flex-col items-end gap-1.5">
                    <div className="inline-flex items-center py-0.5 border h-6 rounded-full border-zinc-200/80 bg-white/60 px-3 text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-600 backdrop-blur-sm dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300">
                      当前套餐
                    </div>
                  </div>
                )}

                <h2 className="text-lg font-semibold leading-none tracking-tight text-zinc-900 dark:text-zinc-50">
                  入门版
                </h2>
                <div className="mt-6 flex items-baseline gap-1.5">
                  <span className="text-4xl font-bold tracking-tight text-zinc-900 dark:text-white sm:text-5xl">
                    $69
                  </span>
                  <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
                    / 月
                  </span>
                </div>
                <div className="mt-3 inline-flex w-fit items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-500/20 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/20">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-status-dot-pulse" />
                  包含 14 天免费试用
                </div>
                <p className="mt-4 min-h-11.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  面向个人地理空间分析工作流的 Chat2Geo 入门版本。
                </p>

                <button
                  type="button"
                  disabled={updatingPlan !== null}
                  onClick={() => handleCheckout("Essentials", "入门版（$69/月）")}
                  className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm transition-colors focus:outline-none focus-visible:outline-none h-11 px-8 group/btn mt-6 w-full font-medium border border-zinc-200/80 bg-transparent text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-50 dark:hover:border-white/20 dark:hover:bg-white/5 disabled:opacity-50"
                >
                  {updatingPlan === "Essentials"
                    ? "正在更新套餐..."
                    : isEssentialsCurrent
                    ? "续订入门版"
                    : "切换至入门版"}
                  <ChevronRightIcon
                    size={16}
                    strokeWidth={1.5}
                    className="h-4 w-4 transition-transform duration-200 group-hover/btn:translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>

                <div className="my-6 flex items-center gap-3">
                  <div className="h-px flex-1 bg-zinc-200/70 dark:bg-white/[0.08]" />
                  <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500 dark:text-zinc-400">
                    套餐权益
                  </span>
                  <div className="h-px flex-1 bg-zinc-200/70 dark:bg-white/[0.08]" />
                </div>

                <ul className="space-y-3.5">
                  {ESSENTIALS_FEATURES.map((feat) => (
                    <li key={feat} className="flex items-start gap-3 text-sm">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ring-1 bg-zinc-100 text-zinc-700 ring-zinc-200/80 dark:bg-white/[0.06] dark:text-zinc-200 dark:ring-white/[0.08]">
                        <CheckThickIcon
                          size={12}
                          strokeWidth={3.5}
                          className="h-3 w-3"
                          aria-hidden="true"
                        />
                      </span>
                      <span className="leading-relaxed text-zinc-700 dark:text-zinc-200/90">
                        {feat}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Tier 2: Pro (Most Popular) */}
            <div className="group/card relative flex flex-col overflow-hidden rounded-2xl border p-7 transition-all duration-300 bg-white dark:bg-[hsl(240_3%_17%)] border-emerald-600/40 dark:border-emerald-500/30 shadow-[0_1px_0_rgba(255,255,255,0.04)_inset,0_4px_18px_-10px_rgba(5,150,105,0.18)] dark:shadow-[0_1px_0_rgba(255,255,255,0.04)_inset,0_4px_18px_-10px_rgba(16,185,129,0.22)] hover:-translate-y-0.5 hover:border-emerald-600/60 dark:hover:border-emerald-400/45 hover:shadow-[0_1px_0_rgba(255,255,255,0.05)_inset,0_10px_28px_-10px_rgba(5,150,105,0.24)] dark:hover:shadow-[0_1px_0_rgba(255,255,255,0.05)_inset,0_12px_32px_-10px_rgba(16,185,129,0.3)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-600/70 to-transparent dark:via-emerald-500/60"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-b from-emerald-600/5 via-transparent to-transparent dark:from-emerald-500/[0.07]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-emerald-500/15 blur-3xl dark:bg-emerald-500/20"
              />

              <div className="relative flex flex-1 flex-col">
                <div className="absolute right-5 top-5 z-10 flex flex-col items-end gap-1.5">
                  <div className="inline-flex items-center py-0.5 h-6 rounded-full border-0 bg-emerald-600/15 px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-700 ring-1 ring-emerald-600/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/25">
                    {isProCurrent ? "当前套餐" : "最受欢迎"}
                  </div>
                </div>

                <h2 className="text-lg font-semibold leading-none tracking-tight text-zinc-900 dark:text-zinc-50">
                  专业版
                </h2>
                <div className="mt-6 flex items-baseline gap-1.5">
                  <span className="text-4xl font-bold tracking-tight text-zinc-900 dark:text-white sm:text-5xl">
                    $169
                  </span>
                  <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
                    / 月
                  </span>
                </div>
                <p className="mt-4 min-h-11.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  更高分析积分与存储配额，满足高频专业地理空间分析需求。
                </p>

                <button
                  type="button"
                  disabled={updatingPlan !== null}
                  onClick={() => handleCheckout("Pro", "专业版（$169/月）")}
                  className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm transition-colors focus:outline-none focus-visible:outline-none h-11 px-8 group/btn mt-6 w-full font-medium bg-emerald-600 text-white shadow-[0_8px_20px_-6px_rgba(5,150,105,0.45)] hover:bg-emerald-500 dark:bg-emerald-500 dark:text-white dark:hover:bg-emerald-400 dark:shadow-[0_8px_24px_-6px_rgba(16,185,129,0.4)] disabled:opacity-50"
                >
                  {updatingPlan === "Pro"
                    ? "正在更新套餐..."
                    : isProCurrent
                    ? "续订专业版"
                    : "升级至专业版"}
                  <ChevronRightIcon
                    size={16}
                    strokeWidth={1.5}
                    className="h-4 w-4 transition-transform duration-200 group-hover/btn:translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>

                <div className="my-6 flex items-center gap-3">
                  <div className="h-px flex-1 bg-zinc-200/70 dark:bg-white/[0.08]" />
                  <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500 dark:text-zinc-400">
                    套餐权益
                  </span>
                  <div className="h-px flex-1 bg-zinc-200/70 dark:bg-white/[0.08]" />
                </div>

                <ul className="space-y-3.5">
                  {PRO_FEATURES.map((feat) => (
                    <li key={feat} className="flex items-start gap-3 text-sm">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ring-1 bg-emerald-600/15 text-emerald-700 ring-emerald-600/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/25">
                        <CheckThickIcon
                          size={12}
                          strokeWidth={3.5}
                          className="h-3 w-3"
                          aria-hidden="true"
                        />
                      </span>
                      <span className="leading-relaxed text-zinc-700 dark:text-zinc-200/90">
                        {feat}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Tier 3: Enterprise */}
            <div className="group/card relative flex flex-col overflow-hidden rounded-2xl border p-7 transition-all duration-300 bg-white dark:bg-[hsl(240_3%_17%)] border-zinc-200/80 dark:border-white/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-[0_1px_0_rgba(255,255,255,0.03)_inset,0_8px_24px_-12px_rgba(0,0,0,0.5)] hover:-translate-y-0.5 hover:border-zinc-300 dark:hover:border-white/10 hover:shadow-md dark:hover:shadow-[0_1px_0_rgba(255,255,255,0.04)_inset,0_14px_30px_-12px_rgba(0,0,0,0.6)]">
              <div className="relative flex flex-1 flex-col">
                {isEnterpriseCurrent && (
                  <div className="absolute right-5 top-5 z-10 flex flex-col items-end gap-1.5">
                    <div className="inline-flex items-center py-0.5 border h-6 rounded-full border-zinc-200/80 bg-white/60 px-3 text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-600 backdrop-blur-sm dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300">
                      当前套餐
                    </div>
                  </div>
                )}
                <h2 className="text-lg font-semibold leading-none tracking-tight text-zinc-900 dark:text-zinc-50">
                  企业版
                </h2>
                <div className="mt-6">
                  <span className="text-4xl font-bold tracking-tight text-zinc-900 dark:text-white sm:text-5xl">
                    定制报价
                  </span>
                </div>
                <p className="mt-4 min-h-[2.875rem] text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  为需要专属部署与团队上手支持的企业提供定制化商务方案。
                </p>

                <a
                  target="_blank"
                  rel="noreferrer"
                  href="https://chat2geo.com/contact"
                  className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm transition-colors focus:outline-none focus-visible:outline-none h-11 px-8 group/btn mt-6 w-full border border-zinc-200/80 bg-transparent font-medium text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-50 dark:hover:border-white/20 dark:hover:bg-white/5"
                >
                  联系销售
                  <ChevronRightIcon
                    size={16}
                    strokeWidth={1.5}
                    className="h-4 w-4 transition-transform duration-200 group-hover/btn:translate-x-0.5"
                    aria-hidden="true"
                  />
                </a>

                <div className="my-6 flex items-center gap-3">
                  <div className="h-px flex-1 bg-zinc-200/70 dark:bg-white/[0.08]" />
                  <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500 dark:text-zinc-400">
                    套餐权益
                  </span>
                  <div className="h-px flex-1 bg-zinc-200/70 dark:bg-white/[0.08]" />
                </div>

                <ul className="space-y-3.5">
                  {ENTERPRISE_FEATURES.map((feat) => (
                    <li key={feat} className="flex items-start gap-3 text-sm">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ring-1 bg-zinc-100 text-zinc-700 ring-zinc-200/80 dark:bg-white/[0.06] dark:text-zinc-200 dark:ring-white/[0.08]">
                        <CheckThickIcon
                          size={12}
                          strokeWidth={3.5}
                          className="h-3 w-3"
                          aria-hidden="true"
                        />
                      </span>
                      <span className="leading-relaxed text-zinc-700 dark:text-zinc-200/90">
                        {feat}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-zinc-500/80 dark:text-zinc-500">
            <span>{billingFooterLabel}</span>
            <span aria-hidden="true">·</span>
            <span>价格单位为美元（USD）</span>
            <span aria-hidden="true">·</span>
            <span>随时可取消</span>
          </div>
        </section>

        <section className="mx-auto w-full max-w-2xl" />
      </div>
    </main>
  );
}
