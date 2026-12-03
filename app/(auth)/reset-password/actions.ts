"use server";

import { headers } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { z } from "zod";

const resetSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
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
    "http://localhost:3000";

  const { error } = await supabase.auth.resetPasswordForEmail(
    validation.data.email,
    {
      redirectTo: `${origin}/auth/callback?next=/reset-password`,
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
