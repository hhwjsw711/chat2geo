"use client";

import Image from "next/image";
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
      setSuccessMessage(result.message ?? "账号创建成功。");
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
                <Image
                  alt="Chat2Geo 徽标"
                  width={72}
                  height={58}
                  className="dark:hidden"
                  src="/images/logo_chat2geo_light.svg"
                  priority
                />
                <Image
                  alt="Chat2Geo 徽标"
                  width={72}
                  height={58}
                  className="hidden dark:block"
                  src="/images/logo_chat2geo.svg"
                  priority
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
                返回登录
              </Link>

              <div className="flex flex-col space-y-2 text-center">
                <h1 className="text-2xl font-semibold tracking-tight">
                  创建账号
                </h1>
                <p className="text-sm text-muted-foreground">
                  请填写以下信息以创建您的 Chat2Geo 账号
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4" method="post">
                <div className="flex flex-col space-y-1">
                  <Label htmlFor="firstName">名字</Label>
                  <Input
                    id="firstName"
                    name="firstName"
                    type="text"
                    placeholder="如：明"
                    required
                  />
                </div>

                <div className="flex flex-col space-y-1">
                  <Label htmlFor="lastName">姓氏</Label>
                  <Input
                    id="lastName"
                    name="lastName"
                    type="text"
                    placeholder="如：张"
                    required
                  />
                </div>

                <div className="flex flex-col space-y-1">
                  <Label htmlFor="organization">所属组织 / 企业</Label>
                  <Input
                    id="organization"
                    name="organization"
                    type="text"
                    placeholder="如：逐梦科技"
                    autoComplete="organization"
                  />
                </div>

                <div className="flex flex-col space-y-1">
                  <Label htmlFor="email">邮箱</Label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    placeholder="name@company.com"
                    autoComplete="email"
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    请使用您的组织或企业邮箱。
                  </p>
                </div>

                <div className="flex flex-col space-y-1">
                  <Label htmlFor="password">密码</Label>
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
                      showLabel="显示密码"
                      hideLabel="隐藏密码"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    密码长度需至少 8 位，并同时包含大写字母、小写字母、数字和特殊字符。
                  </p>
                </div>

                <div className="flex flex-col space-y-1">
                  <Label htmlFor="passwordConfirm">确认密码</Label>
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
                      showLabel="显示确认密码"
                      hideLabel="隐藏确认密码"
                    />
                  </div>
                </div>

                {error && (
                  <p className="text-destructive text-sm">
                    <strong>错误：</strong> {error}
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
                  注册
                </Button>
              </form>

              <p className="px-8 text-center text-sm text-muted-foreground">
                注册即表示您同意我们的{" "}
                <button
                  type="button"
                  className="rounded-md underline underline-offset-4 hover:text-primary"
                  onClick={() => setOpenTerms(true)}
                >
                  服务条款
                </button>{" "}
                与{" "}
                <button
                  type="button"
                  className="rounded-md underline underline-offset-4 hover:text-primary"
                  onClick={() => setOpenPrivacy(true)}
                >
                  隐私政策
                </button>
                。
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
