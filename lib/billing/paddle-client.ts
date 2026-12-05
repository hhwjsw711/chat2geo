"use client";

import { initializePaddle, type Environments, type Paddle } from "@paddle/paddle-js";

let paddlePromise: Promise<Paddle | undefined> | null = null;
let initializedKey: string | null = null;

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
  });
  return paddlePromise;
}

export async function openPaddleTransactionCheckout(params: {
  transactionId: string;
  clientToken?: string | null;
  environment?: "sandbox" | "production";
  checkoutUrl?: string | null;
  successUrl?: string | null;
  onCompleted?: () => void;
}): Promise<boolean> {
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
          ...(params.successUrl ? { successUrl: params.successUrl } : {}),
        },
      });
      return true;
    }
  }
  if (params.checkoutUrl) {
    window.location.href = params.checkoutUrl;
    return true;
  }
  return false;
}
