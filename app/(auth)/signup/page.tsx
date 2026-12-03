"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

import { signup } from "@/app/(auth)/signup/actions";
import { AuthBrandingPanel } from "@/components/auth/auth-branding-panel";
import { PasswordVisibilityButton } from "@/components/auth/password-visibility-button";
import PrivacyPolicy from "@/components/notices/privacy-policy";
import TermsOfService from "@/components/notices/terms-of-services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";

export default function SignupPage() {
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showPasswordConfirm, setShowPasswordConfirm] = useState(false);
  const [openTerms, setOpenTerms] = useState(false);
  const [openPrivacy, setOpenPrivacy] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setLoading(true);

    const formData = new FormData(event.currentTarget);
    const result = await signup(formData);

    if (result?.error) {
      setError(result.error);
    } else if (result?.success) {
      setSuccessMessage(result.message ?? "Account created successfully.");
    }

    setLoading(false);
  };

  return (
    <>
      <TermsOfService open={openTerms} onOpenChange={setOpenTerms} />
      <PrivacyPolicy open={openPrivacy} onOpenChange={setOpenPrivacy} />

      <div className="min-h-screen">
        <div className="container relative flex min-h-screen flex-col justify-center bg-[hsl(var(--background-chat-area))] px-4 py-8 md:grid md:px-6 md:py-0 lg:max-w-none lg:grid-cols-2 lg:px-0">
          <AuthBrandingPanel />

          <div className="flex w-full items-center lg:p-8">
            <div className="mx-auto flex w-full max-w-[350px] flex-col justify-center gap-6">
              <div className="flex justify-center lg:hidden">
                <img
                  alt="GeoRetina AI logo"
                  width={80}
                  height={80}
                  decoding="async"
                  className="dark:hidden"
                  style={{ color: "transparent" }}
                  src="/georetina-logo-light.webp"
                />
                <img
                  alt="GeoRetina AI logo"
                  width={80}
                  height={80}
                  decoding="async"
                  className="hidden dark:block"
                  style={{ color: "transparent" }}
                  src="/georetina-logo.png"
                />
              </div>

              <Link
                href="/login"
                className="flex w-fit items-center gap-1 text-sm transition-colors hover:text-primary"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  color="currentColor"
                  className="h-4 w-4"
                >
                  <path
                    d="M15 6C15 6 9.00001 10.4189 9 12C8.99999 13.5812 15 18 15 18"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.5"
                  />
                </svg>
                Back to sign in
              </Link>

              <div className="flex flex-col space-y-2 text-center">
                <h1 className="text-2xl font-semibold tracking-tight">
                  Create an account
                </h1>
                <p className="text-sm text-muted-foreground">
                  Enter your information below to create your account
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4" method="post">
                <div className="flex flex-col space-y-1">
                  <Label htmlFor="firstName">First Name</Label>
                  <Input
                    id="firstName"
                    name="firstName"
                    type="text"
                    placeholder="John"
                    required
                  />
                </div>

                <div className="flex flex-col space-y-1">
                  <Label htmlFor="lastName">Last Name</Label>
                  <Input
                    id="lastName"
                    name="lastName"
                    type="text"
                    placeholder="Doe"
                    required
                  />
                </div>

                <div className="flex flex-col space-y-1">
                  <Label htmlFor="organization">Organization</Label>
                  <Input
                    id="organization"
                    name="organization"
                    type="text"
                    placeholder="Acme Corp"
                    autoComplete="organization"
                  />
                </div>

                <div className="flex flex-col space-y-1">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    placeholder="name@example.com"
                    autoComplete="email"
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    Use your organization email.
                  </p>
                </div>

                <div className="flex flex-col space-y-1">
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      required
                      className="pr-10"
                    />
                    <PasswordVisibilityButton
                      visible={showPassword}
                      onToggle={() => setShowPassword((prev) => !prev)}
                      showLabel="Show password"
                      hideLabel="Hide password"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Password must be at least 8 characters and include a
                    combination of uppercase, lowercase, numbers, and special
                    characters.
                  </p>
                </div>

                <div className="flex flex-col space-y-1">
                  <Label htmlFor="passwordConfirm">Confirm Password</Label>
                  <div className="relative">
                    <Input
                      id="passwordConfirm"
                      name="passwordConfirm"
                      type={showPasswordConfirm ? "text" : "password"}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      required
                      className="pr-10"
                    />
                    <PasswordVisibilityButton
                      visible={showPasswordConfirm}
                      onToggle={() => setShowPasswordConfirm((prev) => !prev)}
                      showLabel="Show password confirmation"
                      hideLabel="Hide password confirmation"
                    />
                  </div>
                </div>

                {error && (
                  <p className="text-destructive text-sm">
                    <strong>Error:</strong> {error}
                  </p>
                )}

                {successMessage && (
                  <p className="text-primary-green text-sm">{successMessage}</p>
                )}

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-full"
                >
                  {loading && <Loader2 className="animate-spin" />}
                  Sign up
                </Button>
              </form>

              <p className="px-8 text-center text-sm text-muted-foreground">
                By signing up, you agree to our{" "}
                <button
                  type="button"
                  className="rounded-md underline underline-offset-4 hover:text-primary"
                  onClick={() => setOpenTerms(true)}
                >
                  Terms of Service
                </button>{" "}
                and{" "}
                <button
                  type="button"
                  className="rounded-md underline underline-offset-4 hover:text-primary"
                  onClick={() => setOpenPrivacy(true)}
                >
                  Privacy Policy
                </button>
                .
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
