import crypto from "crypto";

export type PaddleEnvironment = "sandbox" | "production";

export interface PaddleRuntimeConfig {
  apiKey: string;
  environment: PaddleEnvironment;
  baseUrl: string;
  clientToken: string | null;
  webhookSecret: string | null;
}

export function getPaddleConfig(): PaddleRuntimeConfig | null {
  const apiKey = process.env.PADDLE_API_KEY?.trim();
  if (!apiKey) return null;
  const rawEnv = (process.env.PADDLE_ENV || process.env.NEXT_PUBLIC_PADDLE_ENV || "sandbox")
    .trim()
    .toLowerCase();
  const environment: PaddleEnvironment = rawEnv === "production" ? "production" : "sandbox";
  return {
    apiKey,
    environment,
    baseUrl:
      environment === "production"
        ? "https://api.paddle.com"
        : "https://sandbox-api.paddle.com",
    clientToken: process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN?.trim() || null,
    webhookSecret: process.env.PADDLE_WEBHOOK_SECRET?.trim() || null,
  };
}

export function resolvePaddlePriceId(params: {
  plan?: "Essentials" | "Pro";
  creditPack?: 50 | 200 | 500;
}): string | null {
  if (params.plan === "Essentials") return process.env.PADDLE_PRICE_ESSENTIALS?.trim() || null;
  if (params.plan === "Pro") return process.env.PADDLE_PRICE_PRO?.trim() || null;
  if (params.creditPack === 50) return process.env.PADDLE_PRICE_CREDITS_50?.trim() || null;
  if (params.creditPack === 200) return process.env.PADDLE_PRICE_CREDITS_200?.trim() || null;
  if (params.creditPack === 500) return process.env.PADDLE_PRICE_CREDITS_500?.trim() || null;
  return null;
}

export interface PaddleTransactionResult {
  transactionId: string;
  checkoutUrl: string | null;
  status: string;
  environment: PaddleEnvironment;
}

export async function createPaddleTransaction(params: {
  config: PaddleRuntimeConfig;
  priceId: string;
  userId: string;
  email: string;
  plan?: "Essentials" | "Pro";
  creditPack?: 50 | 200 | 500;
  successUrl: string;
}): Promise<PaddleTransactionResult> {
  const isPublicHttps = /^https:\/\/(?!localhost\b|127\.0\.0\.1\b)/i.test(params.successUrl);
  const res = await fetch(`${params.config.baseUrl}/transactions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      items: [{ price_id: params.priceId, quantity: 1 }],
      collection_mode: "automatic",
      ...(isPublicHttps ? { checkout: { url: params.successUrl } } : {}),
      custom_data: {
        userId: params.userId,
        email: params.email,
        plan: params.plan ?? null,
        creditPack: params.creditPack ?? null,
      },
    }),
    cache: "no-store",
  });

  const payload = (await res.json().catch(() => ({}))) as {
    data?: {
      id?: string;
      status?: string;
      checkout?: { url?: string | null };
    };
    error?: { detail?: string; code?: string };
  };

  if (!res.ok || !payload.data?.id) {
    throw new Error(
      payload.error?.detail ||
        payload.error?.code ||
        `Paddle transaction creation failed (${res.status})`
    );
  }

  return {
    transactionId: payload.data.id,
    checkoutUrl: payload.data.checkout?.url ?? null,
    status: payload.data.status || "ready",
    environment: params.config.environment,
  };
}

export async function findPaddleCustomerIdByEmail(
  config: PaddleRuntimeConfig,
  email: string
): Promise<string | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const res = await fetch(
    `${config.baseUrl}/customers?email=${encodeURIComponent(normalized)}`,
    {
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
      },
      cache: "no-store",
    }
  );
  if (!res.ok) return null;
  const payload = (await res.json().catch(() => ({}))) as {
    data?: Array<{ id?: string; email?: string; status?: string }>;
  };
  const match = (payload.data ?? []).find(
    (c) => typeof c.id === "string" && c.status !== "archived"
  );
  return match?.id ?? null;
}

export async function createPaddlePortalSession(
  config: PaddleRuntimeConfig,
  customerId: string
): Promise<{ portalUrl: string }> {
  const res = await fetch(
    `${config.baseUrl}/customers/${encodeURIComponent(customerId)}/portal-sessions`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
      cache: "no-store",
    }
  );
  const payload = (await res.json().catch(() => ({}))) as {
    data?: { urls?: { general?: { overview?: string } } };
    error?: { detail?: string };
  };
  const portalUrl = payload.data?.urls?.general?.overview;
  if (!res.ok || !portalUrl) {
    throw new Error(
      payload.error?.detail || `Paddle portal session creation failed (${res.status})`
    );
  }
  return { portalUrl };
}

/**
 * Verifies Paddle Billing webhook `Paddle-Signature: ts=<unix>;h1=<hex>` using
 * HMAC-SHA256 over `${ts}:${rawBody}` with constant-time comparison and replay window check.
 */
export function verifyPaddleWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string,
  options?: { nowMs?: number; maxAgeSeconds?: number }
): { valid: boolean; reason?: string } {
  if (!signatureHeader || !webhookSecret) {
    return { valid: false, reason: "Missing signature header or webhook secret" };
  }

  const parts = new Map<string, string[]>();
  for (const segment of signatureHeader.split(";")) {
    const idx = segment.indexOf("=");
    if (idx === -1) continue;
    const key = segment.slice(0, idx).trim();
    const value = segment.slice(idx + 1).trim();
    if (!key || !value) continue;
    const list = parts.get(key) ?? [];
    list.push(value);
    parts.set(key, list);
  }

  const tsRaw = parts.get("ts")?.[0];
  const signatures = parts.get("h1") ?? [];
  if (!tsRaw || signatures.length === 0) {
    return { valid: false, reason: "Malformed Paddle-Signature header" };
  }

  const tsSeconds = Number(tsRaw);
  if (!Number.isFinite(tsSeconds)) {
    return { valid: false, reason: "Invalid timestamp in Paddle-Signature" };
  }

  const maxAge = options?.maxAgeSeconds ?? 300;
  const nowSeconds = Math.floor((options?.nowMs ?? Date.now()) / 1000);
  if (Math.abs(nowSeconds - tsSeconds) > maxAge) {
    return { valid: false, reason: "Paddle-Signature timestamp outside replay window" };
  }

  const expectedHex = crypto
    .createHmac("sha256", webhookSecret)
    .update(`${tsRaw}:${rawBody}`, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "utf8");

  for (const sig of signatures) {
    const actualBuf = Buffer.from(sig, "utf8");
    if (
      actualBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(actualBuf, expectedBuf)
    ) {
      return { valid: true };
    }
  }

  return { valid: false, reason: "Paddle-Signature digest mismatch" };
}
