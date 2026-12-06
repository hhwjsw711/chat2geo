"use client";

import React, { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  AccountUserIcon,
  BellNotificationIcon,
  BookOpenIcon,
  BrainMemoryIcon,
  BuildingIcon,
  ChevronRightIcon,
  FeedbackBubbleIcon,
  GeneralGearIcon,
  HelpCircleIcon,
  InfoCircleIcon,
  LicenseDocIcon,
  LogoutIcon,
  MonitorThemeIcon,
  PlugConnectedIcon,
  PlusIcon,
  RouteTourIcon,
  RulerUnitIcon,
  SavedMemoryStackIcon,
  SecurityLockIcon,
  ShieldIcon,
  SunThemeIcon,
  TrashIcon,
  UsagePlanIcon,
} from "@/components/icons/georetina-icons";
import { SettingsTabId, useWorkspaceStore } from "@/stores/use-workspace-store";
import { useUserStore } from "@/stores/use-user-profile-store";
import { logout } from "@/app/(auth)/login/actions";
import { createClient } from "@/utils/supabase/client";
import {
  computeLicensePeriodStats,
  formatShortDateUtc,
} from "@/lib/utils/date-format";
import { Moon, CheckCircle2, KeyRound } from "lucide-react";
import { formatPlanLabelZh } from "@/lib/utils/plan-labels";

const ROLE_LABELS_ZH: Record<string, string> = {
  ADMIN: "管理员",
  OWNER: "所有者",
  MEMBER: "成员",
  USER: "用户",
  TRIAL: "试用用户",
};

const SETTINGS_NAV: Array<{
  id: SettingsTabId;
  label: string;
  description: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}> = [
  {
    id: "account",
    label: "账户",
    description: "管理账户信息与订阅状态",
    icon: AccountUserIcon,
  },
  {
    id: "security",
    label: "安全",
    description: "登录两步验证保护",
    icon: SecurityLockIcon,
  },
  {
    id: "general",
    label: "通用",
    description: "外观、单位与通知偏好",
    icon: GeneralGearIcon,
  },
  {
    id: "memory",
    label: "记忆",
    description: "管理 Chat2Geo 记住的内容",
    icon: BrainMemoryIcon,
  },
  {
    id: "connected-apps",
    label: "已关联应用",
    description: "已授权访问账户的助手与集成",
    icon: PlugConnectedIcon,
  },
  {
    id: "help",
    label: "帮助与支持",
    description: "查看使用指南与意见反馈",
    icon: HelpCircleIcon,
  },
  {
    id: "about",
    label: "关于",
    description: "了解 Chat2Geo 平台信息",
    icon: InfoCircleIcon,
  },
];

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface ConnectedApiKey {
  id: string;
  name: string;
  prefix: string;
  scopes?: string[];
  lastUsedAt?: string | null;
  createdAt?: string;
}

export default function SettingsModal() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();

  const isSettingsOpen = useWorkspaceStore((s) => s.isSettingsOpen);
  const closeSettings = useWorkspaceStore((s) => s.closeSettings);
  const settingsTab = useWorkspaceStore((s) => s.settingsTab);
  const setSettingsTab = useWorkspaceStore((s) => s.setSettingsTab);
  const startTour = useWorkspaceStore((s) => s.startTour);

  const unitSystem = useWorkspaceStore((s) => s.unitSystem);
  const setUnitSystem = useWorkspaceStore((s) => s.setUnitSystem);
  const desktopNotifications = useWorkspaceStore((s) => s.desktopNotifications);
  const setDesktopNotifications = useWorkspaceStore((s) => s.setDesktopNotifications);
  const useSavedMemory = useWorkspaceStore((s) => s.useSavedMemory);
  const setUseSavedMemory = useWorkspaceStore((s) => s.setUseSavedMemory);
  const integrations = useWorkspaceStore((s) => s.integrations);
  const hydrateIntegrationsFromServer = useWorkspaceStore(
    (s) => s.hydrateIntegrationsFromServer
  );
  const setIntegrationState = useWorkspaceStore((s) => s.setIntegrationState);

  const userName = useUserStore((s) => s.userName) || "账户";
  const userEmail = useUserStore((s) => s.userEmail) || "—";
  const rawUserRole = (useUserStore((s) => s.userRole) || "USER").toUpperCase();
  const userRole = ROLE_LABELS_ZH[rawUserRole] ?? rawUserRole;
  const userOrganization = useUserStore((s) => s.userOrganization) || "个人";
  const licenseStartDate = useUserStore((s) => s.licenseStartDate);
  const licenseEndDate = useUserStore((s) => s.licenseEndDate);

  const [mounted, setMounted] = useState(false);
  const [notifStatus, setNotifStatus] = useState<string>(
    "当对话需要您关注时发送提醒"
  );

  // Memory state
  const [memoryResetStatus, setMemoryResetStatus] = useState("");
  const [confirmResetMemory, setConfirmResetMemory] = useState(false);
  const [savedMemories, setSavedMemories] = useState<
    Array<{ id: string; content: string; category: string; createdAt: string }>
  >([]);
  const [showMemoriesDrawer, setShowMemoriesDrawer] = useState(false);
  const [newMemoryText, setNewMemoryText] = useState("");
  const [savingMemory, setSavingMemory] = useState(false);

  // Security / MFA state
  const [mfaLoading, setMfaLoading] = useState(false);
  const [mfaEnrolled, setMfaEnrolled] = useState(false);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaQrSvg, setMfaQrSvg] = useState<string | null>(null);
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaMessage, setMfaMessage] = useState<string>("");

  // Connected apps state
  const [connectedKeys, setConnectedKeys] = useState<ConnectedApiKey[]>([]);
  const [loadingApps, setLoadingApps] = useState(false);
  const [accountPlan, setAccountPlan] = useState<string | null>(null);

  // Feedback modal state
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackCategory, setFeedbackCategory] = useState("Feature Request");
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [feedbackResult, setFeedbackResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
    if (typeof window !== "undefined" && "Notification" in window) {
      if (Notification.permission === "denied") {
        setNotifStatus("浏览器已拦截通知，请在站点权限中开启通知。");
      } else if (Notification.permission === "granted" && desktopNotifications) {
        setNotifStatus("当前浏览器已开启桌面通知。");
      }
    }
  }, [desktopNotifications]);

  useEffect(() => {
    if (!isSettingsOpen || settingsTab !== "account") return;
    fetch("/api/v1/usage")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (typeof data?.usage?.plan === "string") {
          setAccountPlan(data.usage.plan);
        }
      })
      .catch(() => {});
  }, [isSettingsOpen, settingsTab]);

  useEffect(() => {
    if (!isSettingsOpen || settingsTab !== "memory") return;
    fetch("/api/v1/memories")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.memories)) {
          setSavedMemories(data.memories);
        }
      })
      .catch(() => {});
  }, [isSettingsOpen, settingsTab]);

  useEffect(() => {
    if (!isSettingsOpen || settingsTab !== "connected-apps") return;
    setLoadingApps(true);
    hydrateIntegrationsFromServer();
    fetch("/api/api-keys")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const list = Array.isArray(data?.apiKeys)
          ? data.apiKeys
          : Array.isArray(data?.keys)
            ? data.keys
            : [];
        setConnectedKeys(list);
      })
      .catch(() => {})
      .finally(() => setLoadingApps(false));
  }, [isSettingsOpen, settingsTab, hydrateIntegrationsFromServer]);

  useEffect(() => {
    if (!isSettingsOpen || settingsTab !== "security") return;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseKey) return;
    const supabase = createClient();
    supabase.auth.mfa
      .listFactors()
      .then(({ data }) => {
        const verified = data?.totp?.find((f) => f.status === "verified");
        if (verified) {
          setMfaEnrolled(true);
          setMfaFactorId(verified.id);
        }
      })
      .catch(() => {});
  }, [isSettingsOpen, settingsTab]);

  const handleToggleDesktopNotifications = async () => {
    if (desktopNotifications) {
      setDesktopNotifications(false);
      setNotifStatus("桌面通知已暂停。");
      return;
    }
    if (typeof window === "undefined" || !("Notification" in window)) {
      setDesktopNotifications(false);
      setNotifStatus("当前浏览器不支持桌面通知。");
      return;
    }
    if (Notification.permission === "granted") {
      setDesktopNotifications(true);
      setNotifStatus("当前浏览器已开启桌面通知。");
      return;
    }
    if (Notification.permission === "denied") {
      setDesktopNotifications(false);
      setNotifStatus("浏览器已拦截通知，请在站点权限中允许通知。");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission === "granted") {
        setDesktopNotifications(true);
        setNotifStatus("当前浏览器已开启桌面通知。");
      } else {
        setDesktopNotifications(false);
        setNotifStatus("未授予桌面通知权限。");
      }
    } catch {
      setDesktopNotifications(false);
      setNotifStatus("当前环境无法请求通知权限。");
    }
  };

  const localizeMfaError = (raw: string | undefined, fallback: string): string => {
    if (!raw) return fallback;
    if (/[\u4e00-\u9fff]/.test(raw)) return raw;
    const lower = raw.toLowerCase();
    if (
      lower.includes("invalid totp") ||
      lower.includes("invalid code") ||
      lower.includes("verification failed")
    ) {
      return "动态验证码无效或已过期，请重新输入。";
    }
    if (lower.includes("already exists") || lower.includes("friendly name")) {
      return "已存在同名验证器，请先移除旧验证器后重试。";
    }
    if (lower.includes("factor not found")) {
      return "未找到对应的两步验证器。";
    }
    if (lower.includes("aal2")) {
      return "请先完成两步验证后再执行此操作。";
    }
    if (lower.includes("rate limit") || lower.includes("too many")) {
      return "验证请求过于频繁，请稍后再试。";
    }
    return fallback;
  };

  const handleEnrollMfa = async () => {
    setMfaLoading(true);
    setMfaMessage("");
    try {
      const supabase = createClient();
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session) {
        setMfaMessage(
          "请先登录账户后再绑定 TOTP 身份验证器。私有化部署会话使用本地访问控制。"
        );
        return;
      }

      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Chat2Geo Authenticator",
      });
      if (error || !data) {
        setMfaMessage(localizeMfaError(error?.message, "无法启动 TOTP 绑定流程。"));
        return;
      }
      setMfaFactorId(data.id);
      setMfaQrSvg(data.totp.qr_code || null);
      setMfaSecret(data.totp.secret || null);
      setMfaMessage("请使用 Google Authenticator 或 1Password 扫描下方二维码，并输入 6 位动态验证码。");
    } catch (err) {
      setMfaMessage(
        localizeMfaError(
          err instanceof Error ? err.message : undefined,
          "初始化身份验证器失败。"
        )
      );
    } finally {
      setMfaLoading(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaFactorId || mfaCode.trim().length < 6) return;
    setMfaLoading(true);
    setMfaMessage("");
    try {
      const supabase = createClient();
      const { data: challenge, error: challengeErr } =
        await supabase.auth.mfa.challenge({ factorId: mfaFactorId });
      if (challengeErr || !challenge) {
        setMfaMessage(
          localizeMfaError(challengeErr?.message, "创建两步验证请求失败，请重试。")
        );
        return;
      }
      const { error: verifyErr } = await supabase.auth.mfa.verify({
        factorId: mfaFactorId,
        challengeId: challenge.id,
        code: mfaCode.trim(),
      });
      if (verifyErr) {
        setMfaMessage(
          localizeMfaError(verifyErr.message, "验证码无效或已过期，请重试。")
        );
        return;
      }
      setMfaEnrolled(true);
      setMfaQrSvg(null);
      setMfaSecret(null);
      setMfaCode("");
      setMfaMessage("两步验证已成功开启。");
    } finally {
      setMfaLoading(false);
    }
  };

  const handleDisableMfa = async () => {
    if (!mfaFactorId) return;
    setMfaLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.mfa.unenroll({ factorId: mfaFactorId });
      if (error) {
        setMfaMessage(
          localizeMfaError(error.message, "关闭两步验证失败，请稍后重试。")
        );
        return;
      }
      setMfaEnrolled(false);
      setMfaFactorId(null);
      setMfaMessage("两步验证已关闭。");
    } finally {
      setMfaLoading(false);
    }
  };

  const handleRevokeConnectedKey = async (keyId: string) => {
    const res = await fetch(`/api/api-keys/${encodeURIComponent(keyId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setConnectedKeys((prev) => prev.filter((k) => k.id !== keyId));
    }
  };

  const handleDisconnectIntegration = async (
    provider: "arcgis_online" | "google_drive" | "onedrive"
  ) => {
    const res = await fetch("/api/integrations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, action: "disconnect" }),
    });
    if (res.ok) {
      setIntegrationState(provider, { provider, connected: false, accountLabel: undefined });
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackMessage.trim() || feedbackSubmitting) return;
    setFeedbackSubmitting(true);
    setFeedbackResult(null);
    try {
      const res = await fetch("/api/sendfeedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: feedbackCategory,
          message: feedbackMessage.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedbackResult({
          ok: false,
          text: data.error || "暂时无法提交反馈，请稍后重试。",
        });
      } else {
        setFeedbackResult({
          ok: true,
          text:
            data.delivery === "email"
              ? "反馈已通过邮件发送至 Chat2Geo 团队，感谢您的建议！"
              : "反馈已成功提交，感谢您帮助我们持续改进 Chat2Geo！",
        });
        setFeedbackMessage("");
      }
    } catch {
      setFeedbackResult({
        ok: false,
        text: "网络异常，发送反馈失败。",
      });
    } finally {
      setFeedbackSubmitting(false);
    }
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemoryText.trim() || savingMemory) return;
    setSavingMemory(true);
    try {
      const res = await fetch("/api/v1/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: newMemoryText.trim(), category: "preference" }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.memory) {
          setSavedMemories((prev) => [data.memory, ...prev]);
          setNewMemoryText("");
          setMemoryResetStatus("");
        }
      }
    } finally {
      setSavingMemory(false);
    }
  };

  const handleDeleteMemory = async (memoryId: string) => {
    const res = await fetch(`/api/v1/memories/${encodeURIComponent(memoryId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setSavedMemories((prev) => prev.filter((m) => m.id !== memoryId));
    }
  };

  const handleResetAllMemories = async () => {
    try {
      const res = await fetch("/api/v1/memories", { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setMemoryResetStatus(data.error || "清空已保存记忆失败。");
        return;
      }
      setSavedMemories([]);
      setConfirmResetMemory(false);
      setMemoryResetStatus("已保存的记忆已全部清空。");
    } catch {
      setMemoryResetStatus("网络异常，清空已保存记忆失败。");
    }
  };

  const handleCloseModal = () => {
    setMfaQrSvg(null);
    setMfaSecret(null);
    setMfaCode("");
    setMfaMessage("");
    setConfirmResetMemory(false);
    closeSettings();
  };

  const handleLogout = async () => {
    handleCloseModal();
    try {
      if (typeof window !== "undefined") {
        for (const key of Object.keys(window.localStorage)) {
          if (
            key.startsWith("georetina") ||
            key.startsWith("chat2geo") ||
            key.includes("workspace") ||
            key.includes("studio")
          ) {
            window.localStorage.removeItem(key);
          }
        }
      }
    } catch {
      // ignore storage errors
    }
    try {
      await logout();
    } catch {
      router.push("/login");
    }
  };

  const licenseStats = mounted
    ? computeLicensePeriodStats(licenseStartDate, licenseEndDate)
    : null;
  const startFormatted = licenseStats
    ? formatShortDateUtc(licenseStats.startIso)
    : formatShortDateUtc(licenseStartDate);
  const endFormatted = licenseStats
    ? formatShortDateUtc(licenseStats.endIso)
    : formatShortDateUtc(licenseEndDate);
  const connectedIntegrations = Object.entries(integrations).filter(
    ([, item]) => item.connected
  );

  return (
    <Dialog
      open={isSettingsOpen}
      onOpenChange={(open) => {
        if (!open) handleCloseModal();
      }}
    >
      <DialogContent className="z-[12001] flex h-[min(680px,88vh)] w-[calc(100vw-1.5rem)] max-w-4xl flex-col overflow-hidden border-0 bg-[hsl(var(--background-chat-area))] p-0 shadow-2xl sm:rounded-lg">
        <DialogTitle className="sr-only">设置</DialogTitle>
        <div className="flex h-full min-h-0 flex-col md:flex-row">
          {/* Mobile Top Navigation Bar */}
          <div className="flex shrink-0 flex-col border-b border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] px-4 pt-4 pb-2.5 md:hidden">
            <div className="mb-3 flex items-center justify-between pr-8">
              <div>
                <h1 className="text-base font-semibold leading-tight">设置</h1>
                <p className="text-xs text-muted-foreground">
                  自定义您的工作区体验
                </p>
              </div>
              <form action={handleLogout}>
                <button
                  type="submit"
                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-[hsl(var(--sidebar-border))] px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-[hsl(var(--hover))] hover:text-foreground"
                >
                  <LogoutIcon size={13} className="-scale-x-100 shrink-0" />
                  退出登录
                </button>
              </form>
            </div>
            <nav className="flex gap-1.5 overflow-x-auto pb-1">
              {SETTINGS_NAV.map((item) => {
                const Icon = item.icon;
                const active = settingsTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSettingsTab(item.id)}
                    className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "border-foreground/15 bg-foreground/10 text-foreground"
                        : "border-transparent text-muted-foreground hover:bg-[hsl(var(--hover))] hover:text-foreground"
                    }`}
                  >
                    <Icon size={14} className="shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Desktop Left Navigation Rail */}
          <div className="hidden md:flex md:w-72 lg:w-80 shrink-0 flex-col border-r border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-5">
            <div className="mb-4 flex items-center gap-3">
              <div>
                <h1 className="text-lg font-semibold">设置</h1>
                <p className="text-xs text-muted-foreground">
                  自定义您的工作区体验
                </p>
              </div>
            </div>

            <ScrollArea className="-mr-3 min-h-0 flex-1 pr-3">
              <nav className="space-y-1.5">
                {SETTINGS_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = settingsTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSettingsTab(item.id)}
                      className={`flex w-full items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-all duration-200 ${
                        active
                          ? "border-foreground/10 bg-foreground/10 text-foreground shadow-sm"
                          : "border-transparent text-foreground hover:bg-[hsl(var(--hover))]"
                      }`}
                    >
                      <div className="shrink-0">
                        <Icon size={19} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium leading-snug">{item.label}</div>
                        <div className="truncate text-xs opacity-80">
                          {item.description}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </nav>
            </ScrollArea>

            <form
              action={handleLogout}
              className="mt-3 border-t border-[hsl(var(--sidebar-border))] pt-3"
            >
              <button
                type="submit"
                className="inline-flex cursor-pointer items-center whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none h-9 px-3 w-full justify-start gap-2 text-muted-foreground hover:bg-[hsl(var(--hover))] hover:text-foreground"
              >
                <LogoutIcon size={16} className="-scale-x-100" />
                退出登录
              </button>
            </form>
          </div>

          {/* Right Tab Content */}
          <div className="flex flex-1 flex-col bg-[hsl(var(--background-chat-area))] min-h-0 min-w-0">
            <ScrollArea className="min-h-0 flex-1 p-4 sm:p-6 md:p-8 [&>[data-radix-scroll-area-viewport]>div]:!block [&>[data-radix-scroll-area-viewport]>div]:min-w-0">
              <div className="w-full min-w-0 space-y-8">
                <div />

                {/* ACCOUNT TAB */}
                {settingsTab === "account" && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-6">
                      <div className="flex items-center gap-5">
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-foreground/15 to-foreground/5 text-lg font-semibold text-foreground ring-1 ring-foreground/10">
                          {getInitials(userName)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-lg font-semibold leading-tight">
                            {userName}
                          </h3>
                          <p className="mt-0.5 truncate text-sm text-muted-foreground">
                            {userEmail}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-[hsl(var(--sidebar-border))] bg-foreground/5 px-2 py-0.5 text-[11px] font-medium text-foreground/75 uppercase tracking-wider">
                              <ShieldIcon size={12} className="text-foreground/55" />
                              {userRole}
                            </span>
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-[hsl(var(--sidebar-border))] bg-foreground/5 px-2 py-0.5 text-[11px] font-medium text-foreground/75">
                              <BuildingIcon size={12} className="text-foreground/55" />
                              {userOrganization}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-6">
                      <div className="mb-5 flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 items-center justify-center">
                            <LicenseDocIcon size={18} className="text-foreground/70" />
                          </div>
                          <div>
                            <h3 className="text-sm font-semibold leading-tight">
                              许可与订阅
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              套餐有效期与当前状态
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-medium bg-foreground/5 text-muted-foreground">
                          {formatPlanLabelZh(accountPlan)}
                        </span>
                      </div>

                      <div className="space-y-3">
                        <div className="flex items-end justify-between gap-4">
                          <div className="space-y-0.5">
                            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                              许可开始日期
                            </p>
                            <p className="text-sm font-semibold tabular-nums text-foreground">
                              {startFormatted}
                            </p>
                          </div>
                          <div className="space-y-0.5 text-right">
                            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                              许可结束日期
                            </p>
                            <p className="text-sm font-semibold tabular-nums text-foreground">
                              {endFormatted}
                            </p>
                          </div>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/5">
                          <div
                            className="h-full rounded-full transition-all bg-emerald-500"
                            style={{
                              width: `${licenseStats ? Math.max(2, licenseStats.elapsedPercent) : 2}%`,
                            }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">许可周期</span>
                          <span className="font-medium tabular-nums text-foreground/80">
                            {licenseStats
                              ? licenseStats.isExpired
                                ? "已过期"
                                : `剩余 ${licenseStats.daysRemaining} 天`
                              : "生效中"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* SECURITY TAB */}
                {settingsTab === "security" && (
                  <div className="rounded-xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-6">
                    <div className="mb-5 flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center">
                          <SecurityLockIcon size={18} className="text-foreground/70" />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold leading-tight">
                            两步验证（2FA / MFA）
                          </h3>
                          <p className="text-xs text-muted-foreground">
                            登录时要求输入身份验证器应用生成的动态验证码
                          </p>
                        </div>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-medium ${
                          mfaEnrolled
                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                            : "bg-foreground/5 text-muted-foreground"
                        }`}
                      >
                        {mfaEnrolled ? "已开启" : "未开启"}
                      </span>
                    </div>
                    <div className="space-y-4">
                      <p className="text-sm text-muted-foreground">
                        支持 Google Authenticator、1Password 等 TOTP 身份验证器应用。
                      </p>

                      {!mfaEnrolled && !mfaQrSvg && (
                        <button
                          type="button"
                          disabled={mfaLoading}
                          onClick={handleEnrollMfa}
                          className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none bg-primary text-primary-foreground hover:bg-primary/90 h-9 px-3 disabled:opacity-50"
                        >
                          <PlusIcon size={16} strokeWidth={1.5} className="mr-1" />
                          {mfaLoading ? "正在初始化..." : "配置身份验证器应用"}
                        </button>
                      )}

                      {mfaQrSvg && (
                        <div className="space-y-4 rounded-lg border border-border/80 bg-background/70 p-4">
                          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                            <div className="h-36 w-36 shrink-0 overflow-hidden rounded-lg border border-border bg-white p-2">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={mfaQrSvg}
                                alt="TOTP 身份验证器二维码"
                                className="h-full w-full object-contain"
                              />
                            </div>
                            <div className="min-w-0 flex-1 space-y-2">
                              <p className="text-xs font-medium text-foreground">
                                扫描二维码，或手动输入密钥：
                              </p>
                              {mfaSecret && (
                                <code className="block break-all rounded bg-muted px-2.5 py-1.5 text-[11px] font-mono text-foreground">
                                  {mfaSecret}
                                </code>
                              )}
                              <form onSubmit={handleVerifyMfa} className="flex items-center gap-2 pt-1">
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  maxLength={6}
                                  value={mfaCode}
                                  onChange={(e) =>
                                    setMfaCode(e.target.value.replace(/\D/g, ""))
                                  }
                                  placeholder="6 位验证码"
                                  className="h-9 w-36 rounded-md border border-input bg-input-background px-3 text-sm tracking-widest text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                />
                                <button
                                  type="submit"
                                  disabled={mfaLoading || mfaCode.length < 6}
                                  className="inline-flex h-9 cursor-pointer items-center justify-center rounded-md bg-foreground px-3.5 text-xs font-medium text-background disabled:opacity-50"
                                >
                                  {mfaLoading ? "验证中..." : "验证并开启"}
                                </button>
                              </form>
                            </div>
                          </div>
                        </div>
                      )}

                      {mfaEnrolled && (
                        <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-4 py-3">
                          <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                            <span>身份验证器已验证并启用</span>
                          </div>
                          <button
                            type="button"
                            disabled={mfaLoading}
                            onClick={handleDisableMfa}
                            className="inline-flex h-8 cursor-pointer items-center justify-center rounded-sm border border-destructive/30 bg-destructive/10 px-3 text-xs font-medium text-destructive hover:bg-destructive/20 disabled:opacity-50"
                          >
                            关闭
                          </button>
                        </div>
                      )}

                      {mfaMessage && (
                        <p role="status" className="text-xs leading-relaxed text-muted-foreground">
                          {mfaMessage}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* GENERAL TAB */}
                {settingsTab === "general" && (
                  <div className="space-y-4">
                    {/* Theme */}
                    <div className="rounded-xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] group p-4 transition-all duration-200 hover:shadow-sm">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg">
                            <MonitorThemeIcon size={20} className="text-foreground/60" />
                          </div>
                          <div>
                            <h3 className="text-sm font-medium">主题</h3>
                            <p className="text-xs text-muted-foreground">
                              选择偏好的界面外观主题
                            </p>
                          </div>
                        </div>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none hover:bg-hover hover:text-accent-foreground h-10 w-10 cursor-pointer relative bg-transparent text-foreground border border-input"
                            >
                              {mounted && resolvedTheme === "dark" ? (
                                <Moon className="h-[18px] w-[18px]" />
                              ) : (
                                <SunThemeIcon size={19} />
                              )}
                              <span className="sr-only">切换主题</span>
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="z-[13000]">
                            <DropdownMenuItem onClick={() => setTheme("light")}>
                              浅色
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setTheme("dark")}>
                              深色
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setTheme("system")}>
                              跟随系统
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>

                    {/* Unit System */}
                    <div className="rounded-xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] group p-4 transition-all duration-200 hover:shadow-sm">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg">
                            <RulerUnitIcon size={20} className="text-foreground/60" />
                          </div>
                          <div>
                            <h3 className="text-sm font-medium">计量单位</h3>
                            <p className="text-xs text-muted-foreground">
                              在公制与英制单位之间切换
                            </p>
                          </div>
                        </div>
                        <div
                          role="group"
                          aria-label="计量单位"
                          className="flex items-center justify-center gap-0.5 rounded-md border border-border bg-muted p-0.5 text-muted-foreground"
                        >
                          <button
                            type="button"
                            role="radio"
                            aria-checked={unitSystem === "metric"}
                            data-state={unitSystem === "metric" ? "on" : "off"}
                            onClick={() => setUnitSystem("metric")}
                            className="inline-flex items-center justify-center font-medium transition-colors rounded-sm border border-transparent text-muted-foreground data-[state=off]:hover:bg-foreground/5 data-[state=off]:hover:text-foreground data-[state=on]:border-foreground/15 data-[state=on]:bg-background data-[state=on]:text-foreground dark:data-[state=on]:bg-foreground/10 h-6 px-2 min-w-6 text-xs"
                          >
                            公制
                          </button>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={unitSystem === "imperial"}
                            data-state={unitSystem === "imperial" ? "on" : "off"}
                            onClick={() => setUnitSystem("imperial")}
                            className="inline-flex items-center justify-center font-medium transition-colors rounded-sm border border-transparent text-muted-foreground data-[state=off]:hover:bg-foreground/5 data-[state=off]:hover:text-foreground data-[state=on]:border-foreground/15 data-[state=on]:bg-background data-[state=on]:text-foreground dark:data-[state=on]:bg-foreground/10 h-6 px-2 min-w-6 text-xs"
                          >
                            英制
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Desktop notifications */}
                    <div className="rounded-xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] group p-4 transition-all duration-200 hover:shadow-sm">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg">
                            <BellNotificationIcon size={20} className="text-foreground/60" />
                          </div>
                          <div>
                            <h3 className="text-sm font-medium">桌面通知</h3>
                            <p className="text-xs text-muted-foreground">
                              <span id="browser-notifications-status" role="status">
                                {notifStatus}
                              </span>
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {desktopNotifications && (
                            <button
                              type="button"
                              onClick={() => {
                                if (typeof window === "undefined" || !("Notification" in window)) {
                                  setNotifStatus("当前浏览器不支持桌面通知。");
                                  return;
                                }
                                if (Notification.permission !== "granted") {
                                  setNotifStatus("尚未授予通知权限。");
                                  return;
                                }
                                try {
                                  new Notification("Chat2Geo", {
                                    body: "桌面通知已开启。当后台空间分析完成时，您将收到提醒。",
                                  });
                                  setNotifStatus("测试通知已发送。");
                                } catch {
                                  setNotifStatus("当前浏览器环境无法发送通知。");
                                }
                              }}
                              className="inline-flex h-7 cursor-pointer items-center rounded-sm border border-border px-2.5 text-xs font-medium text-foreground hover:bg-[hsl(var(--hover))]"
                            >
                              发送测试
                            </button>
                          )}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={desktopNotifications}
                            data-state={desktopNotifications ? "checked" : "unchecked"}
                            aria-label="桌面通知"
                            onClick={handleToggleDesktopNotifications}
                            className="peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:bg-primary data-[state=unchecked]:bg-input"
                          >
                            <span
                              data-state={desktopNotifications ? "checked" : "unchecked"}
                              className="pointer-events-none block h-5 w-5 rounded-full bg-background shadow-lg ring-0 transition-transform data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0"
                            />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* MEMORY TAB */}
                {settingsTab === "memory" && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-6">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center">
                            <BrainMemoryIcon size={18} className="text-foreground/70" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold leading-tight">
                              启用已保存记忆
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              适用于应用内对话，以及通过 API 密钥和外部集成发起的会话
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={useSavedMemory}
                          data-state={useSavedMemory ? "checked" : "unchecked"}
                          onClick={() => setUseSavedMemory(!useSavedMemory)}
                          className="peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none data-[state=checked]:bg-primary data-[state=unchecked]:bg-input"
                        >
                          <span
                            data-state={useSavedMemory ? "checked" : "unchecked"}
                            className="pointer-events-none block h-5 w-5 rounded-full bg-background shadow-lg ring-0 transition-transform data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0"
                          />
                        </button>
                      </div>

                      <dl className="mt-4 space-y-2 border-t border-[hsl(var(--sidebar-border))] pt-4 text-xs leading-relaxed">
                        <div
                          className={`flex gap-3 ${
                            useSavedMemory ? "text-foreground" : "text-muted-foreground"
                          }`}
                        >
                          <dt className="w-7 shrink-0 font-semibold">开启</dt>
                          <dd>
                            对话将结合您要求保留的偏好、决策以及过往分析结果，并在工作过程中持续保存新记忆。
                          </dd>
                        </div>
                        <div
                          className={`flex gap-3 ${
                            !useSavedMemory ? "text-foreground" : "text-muted-foreground"
                          }`}
                        >
                          <dt className="w-7 shrink-0 font-semibold">关闭</dt>
                          <dd>
                            已保存的记忆会被保留但不会使用，也不会保存新内容。重新开启后，关闭期间完成的分析不会自动补录。
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="rounded-xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-6">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center">
                            <SavedMemoryStackIcon size={18} className="text-foreground/70" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold leading-tight">
                              已保存记忆
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              {savedMemories.length === 0
                                ? "暂无已保存记忆"
                                : `已保存 ${savedMemories.length} 条记忆`}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowMemoriesDrawer((v) => !v)}
                          className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors border border-input bg-transparent hover:bg-hover hover:text-accent-foreground h-9 px-3 shrink-0"
                        >
                          {showMemoriesDrawer ? "收起记忆列表" : "查看已保存记忆"}
                        </button>
                      </div>
                      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                        统计数量包含通过 API 密钥和外部集成保存的记忆；下方列表展示应用内保存的内容。
                      </p>

                      {showMemoriesDrawer && (
                        <div className="mt-4 space-y-3 border-t border-[hsl(var(--sidebar-border))] pt-4">
                          <form onSubmit={handleAddMemory} className="flex gap-2">
                            <input
                              type="text"
                              value={newMemoryText}
                              onChange={(e) => setNewMemoryText(e.target.value)}
                              placeholder="添加长期偏好（例如：面积统计默认使用公顷）..."
                              className="h-9 flex-1 rounded-md border border-input bg-input-background px-3 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                            <button
                              type="submit"
                              disabled={!newMemoryText.trim() || savingMemory}
                              className="inline-flex h-9 items-center justify-center rounded-md bg-foreground px-3 text-xs font-medium text-background transition-opacity disabled:opacity-50"
                            >
                              {savingMemory ? "保存中..." : "添加"}
                            </button>
                          </form>
                          {savedMemories.length === 0 ? (
                            <p className="text-xs text-muted-foreground">
                              暂无记忆记录。可在上方手动添加，或开启「启用已保存记忆」。
                            </p>
                          ) : (
                            <ul className="space-y-2 max-h-44 overflow-y-auto">
                              {savedMemories.map((mem) => (
                                <li
                                  key={mem.id}
                                  className="flex items-start justify-between gap-2 rounded-md border border-border/70 bg-background/60 px-3 py-2 text-xs"
                                >
                                  <span className="text-foreground leading-relaxed">
                                    {mem.content}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteMemory(mem.id)}
                                    aria-label="删除记忆"
                                    className="shrink-0 text-muted-foreground hover:text-destructive"
                                  >
                                    <TrashIcon size={14} strokeWidth={1.5} />
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-6">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center">
                            <TrashIcon size={18} strokeWidth={1.5} className="text-foreground/70" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold leading-tight">
                              清空记忆
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              永久清除所有已保存记忆，包括应用内及通过 API 密钥和外部集成保存的内容
                            </p>
                          </div>
                        </div>
                        {!confirmResetMemory ? (
                          <button
                            type="button"
                            onClick={() => setConfirmResetMemory(true)}
                            className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors border h-9 px-3 shrink-0 border-destructive/30 bg-destructive/10 text-destructive hover:border-destructive/50 hover:bg-destructive/20 hover:text-destructive"
                          >
                            清空记忆
                          </button>
                        ) : (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setConfirmResetMemory(false)}
                              className="inline-flex h-8 cursor-pointer items-center justify-center rounded-sm border border-border px-2.5 text-xs font-medium text-foreground hover:bg-[hsl(var(--hover))]"
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              onClick={handleResetAllMemories}
                              className="inline-flex h-8 cursor-pointer items-center justify-center rounded-sm bg-destructive px-3 text-xs font-medium text-destructive-foreground hover:bg-destructive/90"
                            >
                              确认清空
                            </button>
                          </div>
                        )}
                      </div>
                      {confirmResetMemory && (
                        <p className="mt-3 text-xs text-destructive">
                          此操作将永久删除全部 {savedMemories.length} 条已保存记忆，且无法撤销。
                        </p>
                      )}
                      {memoryResetStatus && (
                        <p
                          role="status"
                          className="mt-3 text-xs text-emerald-600 dark:text-emerald-400"
                        >
                          {memoryResetStatus}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* CONNECTED APPS TAB */}
                {settingsTab === "connected-apps" && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-6">
                      <div className="flex min-w-0 items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center">
                            <PlugConnectedIcon size={18} className="text-foreground/70" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold leading-tight">
                              已关联应用与 API 客户端
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              已获授权访问您 Chat2Geo 工作区的助手与外部数据集成
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            closeSettings();
                            router.push("/api-keys");
                          }}
                          className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-sm border border-border px-2.5 text-xs font-medium text-foreground hover:bg-[hsl(var(--hover))]"
                        >
                          管理 API 密钥
                        </button>
                      </div>

                      {loadingApps ? (
                        <p className="mt-4 border-t border-[hsl(var(--sidebar-border))] pt-4 text-xs text-muted-foreground">
                          正在加载已关联客户端...
                        </p>
                      ) : connectedKeys.length === 0 &&
                        connectedIntegrations.length === 0 ? (
                        <p className="mt-4 border-t border-[hsl(var(--sidebar-border))] pt-4 text-xs leading-relaxed text-muted-foreground">
                          暂无已关联应用。当您连接外部数据集成，或为 Claude、ChatGPT 等助手创建 API / MCP 密钥后，它们会显示在此处，您可随时断开或撤销授权。
                        </p>
                      ) : (
                        <div className="mt-4 space-y-2.5 border-t border-[hsl(var(--sidebar-border))] pt-4">
                          {connectedIntegrations.map(([provider, item]) => {
                            const typedProvider = provider as
                              | "arcgis_online"
                              | "google_drive"
                              | "onedrive";
                            const displayName =
                              typedProvider === "arcgis_online"
                                ? "ArcGIS Online"
                                : typedProvider === "google_drive"
                                ? "Google Drive"
                                : typedProvider === "onedrive"
                                ? "Microsoft OneDrive"
                                : provider;
                            return (
                              <div
                                key={provider}
                                className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-background/60 px-3.5 py-2.5"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                                    <span className="truncate text-xs font-semibold text-foreground">
                                      {displayName}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                    {item.accountLabel || "已连接云端集成"}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDisconnectIntegration(typedProvider)
                                  }
                                  className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-sm border border-destructive/30 bg-destructive/10 px-2.5 text-[11px] font-medium text-destructive hover:bg-destructive/20"
                                >
                                  断开连接
                                </button>
                              </div>
                            );
                          })}
                          {connectedKeys.map((apiKey) => (
                            <div
                              key={apiKey.id}
                              className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-background/60 px-3.5 py-2.5"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <KeyRound className="h-4 w-4 shrink-0 text-muted-foreground" />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="truncate text-xs font-semibold text-foreground">
                                      {apiKey.name}
                                    </span>
                                    <code className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                      {apiKey.prefix}
                                    </code>
                                  </div>
                                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                                    {apiKey.scopes && apiKey.scopes.length > 0
                                      ? `权限范围：${apiKey.scopes.join(", ")}`
                                      : "API / MCP 客户端"}
                                    {apiKey.lastUsedAt
                                      ? ` · 最近使用 ${formatShortDateUtc(apiKey.lastUsedAt)}`
                                      : ""}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRevokeConnectedKey(apiKey.id)}
                                className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-sm border border-destructive/30 bg-destructive/10 px-2.5 text-[11px] font-medium text-destructive hover:bg-destructive/20"
                              >
                                撤销
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* HELP & SUPPORT TAB */}
                {settingsTab === "help" && (
                  <div className="space-y-4">
                    <div className="grid gap-3">
                      {[
                        {
                          icon: BookOpenIcon,
                          title: "新手指南",
                          desc: "了解如何高效使用 Chat2Geo 开展空间分析",
                          action: () =>
                            window.open(
                              "https://chat2geo.com/docs",
                              "_blank",
                              "noopener,noreferrer"
                            ),
                        },
                        {
                          icon: RouteTourIcon,
                          title: "重新体验功能导览",
                          desc: "再次查看对话与地图交互功能引导",
                          action: () => {
                            closeSettings();
                            router.push("/");
                            window.setTimeout(() => startTour(), 250);
                          },
                        },
                        {
                          icon: UsagePlanIcon,
                          title: "用量概览",
                          desc: "查看当前分析积分消耗与套餐额度",
                          action: () => {
                            closeSettings();
                            router.push("/usage");
                          },
                        },
                        {
                          icon: FeedbackBubbleIcon,
                          title: "意见反馈",
                          desc: "帮助我们持续优化 Chat2Geo 体验",
                          action: () => {
                            setFeedbackResult(null);
                            setFeedbackOpen((v) => !v);
                          },
                        },
                      ].map((card) => {
                        const Icon = card.icon;
                        return (
                          <button
                            key={card.title}
                            type="button"
                            onClick={card.action}
                            className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors h-auto w-full justify-start bg-transparent p-0 hover:bg-transparent"
                          >
                            <div className="group w-full rounded-xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-4 whitespace-normal transition-colors duration-200 hover:bg-[hsl(var(--hover))]">
                              <div className="flex w-full items-center gap-3">
                                <div className="flex h-12 w-12 items-center justify-center rounded-lg text-foreground/60 transition-colors">
                                  <Icon size={20} strokeWidth={1.5} />
                                </div>
                                <div className="min-w-0 flex-1 text-left">
                                  <h3 className="text-sm font-medium">{card.title}</h3>
                                  <p className="text-xs text-muted-foreground">
                                    {card.desc}
                                  </p>
                                </div>
                                <ChevronRightIcon
                                  size={16}
                                  className="text-muted-foreground transition-colors group-hover:text-foreground"
                                />
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {feedbackOpen && (
                      <form
                        onSubmit={handleSubmitFeedback}
                        className="rounded-xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-5 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-semibold text-foreground">
                            意见反馈
                          </h4>
                          <select
                            value={feedbackCategory}
                            onChange={(e) => setFeedbackCategory(e.target.value)}
                            aria-label="反馈类型"
                            className="h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus:outline-none"
                          >
                            <option value="Feature Request">功能建议</option>
                            <option value="Bug Report">问题反馈</option>
                            <option value="Data & Accuracy">数据与精度</option>
                            <option value="General">其他咨询</option>
                          </select>
                        </div>
                        <textarea
                          rows={4}
                          value={feedbackMessage}
                          onChange={(e) => setFeedbackMessage(e.target.value)}
                          placeholder="欢迎分享功能建议、反馈问题，或告诉我们您希望支持的地理空间分析流程..."
                          className="w-full rounded-md border border-input bg-input-background p-3 text-xs leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                        <div className="flex items-center justify-between gap-3">
                          <div className="text-xs">
                            {feedbackResult && (
                              <span
                                role="status"
                                className={
                                  feedbackResult.ok
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-destructive"
                                }
                              >
                                {feedbackResult.text}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setFeedbackOpen(false)}
                              className="inline-flex h-8 cursor-pointer items-center rounded-md border border-border px-3 text-xs font-medium text-foreground hover:bg-[hsl(var(--hover))]"
                            >
                              取消
                            </button>
                            <button
                              type="submit"
                              disabled={!feedbackMessage.trim() || feedbackSubmitting}
                              className="inline-flex h-8 cursor-pointer items-center rounded-md bg-foreground px-3.5 text-xs font-medium text-background disabled:opacity-50"
                            >
                              {feedbackSubmitting ? "提交中..." : "提交反馈"}
                            </button>
                          </div>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {/* ABOUT TAB */}
                {settingsTab === "about" && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-6">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[hsl(var(--sidebar-border))] bg-background/60 p-1.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src="/images/logo_chat2geo_light.svg"
                            alt="Chat2Geo"
                            width={28}
                            height={22}
                            className="h-5 w-auto dark:hidden"
                          />
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src="/images/logo_chat2geo.svg"
                            alt="Chat2Geo"
                            width={28}
                            height={22}
                            className="hidden h-5 w-auto dark:block"
                          />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold leading-tight">
                            Chat2Geo
                          </h3>
                          <p className="text-xs text-muted-foreground">
                            AI 驱动的地理空间风险与生态保护分析平台
                          </p>
                        </div>
                      </div>
                      <p className="mt-4 border-t border-[hsl(var(--sidebar-border))] pt-4 text-xs leading-relaxed text-muted-foreground">
                        探索空间风险、分析生态保护并洞察地理趋势。{" "}
                        <a
                          href="https://chat2geo.com"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline underline-offset-4 hover:text-foreground"
                        >
                          chat2geo.com
                        </a>
                        {" · "}丽水市逐梦科技有限公司
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </ScrollArea>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
