"use server";

import { headers } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { z } from "zod";

const resetSchema = z.object({
  email: z.string().trim().email("请输入有效的邮箱地址。"),
});

const updatePasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "密码长度至少为 8 个字符。")
      .regex(/[A-Z]/, "密码需包含至少一个大写字母。")
      .regex(/[a-z]/, "密码需包含至少一个小写字母。")
      .regex(/[0-9]/, "密码需包含至少一个数字。")
      .regex(/[^A-Za-z0-9]/, "密码需包含至少一个特殊字符。"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "两次输入的密码不一致。",
    path: ["confirmPassword"],
  });

function localizeResetPasswordError(message: string): string {
  const lower = message.toLowerCase();
  if (
    lower.includes("too many requests") ||
    lower.includes("rate limit") ||
    lower.includes("only request this after") ||
    lower.includes("security purposes")
  ) {
    return "请求过于频繁，请稍后再试。";
  }
  if (
    lower.includes("same password") ||
    lower.includes("different from the old password")
  ) {
    return "新密码不能与当前密码相同，请重新设置。";
  }
  if (
    lower.includes("auth session missing") ||
    (lower.includes("session") &&
      (lower.includes("expired") || lower.includes("invalid")))
  ) {
    return "您的密码重置会话已过期，请重新获取重置链接。";
  }
  if (lower.includes("weak password") || lower.includes("password should be")) {
    return "密码强度不足，请使用至少 8 位并包含大小写字母、数字和特殊字符的密码。";
  }
  if (lower.includes("invalid email") || lower.includes("unable to validate email")) {
    return "邮箱地址格式无效，请检查后重试。";
  }
  return message;
}

export async function requestPasswordReset(formData: FormData) {
  const email = (formData.get("email") as string) ?? "";

  const validation = resetSchema.safeParse({ email });
  if (!validation.success) {
    return {
      error: validation.error.errors[0]?.message || "邮箱地址无效。",
    };
  }

  const supabase = await createClient();
  const headerList = await headers();
  const origin =
    headerList.get("origin") ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.BASE_URL ||
    "http://localhost:3000";

  const { error } = await supabase.auth.resetPasswordForEmail(
    validation.data.email,
    {
      redirectTo: `${origin}/auth/callback?next=${encodeURIComponent("/reset-password?mode=recovery")}`,
    }
  );

  if (error) {
    return { error: localizeResetPasswordError(error.message) };
  }

  return {
    success: true,
    message: "如果该邮箱已关联账号，我们已向其发送密码重置链接，请查收邮件。",
  };
}

export async function updatePassword(formData: FormData) {
  const password = (formData.get("password") as string) ?? "";
  const confirmPassword = (formData.get("confirmPassword") as string) ?? "";

  const validation = updatePasswordSchema.safeParse({
    password,
    confirmPassword,
  });
  if (!validation.success) {
    return {
      error: validation.error.errors[0]?.message || "密码格式不符合要求。",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      error: "您的密码重置会话已过期，请重新获取重置链接。",
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: validation.data.password,
  });

  if (error) {
    return { error: localizeResetPasswordError(error.message) };
  }

  return {
    success: true,
    message: "密码更新成功，您现在可以使用新密码登录。",
  };
}
