import localFont from "next/font/local";
import "./styles.css";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/components/theme-provider";
import { Analytics } from "@vercel/analytics/next";
import { createClient } from "@/utils/supabase/server";
import { getUserProfile } from "@/app/(main)/actions/get-user-profile";
import ClientHydrator, {
  type ClientUserProfile,
} from "@/components/client-hydrator";
import ToastMessage from "@/features/ui/toast-message";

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

async function resolveStandaloneUserProfile(): Promise<ClientUserProfile | null> {
  const hasSupabaseEnv = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  if (hasSupabaseEnv) {
    try {
      const supabase = await createClient();
      const { data, error } = await supabase.auth.getUser();
      if (!error && data?.user) {
        try {
          const { data: aalData } =
            await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
          if (
            aalData &&
            aalData.currentLevel === "aal1" &&
            aalData.nextLevel === "aal2"
          ) {
            return null;
          }
        } catch {
          // Ignore MFA API unavailability
        }
        const dbProfile = await getUserProfile();
        const meta = data.user.user_metadata ?? {};
        return {
          email: dbProfile?.email ?? data.user.email ?? "",
          name:
            dbProfile?.name ??
            (meta.full_name as string | undefined) ??
            data.user.email?.split("@")[0] ??
            "User",
          role: dbProfile?.role ?? "USER",
          organization:
            dbProfile?.organization ??
            (meta.organization as string | undefined) ??
            "",
          licenseStart: dbProfile?.licenseStart ?? "",
          licenseEnd: dbProfile?.licenseEnd ?? "",
        };
      }
    } catch {
      // Unauthenticated standalone route (e.g. public report)
    }
  }
  if (process.env.NODE_ENV !== "production") {
    if (
      process.env.ALLOW_LOCAL_DEV_AUTH === "true" &&
      process.env.AUDIT_PERSONA === "ref-trial"
    ) {
      return {
        email: "miya32@zumi.dev",
        name: "Mi Ya",
        role: "TRIAL",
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
  return null;
}

export default async function StandaloneRootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const userProfile = await resolveStandaloneUserProfile();

  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${geistSans.variable} ${geistMono.variable} font-sans`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <ClientHydrator userProfile={userProfile} />
          <Toaster />
          <ToastMessage />
          {children}
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
