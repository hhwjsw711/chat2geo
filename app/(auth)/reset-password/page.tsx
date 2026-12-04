"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";

import {
  requestPasswordReset,
  updatePassword,
} from "@/app/(auth)/reset-password/actions";
import { AuthBrandingPanel } from "@/components/auth/auth-branding-panel";
import { PasswordVisibilityButton } from "@/components/auth/password-visibility-button";
import PrivacyPolicy from "@/components/notices/privacy-policy";
import TermsOfService from "@/components/notices/terms-of-services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [openTerms, setOpenTerms] = useState(false);
  const [openPrivacy, setOpenPrivacy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    if (
      params.get("mode") === "recovery" ||
      params.get("type") === "recovery" ||
      hashParams.get("type") === "recovery"
    ) {
      setIsRecoveryMode(true);
    }
  }, []);

  const handleRequestReset = async (event: FormEvent<HTMLFormElement>) => {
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

  const handleUpdatePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setLoading(true);

    const formData = new FormData();
    formData.set("password", password);
    formData.set("confirmPassword", confirmPassword);
    const result = await updatePassword(formData);

    if (result?.error) {
      setError(result.error);
    } else if (result?.success) {
      setSuccessMessage(result.message ?? "Your password has been updated.");
      setTimeout(() => {
        router.push("/login");
      }, 1600);
    }

    setLoading(false);
  };

  const renderFormContent = (inputId: string) => (
    <>
      <div className="flex flex-col space-y-2 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">
          {isRecoveryMode ? "Set a new password" : "Reset your password"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {isRecoveryMode
            ? "Choose a strong new password for your GeoRetina AI account"
            : "Enter your email address and we'll send you a link to reset your password"}
        </p>
      </div>

      <div className="space-y-4">
        {isRecoveryMode ? (
          <form onSubmit={handleUpdatePassword} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor={`${inputId}-new-password`}>New password</Label>
              <div className="relative">
                <Input
                  id={`${inputId}-new-password`}
                  name="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  required
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-10"
                />
                <PasswordVisibilityButton
                  visible={showPassword}
                  onToggle={() => setShowPassword((prev) => !prev)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor={`${inputId}-confirm-password`}>
                Confirm new password
              </Label>
              <div className="relative">
                <Input
                  id={`${inputId}-confirm-password`}
                  name="confirmPassword"
                  type={showConfirm ? "text" : "password"}
                  placeholder="••••••••"
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="pr-10"
                />
                <PasswordVisibilityButton
                  visible={showConfirm}
                  onToggle={() => setShowConfirm((prev) => !prev)}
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

            <Button type="submit" disabled={loading} className="w-full">
              {loading && <Loader2 className="animate-spin" />}
              Update Password
            </Button>
          </form>
        ) : (
          <form onSubmit={handleRequestReset} className="space-y-4">
            <div className="space-y-2">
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
        )}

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
      <div className="container relative hidden h-screen flex-col items-center justify-center bg-[hsl(var(--background-chat-area))] md:grid lg:max-w-none lg:grid-cols-2 lg:px-0">
        <div className="relative hidden h-full w-full lg:block">
          <AuthBrandingPanel />
        </div>

        <div className="lg:p-8">
          <div className="mx-auto flex w-full flex-col justify-center space-y-6 sm:w-[350px]">
            {renderFormContent("email")}
          </div>
        </div>
      </div>

      {/* Mobile layout */}
      <div className="relative flex h-full flex-col items-center justify-center bg-[hsl(var(--background-chat-area))] md:hidden">
        <div className="mx-auto w-full max-w-md space-y-6 p-4">
          {renderFormContent("email-mobile")}
        </div>
      </div>
    </>
  );
}
