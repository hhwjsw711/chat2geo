"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AgentModeCube,
  AssetLibraryIcon,
  AssetsServerIcon,
  ChatSettingsIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  DocumentLinesIcon,
  IntegrationsIcon,
  PlusIcon,
  SelectRoiIcon,
  TrashIcon,
  UploadCloudIcon,
} from "@/components/icons/georetina-icons";
import { ProjectIcon } from "@/components/projects/project-icon";
import { useWorkspaceStore } from "@/stores/use-workspace-store";
import { useButtonsStore } from "@/stores/use-buttons-store";
import { useUserStore } from "@/stores/use-user-profile-store";
import { AnalysisMapLayer } from "@/stores/use-chat-analysis-store";
import useROIStore from "@/features/maps/stores/use-roi-store";
import useToastMessageStore from "@/stores/use-toast-message-store";
import { formatBytes } from "@/lib/utils/date-format";
import { useRouter } from "next/navigation";
import { FileText, Layers, MapPin, Search } from "lucide-react";

export interface AttachedFileContext {
  id: string;
  name: string;
  kind: "geojson" | "csv" | "text" | "document";
  sizeBytes?: number;
  previewText?: string;
  geojson?: GeoJSON.FeatureCollection | GeoJSON.Feature | GeoJSON.Geometry;
}

interface ChatInputV2Props {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (
    value: string,
    attachments?: AttachedFileContext[]
  ) => boolean | void;
  onStop?: () => void;
  isLoading?: boolean;
  compactFooter?: boolean;
  onSelectRoiOnMap?: () => void;
  onOpenLayerMap?: () => void;
  sessionLayers?: AnalysisMapLayer[];
}

interface SlashActionItem {
  command: string;
  label: string;
  description: string;
}

const SLASH_ACTIONS: SlashActionItem[] = [
  {
    command: "/compose_insights",
    label: "compose_insights · 生成洞察报告",
    description: "将当前会话的分析结果汇编为专业 Chat2Geo 洞察报告",
  },
];

function formatRoiSourceLabel(source?: string): string {
  const normalized = source?.trim().toLowerCase();
  switch (normalized) {
    case "drawn":
      return "手动绘制";
    case "attached":
      return "已附加";
    case "uploaded":
      return "本地上传";
    case "geocoded":
      return "地名解析";
    case "api":
      return "API 导入";
    case "arcgis":
      return "ArcGIS";
    case "google_drive":
      return "Google Drive";
    case "onedrive":
      return "Microsoft OneDrive";
    case "saved":
      return "已保存";
    case "generated":
    case undefined:
    case "":
      return "系统生成";
    default:
      return source!.trim();
  }
}

function formatGeometryTypeLabel(type?: string): string {
  switch (type?.trim()) {
    case "Polygon":
      return "多边形";
    case "MultiPolygon":
      return "复合多边形";
    case "Point":
      return "点";
    case "MultiPoint":
      return "多点";
    case "LineString":
      return "折线";
    case "MultiLineString":
      return "复合折线";
    case "GeometryCollection":
      return "几何集合";
    default:
      return type?.trim() || "多边形";
  }
}

function formatAttachmentKindLabel(kind: AttachedFileContext["kind"]): string {
  switch (kind) {
    case "geojson":
      return "GeoJSON";
    case "csv":
      return "CSV";
    case "text":
      return "文本";
    case "document":
      return "文档";
    default:
      return kind;
  }
}

interface AtMentionCandidate {
  id: string;
  name: string;
  badge: string;
  category: "roi" | "layer" | "file";
  roiName?: string;
}

interface SavedLibraryRoi {
  id: string;
  name: string;
  geometry: GeoJSON.Geometry;
  source?: string;
}

interface SavedLibraryDoc {
  id: string;
  name: string;
  groupName?: string;
  contentPreview?: string;
  sizeBytes?: number;
}

function extractGeometryFromGeoJson(parsed: unknown): GeoJSON.Geometry | null {
  if (!parsed || typeof parsed !== "object") return null;
  const obj = parsed as {
    type?: unknown;
    features?: Array<{ geometry?: { type?: unknown; coordinates?: unknown } }>;
    geometry?: { type?: unknown; coordinates?: unknown };
    coordinates?: unknown;
  };
  if (obj.type === "FeatureCollection" && Array.isArray(obj.features)) {
    for (const f of obj.features) {
      if (f?.geometry?.type && f.geometry.coordinates) {
        return f.geometry as unknown as GeoJSON.Geometry;
      }
    }
    return null;
  }
  if (obj.type === "Feature" && obj.geometry?.type) {
    return obj.geometry as unknown as GeoJSON.Geometry;
  }
  if (
    typeof obj.type === "string" &&
    Array.isArray(obj.coordinates)
  ) {
    return obj as unknown as GeoJSON.Geometry;
  }
  return null;
}

export default function ChatInputV2({
  value,
  onChange,
  onSubmit,
  onStop,
  isLoading = false,
  compactFooter = false,
  onSelectRoiOnMap,
  onOpenLayerMap,
  sessionLayers = [],
}: ChatInputV2Props) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [attachments, setAttachments] = useState<AttachedFileContext[]>([]);

  // Popup keyboard highlight indexes + Escape dismiss
  const [slashIndex, setSlashIndex] = useState(0);
  const [atIndex, setAtIndex] = useState(0);
  const [popupDismissedFor, setPopupDismissedFor] = useState<string | null>(null);

  // Asset Library modal state
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryTab, setLibraryTab] = useState<"rois" | "layers" | "docs">("rois");
  const [librarySearch, setLibrarySearch] = useState("");
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryRois, setLibraryRois] = useState<SavedLibraryRoi[]>([]);
  const [libraryDocs, setLibraryDocs] = useState<SavedLibraryDoc[]>([]);

  const projects = useWorkspaceStore((s) => s.projects);
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);
  const setActiveProjectId = useWorkspaceStore((s) => s.setActiveProjectId);
  const agentMode = useWorkspaceStore((s) => s.agentMode);
  const setAgentMode = useWorkspaceStore((s) => s.setAgentMode);
  const unitSystem = useWorkspaceStore((s) => s.unitSystem);
  const setUnitSystem = useWorkspaceStore((s) => s.setUnitSystem);
  const integrations = useWorkspaceStore((s) => s.integrations);
  const integrationsHydrated = useWorkspaceStore((s) => s.integrationsHydrated);
  const integrationsLoading = useWorkspaceStore((s) => s.integrationsLoading);
  const hydrateIntegrationsFromServer = useWorkspaceStore(
    (s) => s.hydrateIntegrationsFromServer
  );

  const userRole = useUserStore((s) => s.userRole);
  const [currentPlan, setCurrentPlan] = useState<string | null>(null);

  const isArtifactsSidebarOpen = useButtonsStore((s) => s.isArtifactsSidebarOpen);
  const toggleArtifactsSidebar = useButtonsStore((s) => s.toggleArtifactsSidebar);
  const roiGeometries = useROIStore((s) => s.roiGeometries);
  const addRoiGeometry = useROIStore((s) => s.addRoiGeometry);
  const removeRoiGeometry = useROIStore((s) => s.removeRoiGeometry);
  const setSelectedGeometryByName = useROIStore((s) => s.setSelectedGeometryByName);
  const setIsROIDrawingActive = useROIStore((s) => s.setIsROIDrawingActive);

  useEffect(() => {
    if (!integrationsHydrated) {
      hydrateIntegrationsFromServer();
    }
  }, [integrationsHydrated, hydrateIntegrationsFromServer]);

  useEffect(() => {
    fetch("/api/v1/usage")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (typeof data?.usage?.plan === "string") {
          setCurrentPlan(data.usage.plan);
        }
      })
      .catch(() => {});
  }, []);

  const isTrialPlan =
    currentPlan !== null
      ? currentPlan.toLowerCase() === "trial"
      : userRole.toUpperCase() === "TRIAL";

  useEffect(() => {
    if (!libraryOpen) return;
    setLibraryLoading(true);
    Promise.all([
      fetch("/api/v1/roi-geometries")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch("/api/knowledge-base/documents")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([roiRes, docRes]) => {
        const roiList = Array.isArray(roiRes?.roi_geometries)
          ? roiRes.roi_geometries
          : Array.isArray(roiRes?.geometries)
            ? roiRes.geometries
            : [];
        setLibraryRois(roiList);
        if (Array.isArray(docRes?.documents)) {
          setLibraryDocs(docRes.documents);
        }
      })
      .finally(() => setLibraryLoading(false));
  }, [libraryOpen]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(240, Math.max(56, el.scrollHeight))}px`;
  }, [value]);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) ?? projects[0];

  const totalAssetsCount =
    (roiGeometries?.length ?? 0) + attachments.length + sessionLayers.length;

  // Slash popup matching: / or /partial at start or after space
  const slashMatch = value.match(/(?:^|\s)\/([a-zA-Z0-9_-]*)$/);
  const slashQuery = (slashMatch?.[1] ?? "").toLowerCase();
  const filteredSlashActions = useMemo(
    () =>
      SLASH_ACTIONS.filter(
        (a) =>
          a.label.toLowerCase().includes(slashQuery) ||
          a.description.toLowerCase().includes(slashQuery)
      ),
    [slashQuery]
  );
  const showSlashPopup =
    Boolean(slashMatch) &&
    filteredSlashActions.length > 0 &&
    popupDismissedFor !== value;

  // @ Mention popup matching across ROIs + Session Layers + Attached Files
  const atMatch = value.match(/(?:^|\s)@([^\s]*)$/);
  const atQuery = (atMatch?.[1] ?? "").toLowerCase();
  const atCandidates = useMemo<AtMentionCandidate[]>(() => {
    const list: AtMentionCandidate[] = [];
    for (const roi of roiGeometries ?? []) {
      const name = roi.name || "研究区（ROI）";
      if (name.toLowerCase().includes(atQuery)) {
        list.push({
          id: `roi-${roi.id}`,
          name,
          badge: `研究区（ROI）· ${formatGeometryTypeLabel(roi.geometry?.type)}`,
          category: "roi",
          roiName: name,
        });
      }
    }
    for (const layer of sessionLayers) {
      if (layer.name.toLowerCase().includes(atQuery)) {
        list.push({
          id: `layer-${layer.id}`,
          name: layer.name,
          badge: layer.kind === "vector" ? "矢量图层" : "栅格图层",
          category: "layer",
        });
      }
    }
    for (const file of attachments) {
      if (file.name.toLowerCase().includes(atQuery)) {
        list.push({
          id: `file-${file.id}`,
          name: file.name,
          badge: formatAttachmentKindLabel(file.kind),
          category: "file",
        });
      }
    }
    return list;
  }, [roiGeometries, sessionLayers, attachments, atQuery]);

  const showAtPopup =
    Boolean(atMatch) &&
    atCandidates.length > 0 &&
    !showSlashPopup &&
    popupDismissedFor !== value;

  useEffect(() => {
    setSlashIndex(0);
  }, [slashQuery, showSlashPopup]);

  useEffect(() => {
    setAtIndex(0);
  }, [atQuery, showAtPopup]);

  const handleSelectSlashAction = (action: SlashActionItem) => {
    const replaced = value.replace(/\/[a-zA-Z0-9_-]*$/, `${action.command} `);
    onChange(replaced);
    setPopupDismissedFor(null);
    textareaRef.current?.focus();
  };

  const handleSelectAtCandidate = (candidate: AtMentionCandidate) => {
    if (candidate.category === "roi" && candidate.roiName) {
      setSelectedGeometryByName(candidate.roiName);
    }
    const token = candidate.name.includes(" ")
      ? `[${candidate.name}]`
      : candidate.name;
    const replaced = value.replace(/@[^\s]*$/, `@${token} `);
    onChange(replaced);
    setPopupDismissedFor(null);
    textareaRef.current?.focus();
  };

  const handleSelectRoi = () => {
    setAddOpen(false);
    if (!isArtifactsSidebarOpen) {
      toggleArtifactsSidebar();
    }
    setIsROIDrawingActive(true);
    onSelectRoiOnMap?.();
  };

  const triggerSubmit = () => {
    const trimmed = value.trim();
    if (!trimmed || isLoading) return;
    const currentAttachments = attachments.length > 0 ? [...attachments] : undefined;
    const submitted = onSubmit(trimmed, currentAttachments);
    if (submitted !== false && attachments.length > 0) {
      setAttachments([]);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showSlashPopup) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSlashIndex((i) => (i + 1) % filteredSlashActions.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSlashIndex(
          (i) => (i - 1 + filteredSlashActions.length) % filteredSlashActions.length
        );
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const item = filteredSlashActions[slashIndex] ?? filteredSlashActions[0];
        if (item) handleSelectSlashAction(item);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setPopupDismissedFor(value);
        return;
      }
    }

    if (showAtPopup) {
      if (e.key === "ArrowDown" && atCandidates.length > 0) {
        e.preventDefault();
        setAtIndex((i) => (i + 1) % atCandidates.length);
        return;
      }
      if (e.key === "ArrowUp" && atCandidates.length > 0) {
        e.preventDefault();
        setAtIndex((i) => (i - 1 + atCandidates.length) % atCandidates.length);
        return;
      }
      if ((e.key === "Enter" || e.key === "Tab") && atCandidates.length > 0) {
        e.preventDefault();
        const item = atCandidates[atIndex] ?? atCandidates[0];
        if (item) handleSelectAtCandidate(item);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setPopupDismissedFor(value);
        return;
      }
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      triggerSubmit();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const newlyAttached: AttachedFileContext[] = [];
    for (const file of Array.from(files)) {
      const lower = file.name.toLowerCase();
      const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      if (lower.endsWith(".geojson") || lower.endsWith(".json")) {
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          const geom = extractGeometryFromGeoJson(parsed);
          if (geom) {
            const roiName = file.name.replace(/\.(geo)?json$/i, "");
            let roiId = `roi-upload-${id}`;
            try {
              const res = await fetch("/api/v1/roi-geometries", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  name: roiName,
                  geometry: geom,
                  source: "uploaded",
                }),
              });
              if (res.ok) {
                const payload = (await res.json()) as {
                  roi_geometry?: { id?: string };
                };
                if (payload.roi_geometry?.id) {
                  roiId = payload.roi_geometry.id;
                }
              } else if (res.status === 402) {
                const errPayload = (await res.json().catch(() => ({}))) as {
                  error?: { message?: string };
                };
                useToastMessageStore
                  .getState()
                  .setToastMessage(
                    errPayload.error?.message ||
                      "上传的研究区（ROI）超出了当前套餐的最大面积限制。",
                    "error"
                  );
                continue;
              }
            } catch {
              // Keep local ROI if offline
            }
            addRoiGeometry({
              id: roiId,
              name: roiName,
              geometry: geom,
              source: "attached",
            });
            setSelectedGeometryByName(roiName);
            newlyAttached.push({
              id,
              name: file.name,
              kind: "geojson",
              sizeBytes: file.size,
              previewText: `已加载 GeoJSON 几何（${formatGeometryTypeLabel(geom.type)}）作为当前研究区（ROI）“${roiName}”`,
              geojson: parsed,
            });
            useToastMessageStore
              .getState()
              .setToastMessage(`已将“${file.name}”加载为研究区（ROI）。`);
          } else {
            newlyAttached.push({
              id,
              name: file.name,
              kind: "text",
              sizeBytes: file.size,
              previewText: text.slice(0, 4000),
            });
          }
        } catch {
          useToastMessageStore
            .getState()
            .setToastMessage(`无法解析“${file.name}”中的 JSON/GeoJSON 数据。`, "error");
        }
      } else if (
        lower.endsWith(".csv") ||
        lower.endsWith(".txt") ||
        lower.endsWith(".md")
      ) {
        const text = await file.text();
        newlyAttached.push({
          id,
          name: file.name,
          kind: lower.endsWith(".csv") ? "csv" : "text",
          sizeBytes: file.size,
          previewText: text.slice(0, 4000),
        });
      } else {
        try {
          const form = new FormData();
          form.append("file", file);
          const res = await fetch("/api/v1/uploads", {
            method: "POST",
            body: form,
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            useToastMessageStore
              .getState()
              .setToastMessage(
                data.error || `上传“${file.name}”失败（HTTP ${res.status}）。`,
                "error"
              );
            continue;
          }
          const uploadId = data.upload?.id ?? id;
          newlyAttached.push({
            id: uploadId,
            name: file.name,
            kind: "document",
            sizeBytes: file.size,
            previewText: `已上传地理空间文件：${file.name}（${formatBytes(file.size)}，上传 ID ${uploadId}）`,
          });
          useToastMessageStore
            .getState()
            .setToastMessage(`已将“${file.name}”上传至工作区资产。`);
        } catch {
          useToastMessageStore
            .getState()
            .setToastMessage(`上传“${file.name}”时发生网络错误。`, "error");
        }
      }
    }

    if (newlyAttached.length > 0) {
      setAttachments((prev) => [...prev, ...newlyAttached]);
    }
    e.target.value = "";
    setAddOpen(false);
  };

  const handleAttachFromLibraryRoi = (roi: SavedLibraryRoi) => {
    const validSource: ROIGeometry["source"] =
      roi.source === "drawn" ||
      roi.source === "arcgis" ||
      roi.source === "attached" ||
      roi.source === "generated"
        ? roi.source
        : "attached";
    addRoiGeometry({
      id: roi.id,
      name: roi.name,
      geometry: roi.geometry,
      source: validSource,
    });
    setSelectedGeometryByName(roi.name);
    setLibraryOpen(false);
    useToastMessageStore
      .getState()
      .setToastMessage(`已将研究区（ROI）“${roi.name}”附加到当前对话。`);
  };

  const handleAttachFromLibraryDoc = (doc: SavedLibraryDoc) => {
    setAttachments((prev) => {
      if (prev.some((a) => a.id === `kb-${doc.id}`)) return prev;
      return [
        ...prev,
        {
          id: `kb-${doc.id}`,
          name: doc.name,
          kind: "document",
          sizeBytes: doc.sizeBytes,
          previewText:
            doc.contentPreview ||
            `知识库文档：${doc.name}${doc.groupName ? `（${doc.groupName}）` : ""}`,
        },
      ];
    });
    setLibraryOpen(false);
    useToastMessageStore
      .getState()
      .setToastMessage(`已将“${doc.name}”附加到当前对话。`);
  };

  const canSend = value.trim().length > 0 && !isLoading;
  const searchNorm = librarySearch.trim().toLowerCase();

  return (
    <div className="relative flex max-h-full min-h-0 w-full flex-col">
      <div className="mx-auto w-[calc(100%-2.5rem)] max-w-[25rem] md:max-w-[29.5rem] lg:max-w-[34.5rem] xl:max-w-[40rem] shrink-0" />

      {/* @ Mention Picker Popup (floating above composer, never shifts layout) */}
      {showAtPopup && (
        <div
          data-testid="chat-at-mention-popup"
          className="pointer-events-none absolute bottom-full inset-x-0 z-[1200] mb-1"
        >
          <div className="mx-auto w-full max-w-[25.5rem] md:max-w-lg lg:max-w-[38.75rem] xl:max-w-[45rem]">
            <div className="animate-popover-in pointer-events-auto ml-[26px] w-fit min-w-[240px] max-w-[21.875rem] overflow-hidden rounded-lg border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] text-popover-foreground shadow-xl">
              <div className="px-4 py-3 bg-[hsl(var(--background-sidebar))] border-b border-[hsl(var(--sidebar-border))]">
                <h3 className="text-sm font-semibold text-foreground">
                  研究区、图层与文件
                </h3>
              </div>
              <div className="max-h-60 overflow-y-auto">
                {atCandidates.map((item, idx) => {
                  const isActive = idx === atIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setAtIndex(idx)}
                      onClick={() => handleSelectAtCandidate(item)}
                      className={`w-full px-4 py-2.5 cursor-pointer transition-colors duration-150 text-foreground text-sm font-medium flex items-center justify-between gap-2 text-left ${
                        isActive
                          ? "bg-accent-foreground/10"
                          : "hover:bg-[hsl(var(--hover))]"
                      }`}
                    >
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        {item.category === "roi" ? (
                          <SelectRoiIcon
                            size={15}
                            className="shrink-0 text-foreground/80"
                          />
                        ) : item.category === "layer" ? (
                          <Layers className="h-3.5 w-3.5 shrink-0 text-foreground/80" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 shrink-0 text-foreground/80" />
                        )}
                        <span className="truncate">{item.name}</span>
                      </div>
                      <span className="text-[11px] text-muted-foreground px-1.5 py-0.5 rounded bg-muted shrink-0">
                        {item.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="px-4 py-2 bg-[hsl(var(--background-sidebar))] border-t border-[hsl(var(--sidebar-border))]">
                <p className="text-xs text-muted-foreground">
                  使用 ↑↓ 切换，按 Enter 选择
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Slash Quick-Action Popup (verbatim Ref Actions menu floating above composer) */}
      {showSlashPopup && (
        <div
          data-testid="chat-slash-command-popup"
          className="pointer-events-none absolute bottom-full inset-x-0 z-[1200]"
        >
          <div className="mx-auto w-full max-w-[25.5rem] md:max-w-lg lg:max-w-[38.75rem] xl:max-w-[45rem]">
            <div className="animate-popover-in pointer-events-auto ml-[26px] w-fit max-w-[21.875rem] overflow-hidden rounded-lg border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] shadow-xl">
              <div className="px-4 py-3 bg-[hsl(var(--background-sidebar))] border-b border-[hsl(var(--sidebar-border))]">
                <div className="flex items-center gap-4">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    color="currentColor"
                    className="text-foreground"
                  >
                    <path
                      d="M15 9V15H9V9H15Z"
                      stroke="currentColor"
                      strokeLinejoin="round"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M15 15H18C19.6569 15 21 16.3431 21 18C21 19.6569 19.6569 21 18 21C16.3431 21 15 19.6569 15 18V15Z"
                      stroke="currentColor"
                      strokeLinejoin="round"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M9 15.002H6C4.34315 15.002 3 16.3451 3 18.002C3 19.6588 4.34315 21.002 6 21.002C7.65685 21.002 9 19.6588 9 18.002V15.002Z"
                      stroke="currentColor"
                      strokeLinejoin="round"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M15 9L15 6C15 4.34315 16.3431 3 18 3C19.6569 3 21 4.34315 21 6C21 7.65685 19.6569 9 18 9H15Z"
                      stroke="currentColor"
                      strokeLinejoin="round"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M9 9V6C9 4.34315 7.65685 3 6 3C4.34315 3 3 4.34315 3 6C3 7.65685 4.34315 9 6 9H9Z"
                      stroke="currentColor"
                      strokeLinejoin="round"
                      strokeWidth="1.5"
                    />
                  </svg>
                  <h3 className="text-sm font-semibold text-foreground">
                    快捷指令
                  </h3>
                </div>
              </div>
              <div className="max-h-60 overflow-y-auto">
                {filteredSlashActions.map((action, idx) => {
                  const isActive = idx === slashIndex;
                  return (
                    <button
                      key={action.command}
                      type="button"
                      onMouseEnter={() => setSlashIndex(idx)}
                      onClick={() => handleSelectSlashAction(action)}
                      className={`w-full px-4 py-2.5 cursor-pointer transition-colors duration-150 text-foreground text-sm font-medium flex items-center justify-between gap-2 text-left ${
                        isActive
                          ? "bg-accent-foreground/10"
                          : "hover:bg-[hsl(var(--hover))]"
                      }`}
                    >
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <DocumentLinesIcon
                          size={16}
                          className="shrink-0 text-foreground/80"
                        />
                        <span className="break-words">{action.label}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="px-4 py-2 bg-[hsl(var(--background-sidebar))] border-t border-[hsl(var(--sidebar-border))]">
                <p className="text-xs text-muted-foreground">
                  使用 ↑↓ 切换，按 Enter 选择
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main 2-tier rounded-3xl container */}
      <div
        className={`relative mx-auto w-full max-w-[25.5rem] md:max-w-lg lg:max-w-[38.75rem] xl:max-w-[45rem] shrink-0 ${
          compactFooter
            ? "overflow-visible bg-transparent"
            : "rounded-3xl overflow-hidden border"
        }`}
        style={
          compactFooter
            ? undefined
            : {
                borderColor: "hsl(var(--chat-input-border))",
                background: "hsl(var(--background-chat-input-footer))",
              }
        }
      >
        {/* Upper Input Card */}
        <div
          data-chat-input-shell="true"
          className={`cq-container relative flex flex-col rounded-3xl items-center z-[1000] shadow-lg w-full ${
            compactFooter ? "border" : ""
          }`}
          style={{
            minHeight: "100px",
            background: "hsl(var(--background-chat-input))",
            borderColor: compactFooter
              ? "hsl(var(--chat-input-border))"
              : undefined,
            borderBottom: "1px solid hsl(var(--chat-input-border))",
          }}
        >
          <div className="relative flex min-h-[6.25rem] w-full flex-col">
            <input
              ref={fileInputRef}
              multiple
              accept=".zip,.gpkg,.geojson,.json,.parquet,.csv,.tif,.tiff,.fgb,.xlsx,.txt,.md"
              className="hidden"
              data-testid="gradient-input-upload-input"
              type="file"
              onChange={handleFileChange}
            />

            {/* Removable Attachment Chips */}
            {attachments.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 px-4 pt-3">
                {attachments.map((att) => (
                  <span
                    key={att.id}
                    className="inline-flex max-w-[220px] items-center gap-1.5 rounded-full border border-border/80 bg-muted/60 px-2.5 py-0.5 text-xs text-foreground"
                  >
                    <FileText className="h-3 w-3 shrink-0 text-muted-foreground" />
                    <span className="truncate">{att.name}</span>
                    <button
                      type="button"
                      aria-label={`移除 ${att.name}`}
                      onClick={() =>
                        setAttachments((prev) => prev.filter((a) => a.id !== att.id))
                      }
                      className="ml-0.5 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
                    >
                      <CloseIcon size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* Textarea + Placeholder */}
            <div className="relative flex-1 overflow-hidden">
              {!value && (
                <span
                  data-testid="chat-editor-placeholder"
                  className="absolute left-4 top-4 pr-4 leading-normal text-muted-foreground pointer-events-none z-[100] whitespace-nowrap text-base"
                >
                  <span className="cq-380-hidden">输入问题</span>
                  <span className="cq-380-inline">
                    输入问题，使用 &apos;@&apos; 选择研究区（ROI）
                  </span>
                  <span className="cq-500-inline">，使用 &apos;/&apos; 调用快捷指令</span>
                </span>
              )}
              <textarea
                ref={textareaRef}
                id="tour-chat-input-editor"
                rows={1}
                value={value}
                onChange={(e) => {
                  setPopupDismissedFor(null);
                  onChange(e.target.value);
                }}
                onKeyDown={handleKeyDown}
                aria-label="消息输入框"
                className="block relative z-[1000] w-full max-h-60 min-h-[56px] resize-none whitespace-pre-wrap break-words bg-transparent px-4 py-4 text-base leading-normal text-foreground focus:outline-none"
                style={{ caretColor: "hsl(var(--foreground))" }}
              />
            </div>

            {/* Action Pills + Send Button Row */}
            <div className="flex items-center gap-1.5 px-3 pb-2.5 z-[1000]">
              {/* + Add Resources Popover */}
              <div className="z-[1000]">
                <Popover open={addOpen} onOpenChange={setAddOpen}>
                  <PopoverTrigger asChild>
                    <button
                      id="tour-chat-add-resources"
                      type="button"
                      aria-label="添加资源"
                      className={`cursor-pointer disabled:cursor-not-allowed group relative inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-sm font-medium transition-all duration-300 ${
                        addOpen
                          ? "bg-foreground/10 border-foreground/10 text-foreground"
                          : "border-foreground/10 bg-transparent hover:bg-foreground/5 hover:border-primary/20 text-foreground/70 hover:text-foreground"
                      }`}
                    >
                      <PlusIcon
                        size={20}
                        strokeWidth={2}
                        className="transition-all duration-200"
                      />
                      <span className="cq-480-inline">添加</span>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    id="tour-chat-add-resources-menu"
                    side="top"
                    align="start"
                    alignOffset={-48}
                    sideOffset={8}
                    className="z-[13000] w-80 p-0 shadow-md border border-[hsl(var(--chat-input-border))] rounded-lg overflow-hidden bg-popover"
                  >
                    <div className="text-card-foreground border-0 shadow-none rounded-none bg-popover">
                      <div className="p-3 pb-2 flex flex-row items-center justify-between space-y-0">
                        <div className="tracking-tight text-sm font-medium text-foreground/80">
                          添加资源
                        </div>
                        <button
                          type="button"
                          onClick={() => setAddOpen(false)}
                          className="inline-flex cursor-pointer items-center justify-center h-5 w-5 p-0 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                        >
                          <CloseIcon size={14} strokeWidth={1.5} />
                        </button>
                      </div>
                      <div className="shrink-0 h-px mx-3 w-auto bg-[hsl(var(--chat-input-border))]" />
                      <div className="p-3 pt-2 space-y-1 max-h-70 overflow-y-auto">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="cursor-pointer items-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 flex p-2 h-auto justify-start w-full hover:bg-[hsl(var(--hover))]! focus-visible:bg-[hsl(var(--hover))]! active:bg-[hsl(var(--hover))]! hover:text-foreground"
                        >
                          <span className="flex items-start gap-2 antialiased">
                            <UploadCloudIcon
                              size={20}
                              strokeWidth={2}
                              className="mt-1 text-foreground/70 shrink-0"
                            />
                            <div className="flex flex-col text-left">
                              <span className="text-sm font-medium">上传文件</span>
                              <span className="text-sm text-muted-foreground">
                                从本地设备选择
                              </span>
                            </div>
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={handleSelectRoi}
                          className="cursor-pointer items-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 flex p-2 h-auto justify-start w-full hover:bg-[hsl(var(--hover))]! focus-visible:bg-[hsl(var(--hover))]! active:bg-[hsl(var(--hover))]! hover:text-foreground"
                        >
                          <span className="flex items-start gap-2 antialiased">
                            <SelectRoiIcon
                              size={20}
                              strokeWidth={2}
                              className="mt-1 text-foreground/70 shrink-0"
                            />
                            <div className="flex flex-col text-left">
                              <span className="text-sm font-medium">
                                在地图上选择研究区（ROI）
                              </span>
                              <span className="text-sm text-muted-foreground">
                                直接在地图上绘制或框选分析范围
                              </span>
                            </div>
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setAddOpen(false);
                            setLibraryOpen(true);
                          }}
                          className="cursor-pointer items-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 flex p-2 h-auto justify-start w-full hover:bg-[hsl(var(--hover))]! focus-visible:bg-[hsl(var(--hover))]! active:bg-[hsl(var(--hover))]! hover:text-foreground"
                        >
                          <span className="flex items-start gap-2 antialiased">
                            <AssetLibraryIcon
                              size={20}
                              strokeWidth={2}
                              className="mt-1 text-foreground/70 shrink-0"
                            />
                            <div className="flex flex-col text-left">
                              <span className="text-sm font-medium">资产库</span>
                              <span className="text-sm text-muted-foreground">
                                从已有对话与项目中选取
                              </span>
                            </div>
                          </span>
                        </button>
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
              </div>

              {/* Agent Mode (Core / Super) Dropdown */}
              <div className="z-[1000] flex items-center -translate-y-px">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      id="tour-chat-agent-mode"
                      type="button"
                      aria-label="智能体模式"
                      className="cursor-pointer group inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-foreground/10 bg-transparent pl-1.5 pr-2 text-sm font-medium leading-none text-foreground/80 transition-colors hover:border-foreground/20 hover:bg-foreground/5 hover:text-foreground"
                    >
                      <AgentModeCube size={11} />
                      <span className="cq-340-inline leading-none">
                        {agentMode === "core" ? "Core 模式" : "Super 模式"}
                      </span>
                      <ChevronDownIcon
                        size={12}
                        strokeWidth={2}
                        className="shrink-0 text-foreground/50 transition-transform duration-200 group-data-[state=open]:rotate-180"
                      />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    side="top"
                    align="start"
                    alignOffset={-48}
                    sideOffset={8}
                    className="z-[13000] w-80 p-1.5 rounded-xl border border-foreground/10 bg-popover text-popover-foreground shadow-lg"
                  >
                    <div className="py-1.5 px-2 pt-1 pb-1.5 text-sm font-medium text-foreground/80">
                      智能体模式
                    </div>
                    <div
                      role="separator"
                      className="my-1 h-px bg-foreground/10 -mx-1.5 mb-1"
                    />
                    <DropdownMenuItem
                      onClick={() => setAgentMode("core")}
                      className="relative flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 focus:bg-foreground/5"
                    >
                      <AgentModeCube
                        size={12.1}
                        muted={agentMode !== "core"}
                        className="mt-0.5"
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-sm leading-none text-foreground ${
                              agentMode === "core" ? "font-semibold" : "font-medium"
                            }`}
                          >
                            Core 模式
                          </span>
                          {agentMode === "core" && (
                            <CheckIcon
                              size={14}
                              strokeWidth={2.5}
                              className="shrink-0 text-foreground"
                            />
                          )}
                        </div>
                        <span className="text-xs leading-snug text-muted-foreground">
                          快速地理空间分析，生成地图图层与核心指标。
                        </span>
                      </div>
                    </DropdownMenuItem>

                    <DropdownMenuItem
                      disabled={isTrialPlan}
                      onClick={() => {
                        if (!isTrialPlan) setAgentMode("super");
                      }}
                      className={`relative flex items-start gap-3 rounded-lg px-3 py-2.5 focus:bg-foreground/5 ${
                        isTrialPlan
                          ? "cursor-not-allowed opacity-50"
                          : "cursor-pointer"
                      }`}
                    >
                      <AgentModeCube
                        size={12.1}
                        muted={isTrialPlan || agentMode !== "super"}
                        className="mt-0.5"
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-sm leading-none text-foreground ${
                              !isTrialPlan && agentMode === "super"
                                ? "font-semibold"
                                : "font-medium"
                            }`}
                          >
                            Super 模式
                          </span>
                          {!isTrialPlan && agentMode === "super" && (
                            <CheckIcon
                              size={14}
                              strokeWidth={2.5}
                              className="shrink-0 text-foreground"
                            />
                          )}
                        </div>
                        <span className="text-xs leading-snug text-muted-foreground">
                          {isTrialPlan
                            ? "升级订阅后即可解锁深度分析与可跟进的综合报告成果。"
                            : "支持多源数据深度融合、管理层摘要报告与丰富的后续分析成果。"}
                        </span>
                      </div>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Assets Pill */}
              <div className="z-[1000]">
                <Popover open={assetsOpen} onOpenChange={setAssetsOpen}>
                  <PopoverTrigger asChild>
                    <button
                      id="tour-chat-session-assets"
                      type="button"
                      disabled={totalAssetsCount === 0}
                      aria-label={
                        totalAssetsCount === 0
                          ? "暂未添加资产"
                          : "查看会话资产"
                      }
                      className={`group relative inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-sm font-medium transition-all duration-300 border-foreground/10 bg-transparent ${
                        totalAssetsCount === 0
                          ? "opacity-50 cursor-not-allowed text-muted-foreground"
                          : "cursor-pointer text-foreground/80 hover:bg-foreground/5 hover:border-primary/20 hover:text-foreground"
                      }`}
                    >
                      <div className="relative">
                        <AssetsServerIcon size={20} strokeWidth={2} />
                      </div>
                      <span className="cq-480-inline">资产</span>
                      {totalAssetsCount > 0 && (
                        <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-foreground text-background px-1 text-[11px] font-semibold leading-none">
                          {totalAssetsCount}
                        </span>
                      )}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    side="top"
                    align="start"
                    sideOffset={8}
                    className="z-[13000] w-96 max-w-[calc(100vw-2rem)] p-0 shadow-xl border border-[hsl(var(--chat-input-border))] rounded-3xl overflow-hidden bg-popover"
                  >
                    <div className="text-card-foreground border-0 shadow-none rounded-none bg-popover">
                      <div className="p-3 pb-2 flex flex-row items-center justify-between space-y-0">
                        <div className="tracking-tight text-sm font-medium text-foreground/80">
                          会话资产
                        </div>
                        <button
                          type="button"
                          onClick={() => setAssetsOpen(false)}
                          aria-label="关闭会话资产"
                          className="h-5 w-5 cursor-pointer rounded-full inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                        >
                          <CloseIcon size={14} />
                        </button>
                      </div>
                      <div className="shrink-0 h-px mx-3 w-auto bg-[hsl(var(--chat-input-border))]" />
                      <div className="p-0 max-h-64 overflow-auto">
                        <div className="p-3 pt-2 space-y-3">
                          {roiGeometries && roiGeometries.length > 0 && (
                            <div className="mt-1 border border-[hsl(var(--chat-input-border))] p-3 rounded-xl">
                              <h3 className="text-sm font-medium text-foreground/80 mb-2">
                                研究区（ROI）图层
                              </h3>
                              <div className="space-y-1.5">
                                {roiGeometries.map((g, idx) => (
                                  <div
                                    key={g.id ?? idx}
                                    className="flex items-center justify-between gap-2 rounded-md p-1.5 hover:bg-foreground/5"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedGeometryByName(g.name);
                                        setAssetsOpen(false);
                                        if (!isArtifactsSidebarOpen) {
                                          toggleArtifactsSidebar();
                                        }
                                        onOpenLayerMap?.();
                                      }}
                                      title={`${g.name || `研究区（ROI）${idx + 1}`} · 点击在地图中打开`}
                                      className="flex min-w-0 flex-1 cursor-pointer flex-col text-left"
                                    >
                                      <span className="truncate text-sm text-foreground font-medium">
                                        {g.name || `研究区（ROI）${idx + 1}`}
                                      </span>
                                      <span className="text-[11px] text-muted-foreground">
                                        矢量 · {formatRoiSourceLabel(g.source)}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`移除 ${g.name || `研究区（ROI）${idx + 1}`}`}
                                      onClick={() => {
                                        removeRoiGeometry(g.id);
                                        if (g.id && !g.id.startsWith("roi-upload-")) {
                                          void fetch(
                                            `/api/v1/roi-geometries/${encodeURIComponent(g.id)}`,
                                            { method: "DELETE" }
                                          ).catch(() => {});
                                        }
                                      }}
                                      className="shrink-0 cursor-pointer rounded p-1 text-muted-foreground hover:text-destructive"
                                    >
                                      <TrashIcon size={14} strokeWidth={1.4} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {sessionLayers.length > 0 && (
                            <div className="border border-[hsl(var(--chat-input-border))] p-3 rounded-xl">
                              <h3 className="text-sm font-medium text-foreground/80 mb-2">
                                分析图层
                              </h3>
                              <div className="space-y-1.5">
                                {sessionLayers.map((layer) => (
                                  <button
                                    key={layer.id}
                                    type="button"
                                    onClick={() => {
                                      setAssetsOpen(false);
                                      if (!isArtifactsSidebarOpen) {
                                        toggleArtifactsSidebar();
                                      }
                                      onOpenLayerMap?.();
                                    }}
                                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md p-1.5 text-left hover:bg-foreground/5"
                                  >
                                    <span className="truncate text-sm font-medium text-foreground">
                                      {layer.name}
                                    </span>
                                    <span className="text-[11px] text-muted-foreground px-1.5 py-0.5 bg-muted rounded shrink-0">
                                      {layer.kind === "vector" ? "矢量" : "栅格"}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {attachments.length > 0 && (
                            <div className="border border-[hsl(var(--chat-input-border))] p-3 rounded-xl">
                              <h3 className="text-sm font-medium text-foreground/80 mb-2">
                                已附加文件
                              </h3>
                              <div className="space-y-1.5">
                                {attachments.map((att) => (
                                  <div
                                    key={att.id}
                                    className="flex items-center justify-between gap-2 rounded-md p-1.5 text-sm hover:bg-foreground/5"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate font-medium text-foreground">
                                        {att.name}
                                      </p>
                                      {att.sizeBytes != null && (
                                        <p className="text-[11px] text-muted-foreground">
                                          {formatAttachmentKindLabel(att.kind)} ·{" "}
                                          {formatBytes(att.sizeBytes)}
                                        </p>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      aria-label={`移除 ${att.name}`}
                                      onClick={() =>
                                        setAttachments((prev) =>
                                          prev.filter((a) => a.id !== att.id)
                                        )
                                      }
                                      className="shrink-0 cursor-pointer rounded p-1 text-muted-foreground hover:text-destructive"
                                    >
                                      <TrashIcon size={14} strokeWidth={1.4} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
              </div>

              {/* Send or Stop Button */}
              <div className="ml-auto">
                {isLoading ? (
                  <button
                    id="tour-chat-stop-button"
                    type="button"
                    onClick={() => onStop?.()}
                    aria-label="停止生成"
                    title="停止生成"
                    className="z-[1000] cursor-pointer"
                  >
                    <div className="h-8 w-8 rounded-full flex items-center justify-center transition-all bg-foreground text-background hover:opacity-85">
                      <span className="block h-2.5 w-2.5 rounded-[2px] bg-current" />
                    </div>
                  </button>
                ) : (
                  <button
                    id="tour-chat-send-button"
                    type="button"
                    disabled={!canSend}
                    onClick={triggerSubmit}
                    aria-label="发送消息"
                    className="z-[1000] cursor-pointer disabled:cursor-default"
                  >
                    <div
                      className={`h-8 w-8 rounded-full flex items-center justify-center transition-all ${
                        canSend
                          ? "btn-gradient text-background hover:opacity-90"
                          : "bg-foreground/15 text-muted-foreground"
                      }`}
                    >
                      <ChevronUpIcon size={18} strokeWidth={2.5} />
                    </div>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Lower Footer Bar (Project Picker hidden in active chat; Chat Settings + Integrations) */}
        <div className="relative z-10 shrink-0">
          <div className="cq-container flex items-center gap-1 px-3 text-xs text-foreground/75 py-1">
            {/* Project Picker (only in new chat welcome state) */}
            {!compactFooter && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="项目"
                    className="cursor-pointer flex max-w-52 items-center gap-1.5 rounded-md px-2 py-1 text-xs text-foreground/75 transition-colors hover:bg-[hsl(var(--hover))] hover:text-foreground"
                  >
                    <ProjectIcon
                      iconId={activeProject?.icon}
                      size={14}
                      className="shrink-0"
                    />
                    <span className="cq-340-inline truncate">
                      {activeProject?.name ?? "个人工作区"}
                    </span>
                    <ChevronDownIcon
                      size={12}
                      strokeWidth={1}
                      className="shrink-0 opacity-70"
                    />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  side="bottom"
                  align="start"
                  className="z-[13000] w-72 rounded-md p-1"
                >
                  {projects.map((p) => {
                    const selected = p.id === activeProject?.id;
                    return (
                      <DropdownMenuItem
                        key={p.id}
                        onClick={() => setActiveProjectId(p.id)}
                        className="flex items-start gap-2 px-2.5 py-1.5 cursor-pointer"
                      >
                        <ProjectIcon
                          iconId={p.icon}
                          size={14}
                          className="shrink-0 mt-0.5 text-foreground"
                        />
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate leading-tight text-sm">
                            {p.name}
                          </span>
                          <span className="truncate text-[11px] leading-tight text-muted-foreground">
                            {p.description}
                          </span>
                        </div>
                        {selected && (
                          <CheckIcon
                            size={14}
                            strokeWidth={2}
                            className="mt-0.5 shrink-0 text-foreground"
                          />
                        )}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* Chat Settings Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="对话设置"
                  className="cursor-pointer flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-foreground/75 transition-colors hover:bg-[hsl(var(--hover))] hover:text-foreground"
                >
                  <ChatSettingsIcon size={14} strokeWidth={1} />
                  <span className="cq-420-inline">对话设置</span>
                  <ChevronDownIcon size={12} strokeWidth={1} className="opacity-70" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="bottom"
                align="start"
                className="z-[13000] w-64 rounded-md p-1"
              >
                <div className="flex items-center justify-between w-full gap-3 px-2 py-1.5 text-sm">
                  <span className="text-sm">计量单位</span>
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
                      className="inline-flex items-center justify-center font-medium transition-colors rounded-sm border border-transparent text-muted-foreground data-[state=off]:hover:bg-foreground/5 data-[state=off]:hover:text-foreground data-[state=on]:border-foreground/[0.12] data-[state=on]:bg-background data-[state=on]:text-foreground dark:data-[state=on]:bg-foreground/10 h-6 px-2 min-w-6 text-xs"
                    >
                      公制
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={unitSystem === "imperial"}
                      data-state={unitSystem === "imperial" ? "on" : "off"}
                      onClick={() => setUnitSystem("imperial")}
                      className="inline-flex items-center justify-center font-medium transition-colors rounded-sm border border-transparent text-muted-foreground data-[state=off]:hover:bg-foreground/5 data-[state=off]:hover:text-foreground data-[state=on]:border-foreground/[0.12] data-[state=on]:bg-background data-[state=on]:text-foreground dark:data-[state=on]:bg-foreground/10 h-6 px-2 min-w-6 text-xs"
                    >
                      英制
                    </button>
                  </div>
                </div>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Integrations Dropdown with Live Status */}
            <DropdownMenu
              onOpenChange={(open) => {
                if (open && !integrationsHydrated && !integrationsLoading) {
                  void hydrateIntegrationsFromServer();
                }
              }}
            >
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="外部集成"
                  className="cursor-pointer flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-foreground/75 transition-colors hover:bg-[hsl(var(--hover))] hover:text-foreground"
                >
                  <IntegrationsIcon size={14} strokeWidth={1} />
                  <span className="cq-420-inline">外部集成</span>
                  <ChevronDownIcon size={12} strokeWidth={1} className="opacity-70" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="bottom"
                align="start"
                className="z-[13000] w-64 rounded-md p-1"
              >
                {(
                  [
                    {
                      id: "arcgis_online",
                      name: "ArcGIS Online",
                      logo: "/vendors-logos/arcgis-online.svg",
                    },
                    {
                      id: "google_drive",
                      name: "Google Drive",
                      logo: "/vendors-logos/google-drive.svg",
                    },
                    {
                      id: "onedrive",
                      name: "Microsoft OneDrive",
                      logo: "/vendors-logos/microsoft-onedrive.svg",
                    },
                  ] as const
                ).map((vendor) => {
                  const status = integrations[vendor.id];
                  const isConnected = Boolean(status?.connected);
                  return (
                    <DropdownMenuItem
                      key={vendor.id}
                      onClick={() => router.push("/integrations")}
                      className="flex cursor-pointer items-center gap-2.5 px-2 py-1.5 data-highlighted:bg-hover"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={vendor.logo}
                        alt={vendor.name}
                        width={18}
                        height={18}
                        className="shrink-0 object-contain"
                      />
                      <span className="flex-1 truncate text-sm">{vendor.name}</span>
                      {integrationsLoading ? (
                        <span className="ml-auto flex h-7 w-20 shrink-0 items-center justify-center">
                          <span
                            aria-hidden="true"
                            className="shrink-0 animate-spin rounded-full size-3 text-muted-foreground"
                            style={{
                              backgroundColor:
                                "color-mix(in srgb, currentcolor 18%, transparent 82%)",
                              backgroundImage:
                                "conic-gradient(transparent 30%, currentcolor)",
                              mask: "radial-gradient(farthest-side, transparent calc(76% - 0.5px), rgb(0, 0, 0) 76%)",
                              WebkitMask:
                                "radial-gradient(farthest-side, transparent calc(76% - 0.5px), rgb(0, 0, 0) 76%)",
                              animationDuration: "1.5s",
                            }}
                          />
                        </span>
                      ) : (
                        <span
                          className={`ml-auto flex h-7 w-20 shrink-0 items-center justify-center gap-1 text-xs ${
                            isConnected
                              ? "text-emerald-600 dark:text-emerald-400 font-medium"
                              : "text-muted-foreground"
                          }`}
                        >
                          {isConnected && (
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-status-dot-pulse" />
                          )}
                          {isConnected ? "已连接" : "去连接"}
                        </span>
                      )}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* Inline Asset Library Picker Modal */}
      <Dialog open={libraryOpen} onOpenChange={setLibraryOpen}>
        <DialogContent className="z-[13050] max-w-2xl bg-background">
          <DialogHeader>
            <DialogTitle>资产库</DialogTitle>
            <DialogDescription>
              将已保存的研究区（ROI）、会话图层或知识库文档直接附加到当前对话中。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5">
                {(
                  [
                    { id: "rois", label: `已保存研究区（${libraryRois.length}）` },
                    { id: "layers", label: `会话图层（${sessionLayers.length}）` },
                    { id: "docs", label: `知识库（${libraryDocs.length}）` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLibraryTab(tab.id)}
                    className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      libraryTab === tab.id
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="relative flex-1 sm:max-w-[220px]">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={librarySearch}
                  onChange={(e) => setLibrarySearch(e.target.value)}
                  placeholder="搜索资产…"
                  className="h-8 w-full rounded-md border border-input bg-input-background pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            </div>

            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {libraryLoading ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  正在加载工作区资产…
                </p>
              ) : libraryTab === "rois" ? (
                libraryRois.filter((r) =>
                  r.name.toLowerCase().includes(searchNorm)
                ).length === 0 ? (
                  <p className="py-8 text-center text-xs text-muted-foreground">
                    暂无已保存的研究区（ROI）。请在地图上绘制研究区或上传 GeoJSON 文件。
                  </p>
                ) : (
                  libraryRois
                    .filter((r) => r.name.toLowerCase().includes(searchNorm))
                    .map((roi) => (
                      <div
                        key={roi.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/20 px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <MapPin className="h-4 w-4 shrink-0 text-emerald-500" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                              {roi.name}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {formatGeometryTypeLabel(roi.geometry?.type)} ·{" "}
                              {formatRoiSourceLabel(roi.source || "saved")}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAttachFromLibraryRoi(roi)}
                          className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-md bg-foreground px-3 text-xs font-medium text-background hover:opacity-90"
                        >
                          附加
                        </button>
                      </div>
                    ))
                )
              ) : libraryTab === "layers" ? (
                sessionLayers.filter((l) =>
                  l.name.toLowerCase().includes(searchNorm)
                ).length === 0 ? (
                  <p className="py-8 text-center text-xs text-muted-foreground">
                    当前会话暂未生成分析图层。
                  </p>
                ) : (
                  sessionLayers
                    .filter((l) => l.name.toLowerCase().includes(searchNorm))
                    .map((layer) => (
                      <div
                        key={layer.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/20 px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Layers className="h-4 w-4 shrink-0 text-sky-500" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                              {layer.name}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {layer.kind === "vector" ? "矢量图层" : "栅格图层"} ·{" "}
                              {layer.createdAt}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const token = layer.name.includes(" ")
                              ? `[${layer.name}]`
                              : layer.name;
                            onChange(`${value}${value ? " " : ""}@${token} `);
                            setLibraryOpen(false);
                            textareaRef.current?.focus();
                          }}
                          className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-md bg-foreground px-3 text-xs font-medium text-background hover:opacity-90"
                        >
                          引用
                        </button>
                      </div>
                    ))
                )
              ) : libraryDocs.filter((d) =>
                  d.name.toLowerCase().includes(searchNorm)
                ).length === 0 ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  未找到知识库文档，请先前往知识库上传文档。
                </p>
              ) : (
                libraryDocs
                  .filter((d) => d.name.toLowerCase().includes(searchNorm))
                  .map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/20 px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <FileText className="h-4 w-4 shrink-0 text-violet-500" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {doc.name}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {doc.groupName || "未分组"}
                            {doc.sizeBytes ? ` · ${formatBytes(doc.sizeBytes)}` : ""}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAttachFromLibraryDoc(doc)}
                        className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-md bg-foreground px-3 text-xs font-medium text-background hover:opacity-90"
                      >
                        附加
                      </button>
                    </div>
                  ))
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
