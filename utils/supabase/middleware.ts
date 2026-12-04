import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return supabaseResponse;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: Array<{
            name: string;
            value: string;
            options: CookieOptions;
          }>
        ) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // refreshing the auth token
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const pathname = request.nextUrl.pathname;
    const isAuthAllowlisted =
      pathname === "/login" ||
      pathname === "/signup" ||
      pathname === "/reset-password" ||
      pathname.startsWith("/auth/") ||
      pathname.startsWith("/api/auth/") ||
      pathname === "/api/v1/health" ||
      pathname === "/api/v1/capabilities" ||
      pathname.startsWith("/reports/");

    if (!isAuthAllowlisted) {
      try {
        const { data: aal } =
          await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
          if (pathname.startsWith("/api/")) {
            return NextResponse.json(
              {
                error: {
                  code: "MFA_REQUIRED",
                  message:
                    "Two-factor authentication verification (AAL2) is required before accessing this endpoint.",
                  timestamp: new Date().toISOString(),
                },
              },
              { status: 401 }
            );
          }
          const loginUrl = request.nextUrl.clone();
          loginUrl.pathname = "/login";
          loginUrl.searchParams.set("mfa", "required");
          return NextResponse.redirect(loginUrl);
        }
      } catch {
        // Ignore MFA introspection failure on non-MFA deployments
      }
    }
  }

  return supabaseResponse;
}
