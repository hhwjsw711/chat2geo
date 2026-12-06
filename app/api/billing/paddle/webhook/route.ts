import { NextResponse } from "next/server";
import {
  flushSupabaseSyncs,
  hydrateUserStoreIfNeeded,
  updateSelfHostedBilling,
} from "@/lib/backend/store";
import {
  claimPaddleEvent,
  releasePaddleEvent,
  setPaddleCustomerId,
} from "@/lib/backend/protocol-store";
import { getPaddleConfig, verifyPaddleWebhookSignature } from "@/lib/billing/paddle";

interface PaddleWebhookPayload {
  event_id?: string;
  event_type?: string;
  data?: {
    id?: string;
    customer_id?: string;
    status?: string;
    custom_data?: {
      userId?: string;
      plan?: "Essentials" | "Pro" | "Enterprise" | null;
      creditPack?: number | null;
    };
  };
}

export async function POST(request: Request) {
  const config = getPaddleConfig();
  const webhookSecret = config?.webhookSecret || process.env.PADDLE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return NextResponse.json(
      { error: "PADDLE_WEBHOOK_SECRET is not configured." },
      { status: 503 }
    );
  }

  const rawBody = await request.text();
  const sigHeader = request.headers.get("paddle-signature");
  const verification = verifyPaddleWebhookSignature(rawBody, sigHeader, webhookSecret);
  if (!verification.valid) {
    return NextResponse.json(
      { error: verification.reason || "Invalid Paddle signature" },
      { status: 401 }
    );
  }

  let event: PaddleWebhookPayload;
  try {
    event = JSON.parse(rawBody) as PaddleWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const eventId = typeof event.event_id === "string" ? event.event_id.trim() : "";
  const eventType = event.event_type ?? "";
  if (eventId && !claimPaddleEvent(eventId)) {
    return NextResponse.json({ received: true, duplicate: true, eventId, eventType });
  }

  const custom = event.data?.custom_data;
  const userId = typeof custom?.userId === "string" ? custom.userId : null;
  const customerId =
    typeof event.data?.customer_id === "string" ? event.data.customer_id : null;

  let shouldFlush = false;
  try {
    if (userId) {
      await hydrateUserStoreIfNeeded(userId, true);
    }

    if (userId && customerId) {
      setPaddleCustomerId(userId, customerId);
    }

    if (userId) {
      if (
        eventType === "subscription.activated" ||
        eventType === "subscription.updated"
      ) {
        const plan =
          custom?.plan === "Pro" || custom?.plan === "Enterprise"
            ? custom.plan
            : "Essentials";
        updateSelfHostedBilling(userId, { plan });
        shouldFlush = true;
      } else if (eventType === "subscription.canceled") {
        updateSelfHostedBilling(userId, { plan: "Trial" });
        shouldFlush = true;
      } else if (eventType === "transaction.completed") {
        const addCredits =
          typeof custom?.creditPack === "number" && custom.creditPack > 0
            ? custom.creditPack
            : 0;
        const plan =
          custom?.plan === "Essentials" ||
          custom?.plan === "Pro" ||
          custom?.plan === "Enterprise"
            ? custom.plan
            : undefined;
        if (addCredits > 0 || plan) {
          updateSelfHostedBilling(userId, {
            ...(plan ? { plan } : {}),
            ...(addCredits > 0 ? { addAnalysisCredits: addCredits } : {}),
          });
          shouldFlush = true;
        }
      }
    }
  } catch (err) {
    if (eventId) releasePaddleEvent(eventId);
    throw err;
  }

  if (shouldFlush) {
    await flushSupabaseSyncs();
  }

  return NextResponse.json({ received: true, eventId: eventId || null, eventType });
}
