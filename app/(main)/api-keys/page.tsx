"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  ApiDocBookIcon,
  ApiKeyOutlineIcon,
  ChevronRightIcon,
  PlusIcon,
  TrashIcon,
} from "@/components/icons/georetina-icons";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useButtonsStore } from "@/stores/use-buttons-store";
import { formatShortDateUtc } from "@/lib/utils/date-format";

type ApiKeysTab = "management" | "monitoring";

interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  requestCount: number;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

const SCOPE_OPTIONS = [
  { id: "read", label: "read (Knowledge Base & general read)" },
  { id: "analyses", label: "analyses (Legacy/MCP analyses)" },
  { id: "analyses:read", label: "analyses:read" },
  { id: "analyses:write", label: "analyses:write" },
  { id: "jobs:read", label: "jobs:read" },
  { id: "chats:read", label: "chats:read" },
  { id: "chats:write", label: "chats:write" },
  { id: "projects:read", label: "projects:read" },
  { id: "projects:write", label: "projects:write" },
  { id: "roi:read", label: "roi:read" },
  { id: "roi:write", label: "roi:write" },
  { id: "vectors:read", label: "vectors:read" },
  { id: "vectors:write", label: "vectors:write" },
  { id: "usage:read", label: "usage:read" },
  { id: "mcp", label: "mcp" },
  { id: "write", label: "write (Full global write — opt-in)" },
] as const;

const DEFAULT_SCOPES: string[] = SCOPE_OPTIONS.map((s) => s.id).filter(
  (id) => id !== "write"
);

const EXPIRATION_OPTIONS = [
  { value: "", label: "Never expires" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "1 year" },
] as const;

export default function ApiKeysPage() {
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const [activeTab, setActiveTab] = useState<ApiKeysTab>("management");
  const [showTrialGate, setShowTrialGate] = useState(false);

  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);
  const [stats, setStats] = useState({
    totalKeys: 0,
    activeKeys: 0,
    totalRequests: 0,
    mcpEndpoint: "/api/mcp",
  });
  const [creatingOpen, setCreatingOpen] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [expiresInDays, setExpiresInDays] = useState<string>("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>(DEFAULT_SCOPES);
  const [creating, setCreating] = useState(false);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [confirmRevokeKey, setConfirmRevokeKey] = useState<ApiKeyItem | null>(
    null
  );
  const [revoking, setRevoking] = useState(false);

  const sidebarOffset = isSidebarCollapsed
    ? "var(--sidebar-collapsed-width)"
    : "var(--sidebar-expanded-width)";

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("plan") === "trial") {
        setShowTrialGate(true);
        return;
      }
    }
    fetch("/api/v1/usage")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { usage?: { plan?: string } } | null) => {
        if (data?.usage?.plan?.toLowerCase() === "trial") {
          setShowTrialGate(true);
        }
      })
      .catch(() => {});
  }, []);

  const loadKeys = useCallback(async () => {
    try {
      const res = await fetch("/api/api-keys");
      if (res.ok) {
        const data = await res.json();
        setApiKeys(Array.isArray(data.apiKeys) ? data.apiKeys : []);
        if (data.stats) setStats(data.stats);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadKeys();
  }, [loadKeys]);

  const toggleScope = (scopeId: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scopeId)
        ? prev.filter((s) => s !== scopeId)
        : [...prev, scopeId]
    );
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim() || selectedScopes.length === 0 || creating) return;
    setCreating(true);
    try {
      const res = await fetch("/api/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newKeyName.trim(),
          scopes: selectedScopes,
          ...(expiresInDays ? { expiresInDays: Number(expiresInDays) } : {}),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setRevealedKey(data.plaintextKey ?? null);
        setCopiedSecret(false);
        setNewKeyName("");
        setExpiresInDays("");
        setSelectedScopes(DEFAULT_SCOPES);
        setCreatingOpen(false);
        toast.success("API key created");
        await loadKeys();
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(data.error || "Failed to create API key");
      }
    } catch {
      toast.error("Network error while creating API key");
    } finally {
      setCreating(false);
    }
  };

  const executeRevoke = async () => {
    if (!confirmRevokeKey || revoking) return;
    setRevoking(true);
    try {
      const res = await fetch(
        `/api/api-keys/${encodeURIComponent(confirmRevokeKey.id)}`,
        {
          method: "DELETE",
        }
      );
      if (res.ok) {
        toast.success(`Revoked API key "${confirmRevokeKey.name}"`);
        setConfirmRevokeKey(null);
        await loadKeys();
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(data.error || "Failed to revoke API key");
      }
    } catch {
      toast.error("Network error while revoking API key");
    } finally {
      setRevoking(false);
    }
  };

  const handleCopySecret = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 1800);
    } catch {
      toast.error("Failed to copy API key to clipboard");
    }
  };

  const tabButtonClass =
    "inline-flex cursor-pointer items-center justify-center whitespace-nowrap px-3 py-1.5 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground group/tab gap-1.5 rounded-md border border-transparent data-[state=active]:border-foreground/[0.12] data-[state=active]:shadow-none dark:data-[state=active]:bg-foreground/10 data-[state=inactive]:hover:bg-foreground/5 data-[state=inactive]:hover:text-foreground";

  return (
    <>
      <div
        className="flex flex-col min-h-screen grow transition-all duration-300 text-foreground"
        style={{
          backgroundColor: "hsl(var(--background-chat-area))",
          marginLeft: sidebarOffset,
        }}
      >
        <div className="container mx-auto max-w-6xl flex flex-col pt-10 pb-3 px-6">
          <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h1 className="mb-2 text-2xl font-bold text-foreground">
                API Keys
              </h1>
              <p className="text-sm text-muted-foreground">
                Manage your API keys and monitor usage for GeoRetina AI API v1
                &amp; MCP Connector
              </p>
            </div>
            <Link
              href="/api-keys/docs"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-2 self-start rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <ApiDocBookIcon size={16} strokeWidth={1.5} />
              API documentation
            </Link>
          </div>

          <div
            data-orientation="horizontal"
            role="none"
            className="shrink-0 h-px w-full mt-1 mb-5 bg-border"
          />

          {revealedKey && (
            <div className="mb-5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Save your new API key now — it will only be shown once
                  </p>
                  <code className="mt-1 block break-all font-mono text-xs text-foreground">
                    {revealedKey}
                  </code>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopySecret(revealedKey)}
                    className="inline-flex h-8 cursor-pointer items-center rounded-md bg-foreground px-3 text-xs font-medium text-background"
                  >
                    {copiedSecret ? "Copied" : "Copy Key"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevealedKey(null)}
                    className="inline-flex h-8 cursor-pointer items-center rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            </div>
          )}

          <div
            dir="ltr"
            data-orientation="horizontal"
            className="flex flex-col"
          >
            <div
              role="tablist"
              aria-orientation="horizontal"
              className="inline-flex h-10 items-center justify-center border border-border bg-muted p-1 text-muted-foreground mb-5 self-start rounded-lg"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "management"}
                data-state={activeTab === "management" ? "active" : "inactive"}
                onClick={() => setActiveTab("management")}
                className={tabButtonClass}
              >
                My API Keys
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "monitoring"}
                data-state={activeTab === "monitoring" ? "active" : "inactive"}
                onClick={() => setActiveTab("monitoring")}
                className={tabButtonClass}
              >
                Usage Statistics
              </button>
            </div>

            {activeTab === "management" && (
              <div role="tabpanel" className="mt-0 pb-6">
                <div className="space-y-6">
                  <div
                    className="rounded-lg p-6"
                    style={{
                      backgroundColor: "hsl(var(--background-sidebar))",
                      border: "1px solid hsl(var(--sidebar-border))",
                    }}
                  >
                    <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <h2 className="text-base font-semibold text-foreground">
                          Your API Keys{" "}
                          <span className="font-normal text-muted-foreground">
                            ({apiKeys.length})
                          </span>
                        </h2>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          Authenticate external requests to /api/v1/* and
                          /api/mcp using Authorization: Bearer grai_live_...
                        </p>
                      </div>
                      {apiKeys.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setCreatingOpen((v) => !v)}
                          className="btn-gradient inline-flex cursor-pointer items-center gap-2 self-start rounded-full px-4 py-2 text-sm font-medium text-background transition-all"
                        >
                          <PlusIcon size={16} strokeWidth={1.5} />
                          Create API Key
                        </button>
                      )}
                    </div>

                    {creatingOpen && (
                      <form
                        onSubmit={handleCreateKey}
                        className="mb-5 space-y-3 rounded-lg border border-border bg-background p-4"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            required
                            value={newKeyName}
                            onChange={(e) => setNewKeyName(e.target.value)}
                            placeholder="Key name (e.g., Claude Desktop MCP / CI Pipeline)"
                            className="h-9 min-w-[220px] flex-1 rounded-md border border-input bg-input-background px-3 text-sm text-foreground"
                          />
                          <select
                            aria-label="Key expiration"
                            value={expiresInDays}
                            onChange={(e) => setExpiresInDays(e.target.value)}
                            className="h-9 rounded-md border border-input bg-input-background px-2.5 text-xs text-foreground"
                          >
                            {EXPIRATION_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="submit"
                            disabled={creating || selectedScopes.length === 0}
                            className="btn-gradient inline-flex h-9 cursor-pointer items-center rounded-full px-4 text-sm font-medium text-background disabled:opacity-50"
                          >
                            {creating ? "Generating..." : "Generate Key"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setCreatingOpen(false)}
                            className="inline-flex h-9 cursor-pointer items-center rounded-md border border-border px-3 text-xs font-medium text-muted-foreground hover:text-foreground"
                          >
                            Cancel
                          </button>
                        </div>

                        <div>
                          <div className="mb-2 text-xs font-medium text-muted-foreground">
                            Granular Permissions (Scopes)
                          </div>
                          <div className="flex flex-wrap gap-3">
                            {SCOPE_OPTIONS.map((scope) => (
                              <label
                                key={scope.id}
                                className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-foreground"
                              >
                                <Checkbox
                                  checked={selectedScopes.includes(scope.id)}
                                  onCheckedChange={() => toggleScope(scope.id)}
                                />
                                <span className="font-mono">{scope.label}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      </form>
                    )}

                    {apiKeys.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-12 text-center">
                        <ApiKeyOutlineIcon
                          size={40}
                          strokeWidth={1.5}
                          className="mb-4 text-muted-foreground"
                        />
                        <h3 className="mb-1 text-base font-semibold text-foreground">
                          No API keys yet
                        </h3>
                        <p className="mb-6 max-w-sm text-sm text-muted-foreground">
                          Create your first API key to start making external API
                          v1 and MCP connector requests.
                        </p>
                        {!creatingOpen && (
                          <button
                            type="button"
                            onClick={() => setCreatingOpen(true)}
                            className="btn-gradient inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-background transition-all"
                          >
                            <PlusIcon size={16} strokeWidth={1.5} />
                            Create API Key
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-border bg-background">
                        <table className="w-full text-sm">
                          <thead className="border-b border-border bg-muted/60">
                            <tr>
                              <th className="px-4 py-2.5 text-left font-semibold">
                                Name
                              </th>
                              <th className="px-4 py-2.5 text-left font-semibold">
                                Key Prefix
                              </th>
                              <th className="px-4 py-2.5 text-left font-semibold">
                                Scopes
                              </th>
                              <th className="px-4 py-2.5 text-center font-semibold">
                                Requests
                              </th>
                              <th className="px-4 py-2.5 text-center font-semibold">
                                Last Used
                              </th>
                              <th className="px-4 py-2.5 text-center font-semibold">
                                Expires
                              </th>
                              <th className="px-4 py-2.5 text-center font-semibold">
                                Status
                              </th>
                              <th className="px-4 py-2.5 text-right font-semibold">
                                Action
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {apiKeys.map((k) => {
                              const isExpired = Boolean(
                                k.expiresAt && Date.parse(k.expiresAt) <= Date.now()
                              );
                              return (
                              <tr key={k.id}>
                                <td className="px-4 py-3 font-medium text-foreground">
                                  {k.name}
                                </td>
                                <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                                  {k.keyPrefix}
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex flex-wrap gap-1 max-w-[220px]">
                                    {(k.scopes ?? []).slice(0, 3).map((sc) => (
                                      <span
                                        key={sc}
                                        className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                                      >
                                        {sc}
                                      </span>
                                    ))}
                                    {(k.scopes?.length ?? 0) > 3 && (
                                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                        +{(k.scopes?.length ?? 0) - 3}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-center text-muted-foreground tabular-nums">
                                  {k.requestCount}
                                </td>
                                <td className="px-4 py-3 text-center text-xs text-muted-foreground tabular-nums">
                                  {k.lastUsedAt
                                    ? formatShortDateUtc(k.lastUsedAt)
                                    : "Never"}
                                </td>
                                <td className="px-4 py-3 text-center text-xs text-muted-foreground tabular-nums">
                                  {k.expiresAt
                                    ? formatShortDateUtc(k.expiresAt)
                                    : "Never"}
                                </td>
                                <td className="px-4 py-3 text-center">
                                  {k.revokedAt ? (
                                    <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-xs font-medium text-destructive">
                                      Revoked
                                    </span>
                                  ) : isExpired ? (
                                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                                      Expired
                                    </span>
                                  ) : (
                                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                      Active
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  {!k.revokedAt && (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmRevokeKey(k)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-destructive/30 px-2.5 py-1 text-xs font-medium text-destructive hover:bg-destructive/10"
                                    >
                                      <TrashIcon size={13} strokeWidth={1.6} />
                                      Revoke
                                    </button>
                                  )}
                                </td>
                              </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "monitoring" && (
              <div role="tabpanel" className="mt-0 pb-6 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div
                    className="rounded-lg p-5"
                    style={{
                      backgroundColor: "hsl(var(--background-sidebar))",
                      border: "1px solid hsl(var(--sidebar-border))",
                    }}
                  >
                    <div className="text-xs uppercase tracking-wide text-muted-foreground font-semibold">
                      Active API Keys
                    </div>
                    <div className="mt-2 text-2xl font-bold text-foreground tabular-nums">
                      {stats.activeKeys}
                    </div>
                  </div>
                  <div
                    className="rounded-lg p-5"
                    style={{
                      backgroundColor: "hsl(var(--background-sidebar))",
                      border: "1px solid hsl(var(--sidebar-border))",
                    }}
                  >
                    <div className="text-xs uppercase tracking-wide text-muted-foreground font-semibold">
                      Total Authenticated Requests
                    </div>
                    <div className="mt-2 text-2xl font-bold text-foreground tabular-nums">
                      {stats.totalRequests}
                    </div>
                  </div>
                  <div
                    className="rounded-lg p-5"
                    style={{
                      backgroundColor: "hsl(var(--background-sidebar))",
                      border: "1px solid hsl(var(--sidebar-border))",
                    }}
                  >
                    <div className="text-xs uppercase tracking-wide text-muted-foreground font-semibold">
                      MCP JSON-RPC 2.0 Endpoint
                    </div>
                    <code className="mt-2 block font-mono text-sm font-semibold text-foreground">
                      POST {stats.mcpEndpoint}
                    </code>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Confirm Revoke API Key Dialog */}
      <Dialog
        open={Boolean(confirmRevokeKey)}
        onOpenChange={(open) => {
          if (!open && !revoking) setConfirmRevokeKey(null);
        }}
      >
        <DialogContent className="max-w-md z-[12001] bg-background">
          <DialogHeader>
            <DialogTitle>Revoke API key?</DialogTitle>
            <DialogDescription>
              Are you sure you want to permanently revoke{" "}
              <span className="font-medium text-foreground">
                {confirmRevokeKey?.name}
              </span>{" "}
              (<span className="font-mono">{confirmRevokeKey?.keyPrefix}</span>
              )? Any integrations or scripts using this key will immediately stop
              authenticating.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <button
              type="button"
              disabled={revoking}
              onClick={() => setConfirmRevokeKey(null)}
              className="inline-flex h-9 cursor-pointer items-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={revoking}
              onClick={() => void executeRevoke()}
              className="inline-flex h-9 cursor-pointer items-center rounded-md bg-destructive px-4 text-sm font-medium text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
            >
              {revoking ? "Revoking..." : "Revoke key"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Optional Trial Upgrade Gate Overlay (shown when ?plan=trial) */}
      {showTrialGate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="api-keys-upgrade-gate-title"
          className="fixed top-0 right-0 bottom-0 z-50 flex items-center justify-center bg-background/50 backdrop-blur-[2px] transition-all duration-300"
          style={{ left: sidebarOffset }}
        >
          <div className="mx-6 w-full max-w-md rounded-xl border border-border bg-background p-8 text-center shadow-lg">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full btn-gradient text-background">
              <ApiKeyOutlineIcon size={22} strokeWidth={1.5} />
            </div>
            <h2
              id="api-keys-upgrade-gate-title"
              className="mb-2 text-lg font-semibold"
            >
              API keys are not available on your plan
            </h2>
            <p className="mb-6 text-sm text-muted-foreground">
              Automate GeoRetina AI with API access, personal API keys, and
              metered request limits on a paid Pro plan.
            </p>
            <Link
              href="/billing/renew"
              className="btn-gradient inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-background transition-all"
            >
              <span>Upgrade to Pro</span>
              <ChevronRightIcon size={14} strokeWidth={1.5} />
            </Link>
            <div className="mt-3">
              <Link
                href="/api-keys/docs"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <ApiDocBookIcon size={14} strokeWidth={1.5} />
                <span>View API documentation</span>
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
