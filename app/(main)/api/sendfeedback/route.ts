import FormData from "form-data";
import Mailgun from "mailgun.js";
import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";

const API_KEY = process.env.MAILGUN_API_KEY || "";
const DOMAIN = process.env.MAILGUN_DOMAIN || "";
const ALLOWED_ORIGIN =
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.BASE_URL ||
  "http://localhost:3000";
const RECIPIENT_EMAIL = process.env.RECIPIENT_EMAIL;
const SENDER_EMAIL = process.env.SENDER_EMAIL;

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    },
  });
}

export async function POST(req: Request) {
  const ctx = await resolveRequestContext(req);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthenticated!" }, { status: 401 });
  }
  if (!hasScope(ctx, "write") && !hasScope(ctx, "chats:write")) {
    return NextResponse.json({ error: "Insufficient scope" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(`${ctx.userId}:feedback`, 10);
  if (rateLimited) return rateLimited;

  const contentType = req.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    return NextResponse.json(
      { error: "Unsupported media type. Please send JSON." },
      { status: 415 }
    );
  }

  let body: { message?: string; category?: string };
  try {
    body = (await req.json()) as { message?: string; category?: string };
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 5000) {
    return NextResponse.json(
      { error: "Feedback message is required (max 5,000 characters)." },
      { status: 400 }
    );
  }

  // If Mailgun is configured, dispatch email; otherwise record cleanly in server log
  if (API_KEY && DOMAIN && RECIPIENT_EMAIL && SENDER_EMAIL) {
    try {
      const mailgun = new Mailgun(FormData);
      const client = mailgun.client({ username: "api", key: API_KEY });
      await client.messages.create(DOMAIN, {
        from: `GeoRetina AI ${SENDER_EMAIL}`,
        to: RECIPIENT_EMAIL,
        subject: `New Feedback (${body.category || "General"}) for GeoRetina AI`,
        text: `From: ${ctx.email} (${ctx.name})\n\n${message}`,
      });
      return NextResponse.json({ submitted: true, delivery: "email" });
    } catch (mailErr) {
      console.error("[sendfeedback] Mailgun delivery failed:", mailErr);
      return NextResponse.json(
        { error: "Failed to deliver feedback email" },
        { status: 502 }
      );
    }
  }

  console.info(
    `[sendfeedback] Received feedback from ${ctx.email}: ${message.slice(0, 300)}`
  );
  return NextResponse.json({ submitted: true, delivery: "recorded" });
}
