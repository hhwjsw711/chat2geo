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
        result.message ?? "重置密码链接已发送，请查收您的邮箱。"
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
      setSuccessMessage(result.message ?? "您的密码已更新成功。");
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
          {isRecoveryMode ? "设置新密码" : "重置密码"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {isRecoveryMode
            ? "请为您的 Chat2Geo 账号设置一个新的高强度密码"
            : "请输入您的邮箱地址，我们将向您发送重置密码链接"}
        </p>
      </div>

      <div className="space-y-4">
        {isRecoveryMode ? (
          <form onSubmit={handleUpdatePassword} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor={`${inputId}-new-password`}>新密码</Label>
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
                确认新密码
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
                  showLabel="显示确认密码"
                  hideLabel="隐藏确认密码"
                />
              </div>
            </div>

            {error && (
              <p className="text-destructive text-sm">
                <strong>错误：</strong>{error}
              </p>
            )}

            {successMessage && (
              <p className="text-primary-green text-sm">{successMessage}</p>
            )}

            <Button type="submit" disabled={loading} className="w-full">
              {loading && <Loader2 className="animate-spin" />}
              更新密码
            </Button>
          </form>
        ) : (
          <form onSubmit={handleRequestReset} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor={inputId}>邮箱</Label>
              <Input
                id={inputId}
                name="email"
                type="email"
                placeholder="name@company.com"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            {error && (
              <p className="text-destructive text-sm">
                <strong>错误：</strong>{error}
              </p>
            )}

            {successMessage && (
              <p className="text-primary-green text-sm">{successMessage}</p>
            )}

            <Button type="submit" disabled={loading} className="w-full">
              {loading && <Loader2 className="animate-spin" />}
              发送重置链接
            </Button>
          </form>
        )}

        <div className="text-center text-sm">
          <Link
            href="/login"
            className="text-primary underline-offset-4 hover:underline"
          >
            返回登录
          </Link>
        </div>
      </div>

      <p className="px-8 text-center text-sm text-muted-foreground">
        继续操作即表示您同意我们的
        <button
          type="button"
          className="underline underline-offset-4 hover:text-primary"
          onClick={() => setOpenTerms(true)}
        >
          服务条款
        </button>
        与
        <button
          type="button"
          className="underline underline-offset-4 hover:text-primary"
          onClick={() => setOpenPrivacy(true)}
        >
          隐私政策
        </button>
        。
      </p>
    </>
  );

  return (
    <>
      <TermsOfService open={openTerms} onOpenChange={setOpenTerms} />
      <PrivacyPolicy open={openPrivacy} onOpenChange={setOpenPrivacy} />

      {/* Desktop layout */}
      <div className="container relative hidden h-screen flex-col items-center justify-center md:grid lg:max-w-none lg:grid-cols-2 lg:px-0">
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
      <div className="relative flex h-full flex-col items-center justify-center md:hidden">
        <div className="mx-auto w-full max-w-md space-y-6 p-4">
          {renderFormContent("email-mobile")}
        </div>
      </div>
    </>
  );
}
