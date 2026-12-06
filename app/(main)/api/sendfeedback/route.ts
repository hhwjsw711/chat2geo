import FormData from "form-data";
import Mailgun from "mailgun.js";
import { NextResponse } from "next/server";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";

function getAllowedOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.BASE_URL?.trim() ||
    "http://localhost:3000"
  );
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      "Access-Control-Allow-Origin": getAllowedOrigin(),
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    },
  });
}

export async function POST(req: Request) {
  const ctx = await resolveRequestContext(req);
  if (!ctx) {
    return NextResponse.json({ error: "未登录，请先登录后再操作。" }, { status: 401 });
  }
  if (!hasScope(ctx, "write") && !hasScope(ctx, "chats:write")) {
    return NextResponse.json({ error: "当前 API 密钥权限不足" }, { status: 403 });
  }
  const rateLimited = enforceRateLimit(`${ctx.userId}:feedback`, 10);
  if (rateLimited) return rateLimited;

  const contentType = req.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    return NextResponse.json(
      { error: "不支持的请求格式，请使用 JSON 格式提交。" },
      { status: 415 }
    );
  }

  let body: { message?: string; category?: string };
  try {
    body = (await req.json()) as { message?: string; category?: string };
  } catch {
    return NextResponse.json(
      { error: "无效的 JSON 请求体。" },
      { status: 400 }
    );
  }

  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 5000) {
    return NextResponse.json(
      { error: "请填写反馈内容（最多 5,000 个字符）。" },
      { status: 400 }
    );
  }

  const resendApiKey = process.env.RESEND_API_KEY?.trim() || "";
  const apiKey = process.env.MAILGUN_API_KEY?.trim() || "";
  const domain = process.env.MAILGUN_DOMAIN?.trim() || "";
  const recipientEmail = process.env.RECIPIENT_EMAIL?.trim() || "";
  const senderEmail = process.env.SENDER_EMAIL?.trim() || "";

  const subject = `New Feedback (${body.category || "General"}) for Chat2Geo`;
  const textBody = `From: ${ctx.email} (${ctx.name})\n\n${message}`;

  // Prefer Resend when configured (free tier, no credit card; defaults sender to onboarding@resend.dev)
  if (resendApiKey && recipientEmail) {
    const recipients = recipientEmail
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (recipients.length > 0) {
      const resendSender = senderEmail || "onboarding@resend.dev";
      const fromHeader = resendSender.includes("<")
        ? resendSender
        : `Chat2Geo <${resendSender}>`;
      const payload: Record<string, unknown> = {
        from: fromHeader,
        to: recipients,
        subject,
        text: textBody,
      };
      if (ctx.email && ctx.email.includes("@")) {
        payload.reply_to = ctx.email;
      }
      try {
        const resendResponse = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(15_000),
        });
        if (!resendResponse.ok) {
          const errText = await resendResponse.text().catch(() => "");
          console.error(
            `[sendfeedback] Resend delivery failed (${resendResponse.status}):`,
            errText.slice(0, 500)
          );
          return NextResponse.json(
            { error: "反馈邮件发送失败，请稍后重试。" },
            { status: 502 }
          );
        }
        return NextResponse.json({
          submitted: true,
          delivery: "email",
          provider: "resend",
        });
      } catch (resendErr) {
        console.error("[sendfeedback] Resend delivery failed:", resendErr);
        return NextResponse.json(
          { error: "反馈邮件发送失败，请稍后重试。" },
          { status: 502 }
        );
      }
    }
  }

  // Fallback to Mailgun when configured; otherwise record cleanly in server log
  if (apiKey && domain && recipientEmail && senderEmail) {
    try {
      const mailgun = new Mailgun(FormData);
      const client = mailgun.client({ username: "api", key: apiKey });
      const fromHeader = senderEmail.includes("<")
        ? senderEmail
        : `Chat2Geo <${senderEmail}>`;
      await client.messages.create(domain, {
        from: fromHeader,
        to: recipientEmail,
        subject,
        text: textBody,
      });
      return NextResponse.json({
        submitted: true,
        delivery: "email",
        provider: "mailgun",
      });
    } catch (mailErr) {
      console.error("[sendfeedback] Mailgun delivery failed:", mailErr);
      return NextResponse.json(
        { error: "反馈邮件发送失败，请稍后重试。" },
        { status: 502 }
      );
    }
  }

  console.info(
    `[sendfeedback] Received feedback from ${ctx.email}: ${message.slice(0, 300)}`
  );
  return NextResponse.json({ submitted: true, delivery: "recorded" });
}
