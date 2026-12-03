"use server";

import { headers } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { z } from "zod";

const resetSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
});

const updatePasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .regex(/[A-Z]/, "Password must include at least one uppercase letter.")
      .regex(/[a-z]/, "Password must include at least one lowercase letter.")
      .regex(/[0-9]/, "Password must include at least one number.")
      .regex(
        /[^A-Za-z0-9]/,
        "Password must include at least one special character."
      ),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export async function requestPasswordReset(formData: FormData) {
  const email = (formData.get("email") as string) ?? "";

  const validation = resetSchema.safeParse({ email });
  if (!validation.success) {
    return {
      error: validation.error.errors[0]?.message || "Invalid email address.",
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
    return { error: error.message };
  }

  return {
    success: true,
    message:
      "If an account exists for that email, we have sent a password reset link.",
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
      error: validation.error.errors[0]?.message || "Invalid password.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      error:
        "Your password recovery session has expired. Please request a new reset link.",
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: validation.data.password,
  });

  if (error) {
    return { error: error.message };
  }

  return {
    success: true,
    message: "Your password has been updated. You can now sign in.",
  };
}
