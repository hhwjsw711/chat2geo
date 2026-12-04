"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect, FormEvent, useTransition } from "react";

import { login, signInWithGoogle, verifyLoginMfa } from "@/app/(auth)/login/actions";
import { createClient } from "@/utils/supabase/client";
import { useUserStore } from "@/stores/use-user-profile-store";
import { AuthBrandingPanel } from "@/components/auth/auth-branding-panel";
import { PasswordVisibilityButton } from "@/components/auth/password-visibility-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, ShieldCheck } from "lucide-react";

const FOOTER_LINKS = [
  { label: "Product", href: "https://georetina.com/" },
  { label: "Pricing", href: "https://georetina.com/pricing" },
  { label: "Terms", href: "https://georetina.com/terms-and-conditions" },
  { label: "Privacy", href: "https://georetina.com/privacy-policy" },
  { label: "Refunds", href: "https://georetina.com/refund-policy" },
  { label: "Support", href: "https://georetina.com/contact" },
  { label: "Status", href: "https://status.georetina.ai" },
];

interface PendingMfaState {
  factorId: string;
  userName: string;
  userEmail: string;
  userRole: string;
  userOrganization: string;
  licenseStartString: string;
  licenseEndString: string;
}

export default function Login() {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [loading, setLoading] = useState<boolean>(false);
  const [googleLoading, setGoogleLoading] = useState<boolean>(false);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [mfaState, setMfaState] = useState<PendingMfaState | null>(null);
  const [mfaCode, setMfaCode] = useState<string>("");
  const router = useRouter();
  const { setUserData } = useUserStore();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlError = params.get("error");
    if (urlError) {
      if (urlError === "oauth_callback_failed") {
        setError("Authentication callback failed. Please try signing in again.");
      } else if (urlError === "email_verification_failed") {
        setError("Email verification link is invalid or has expired.");
      } else {
        setError(urlError);
      }
    }

    if (params.get("mfa") === "required") {
      let cancelled = false;
      (async () => {
        try {
          const supabase = createClient();
          const { data: factors } = await supabase.auth.mfa.listFactors();
          const totp = factors?.totp?.find((f) => f.status === "verified");
          const { data: userData } = await supabase.auth.getUser();
          if (!cancelled && totp?.id) {
            setMfaState({
              factorId: totp.id,
              userName:
                (userData?.user?.user_metadata?.name as string | undefined) ||
                userData?.user?.email?.split("@")[0] ||
                "Account",
              userEmail: userData?.user?.email || "",
              userRole: "USER",
              userOrganization: "",
              licenseStartString: "",
              licenseEndString: "",
            });
          }
        } catch {
          // fall back to standard login form
        }
      })();
      return () => {
        cancelled = true;
      };
    }
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setLoading(true);

    const formData = new FormData(event.currentTarget);
    const result = await login(formData);

    if (result?.error) {
      setError(result.error);
    } else if (result?.mfaRequired && result.factorId) {
      setMfaState({
        factorId: result.factorId,
        userName: result.userName!,
        userEmail: result.userEmail!,
        userRole: result.userRole!,
        userOrganization: result.userOrganization!,
        licenseStartString: result.licenseStartString!,
        licenseEndString: result.licenseEndString!,
      });
    } else if (result?.success) {
      setUserData(
        result.userName!,
        result.userEmail!,
        result.userRole!,
        result.userOrganization!,
        result.licenseStartString!,
        result.licenseEndString!
      );
      startTransition(() => {
        router.push("/");
      });
    }

    setLoading(false);
  };

  const handleVerifyMfa = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!mfaState) return;
    setError(null);
    setLoading(true);

    const res = await verifyLoginMfa(mfaState.factorId, mfaCode);
    if (res?.error) {
      setError(res.error);
    } else if (res?.success) {
      setUserData(
        mfaState.userName,
        mfaState.userEmail,
        mfaState.userRole,
        mfaState.userOrganization,
        mfaState.licenseStartString,
        mfaState.licenseEndString
      );
      startTransition(() => {
        router.push("/");
      });
    }
    setLoading(false);
  };

  return (
    <div className="container relative flex min-h-screen flex-col justify-center bg-[hsl(var(--background-chat-area))] px-4 py-8 md:grid md:px-6 md:py-0 lg:max-w-none lg:grid-cols-2 lg:px-0">
      <AuthBrandingPanel />

      <div className="relative flex w-full items-center pb-20 md:min-h-screen lg:px-8 lg:pt-8 lg:pb-20">
        <div className="mx-auto flex w-full max-w-[400px] flex-col justify-center space-y-6">
          <div className="flex justify-center lg:hidden">
            <Image
              alt="GeoRetina AI logo"
              width={80}
              height={80}
              className="dark:hidden"
              src="/georetina-logo-light.webp"
              priority
            />
            <Image
              alt="GeoRetina AI logo"
              width={80}
              height={80}
              className="hidden dark:block"
              src="/georetina-logo.png"
              priority
            />
          </div>

          <div className="flex flex-col space-y-2 text-center">
            <h1 className="text-2xl font-semibold tracking-tight">
              {mfaState ? "Two-Factor Verification" : "Sign in to GeoRetina AI"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {mfaState
                ? "Enter the 6-digit code from your authenticator app"
                : "Risk and conservation insights, just a prompt away"}
            </p>
          </div>

          {!mfaState && (
            <p className="rounded-lg border border-border bg-muted/50 px-4 py-3 text-center text-sm text-muted-foreground">
              New accounts require an organization email.
            </p>
          )}

          {mfaState ? (
            <form onSubmit={handleVerifyMfa} className="space-y-4">
              <div className="flex flex-col space-y-1">
                <Label htmlFor="mfa-code" className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  Authenticator Code
                </Label>
                <Input
                  id="mfa-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="000000"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  required
                  className="text-center font-mono text-lg tracking-widest"
                />
              </div>

              {error && (
                <p className="text-destructive text-sm">
                  <strong>Error:</strong> {error}
                </p>
              )}

              <Button
                type="submit"
                disabled={loading || isPending || mfaCode.length !== 6}
                className="w-full rounded-full"
              >
                {(loading || isPending) && <Loader2 className="animate-spin" />}
                Verify &amp; Continue
              </Button>

              <Button
                type="button"
                variant="ghost"
                className="w-full text-xs"
                onClick={async () => {
                  try {
                    const supabase = createClient();
                    await supabase.auth.signOut();
                  } catch {
                    // ignore signOut failure
                  }
                  setMfaState(null);
                  setMfaCode("");
                  setError(null);
                }}
              >
                Back to password sign-in
              </Button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" method="post">
              <div className="flex flex-col space-y-1">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="name@company.com"
                  autoComplete="email"
                  required
                />
              </div>

              <div className="flex flex-col space-y-1">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link
                    href="/reset-password"
                    className="text-xs text-muted-foreground hover:text-primary"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    required
                    className="pr-10"
                  />
                  <PasswordVisibilityButton
                    visible={showPassword}
                    onToggle={() => setShowPassword((prev) => !prev)}
                  />
                </div>
              </div>

              {error && (
                <p className="text-destructive text-sm">
                  <strong>Error:</strong> {error}
                </p>
              )}

              <Button
                type="submit"
                disabled={loading || isPending}
                className="w-full rounded-full"
              >
                {(loading || isPending) && <Loader2 className="animate-spin" />}
                Sign in
              </Button>

              <div className="text-center text-sm">
                Don&apos;t have an account?{" "}
                <Link href="/signup" className="underline hover:text-primary">
                  Sign up
                </Link>
              </div>
            </form>
          )}

          {!mfaState && (
            <>
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-background px-2 text-muted-foreground">
                    Or continue with
                  </span>
                </div>
              </div>

              <form
                action={async () => {
                  setError(null);
                  setGoogleLoading(true);
                  try {
                    const res: unknown = await signInWithGoogle();
                    if (
                      res &&
                      typeof res === "object" &&
                      "error" in res &&
                      (res as { error?: unknown }).error
                    ) {
                      setError(String((res as { error: unknown }).error));
                      setGoogleLoading(false);
                    }
                  } catch (err) {
                    const msg =
                      err instanceof Error ? err.message : "Google sign-in failed";
                    if (!msg.includes("NEXT_REDIRECT")) {
                      setError(msg);
                      setGoogleLoading(false);
                    }
                  }
                }}
              >
                <button
                  type="submit"
                  disabled={googleLoading}
                  className="w-full flex items-center h-10 rounded-full overflow-hidden disabled:opacity-50 disabled:pointer-events-none shadow-sm transition-all hover:shadow-md active:shadow-inner group"
                >
                  <div className="flex items-center justify-center bg-white h-full aspect-square border border-gray-200 transition-colors group-hover:bg-gray-50 group-active:bg-gray-100">
                    <svg
                      width="18"
                      height="18"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                  </div>
                  <div className="flex-1 h-full flex items-center justify-center bg-[#4285F4] text-white font-medium text-sm px-6 transition-colors hover:bg-[#3367d6] active:bg-[#2955c8]">
                    {googleLoading ? "Connecting..." : "Sign in with Google"}
                  </div>
                </button>
              </form>
            </>
          )}

          <p className="px-8 text-center text-sm text-muted-foreground">
            By signing in, you agree to our{" "}
            <a
              href="https://georetina.com/terms-and-conditions"
              className="rounded-md underline underline-offset-4 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              target="_blank"
              rel="noopener noreferrer"
            >
              Terms of Service
            </a>{" "}
            and{" "}
            <a
              href="https://georetina.com/privacy-policy"
              className="rounded-md underline underline-offset-4 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              target="_blank"
              rel="noopener noreferrer"
            >
              Privacy Policy
            </a>
            .
          </p>
        </div>

        <nav
          aria-label="Product and legal"
          className="absolute inset-x-0 bottom-6 z-30 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 px-4 text-sm text-muted-foreground lg:px-8"
        >
          {FOOTER_LINKS.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className="rounded-md underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              target="_blank"
              rel="noopener noreferrer"
            >
              {link.label}
            </a>
          ))}
        </nav>
      </div>
    </div>
  );
}
