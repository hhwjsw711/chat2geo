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
    perCredit: "$0.50 / credit",
    description: "Quick top-up for ad-hoc satellite and risk screenings.",
    featured: false,
  },
  {
    id: "pack-200",
    credits: 200,
    price: "$89",
    perCredit: "$0.45 / credit",
    description: "Best value for multi-region environmental monitoring projects.",
    featured: true,
  },
  {
    id: "pack-500",
    credits: 500,
    price: "$199",
    perCredit: "$0.40 / credit",
    description: "High-volume credit pack for automated API and schedule pipelines.",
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
    ? "Secure checkout via Stripe"
    : billingMeta?.paddleConfigured
    ? "Secure checkout via Paddle"
    : billingMeta?.canSelfManage
    ? "Secure checkout via Paddle (self-hosted admin fallback active)"
    : "Secure checkout via Paddle";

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
          toast.success(`Opened Paddle checkout for ${credits} credits (${price}).`);
          return;
        }
        toast.error("Paddle checkout overlay could not be initialized. Check NEXT_PUBLIC_PADDLE_CLIENT_TOKEN.");
        return;
      }

      if (paddleData.code !== "PADDLE_NOT_CONFIGURED") {
        toast.error(
          paddleData.error ||
            `Unable to start Paddle checkout for ${credits} credits (HTTP ${paddleRes.status}).`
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
        toast.success(`Added +${credits} analysis credits to your workspace.`);
      } else {
        toast.error(
          data.error?.message ||
            `Could not add ${credits} credits (${price}). Configure PADDLE_API_KEY & PADDLE_PRICE_CREDITS_${credits} for live checkout.`
        );
      }
    } catch {
      toast.error("Network error while adding analysis credits.");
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
              Back to Usage &amp; Plan
            </Link>
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Add Analysis Credits
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Top up one-time analysis credits for Earth Engine, ERA5 climate
                risk, and atmospheric screening runs. Credits apply immediately
                to your workspace.
              </p>
            </div>
          </div>

          <aside className="shrink-0 rounded-xl border border-zinc-200/80 bg-white/80 px-4 py-3 text-sm dark:border-white/[0.08] dark:bg-white/[0.03]">
            <div className="text-xs uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Current balance
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums">
              {loading ? "—" : remaining}{" "}
              <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">
                {loading ? "loading..." : `/ ${limit} credits remaining`}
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
                  Best Value
                </span>
              )}
              <h2 className="text-base font-semibold">
                {pack.credits} Analysis Credits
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
                  Valid for all 14 geospatial analysis engines
                </li>
                <li className="flex items-center gap-2">
                  <CheckThickIcon size={12} strokeWidth={3} className="text-emerald-600 dark:text-emerald-400" />
                  Usable in Chat, Tasks, API v1, and MCP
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
                  ? "Applying credits..."
                  : `Add ${pack.credits} credits`}
                <ChevronRightIcon size={15} strokeWidth={1.6} />
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-zinc-500">
          <Link href="/billing/renew" className="underline hover:text-zinc-900 dark:hover:text-zinc-100">
            Compare monthly plans
          </Link>
          <span>·</span>
          <span>{billingFooterLabel}</span>
          <span>·</span>
          <span>Prices in USD</span>
        </div>
      </div>
    </main>
  );
}
