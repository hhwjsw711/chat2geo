"use client";

import { initializePaddle, type Environments, type Paddle } from "@paddle/paddle-js";

let paddlePromise: Promise<Paddle | undefined> | null = null;
let initializedKey: string | null = null;

export const PADDLE_CHECKOUT_LOCALE = "zh-Hans";

export function appendPaddleCheckoutLocale(
  url: string,
  locale: string = PADDLE_CHECKOUT_LOCALE
): string {
  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.has("locale")) {
      parsed.searchParams.set("locale", locale);
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

export async function getPaddleClient(
  clientToken: string,
  environment: "sandbox" | "production" = "sandbox"
): Promise<Paddle | undefined> {
  const cacheKey = `${environment}:${clientToken}`;
  if (paddlePromise && initializedKey === cacheKey) {
    return paddlePromise;
  }
  initializedKey = cacheKey;
  paddlePromise = initializePaddle({
    environment: environment as Environments,
    token: clientToken,
    checkout: {
      settings: {
        locale: PADDLE_CHECKOUT_LOCALE,
      },
    },
  });
  return paddlePromise;
}

export async function openPaddleTransactionCheckout(params: {
  transactionId: string;
  clientToken?: string | null;
  environment?: "sandbox" | "production";
  checkoutUrl?: string | null;
  successUrl?: string | null;
  locale?: string;
  onCompleted?: () => void;
}): Promise<boolean> {
  const locale = params.locale?.trim() || PADDLE_CHECKOUT_LOCALE;
  const token =
    params.clientToken || process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN || "";
  if (token) {
    const paddle = await getPaddleClient(token, params.environment ?? "sandbox");
    if (paddle) {
      paddle.Checkout.open({
        transactionId: params.transactionId,
        settings: {
          displayMode: "overlay",
          variant: "one-page",
          locale,
          ...(params.successUrl ? { successUrl: params.successUrl } : {}),
        },
      });
      return true;
    }
  }
  if (params.checkoutUrl) {
    window.location.href = appendPaddleCheckoutLocale(params.checkoutUrl, locale);
    return true;
  }
  return false;
}
