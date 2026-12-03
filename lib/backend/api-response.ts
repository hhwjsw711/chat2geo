import crypto from "crypto";
import { NextResponse } from "next/server";

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 120;

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();

export interface RateLimitState {
  limit: number;
  remaining: number;
  resetSeconds: number;
  exceeded: boolean;
}

export function checkApiRateLimit(key: string, limit = RATE_LIMIT_MAX_REQUESTS): RateLimitState {
  const now = Date.now();
  // Periodic pruning when map grows large
  if (rateBuckets.size > 2000) {
    for (const [k, b] of rateBuckets.entries()) {
      if (b.resetAt <= now) rateBuckets.delete(k);
    }
  }
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + RATE_LIMIT_WINDOW_MS;
    rateBuckets.set(key, { count: 1, resetAt });
    return {
      limit,
      remaining: Math.max(0, limit - 1),
      resetSeconds: Math.ceil(resetAt / 1000),
      exceeded: false,
    };
  }
  existing.count += 1;
  return {
    limit,
    remaining: Math.max(0, limit - existing.count),
    resetSeconds: Math.ceil(existing.resetAt / 1000),
    exceeded: existing.count > limit,
  };
}

export function peekApiRateLimit(
  key: string,
  limit = RATE_LIMIT_MAX_REQUESTS
): RateLimitState {
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    return {
      limit,
      remaining: limit,
      resetSeconds: Math.ceil((now + RATE_LIMIT_WINDOW_MS) / 1000),
      exceeded: false,
    };
  }
  return {
    limit,
    remaining: Math.max(0, limit - existing.count),
    resetSeconds: Math.ceil(existing.resetAt / 1000),
    exceeded: existing.count > limit,
  };
}

export function enforceRateLimit(
  rateKey: string,
  limit = RATE_LIMIT_MAX_REQUESTS
): NextResponse | null {
  const rate = checkApiRateLimit(rateKey || "anonymous", limit);
  if (!rate.exceeded) return null;
  const requestId = newRequestId();
  const retryAfter = Math.max(1, rate.resetSeconds - Math.floor(Date.now() / 1000));
  return NextResponse.json(
    {
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: `Rate limit of ${rate.limit} requests per minute exceeded. Retry after ${retryAfter}s.`,
        timestamp: new Date().toISOString(),
        requestId,
      },
    },
    {
      status: 429,
      headers: {
        "X-Request-ID": requestId,
        "X-RateLimit-Limit": String(rate.limit),
        "X-RateLimit-Remaining": "0",
        "X-RateLimit-Reset": String(rate.resetSeconds),
        "Retry-After": String(retryAfter),
      },
    }
  );
}

export function buildApiHeaders(
  requestId: string,
  rateKey?: string
): Record<string, string> {
  const rate = peekApiRateLimit(rateKey || "anonymous");
  return {
    "X-Request-ID": requestId,
    "X-RateLimit-Limit": String(rate.limit),
    "X-RateLimit-Remaining": String(rate.remaining),
    "X-RateLimit-Reset": String(rate.resetSeconds),
  };
}

export function newRequestId(): string {
  return `req_${crypto.randomBytes(8).toString("hex")}`;
}

export function apiV1Json<T>(
  payload: T,
  options?: { status?: number; rateKey?: string; requestId?: string }
): NextResponse {
  const requestId = options?.requestId || newRequestId();
  const headers = buildApiHeaders(requestId, options?.rateKey);
  return NextResponse.json(payload, {
    status: options?.status ?? 200,
    headers,
  });
}

export function apiV1Error(
  code: string,
  message: string,
  status: number,
  options?: { rateKey?: string; requestId?: string; details?: Record<string, unknown> }
): NextResponse {
  const requestId = options?.requestId || newRequestId();
  const headers = buildApiHeaders(requestId, options?.rateKey);
  return NextResponse.json(
    {
      error: {
        code,
        message,
        timestamp: new Date().toISOString(),
        requestId,
        ...(options?.details ? { details: options.details } : {}),
      },
    },
    { status, headers }
  );
}
