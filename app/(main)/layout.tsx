import localFont from "next/font/local";
import "./styles.css";
import "maplibre-gl/dist/maplibre-gl.css";
import "@blocknote/mantine/style.css";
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

// Define metadata for the root layout
export const metadata = {
  title: "GeoRetina AI",
  description: "AI-powered geospatial analytics",
};

const DEV_FALLBACK_PROFILE = {
  email: "miya32@zumi.dev",
  name: "Mi Ya",
  role: "user",
  organization: "ZuMi",
  licenseStart: "2026-12-03",
  licenseEnd: "2026-12-17",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let userProfile: typeof DEV_FALLBACK_PROFILE | null = null;
  const hasSupabaseEnv = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  if (hasSupabaseEnv) {
    try {
      const supabase = await createClient();
      const { data: authResults, error } = await supabase.auth.getUser();
      if (error || !authResults?.user) {
        if (process.env.NODE_ENV === "production") {
          redirect("/login");
        }
        userProfile = DEV_FALLBACK_PROFILE;
      } else {
        userProfile = (await getUserProfile()) ?? DEV_FALLBACK_PROFILE;
      }
    } catch {
      if (process.env.NODE_ENV === "production") {
        redirect("/login");
      }
      userProfile = DEV_FALLBACK_PROFILE;
    }
  } else {
    if (process.env.NODE_ENV === "production") {
      redirect("/login");
    }
    userProfile = DEV_FALLBACK_PROFILE;
  }

  return (
    <html lang="en" suppressHydrationWarning>
      <TooltipProvider>
        <body
          className={`${geistSans.variable} ${geistMono.variable} font-sans`}
        >
          <ClientWrapper userProfile={userProfile}>{children}</ClientWrapper>
          <Analytics />
        </body>
      </TooltipProvider>
    </html>
  );
}
