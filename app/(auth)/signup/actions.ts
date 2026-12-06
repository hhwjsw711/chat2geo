"use server";

import { headers } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { z } from "zod";

const PERSONAL_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.uk",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "zoho.com",
  "yandex.com",
  "mail.com",
  "gmx.com",
  "qq.com",
  "163.com",
  "126.com",
  "sina.com",
]);

const signupSchema = z
  .object({
    firstName: z.string().trim().min(1, "请输入名字。"),
    lastName: z.string().trim().min(1, "请输入姓氏。"),
    organization: z.string().trim().optional().default(""),
    email: z.string().trim().email("请输入有效的邮箱地址。"),
    password: z
      .string()
      .min(8, "密码长度至少为 8 个字符。")
      .regex(/[A-Z]/, "密码需包含至少一个大写字母。")
      .regex(/[a-z]/, "密码需包含至少一个小写字母。")
      .regex(/[0-9]/, "密码需包含至少一个数字。")
      .regex(/[^A-Za-z0-9]/, "密码需包含至少一个特殊字符。"),
    passwordConfirm: z.string(),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    message: "两次输入的密码不一致。",
    path: ["passwordConfirm"],
  });

function localizeSignupError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("already registered") || lower.includes("already exists")) {
    return "该邮箱已注册，请直接登录或重置密码。";
  }
  if (lower.includes("too many requests") || lower.includes("rate limit")) {
    return "请求过于频繁，请稍后再试。";
  }
  if (lower.includes("signup is disabled") || lower.includes("signups not allowed")) {
    return "当前暂未开放自助注册，请联系管理员。";
  }
  if (lower.includes("weak password") || lower.includes("password should be")) {
    return "密码强度不足，请使用至少 8 位并包含大小写字母、数字和特殊字符的密码。";
  }
  if (lower.includes("invalid email") || lower.includes("unable to validate email")) {
    return "邮箱地址格式无效，请检查后重试。";
  }
  return message;
}

export async function signup(formData: FormData) {
  const payload = {
    firstName: (formData.get("firstName") as string) ?? "",
    lastName: (formData.get("lastName") as string) ?? "",
    organization: (formData.get("organization") as string) ?? "",
    email: (formData.get("email") as string) ?? "",
    password: (formData.get("password") as string) ?? "",
    passwordConfirm: (formData.get("passwordConfirm") as string) ?? "",
  };

  const validation = signupSchema.safeParse(payload);
  if (!validation.success) {
    return {
      error: validation.error.errors[0]?.message || "表单填写有误，请检查后重试。",
    };
  }

  const { firstName, lastName, organization, email, password } =
    validation.data;

  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  if (PERSONAL_EMAIL_DOMAINS.has(domain)) {
    return {
      error: "请使用您的组织或企业邮箱注册账号。",
    };
  }

  const supabase = await createClient();
  const headerList = await headers();
  const origin =
    headerList.get("origin") ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "http://localhost:3000";

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/api/auth/confirm`,
      data: {
        first_name: firstName,
        last_name: lastName,
        full_name: `${firstName} ${lastName}`.trim(),
        organization,
      },
    },
  });

  if (error) {
    return { error: localizeSignupError(error.message) };
  }

  return {
    success: true,
    message: "账号创建成功！请前往您的组织或企业邮箱查收验证邮件以激活账号。",
  };
}
