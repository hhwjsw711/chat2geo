"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

import { requestPasswordReset } from "@/app/(auth)/reset-password/actions";
import { AuthBrandingPanel } from "@/components/auth/auth-branding-panel";
import PrivacyPolicy from "@/components/notices/privacy-policy";
import TermsOfService from "@/components/notices/terms-of-services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";

export default function ResetPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [openTerms, setOpenTerms] = useState(false);
  const [openPrivacy, setOpenPrivacy] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setLoading(true);

    const formData = new FormData();
    formData.set("email", email);
    const result = await requestPasswordReset(formData);

    if (result?.error) {
      setError(result.error);
    } else if (result?.success) {
      setSuccessMessage(
        result.message ??
          "Check your inbox for a link to reset your password."
      );
    }

    setLoading(false);
  };

  const renderFormContent = (inputId: string) => (
    <>
      <div className="flex flex-col space-y-2 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">
          Reset your password
        </h1>
        <p className="text-sm text-muted-foreground">
          Enter your email address and we&apos;ll send you a link to reset your
          password
        </p>
      </div>

      <div className="space-y-4">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor={inputId}>Email</Label>
            <Input
              id={inputId}
              name="email"
              type="email"
              placeholder="name@example.com"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          {error && (
            <p className="text-destructive text-sm">
              <strong>Error:</strong> {error}
            </p>
          )}

          {successMessage && (
            <p className="text-primary-green text-sm">{successMessage}</p>
          )}

          <Button type="submit" disabled={loading} className="w-full">
            {loading && <Loader2 className="animate-spin" />}
            Send Reset Link
          </Button>
        </form>

        <div className="text-center text-sm">
          <Link
            href="/login"
            className="text-primary underline-offset-4 hover:underline"
          >
            Back to login
          </Link>
        </div>
      </div>

      <p className="px-8 text-center text-sm text-muted-foreground">
        By continuing, you agree to our{" "}
        <button
          type="button"
          className="underline underline-offset-4 hover:text-primary"
          onClick={() => setOpenTerms(true)}
        >
          Terms of Service
        </button>{" "}
        and{" "}
        <button
          type="button"
          className="underline underline-offset-4 hover:text-primary"
          onClick={() => setOpenPrivacy(true)}
        >
          Privacy Policy
        </button>
        .
      </p>
    </>
  );

  return (
    <>
      <TermsOfService open={openTerms} onOpenChange={setOpenTerms} />
      <PrivacyPolicy open={openPrivacy} onOpenChange={setOpenPrivacy} />

      {/* Desktop layout */}
      <div className="container relative hidden h-screen flex-col items-center justify-center md:grid lg:max-w-none lg:grid-cols-2 lg:px-0">
        <div className="relative h-full w-full">
          <AuthBrandingPanel />
        </div>

        <div className="lg:p-8">
          <div className="mx-auto flex w-full flex-col justify-center space-y-6 sm:w-[350px]">
            {renderFormContent("email")}
          </div>
        </div>
      </div>

      {/* Mobile layout */}
      <div className="relative flex h-full flex-col items-center justify-center md:hidden">
        <div className="mx-auto w-full max-w-md space-y-6 p-4">
          {renderFormContent("email-mobile")}
        </div>
      </div>
    </>
  );
}
