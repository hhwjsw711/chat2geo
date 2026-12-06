import { NextResponse } from "next/server";
import { isSessionAuth, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";
import { getPaddleCustomerId, setPaddleCustomerId } from "@/lib/backend/protocol-store";
import {
  createPaddlePortalSession,
  findPaddleCustomerIdByEmail,
  getPaddleConfig,
} from "@/lib/billing/paddle";

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx || !isSessionAuth(ctx)) {
    return NextResponse.json({ error: "Interactive session required." }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const config = getPaddleConfig();
  if (!config) {
    return NextResponse.json(
      { error: "Paddle Billing is not configured.", code: "PADDLE_NOT_CONFIGURED" },
      { status: 501 }
    );
  }

  let customerId = getPaddleCustomerId(ctx.userId);
  if (!customerId && ctx.email) {
    customerId = await findPaddleCustomerIdByEmail(config, ctx.email).catch(() => null);
    if (customerId) {
      setPaddleCustomerId(ctx.userId, customerId);
    }
  }
  if (!customerId) {
    return NextResponse.json(
      { error: "No active Paddle customer profile found for this account." },
      { status: 404 }
    );
  }

  try {
    const portal = await createPaddlePortalSession(config, customerId);
    return NextResponse.json(portal);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to open Paddle portal." },
      { status: 502 }
    );
  }
}
