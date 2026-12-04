"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { cookies, headers } from "next/headers";
import { z } from "zod";

const loginSchema = z.object({
  email: z.string().email("Invalid email format."),
  password: z.string().min(1, "Password is required."),
});

export async function login(formData: FormData) {
  const supabase = await createClient();

  const formDataObject = {
    email: formData.get("email") as string,
    password: formData.get("password") as string,
  };

  const validation = loginSchema.safeParse(formDataObject);
  if (!validation.success) {
    return {
      error: validation.error.errors.map((err) => err.message).join(", "),
    };
  }

  const { email, password } = validation.data;

  const { data: authData, error: authError } =
    await supabase.auth.signInWithPassword({ email, password });

  if (authError) {
    return { error: authError.message };
  }

  const { data: userRoles, error: roleError } = await supabase
    .from("user_roles")
    .select("name, role, organization, license_start, license_end")
    .eq("id", authData.user.id)
    .maybeSingle();

  if (roleError) {
    await supabase.auth.signOut();
    return {
      error: "Unable to verify account license status. Please try again.",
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
        error:
          "Your license has expired or not yet started. Please contact support.",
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
    return { error: "Please enter a valid 6-digit authenticator code." };
  }
  const supabase = await createClient();
  const { data: challenge, error: challengeErr } =
    await supabase.auth.mfa.challenge({ factorId });
  if (challengeErr || !challenge?.id) {
    return { error: challengeErr?.message || "Failed to initiate MFA challenge." };
  }
  const { error: verifyErr } = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challenge.id,
    code: cleanCode,
  });
  if (verifyErr) {
    return { error: verifyErr.message || "Invalid verification code." };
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
    redirect(`/login?error=${encodeURIComponent(error?.message || "Google sign-in failed")}`);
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
