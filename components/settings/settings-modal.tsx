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

const SETTINGS_NAV: Array<{
  id: SettingsTabId;
  label: string;
  description: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}> = [
  {
    id: "account",
    label: "Account",
    description: "Manage your account settings",
    icon: AccountUserIcon,
  },
  {
    id: "security",
    label: "Security",
    description: "Two-step verification for sign-in",
    icon: SecurityLockIcon,
  },
  {
    id: "general",
    label: "General",
    description: "App preferences and settings",
    icon: GeneralGearIcon,
  },
  {
    id: "memory",
    label: "Memory",
    description: "Manage what Chat2Geo remembers",
    icon: BrainMemoryIcon,
  },
  {
    id: "connected-apps",
    label: "Connected apps",
    description: "Assistants that use your account",
    icon: PlugConnectedIcon,
  },
  {
    id: "help",
    label: "Help & Support",
    description: "Find help and support resources",
    icon: HelpCircleIcon,
  },
  {
    id: "about",
    label: "About",
    description: "Information about the platform",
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

  const userName = useUserStore((s) => s.userName) || "Account";
  const userEmail = useUserStore((s) => s.userEmail) || "—";
  const userRole = (useUserStore((s) => s.userRole) || "USER").toUpperCase();
  const userOrganization = useUserStore((s) => s.userOrganization) || "Personal";
  const licenseStartDate = useUserStore((s) => s.licenseStartDate);
  const licenseEndDate = useUserStore((s) => s.licenseEndDate);

  const [mounted, setMounted] = useState(false);
  const [notifStatus, setNotifStatus] = useState<string>(
    "Get alerted when a chat needs your attention"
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
        setNotifStatus("Blocked in browser settings. Enable notifications in site permissions.");
      } else if (Notification.permission === "granted" && desktopNotifications) {
        setNotifStatus("Desktop notifications are enabled for this browser.");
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
      setNotifStatus("Desktop notifications paused.");
      return;
    }
    if (typeof window === "undefined" || !("Notification" in window)) {
      setDesktopNotifications(false);
      setNotifStatus("Desktop notifications are not supported by this browser.");
      return;
    }
    if (Notification.permission === "granted") {
      setDesktopNotifications(true);
      setNotifStatus("Desktop notifications are enabled for this browser.");
      return;
    }
    if (Notification.permission === "denied") {
      setDesktopNotifications(false);
      setNotifStatus("Blocked in browser settings. Allow notifications in site permissions.");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission === "granted") {
        setDesktopNotifications(true);
        setNotifStatus("Desktop notifications are enabled for this browser.");
      } else {
        setDesktopNotifications(false);
        setNotifStatus("Permission was not granted for desktop notifications.");
      }
    } catch {
      setDesktopNotifications(false);
      setNotifStatus("Unable to request notification permission in this context.");
    }
  };

  const handleEnrollMfa = async () => {
    setMfaLoading(true);
    setMfaMessage("");
    try {
      const supabase = createClient();
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session) {
        setMfaMessage(
          "Sign in with a Supabase Auth account to enroll a TOTP authenticator factor. Self-hosted workspace sessions use local access controls."
        );
        return;
      }
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Chat2Geo Authenticator",
      });
      if (error || !data) {
        setMfaMessage(error?.message || "Unable to start TOTP enrollment.");
        return;
      }
      setMfaFactorId(data.id);
      setMfaQrSvg(data.totp.qr_code || null);
      setMfaSecret(data.totp.secret || null);
      setMfaMessage("Scan the QR code with Google Authenticator or 1Password, then enter the 6-digit code below.");
    } catch (err) {
      setMfaMessage(
        err instanceof Error ? err.message : "Failed to initialize authenticator setup."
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
        setMfaMessage(challengeErr?.message || "Failed to create MFA challenge.");
        return;
      }
      const { error: verifyErr } = await supabase.auth.mfa.verify({
        factorId: mfaFactorId,
        challengeId: challenge.id,
        code: mfaCode.trim(),
      });
      if (verifyErr) {
        setMfaMessage(verifyErr.message || "Invalid verification code.");
        return;
      }
      setMfaEnrolled(true);
      setMfaQrSvg(null);
      setMfaSecret(null);
      setMfaCode("");
      setMfaMessage("Two-step verification is now active on your account.");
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
        setMfaMessage(error.message);
        return;
      }
      setMfaEnrolled(false);
      setMfaFactorId(null);
      setMfaMessage("Two-step verification has been turned off.");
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
          text: data.error || "Unable to send feedback right now.",
        });
      } else {
        setFeedbackResult({
          ok: true,
          text:
            data.delivery === "email"
              ? "Feedback emailed to the Chat2Geo team. Thank you!"
              : "Feedback recorded successfully. Thank you for helping improve Chat2Geo!",
        });
        setFeedbackMessage("");
      }
    } catch {
      setFeedbackResult({
        ok: false,
        text: "Network error while sending feedback.",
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
        setMemoryResetStatus(data.error || "Failed to clear saved memory.");
        return;
      }
      setSavedMemories([]);
      setConfirmResetMemory(false);
      setMemoryResetStatus("Saved memory has been cleared.");
    } catch {
      setMemoryResetStatus("Network error while clearing saved memory.");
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
      <DialogContent className="z-[12001] flex h-[70vh] max-w-4xl flex-col overflow-hidden border-0 bg-[hsl(var(--background-chat-area))] p-0 shadow-2xl sm:rounded-lg">
        <DialogTitle className="sr-only">Settings</DialogTitle>
        <div className="flex h-full min-h-0">
          {/* Left Navigation Rail */}
          <div className="flex w-80 shrink-0 flex-col border-r border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-6">
            <div className="mb-8 flex items-center gap-3">
              <div>
                <h1 className="text-lg font-semibold">Settings</h1>
                <p className="text-xs text-muted-foreground">
                  Customize your experience
                </p>
              </div>
            </div>

            <ScrollArea className="-mr-4 min-h-0 flex-1 pr-4">
              <nav className="space-y-2">
                {SETTINGS_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = settingsTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSettingsTab(item.id)}
                      className={`flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left transition-all duration-200 ${
                        active
                          ? "border-foreground/10 bg-foreground/10 text-foreground shadow-sm"
                          : "border-transparent text-foreground hover:bg-[hsl(var(--hover))]"
                      }`}
                    >
                      <div className="shrink-0">
                        <Icon size={20} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium">{item.label}</div>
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
              action={async () => {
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
              }}
              className="mt-4 border-t border-[hsl(var(--sidebar-border))] pt-4"
            >
              <button
                type="submit"
                className="inline-flex cursor-pointer items-center whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none h-9 px-3 w-full justify-start gap-2 text-muted-foreground hover:bg-[hsl(var(--hover))] hover:text-foreground"
              >
                <LogoutIcon size={16} className="-scale-x-100" />
                Logout
              </button>
            </form>
          </div>

          {/* Right Tab Content */}
          <div className="flex flex-1 flex-col bg-[hsl(var(--background-chat-area))] min-w-0">
            <ScrollArea className="min-h-0 flex-1 p-8">
              <div className="space-y-8">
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
                              License &amp; subscription
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              Plan validity and current status
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-medium bg-foreground/5 text-muted-foreground">
                          {accountPlan ?? "—"}
                        </span>
                      </div>

                      <div className="space-y-3">
                        <div className="flex items-end justify-between gap-4">
                          <div className="space-y-0.5">
                            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                              License Start
                            </p>
                            <p className="text-sm font-semibold tabular-nums text-foreground">
                              {startFormatted}
                            </p>
                          </div>
                          <div className="space-y-0.5 text-right">
                            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                              License End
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
                          <span className="text-muted-foreground">License period</span>
                          <span className="font-medium tabular-nums text-foreground/80">
                            {licenseStats
                              ? licenseStats.isExpired
                                ? "Expired"
                                : `${licenseStats.daysRemaining} ${
                                    licenseStats.daysRemaining === 1 ? "day" : "days"
                                  } remaining`
                              : "Active"}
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
                            Two-step verification
                          </h3>
                          <p className="text-xs text-muted-foreground">
                            Ask for a code from an authenticator app when you sign in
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
                        {mfaEnrolled ? "On" : "Off"}
                      </span>
                    </div>
                    <div className="space-y-4">
                      <p className="text-sm text-muted-foreground">
                        Works with apps like Google Authenticator or 1Password.
                      </p>

                      {!mfaEnrolled && !mfaQrSvg && (
                        <button
                          type="button"
                          disabled={mfaLoading}
                          onClick={handleEnrollMfa}
                          className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none bg-primary text-primary-foreground hover:bg-primary/90 h-9 px-3 disabled:opacity-50"
                        >
                          <PlusIcon size={16} strokeWidth={1.5} className="mr-1" />
                          {mfaLoading ? "Starting setup..." : "Set up authenticator app"}
                        </button>
                      )}

                      {mfaQrSvg && (
                        <div className="space-y-4 rounded-lg border border-border/80 bg-background/70 p-4">
                          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                            <div className="h-36 w-36 shrink-0 overflow-hidden rounded-lg border border-border bg-white p-2">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={mfaQrSvg}
                                alt="TOTP Authenticator QR Code"
                                className="h-full w-full object-contain"
                              />
                            </div>
                            <div className="min-w-0 flex-1 space-y-2">
                              <p className="text-xs font-medium text-foreground">
                                Scan QR code or enter secret key manually:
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
                                  placeholder="6-digit code"
                                  className="h-9 w-36 rounded-md border border-input bg-input-background px-3 text-sm tracking-widest text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                />
                                <button
                                  type="submit"
                                  disabled={mfaLoading || mfaCode.length < 6}
                                  className="inline-flex h-9 cursor-pointer items-center justify-center rounded-md bg-foreground px-3.5 text-xs font-medium text-background disabled:opacity-50"
                                >
                                  {mfaLoading ? "Verifying..." : "Verify & enable"}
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
                            <span>Authenticator app verified and active</span>
                          </div>
                          <button
                            type="button"
                            disabled={mfaLoading}
                            onClick={handleDisableMfa}
                            className="inline-flex h-8 cursor-pointer items-center justify-center rounded-sm border border-destructive/30 bg-destructive/10 px-3 text-xs font-medium text-destructive hover:bg-destructive/20 disabled:opacity-50"
                          >
                            Disable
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
                            <h3 className="text-sm font-medium">Theme</h3>
                            <p className="text-xs text-muted-foreground">
                              Choose your preferred theme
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
                              <span className="sr-only">Toggle theme</span>
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="z-[13000]">
                            <DropdownMenuItem onClick={() => setTheme("light")}>
                              Light
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setTheme("dark")}>
                              Dark
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setTheme("system")}>
                              System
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
                            <h3 className="text-sm font-medium">Unit System</h3>
                            <p className="text-xs text-muted-foreground">
                              Choose between metric and imperial units
                            </p>
                          </div>
                        </div>
                        <div
                          role="group"
                          aria-label="Unit system"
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
                            Metric
                          </button>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={unitSystem === "imperial"}
                            data-state={unitSystem === "imperial" ? "on" : "off"}
                            onClick={() => setUnitSystem("imperial")}
                            className="inline-flex items-center justify-center font-medium transition-colors rounded-sm border border-transparent text-muted-foreground data-[state=off]:hover:bg-foreground/5 data-[state=off]:hover:text-foreground data-[state=on]:border-foreground/15 data-[state=on]:bg-background data-[state=on]:text-foreground dark:data-[state=on]:bg-foreground/10 h-6 px-2 min-w-6 text-xs"
                          >
                            Imperial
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
                            <h3 className="text-sm font-medium">Desktop notifications</h3>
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
                                  setNotifStatus("Desktop notifications are not supported by this browser.");
                                  return;
                                }
                                if (Notification.permission !== "granted") {
                                  setNotifStatus("Notification permission is not granted.");
                                  return;
                                }
                                try {
                                  new Notification("Chat2Geo", {
                                    body: "Desktop notifications are active. You will be alerted when background analyses finish.",
                                  });
                                  setNotifStatus("Test notification sent.");
                                } catch {
                                  setNotifStatus("Unable to dispatch notification in this browser context.");
                                }
                              }}
                              className="inline-flex h-7 cursor-pointer items-center rounded-sm border border-border px-2.5 text-xs font-medium text-foreground hover:bg-[hsl(var(--hover))]"
                            >
                              Send test
                            </button>
                          )}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={desktopNotifications}
                            data-state={desktopNotifications ? "checked" : "unchecked"}
                            aria-label="Desktop notifications"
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
                              Use saved memory
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              For chats in the app and through API keys and integrations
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
                          <dt className="w-7 shrink-0 font-semibold">On</dt>
                          <dd>
                            Chats use the preferences and decisions you asked to keep and
                            the results of your past analyses. New ones are saved as you
                            work.
                          </dd>
                        </div>
                        <div
                          className={`flex gap-3 ${
                            !useSavedMemory ? "text-foreground" : "text-muted-foreground"
                          }`}
                        >
                          <dt className="w-7 shrink-0 font-semibold">Off</dt>
                          <dd>
                            Saved memory is kept but not used, and nothing new is saved.
                            Turning it on does not add analyses that finished while it was
                            off.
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
                              Saved memory
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              {savedMemories.length === 0
                                ? "No saved memories"
                                : `${savedMemories.length} saved ${
                                    savedMemories.length === 1 ? "memory" : "memories"
                                  }`}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowMemoriesDrawer((v) => !v)}
                          className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors border border-input bg-transparent hover:bg-hover hover:text-accent-foreground h-9 px-3 shrink-0"
                        >
                          {showMemoriesDrawer ? "Hide saved memory" : "View saved memory"}
                        </button>
                      </div>
                      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                        The count includes memory saved through API keys and integrations.
                        The list shows what was saved in the app.
                      </p>

                      {showMemoriesDrawer && (
                        <div className="mt-4 space-y-3 border-t border-[hsl(var(--sidebar-border))] pt-4">
                          <form onSubmit={handleAddMemory} className="flex gap-2">
                            <input
                              type="text"
                              value={newMemoryText}
                              onChange={(e) => setNewMemoryText(e.target.value)}
                              placeholder="Add a persistent preference (e.g., Always report area in hectares)..."
                              className="h-9 flex-1 rounded-md border border-input bg-input-background px-3 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                            <button
                              type="submit"
                              disabled={!newMemoryText.trim() || savingMemory}
                              className="inline-flex h-9 items-center justify-center rounded-md bg-foreground px-3 text-xs font-medium text-background transition-opacity disabled:opacity-50"
                            >
                              {savingMemory ? "Saving..." : "Add"}
                            </button>
                          </form>
                          {savedMemories.length === 0 ? (
                            <p className="text-xs text-muted-foreground">
                              No memories stored yet. Add one above or turn on saved memory.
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
                                    aria-label="Delete memory"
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
                              Reset memory
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              Permanently forget everything saved, in the app and through
                              API keys and integrations
                            </p>
                          </div>
                        </div>
                        {!confirmResetMemory ? (
                          <button
                            type="button"
                            onClick={() => setConfirmResetMemory(true)}
                            className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors border h-9 px-3 shrink-0 border-destructive/30 bg-destructive/10 text-destructive hover:border-destructive/50 hover:bg-destructive/20 hover:text-destructive"
                          >
                            Reset memory
                          </button>
                        ) : (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setConfirmResetMemory(false)}
                              className="inline-flex h-8 cursor-pointer items-center justify-center rounded-sm border border-border px-2.5 text-xs font-medium text-foreground hover:bg-[hsl(var(--hover))]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={handleResetAllMemories}
                              className="inline-flex h-8 cursor-pointer items-center justify-center rounded-sm bg-destructive px-3 text-xs font-medium text-destructive-foreground hover:bg-destructive/90"
                            >
                              Confirm reset
                            </button>
                          </div>
                        )}
                      </div>
                      {confirmResetMemory && (
                        <p className="mt-3 text-xs text-destructive">
                          This permanently deletes all {savedMemories.length} saved{" "}
                          {savedMemories.length === 1 ? "memory" : "memories"} and cannot be undone.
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
                              Connected apps &amp; API clients
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              Assistants and integrations authorized to access your Chat2Geo workspace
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
                          Manage API keys
                        </button>
                      </div>

                      {loadingApps ? (
                        <p className="mt-4 border-t border-[hsl(var(--sidebar-border))] pt-4 text-xs text-muted-foreground">
                          Loading connected clients...
                        </p>
                      ) : connectedKeys.length === 0 &&
                        connectedIntegrations.length === 0 ? (
                        <p className="mt-4 border-t border-[hsl(var(--sidebar-border))] pt-4 text-xs leading-relaxed text-muted-foreground">
                          No apps are connected. When you connect an integration or create an
                          API/MCP key for an assistant like Claude or ChatGPT, it appears here
                          and you can disconnect it at any time.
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
                                    {item.accountLabel || "Cloud integration connected"}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDisconnectIntegration(typedProvider)
                                  }
                                  className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-sm border border-destructive/30 bg-destructive/10 px-2.5 text-[11px] font-medium text-destructive hover:bg-destructive/20"
                                >
                                  Disconnect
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
                                      ? `Scopes: ${apiKey.scopes.join(", ")}`
                                      : "API / MCP client"}
                                    {apiKey.lastUsedAt
                                      ? ` · Last used ${formatShortDateUtc(apiKey.lastUsedAt)}`
                                      : ""}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRevokeConnectedKey(apiKey.id)}
                                className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-sm border border-destructive/30 bg-destructive/10 px-2.5 text-[11px] font-medium text-destructive hover:bg-destructive/20"
                              >
                                Revoke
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
                          title: "Welcome Guide",
                          desc: "Learn how to use Chat2Geo effectively",
                          action: () =>
                            window.open(
                              "https://chat2geo.com/docs",
                              "_blank",
                              "noopener,noreferrer"
                            ),
                        },
                        {
                          icon: RouteTourIcon,
                          title: "Take Tour Again",
                          desc: "Replay the guided chat and map controls tour",
                          action: () => {
                            closeSettings();
                            router.push("/");
                            window.setTimeout(() => startTour(), 250);
                          },
                        },
                        {
                          icon: UsagePlanIcon,
                          title: "Usage Overview",
                          desc: "Check your current usage and limits",
                          action: () => {
                            closeSettings();
                            router.push("/usage");
                          },
                        },
                        {
                          icon: FeedbackBubbleIcon,
                          title: "Send Feedback",
                          desc: "Help us improve Chat2Geo",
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
                            Send Feedback
                          </h4>
                          <select
                            value={feedbackCategory}
                            onChange={(e) => setFeedbackCategory(e.target.value)}
                            aria-label="Feedback category"
                            className="h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus:outline-none"
                          >
                            <option value="Feature Request">Feature Request</option>
                            <option value="Bug Report">Bug Report</option>
                            <option value="Data & Accuracy">Data &amp; Accuracy</option>
                            <option value="General">General</option>
                          </select>
                        </div>
                        <textarea
                          rows={4}
                          value={feedbackMessage}
                          onChange={(e) => setFeedbackMessage(e.target.value)}
                          placeholder="Share a suggestion, report a bug, or tell us what geospatial workflow you need next..."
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
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={!feedbackMessage.trim() || feedbackSubmitting}
                              className="inline-flex h-8 cursor-pointer items-center rounded-md bg-foreground px-3.5 text-xs font-medium text-background disabled:opacity-50"
                            >
                              {feedbackSubmitting ? "Sending..." : "Submit feedback"}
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
                            AI-Powered Geospatial Risk &amp; Conservation Analysis
                          </p>
                        </div>
                      </div>
                      <p className="mt-4 border-t border-[hsl(var(--sidebar-border))] pt-4 text-xs leading-relaxed text-muted-foreground">
                        Explore risks, analyze conservation, and gain insights.{" "}
                        <a
                          href="https://chat2geo.com"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline underline-offset-4 hover:text-foreground"
                        >
                          chat2geo.com
                        </a>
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
