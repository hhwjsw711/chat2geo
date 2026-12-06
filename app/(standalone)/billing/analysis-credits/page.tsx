"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  BackToLoginDoorIcon,
  CheckThickIcon,
  ChevronRightIcon,
} from "@/components/icons/georetina-icons";
import type { BackendUsageSummary } from "@/lib/backend/types";
import { useUserStore } from "@/stores/use-user-profile-store";
import { openPaddleTransactionCheckout } from "@/lib/billing/paddle-client";

const CREDIT_PACKS = [
  {
    id: "pack-50",
    credits: 50,
    price: "$25",
    perCredit: "$0.50 / 积分",
    description: "适合临时卫星影像与气候风险筛查的快速补充。",
    featured: false,
  },
  {
    id: "pack-200",
    credits: 200,
    price: "$89",
    perCredit: "$0.45 / 积分",
    description: "多区域环境监测项目的高性价比之选。",
    featured: true,
  },
  {
    id: "pack-500",
    credits: 500,
    price: "$199",
    perCredit: "$0.40 / 积分",
    description: "面向自动化 API 调用与定时任务流水线的大容量积分包。",
    featured: false,
  },
];

export default function AnalysisCreditsPage() {
  const [usage, setUsage] = useState<BackendUsageSummary | null>(null);
  const [billingMeta, setBillingMeta] = useState<{
    canSelfManage?: boolean;
    stripeConfigured?: boolean;
    paddleConfigured?: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [purchasingPack, setPurchasingPack] = useState<number | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/v1/usage")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch("/api/v1/billing")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([usageData, billingData]) => {
        if (usageData?.usage) setUsage(usageData.usage as BackendUsageSummary);
        if (billingData?.billing) setBillingMeta(billingData.billing);
      })
      .finally(() => setLoading(false));
  }, []);

  const used = usage?.analysisCreditsUsed ?? 0;
  const limit = usage?.analysisCreditsLimit ?? 0;
  const remaining = Math.max(0, limit - used);
  const billingFooterLabel = billingMeta?.stripeConfigured
    ? "由 Stripe 提供安全结账"
    : billingMeta?.paddleConfigured
    ? "由 Paddle 提供安全结账"
    : billingMeta?.canSelfManage
    ? "由 Paddle 提供安全结账（已启用自托管管理员回退模式）"
    : "由 Paddle 提供安全结账";

  const handlePurchase = async (credits: number, price: string) => {
    setPurchasingPack(credits);
    try {
      const paddleRes = await fetch("/api/billing/paddle/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemType: "credits",
          credits,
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
          toast.success(`已打开 ${credits} 积分（${price}）的 Paddle 结账窗口。`);
          return;
        }
        toast.error("Paddle 结账弹窗未能初始化，请检查 NEXT_PUBLIC_PADDLE_CLIENT_TOKEN 配置。");
        return;
      }

      if (paddleData.code !== "PADDLE_NOT_CONFIGURED") {
        toast.error(
          paddleData.error ||
            `无法发起 ${credits} 积分的 Paddle 结账（HTTP ${paddleRes.status}）。`
        );
        return;
      }

      const res = await fetch("/api/v1/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add_credits", credits }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        usage?: BackendUsageSummary;
        error?: { message?: string };
      };
      if (res.ok && data.usage) {
        setUsage(data.usage);
        void useUserStore.getState().fetchAndSetUsage();
        toast.success(`已为您的工作区增加 +${credits} 分析积分。`);
      } else {
        toast.error(
          data.error?.message ||
            `无法添加 ${credits} 积分（${price}）。请配置 PADDLE_API_KEY 与 PADDLE_PRICE_CREDITS_${credits} 以启用线上支付。`
        );
      }
    } catch {
      toast.error("增购分析积分时发生网络错误。");
    } finally {
      setPurchasingPack(null);
    }
  };

  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-zinc-50 px-4 pb-16 pt-8 text-zinc-900 dark:bg-[hsl(240_2%_11%)] dark:text-zinc-50 sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-10">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-4">
            <Link
              href="/usage"
              className="inline-flex h-9 items-center gap-2 rounded-sm border border-zinc-200/80 bg-white/60 px-3 text-sm font-medium text-zinc-700 transition-colors hover:bg-white dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:bg-white/5"
            >
              <BackToLoginDoorIcon
                size={16}
                strokeWidth={1.5}
                className="-scale-x-100"
              />
              返回用量与套餐
            </Link>
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                增购分析积分
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                一次性补充用于 Earth Engine、ERA5 气候风险与大气环境筛查的分析积分。购买后即时生效并计入当前工作区。
              </p>
            </div>
          </div>

          <aside className="shrink-0 rounded-xl border border-zinc-200/80 bg-white/80 px-4 py-3 text-sm dark:border-white/[0.08] dark:bg-white/[0.03]">
            <div className="text-xs uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              当前余额
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums">
              {loading ? "—" : remaining}{" "}
              <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">
                {loading ? "加载中..." : `/ 共 ${limit} 积分可用`}
              </span>
            </div>
          </aside>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {CREDIT_PACKS.map((pack) => (
            <div
              key={pack.id}
              className={`relative flex flex-col rounded-2xl border p-6 transition-all ${
                pack.featured
                  ? "border-emerald-600/40 bg-white shadow-md dark:border-emerald-500/35 dark:bg-[hsl(240_3%_17%)]"
                  : "border-zinc-200/80 bg-white dark:border-white/[0.06] dark:bg-[hsl(240_3%_17%)]"
              }`}
            >
              {pack.featured && (
                <span className="absolute right-5 top-5 rounded-full bg-emerald-600/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  高性价比
                </span>
              )}
              <h2 className="text-base font-semibold">
                {pack.credits} 分析积分
              </h2>
              <div className="mt-4 flex items-baseline gap-2">
                <span className="text-4xl font-bold tracking-tight">
                  {pack.price}
                </span>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  {pack.perCredit}
                </span>
              </div>
              <p className="mt-3 flex-1 text-sm text-zinc-600 dark:text-zinc-400">
                {pack.description}
              </p>

              <ul className="my-5 space-y-2 text-xs text-zinc-600 dark:text-zinc-300">
                <li className="flex items-center gap-2">
                  <CheckThickIcon size={12} strokeWidth={3} className="text-emerald-600 dark:text-emerald-400" />
                  适用于全部 14 项地理空间分析引擎
                </li>
                <li className="flex items-center gap-2">
                  <CheckThickIcon size={12} strokeWidth={3} className="text-emerald-600 dark:text-emerald-400" />
                  可用于对话分析、定时任务、API v1 与 MCP
                </li>
              </ul>

              <button
                type="button"
                disabled={purchasingPack !== null}
                onClick={() => handlePurchase(pack.credits, pack.price)}
                className={`inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-sm text-sm font-medium transition-colors disabled:opacity-50 ${
                  pack.featured
                    ? "bg-emerald-600 text-white hover:bg-emerald-500"
                    : "border border-zinc-200/80 hover:bg-zinc-50 dark:border-white/10 dark:hover:bg-white/5"
                }`}
              >
                {purchasingPack === pack.credits
                  ? "正在发放积分..."
                  : `购买 ${pack.credits} 积分`}
                <ChevronRightIcon size={15} strokeWidth={1.6} />
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-zinc-500">
          <Link href="/billing/renew" className="underline hover:text-zinc-900 dark:hover:text-zinc-100">
            对比月度套餐
          </Link>
          <span>·</span>
          <span>{billingFooterLabel}</span>
          <span>·</span>
          <span>价格单位为美元（USD）</span>
        </div>
      </div>
    </main>
  );
}
