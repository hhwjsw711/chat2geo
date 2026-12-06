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
  { label: "产品", href: "https://chat2geo.com/" },
  { label: "定价", href: "https://chat2geo.com/pricing" },
  { label: "文档", href: "https://chat2geo.com/docs" },
  { label: "服务条款", href: "https://chat2geo.com/terms-and-conditions" },
  { label: "隐私政策", href: "https://chat2geo.com/privacy-policy" },
  { label: "退款政策", href: "https://chat2geo.com/refund-policy" },
  { label: "支持", href: "https://chat2geo.com/contact" },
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
        setError("身份验证回调失败，请重新尝试登录。");
      } else if (urlError === "email_verification_failed") {
        setError("邮箱验证链接无效或已过期。");
      } else if (urlError === "access_denied") {
        setError("已取消登录授权，请重试。");
      } else if (urlError === "server_error") {
        setError("身份验证服务暂时不可用，请稍后重试。");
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
                "用户",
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
        <div className="mx-auto flex w-full max-w-[400px] flex-col justify-center gap-6">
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

          <div className="flex flex-col space-y-2 text-center">
            <h1 className="text-2xl font-semibold tracking-tight">
              {mfaState ? "双重身份验证（2FA）" : "登录 Chat2Geo"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {mfaState
                ? "请输入身份验证器应用生成的 6 位验证码"
                : "风险评估与生态保护洞察，一句提问即可触达"}
            </p>
          </div>

          {!mfaState && (
            <p className="rounded-lg border border-border bg-muted/50 px-4 py-3 text-center text-sm text-muted-foreground">
              新注册账号需使用组织或企业邮箱。
            </p>
          )}

          {mfaState ? (
            <form onSubmit={handleVerifyMfa} className="space-y-4">
              <div className="flex flex-col space-y-1">
                <Label htmlFor="mfa-code" className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  身份验证器验证码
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
                  <strong>错误：</strong>{error}
                </p>
              )}

              <Button
                type="submit"
                disabled={loading || isPending || mfaCode.length !== 6}
                className="w-full rounded-full"
              >
                {(loading || isPending) && <Loader2 className="animate-spin" />}
                验证并继续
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
                返回密码登录
              </Button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" method="post">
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
              </div>

              <div className="flex flex-col space-y-1">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">密码</Label>
                  <Link
                    href="/reset-password"
                    className="text-xs text-muted-foreground hover:text-primary"
                  >
                    忘记密码？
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
                  <strong>错误：</strong>{error}
                </p>
              )}

              <Button
                type="submit"
                disabled={loading || isPending}
                className="w-full rounded-full"
              >
                {(loading || isPending) && <Loader2 className="animate-spin" />}
                登录
              </Button>

              <div className="text-center text-sm">
                还没有账号？
                <Link href="/signup" className="underline hover:text-primary">
                  注册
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
                    或使用以下方式登录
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
                      err instanceof Error ? err.message : "Google 登录失败";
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
                    {googleLoading ? "正在连接..." : "使用 Google 登录"}
                  </div>
                </button>
              </form>
            </>
          )}

          <p className="px-8 text-center text-sm text-muted-foreground">
            登录即表示您同意我们的
            <a
              href="https://chat2geo.com/terms-and-conditions"
              className="rounded-md underline underline-offset-4 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              target="_blank"
              rel="noopener noreferrer"
            >
              服务条款
            </a>
            与
            <a
              href="https://chat2geo.com/privacy-policy"
              className="rounded-md underline underline-offset-4 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              target="_blank"
              rel="noopener noreferrer"
            >
              隐私政策
            </a>
            。
          </p>
        </div>

        <nav
          aria-label="产品与法律链接"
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
