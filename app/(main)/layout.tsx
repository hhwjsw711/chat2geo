import localFont from "next/font/local";
import "./styles.css";
import "maplibre-gl/dist/maplibre-gl.css";
import { createClient } from "@/utils/supabase/server";
import { redirect } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import { getUserProfile } from "./actions/get-user-profile";
import ClientWrapper from "@/components/client-wrapper";
import { TooltipProvider } from "@/components/ui/tooltip";

const geistSans = localFont({
  src: "../fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "../fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

export const metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://app.chat2geo.com"
  ),
  title: "Chat2Geo",
  description: "AI-powered geospatial intelligence & analytics",
  manifest: "/manifest.json",
  icons: {
    icon: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    title: "Chat2Geo",
    description: "AI-powered geospatial intelligence & analytics",
    images: ["/opengraph-image.png"],
  },
};

interface LayoutUserProfile {
  email: string;
  name: string;
  role: string;
  organization: string;
  licenseStart: string;
  licenseEnd: string;
}

function buildLocalDevProfile(): LayoutUserProfile {
  if (
    process.env.NODE_ENV !== "production" &&
    process.env.ALLOW_LOCAL_DEV_AUTH === "true" &&
    process.env.AUDIT_PERSONA === "ref-trial"
  ) {
    return {
      email: "miya32@zumi.dev",
      name: "Mi Ya",
      role: "USER",
      organization: "ZuMi",
      licenseStart: "2026-12-03",
      licenseEnd: "2026-12-17",
    };
  }
  const today = new Date();
  const end = new Date(today.getTime() + 14 * 86_400_000);
  return {
    email: "dev@chat2geo.local",
    name: "Local Developer",
    role: "ADMIN",
    organization: "Self-Hosted Workspace",
    licenseStart: today.toISOString().slice(0, 10),
    licenseEnd: end.toISOString().slice(0, 10),
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let userProfile: LayoutUserProfile | null = null;
  let redirectTarget: string | null = null;

  const isProd = process.env.NODE_ENV === "production";
  const hasSupabaseEnv = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  if (hasSupabaseEnv) {
    try {
      const supabase = await createClient();
      const { data: authResults, error } = await supabase.auth.getUser();
      if (error || !authResults?.user) {
        if (isProd) {
          redirectTarget = "/login";
        } else {
          userProfile = buildLocalDevProfile();
        }
      } else {
        // Enforce MFA AAL2 whenever the user has enrolled a verified second factor
        try {
          const { data: aalData } =
            await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
          if (
            aalData &&
            aalData.currentLevel === "aal1" &&
            aalData.nextLevel === "aal2"
          ) {
            redirectTarget = "/login?mfa=required";
          }
        } catch {
          // If MFA API is unavailable, continue normally
        }

        if (!redirectTarget) {
          const dbProfile = await getUserProfile();
          if (dbProfile) {
            userProfile = {
              email: dbProfile.email ?? authResults.user.email ?? "",
              name:
                dbProfile.name ??
                (authResults.user.user_metadata?.full_name as string | undefined) ??
                authResults.user.email?.split("@")[0] ??
                "User",
              role: dbProfile.role ?? "USER",
              organization: dbProfile.organization ?? "",
              licenseStart: dbProfile.licenseStart ?? "",
              licenseEnd: dbProfile.licenseEnd ?? "",
            };
          } else {
            // Authenticated Supabase user without user_roles row yet: build from real Auth metadata (never dev persona!)
            const meta = authResults.user.user_metadata ?? {};
            const today = new Date();
            const trialEnd = new Date(today.getTime() + 14 * 86_400_000);
            userProfile = {
              email: authResults.user.email ?? "",
              name:
                (meta.full_name as string | undefined) ||
                [meta.first_name, meta.last_name].filter(Boolean).join(" ") ||
                authResults.user.email?.split("@")[0] ||
                "User",
              role: "TRIAL",
              organization: (meta.organization as string | undefined) || "",
              licenseStart: today.toISOString().slice(0, 10),
              licenseEnd: trialEnd.toISOString().slice(0, 10),
            };
          }
        }
      }
    } catch {
      if (isProd) {
        redirectTarget = "/login";
      } else {
        userProfile = buildLocalDevProfile();
      }
    }
  } else if (isProd) {
    redirectTarget = "/login";
  } else {
    userProfile = buildLocalDevProfile();
  }

  // Always call Next.js redirect() outside try/catch
  if (redirectTarget) {
    redirect(redirectTarget);
  }

  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} font-sans`}
      >
        <TooltipProvider>
          <ClientWrapper userProfile={userProfile}>{children}</ClientWrapper>
        </TooltipProvider>
        <Analytics />
      </body>
    </html>
  );
}
