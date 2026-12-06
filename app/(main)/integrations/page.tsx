"use client";

import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  CheckCircleIcon,
  CircleXIcon,
} from "@/components/icons/georetina-icons";
import { useButtonsStore } from "@/stores/use-buttons-store";
import {
  type IntegrationStatusItem,
  useWorkspaceStore,
} from "@/stores/use-workspace-store";
import { formatShortDateUtc } from "@/lib/utils/date-format";
import { formatCloudMimeTypeZh } from "@/lib/utils/report-labels";

interface IntegrationProvider {
  id: IntegrationStatusItem["provider"];
  name: string;
  description: string;
  logo: string;
  authorizePath: string;
  filesPath?: string;
  envHint: string;
}

interface CloudFileItem {
  id: string;
  name: string;
  mimeType?: string;
  size?: number | string;
  sizeBytes?: number;
  modifiedTime?: string;
  modifiedAt?: string;
  webViewLink?: string;
  webUrl?: string;
}

const CONNECTED_SLUG_TO_ID: Record<string, IntegrationStatusItem["provider"]> = {
  "google-drive": "google_drive",
  google_drive: "google_drive",
  "microsoft-onedrive": "onedrive",
  onedrive: "onedrive",
  arcgis: "arcgis_online",
  arcgis_online: "arcgis_online",
};

const PROVIDERS: IntegrationProvider[] = [
  {
    id: "arcgis_online",
    name: "ArcGIS Online",
    description:
      "导入 ArcGIS 图层，并将 Chat2Geo 图层导出至 ArcGIS Online。",
    logo: "/vendors-logos/arcgis-online.svg",
    authorizePath: "/api/auth/esri/authorize",
    envHint: "ARCGIS_CLIENT_ID & ARCGIS_CLIENT_SECRET",
  },
  {
    id: "google_drive",
    name: "Google Drive",
    description:
      "导入选定的地理空间文件，并将图层、分析报告草稿或结果文件导出至 Google Drive。",
    logo: "/vendors-logos/google-drive.svg",
    authorizePath: "/api/auth/google-drive/authorize",
    filesPath: "/api/integrations/google-drive/files",
    envHint: "GOOGLE_DRIVE_CLIENT_ID & GOOGLE_DRIVE_CLIENT_SECRET",
  },
  {
    id: "onedrive",
    name: "Microsoft OneDrive",
    description:
      "导入地理空间文件，并将图层、报告或分析文件导出至 OneDrive 与 SharePoint。",
    logo: "/vendors-logos/microsoft-onedrive.svg",
    authorizePath: "/api/auth/onedrive/authorize",
    filesPath: "/api/integrations/onedrive/files",
    envHint: "ONEDRIVE_CLIENT_ID & ONEDRIVE_CLIENT_SECRET",
  },
];

export default function IntegrationsPage() {
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const integrations = useWorkspaceStore((s) => s.integrations);
  const integrationsLoading = useWorkspaceStore((s) => s.integrationsLoading);
  const hydrateIntegrationsFromServer = useWorkspaceStore(
    (s) => s.hydrateIntegrationsFromServer
  );
  const setIntegrationState = useWorkspaceStore((s) => s.setIntegrationState);
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [browsingProvider, setBrowsingProvider] =
    useState<IntegrationProvider | null>(null);
  const [cloudFiles, setCloudFiles] = useState<CloudFileItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [exportingSample, setExportingSample] = useState(false);

const formatIntegrationOAuthErrorZh = (raw: string): string => {
  const code = raw.trim().toLowerCase();
  if (code === "google_drive_invalid_state") {
    return "Google Drive 授权状态校验失败，请重新发起连接。";
  }
  if (code === "google_drive_not_configured") {
    return "当前服务端尚未配置 Google Drive OAuth。";
  }
  if (code === "google_drive_access_denied") {
    return "您已取消 Google Drive 授权。";
  }
  if (code === "onedrive_invalid_state") {
    return "Microsoft OneDrive 授权状态校验失败，请重新发起连接。";
  }
  if (code === "onedrive_not_configured") {
    return "当前服务端尚未配置 Microsoft OneDrive OAuth。";
  }
  if (code === "onedrive_access_denied") {
    return "您已取消 Microsoft OneDrive 授权。";
  }
  if (code === "oauth_exchange_failed") {
    return "OAuth 令牌换取失败，请稍后重试。";
  }
  if (code.startsWith("google_drive_")) {
    return `Google Drive 授权失败（${raw.slice("google_drive_".length)}）。`;
  }
  if (code.startsWith("onedrive_")) {
    return `Microsoft OneDrive 授权失败（${raw.slice("onedrive_".length)}）。`;
  }
  return raw;
};

  useEffect(() => {
    void hydrateIntegrationsFromServer();
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const connectedProvider = params.get("connected");
      const errorMsg = params.get("error");
      if (connectedProvider) {
        const mappedId = CONNECTED_SLUG_TO_ID[connectedProvider] ?? connectedProvider;
        const label =
          PROVIDERS.find((p) => p.id === mappedId)?.name ||
          connectedProvider;
        toast.success(`已通过 OAuth 连接 ${label}`);
        params.delete("connected");
        const nextUrl = `${window.location.pathname}${
          params.toString() ? `?${params.toString()}` : ""
        }`;
        window.history.replaceState({}, "", nextUrl);
      } else if (errorMsg) {
        toast.error(formatIntegrationOAuthErrorZh(errorMsg));
        params.delete("error");
        const nextUrl = `${window.location.pathname}${
          params.toString() ? `?${params.toString()}` : ""
        }`;
        window.history.replaceState({}, "", nextUrl);
      }
    }
  }, [hydrateIntegrationsFromServer]);

  const toggleConnect = async (provider: IntegrationProvider) => {
    const current = integrations[provider.id];
    const isConnected = Boolean(current?.connected);

    if (!isConnected) {
      if (current?.oauthReady) {
        window.location.href = provider.authorizePath;
        return;
      }
      toast.error(
        `当前服务端尚未配置 ${provider.name} OAuth。请在环境变量中设置 ${provider.envHint} 以启用 OAuth 授权。`
      );
      return;
    }

    setBusyProvider(provider.id);
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: provider.id,
          connected: false,
        }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        toast.error(errData.error || `断开 ${provider.name} 连接失败`);
        return;
      }
      const data = (await res.json()) as {
        integration?: IntegrationStatusItem;
      };
      const nextItem: IntegrationStatusItem = data.integration ?? {
        provider: provider.id,
        connected: false,
      };
      setIntegrationState(provider.id, {
        ...nextItem,
        oauthReady: current?.oauthReady,
      });
      if (browsingProvider?.id === provider.id) {
        setBrowsingProvider(null);
        setCloudFiles([]);
      }
      toast.success(`已断开与 ${provider.name} 的连接`);
    } finally {
      setBusyProvider(null);
    }
  };

  const handleBrowseFiles = async (provider: IntegrationProvider) => {
    if (!provider.filesPath) return;
    setBrowsingProvider(provider);
    setLoadingFiles(true);
    try {
      const res = await fetch(provider.filesPath);
      const data = (await res.json().catch(() => ({}))) as {
        files?: CloudFileItem[];
        error?: string;
      };
      if (!res.ok) {
        toast.error(data.error || `获取 ${provider.name} 文件列表失败。`);
        setCloudFiles([]);
      } else {
        setCloudFiles(Array.isArray(data.files) ? data.files : []);
      }
    } catch {
      toast.error(`获取 ${provider.name} 文件列表时发生网络错误。`);
      setCloudFiles([]);
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleExportSample = async (provider: IntegrationProvider) => {
    if (!provider.filesPath) return;
    setExportingSample(true);
    try {
      const sampleGeoJson = JSON.stringify(
        {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: { name: "Chat2Geo OAuth Test ROI", exportedAt: new Date().toISOString() },
              geometry: {
                type: "Polygon",
                coordinates: [
                  [
                    [116.3, 39.85],
                    [116.45, 39.85],
                    [116.45, 39.96],
                    [116.3, 39.96],
                    [116.3, 39.85],
                  ],
                ],
              },
            },
          ],
        },
        null,
        2
      );
      const res = await fetch(provider.filesPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `chat2geo-test-roi-${Date.now()}.geojson`,
          mimeType: "application/geo+json",
          content: sampleGeoJson,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        file?: CloudFileItem;
        error?: string;
      };
      if (!res.ok) {
        toast.error(data.error || `导出测试文件至 ${provider.name} 失败。`);
        return;
      }
      toast.success(`已将 ${data.file?.name || "测试 GeoJSON"} 导出至 ${provider.name}`);
      await handleBrowseFiles(provider);
    } catch {
      toast.error(`导出至 ${provider.name} 时发生网络错误。`);
    } finally {
      setExportingSample(false);
    }
  };

  return (
    <section
      className="flex h-screen min-w-0 grow flex-col overflow-y-auto text-foreground transition-all duration-300"
      style={{
        backgroundColor: "hsl(var(--background-chat-area))",
        marginLeft: isSidebarCollapsed
          ? "var(--sidebar-collapsed-width)"
          : "var(--sidebar-expanded-width)",
      }}
    >
      <div className="container mx-auto flex min-h-full max-w-6xl flex-col px-6 pt-10 pb-12">
        <section>
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-2xl text-foreground font-bold mb-2">
                外部数据集成
              </h1>
              <p className="text-muted-foreground text-sm mb-4">
                连接您常用的云端服务与地理空间数据源
              </p>
            </div>
          </div>
          <div
            data-orientation="horizontal"
            role="none"
            className="shrink-0 h-px w-full mt-1 mb-3 bg-border"
          />
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {PROVIDERS.map((provider) => {
            const state = integrations[provider.id];
            const isConnected = Boolean(state?.connected);
            const isBusy = busyProvider === provider.id;
            return (
              <div
                key={provider.id}
                className="rounded-lg p-6 transition-colors hover:shadow-md flex flex-col h-full"
                style={{
                  backgroundColor: "hsl(var(--background-sidebar))",
                  border: "1px solid hsl(var(--sidebar-border))",
                }}
              >
                <div className="flex flex-col items-center text-center flex-1">
                  <div className="w-16 h-16 flex items-center justify-center mb-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      alt={provider.name}
                      loading="lazy"
                      width={64}
                      height={64}
                      decoding="async"
                      className="max-w-full max-h-full object-contain"
                      src={provider.logo}
                    />
                  </div>
                  <div className="flex-1 mb-4">
                    <h3 className="font-semibold mb-2">{provider.name}</h3>
                    <p className="text-sm text-muted-foreground">
                      {provider.description}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-center gap-3 mt-auto">
                  <span className="flex items-center text-sm mr-3">
                    {isConnected ? (
                      <>
                        <CheckCircleIcon
                          size={16}
                          strokeWidth={1.5}
                          className="text-emerald-600 dark:text-emerald-400 mr-2"
                        />
                        <span className="text-emerald-600 dark:text-emerald-400">
                          已连接
                          {state?.accountLabel ? ` · ${state.accountLabel}` : ""}
                        </span>
                      </>
                    ) : (
                      <>
                        <CircleXIcon
                          size={16}
                          strokeWidth={1.5}
                          className="text-muted-foreground mr-2"
                        />
                        <span className="text-muted-foreground">
                          未连接
                        </span>
                      </>
                    )}
                  </span>

                  <div className="flex items-center gap-2">
                    {isConnected && provider.filesPath && (
                      <button
                        type="button"
                        onClick={() => void handleBrowseFiles(provider)}
                        className="cursor-pointer rounded-full border border-border bg-background px-3.5 py-1.5 text-sm font-medium text-foreground transition-all hover:bg-hover"
                      >
                        浏览文件
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy || (!isConnected && integrationsLoading)}
                      onClick={() => toggleConnect(provider)}
                      className={
                        isConnected
                          ? "cursor-pointer rounded-full border border-border bg-background px-4 py-1.5 text-sm font-medium text-foreground transition-all hover:bg-hover disabled:opacity-50"
                          : "btn-gradient cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium text-background transition-all disabled:opacity-50"
                      }
                    >
                      {isBusy
                        ? "更新中..."
                        : isConnected
                        ? "断开连接"
                        : "连接"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {browsingProvider && (
          <section className="mt-8 rounded-lg border border-border bg-background p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">
                {browsingProvider.name} 文件
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={exportingSample}
                  onClick={() => void handleExportSample(browsingProvider)}
                  className="cursor-pointer rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-hover disabled:opacity-50"
                >
                  {exportingSample ? "导出中..." : "导出测试 GeoJSON"}
                </button>
                <button
                  type="button"
                  onClick={() => setBrowsingProvider(null)}
                  className="cursor-pointer rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:bg-hover hover:text-foreground"
                >
                  关闭
                </button>
              </div>
            </div>
            {loadingFiles ? (
              <p className="text-sm text-muted-foreground">
                正在从 {browsingProvider.name} 加载文件...
              </p>
            ) : cloudFiles.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                在 {browsingProvider.name} 中未找到地理空间文件。点击“导出测试 GeoJSON”可测试写入文件。
              </p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {cloudFiles.map((file) => {
                  const updatedAt = file.modifiedAt || file.modifiedTime;
                  return (
                    <li
                      key={file.id}
                      className="flex items-center justify-between py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">
                          {file.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatCloudMimeTypeZh(file.mimeType)}
                          {updatedAt
                            ? ` · 更新于 ${formatShortDateUtc(updatedAt)}`
                            : ""}
                        </p>
                      </div>
                      {(file.webViewLink || file.webUrl) && (
                        <a
                          href={file.webViewLink || file.webUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="ml-4 shrink-0 text-xs font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                        >
                          打开
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </div>
    </section>
  );
}
