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
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

export const metadata = {
  title: "GeoRetina AI",
  description: "AI-powered geospatial analytics",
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
  let mustRedirectToLogin = false;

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
          mustRedirectToLogin = true;
        } else {
          userProfile = buildLocalDevProfile();
        }
      } else {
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
          const yearLater = new Date(today.getTime() + 365 * 86_400_000);
          userProfile = {
            email: authResults.user.email ?? "",
            name:
              (meta.full_name as string | undefined) ||
              [meta.first_name, meta.last_name].filter(Boolean).join(" ") ||
              authResults.user.email?.split("@")[0] ||
              "User",
            role: "USER",
            organization: (meta.organization as string | undefined) || "",
            licenseStart: today.toISOString().slice(0, 10),
            licenseEnd: yearLater.toISOString().slice(0, 10),
          };
        }
      }
    } catch {
      if (isProd) {
        mustRedirectToLogin = true;
      } else {
        userProfile = buildLocalDevProfile();
      }
    }
  } else if (isProd) {
    mustRedirectToLogin = true;
  } else {
    userProfile = buildLocalDevProfile();
  }

  // Always call Next.js redirect() outside try/catch
  if (mustRedirectToLogin) {
    redirect("/login");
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
