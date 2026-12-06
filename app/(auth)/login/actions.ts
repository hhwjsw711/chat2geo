"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { cookies, headers } from "next/headers";
import { z } from "zod";

const loginSchema = z.object({
  email: z.string().email("邮箱格式不正确。"),
  password: z.string().min(1, "请输入密码。"),
});

function localizeLoginError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "邮箱或密码错误，请检查后重试。";
  }
  if (lower.includes("email not confirmed")) {
    return "您的邮箱尚未验证，请先前往邮箱完成验证。";
  }
  if (lower.includes("too many requests") || lower.includes("rate limit")) {
    return "请求过于频繁，请稍后再试。";
  }
  if (lower.includes("user banned") || lower.includes("banned")) {
    return "该账号已被停用，请联系技术支持。";
  }
  if (lower.includes("invalid email") || lower.includes("unable to validate email")) {
    return "邮箱地址格式无效，请检查后重试。";
  }
  return message;
}

function localizeMfaError(message?: string, fallback = "验证码无效或已过期，请重新输入。"): string {
  if (!message) return fallback;
  const lower = message.toLowerCase();
  if (
    lower.includes("invalid totp") ||
    lower.includes("invalid code") ||
    lower.includes("invalid verification") ||
    lower.includes("expired")
  ) {
    return "验证码无效或已过期，请重新输入。";
  }
  if (lower.includes("too many requests") || lower.includes("rate limit")) {
    return "验证尝试过于频繁，请稍后再试。";
  }
  if (lower.includes("factor not found")) {
    return "未找到有效的双重身份验证配置，请重新登录。";
  }
  return fallback;
}

function localizeGoogleOAuthError(message?: string): string {
  if (!message) return "Google 登录失败，请稍后重试。";
  const lower = message.toLowerCase();
  if (lower.includes("provider is not enabled") || lower.includes("unsupported provider")) {
    return "Google 登录暂未启用，请使用邮箱和密码登录。";
  }
  if (lower.includes("too many requests") || lower.includes("rate limit")) {
    return "请求过于频繁，请稍后再试。";
  }
  return "Google 登录失败，请稍后重试。";
}

export async function login(formData: FormData) {
  const supabase = await createClient();

  const formDataObject = {
    email: formData.get("email") as string,
    password: formData.get("password") as string,
  };

  const validation = loginSchema.safeParse(formDataObject);
  if (!validation.success) {
    const joined = validation.error.errors
      .map((err) => err.message.replace(/。$/, ""))
      .join("；");
    return {
      error: `${joined}。`,
    };
  }

  const { email, password } = validation.data;

  const { data: authData, error: authError } =
    await supabase.auth.signInWithPassword({ email, password });

  if (authError) {
    return { error: localizeLoginError(authError.message) };
  }

  const { data: userRoles, error: roleError } = await supabase
    .from("user_roles")
    .select("name, role, organization, license_start, license_end")
    .eq("id", authData.user.id)
    .maybeSingle();

  if (roleError) {
    await supabase.auth.signOut();
    return {
      error: "无法验证账号许可状态，请稍后重试。",
    };
  }

  if (userRoles) {
    const { name, role, organization, license_start, license_end } = userRoles;

    const currentDate = new Date();
    const licenseStartDate = new Date(
      /^\d{4}-\d{2}-\d{2}$/.test(String(license_start))
        ? `${license_start}T00:00:00.000Z`
        : license_start
    );
    const licenseEndDate = new Date(
      /^\d{4}-\d{2}-\d{2}$/.test(String(license_end))
        ? `${license_end}T23:59:59.999Z`
        : license_end
    );

    if (currentDate < licenseStartDate || currentDate > licenseEndDate) {
      await supabase.auth.signOut();
      return {
        error: "您的使用许可尚未生效或已过期，请联系技术支持。",
      };
    }

    // Check if the user has enrolled TOTP MFA factors requiring AAL2 upgrade
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const verifiedTotp = factors?.totp?.find((f) => f.status === "verified");
      if (verifiedTotp) {
        return {
          mfaRequired: true,
          factorId: verifiedTotp.id,
          userEmail: email,
          userName: name,
          userRole: role,
          userOrganization: organization,
          licenseStartString: license_start,
          licenseEndString: license_end,
        };
      }
    }

    return {
      success: true,
      userEmail: email,
      userName: name,
      userRole: role,
      userOrganization: organization,
      licenseStartString: license_start,
      licenseEndString: license_end,
    };
  }

  // Fallback for newly self-registered users whose user_roles row has not been provisioned yet
  const meta = authData.user?.user_metadata ?? {};
  const fallbackName =
    meta.full_name ||
    [meta.first_name, meta.last_name].filter(Boolean).join(" ") ||
    email.split("@")[0];

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const verifiedTotp = factors?.totp?.find((f) => f.status === "verified");
    if (verifiedTotp) {
      return {
        mfaRequired: true,
        factorId: verifiedTotp.id,
        userEmail: email,
        userName: fallbackName,
        userRole: "USER",
        userOrganization: meta.organization || "",
        licenseStartString: new Date().toISOString().slice(0, 10),
        licenseEndString: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10),
      };
    }
  }

  return {
    success: true,
    userEmail: email,
    userName: fallbackName,
    userRole: "USER",
    userOrganization: meta.organization || "",
    licenseStartString: new Date().toISOString().slice(0, 10),
    licenseEndString: new Date(
      Date.now() + 14 * 24 * 60 * 60 * 1000
    )
      .toISOString()
      .slice(0, 10),
  };
}

export async function verifyLoginMfa(factorId: string, code: string) {
  const cleanCode = code.trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    return { error: "请输入有效的 6 位身份验证器验证码。" };
  }
  const supabase = await createClient();
  const { data: challenge, error: challengeErr } =
    await supabase.auth.mfa.challenge({ factorId });
  if (challengeErr || !challenge?.id) {
    return {
      error: localizeMfaError(challengeErr?.message, "发起 MFA 验证失败，请重试。"),
    };
  }
  const { error: verifyErr } = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challenge.id,
    code: cleanCode,
  });
  if (verifyErr) {
    return {
      error: localizeMfaError(verifyErr.message, "验证码无效或已过期，请重新输入。"),
    };
  }
  return { success: true };
}

export async function signInWithGoogle() {
  const supabase = await createClient();
  const headerList = await headers();
  const origin =
    headerList.get("origin") ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "http://localhost:3000";

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${origin}/auth/callback`,
    },
  });

  if (error || !data.url) {
    redirect(`/login?error=${encodeURIComponent(localizeGoogleOAuthError(error?.message))}`);
  }

  redirect(data.url);
}

export async function logout() {
  const supabase = await createClient();

  await supabase.auth.signOut();

  (await cookies()).delete("arcgis_access_token");

  revalidatePath("/");
  redirect("/login");
}
