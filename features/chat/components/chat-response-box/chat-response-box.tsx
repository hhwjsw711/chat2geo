"use client";

import React, {
  useEffect,
  useRef,
  useState,
  useCallback,
  startTransition,
} from "react";

import { ToolInvocation } from "ai";
import { useChat } from "@ai-sdk/react";
import { useGeeOutputStore } from "@/features/maps/stores/use-gee-ouput-store";
import useChatResponseSourcesStore from "@/features/chat/stores/use-chat-response-sources-store";
import { useButtonsStore } from "@/stores/use-buttons-store";
import { useWorkspaceStore } from "@/stores/use-workspace-store";
import ChatMessage from "./chat-message/chat-message";
import useFunctionStore from "@/features/maps/stores/use-function-store";
import useMapLayersStore from "@/features/maps/stores/use-map-layer-store";
import { useSWRConfig } from "swr";
import { transformMetadataToCitations } from "@/features/knowledge-base/utils/transform-metadata-to-citation";
import useROIStore from "@/features/maps/stores/use-roi-store";
import useMapDisplayStore from "@/features/maps/stores/use-map-display-store";
import useMapLegendStore from "@/features/maps/stores/use-map-legend-store";
import { checkUserUsageInChat, generateUUID } from "../../utils/general-utils";
import { useUserStore } from "@/stores/use-user-profile-store";
import useToastMessageStore from "@/stores/use-toast-message-store";
import ChatInputV2, {
  AttachedFileContext,
} from "@/components/workspace/chat-input-v2";
import GuidedTourOverlay from "@/components/workspace/guided-tour-overlay";
import InsightsViewer from "@/components/workspace/insights-viewer";
import ChatOverviewCard from "@/components/chat/chat-overview-card";
import {
  ArtifactExportDestination,
  ChartExpandModal,
  RichMessageItem,
} from "@/components/chat/chat-message-blocks";
import {
  InlineChartBlock,
  ResultArtifact,
  RichChatMessage,
  useChatAnalysisStore,
} from "@/stores/use-chat-analysis-store";
import {
  BookOpenIcon,
  ChevronLeftIcon,
  GripDotsIcon,
  InsightsViewerIcon,
  RouteTourIcon,
} from "@/components/icons/georetina-icons";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";

interface MessageCompletionState {
  isComplete: boolean;
  hasAnalysis: boolean;
}

interface ChatResponseBoxProps {
  chatId: string;
  initialMessages: any;
}
const ChatResponseBox = ({ chatId, initialMessages }: ChatResponseBoxProps) => {
  const { mutate } = useSWRConfig();
  const selectedRoiGeometryInChat = useROIStore(
    (state) => state.selectedGeometryInChat
  );

  const addRoiGeometry = useROIStore((state) => state.addRoiGeometry);
  const setRoiGeometryFromSessionHistory = useROIStore(
    (state) => state.setRoiGeometryFromSessionHistory
  );

  const [isChatStarted, setIsChatStarted] = useState(
    Array.isArray(initialMessages) && initialMessages.length > 0
  );
  const userName = useUserStore((state) => state.userName);
  const usageRequests = useUserStore((state) => state.usageRequests);
  const maxRequests = useUserStore((state) => state.maxRequests);
  const maxArea = useUserStore((state) => state.maxArea);
  const addMapLayer = useMapLayersStore((state) => state.addMapLayer);
  const getMapLayersNames = useMapLayersStore(
    (state) => state.getMapLayerNames
  );
  const addLegend = useMapLegendStore((state) => state.addLegend);
  const setDisplayRawMapRequestedFromInsightsViewerIcon = useMapDisplayStore(
    (state) => state.setDisplayRawMapRequestedFromInsightsViewerIcon
  );

  const [messageResults, setMessageResults] = useState<{
    [messageId: string]: ToolCallingMessageResults;
  }>({});
  const [messageCompletionStates, setMessageCompletionStates] = useState<{
    [key: string]: MessageCompletionState;
  }>({});

  const [pendingToolCallIds, setPendingToolCallIds] = useState<Set<string>>(
    new Set()
  );
  const [toolResults, setToolResults] = useState<Set<string>>(new Set());
  const [pendingResults, setPendingResults] = useState<any[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const addNewGeeOutput = useGeeOutputStore((state) => state.addNewGeeOutput);
  const addGeeTempMapInAssetsPath = useGeeOutputStore(
    (state) => state.addTempCreatedMapInAssetsPath
  );
  const addFunctionConfig = useFunctionStore(
    (state) => state.addFunctionConfig
  );

  const isArtifactsSidebarOpen = useButtonsStore(
    (state) => state.isArtifactsSidebarOpen
  );
  const isSidebarCollapsed = useButtonsStore(
    (state) => state.isSidebarCollapsed
  );

  const toggleArtifactsSidebar = useButtonsStore(
    (state) => state.toggleArtifactsSidebar
  );
  const insightsPanelPercent = useWorkspaceStore(
    (state) => state.insightsPanelPercent
  );
  const setInsightsPanelPercent = useWorkspaceStore(
    (state) => state.setInsightsPanelPercent
  );
  const setInsightsTab = useWorkspaceStore((state) => state.setInsightsTab);
  const projects = useWorkspaceStore((state) => state.projects);
  const activeProjectId = useWorkspaceStore((state) => state.activeProjectId);
  const upsertProjectChat = useWorkspaceStore(
    (state) => state.upsertProjectChat
  );
  const useSavedMemory = useWorkspaceStore((s) => s.useSavedMemory);
  const agentMode = useWorkspaceStore((s) => s.agentMode);
  const unitSystem = useWorkspaceStore((s) => s.unitSystem);
  const startTour = useWorkspaceStore((s) => s.startTour);
  const integrations = useWorkspaceStore((s) => s.integrations);

  // Rich Chat Analysis Store (Phase 1.5 + Phase 2 live hydration)
  const richSession = useChatAnalysisStore((state) => state.sessions[chatId]);
  const ensureSession = useChatAnalysisStore((state) => state.ensureSession);
  const replaceSession = useChatAnalysisStore((state) => state.replaceSession);
  const setSessionRoi = useChatAnalysisStore((state) => state.setSessionRoi);
  const appendRichMessage = useChatAnalysisStore((state) => state.appendMessage);
  const updateRichMessage = useChatAnalysisStore((state) => state.updateMessage);
  const truncateMessagesFrom = useChatAnalysisStore(
    (state) => state.truncateMessagesFrom
  );
  const setMessageFeedback = useChatAnalysisStore(
    (state) => state.setMessageFeedback
  );
  const addLayerToSession = useChatAnalysisStore(
    (state) => state.addLayerToSession
  );
  const addReportToSession = useChatAnalysisStore(
    (state) => state.addReportToSession
  );
  const setActiveReportId = useChatAnalysisStore(
    (state) => state.setActiveReportId
  );
  const setFocusedLayerId = useChatAnalysisStore(
    (state) => state.setFocusedLayerId
  );
  const setActiveStreamingChatId = useChatAnalysisStore(
    (state) => state.setActiveStreamingChatId
  );
  const setSessionTitle = useChatAnalysisStore(
    (state) => state.setSessionTitle
  );

  const [expandedChart, setExpandedChart] = useState<InlineChartBlock | null>(
    null
  );
  const [initialLayersDrawerOpen, setInitialLayersDrawerOpen] = useState(false);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [isLocalStreaming, setIsLocalStreaming] = useState(false);
  const [queryStreamingOverride, setQueryStreamingOverride] = useState(false);
  const [queryExpandedTimeline, setQueryExpandedTimeline] = useState(false);

  const streamTimersRef = useRef<number[]>([]);
  const elapsedIntervalRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeStreamMsgRef = useRef<{
    chatId: string;
    messageId: string;
    startTs: number;
  } | null>(null);

  const panelGroupRef = useRef<HTMLDivElement>(null);
  const isDraggingSplitRef = useRef(false);

  const setChatResponseSources = useChatResponseSourcesStore(
    (state) => state.setSources
  );

  const [toolCallTitle, setToolCallTitle] = useState<string>("");

  const [toolCallIdToMessageIdsMap, setToolCallIdToMessageIdsMap] = useState<{
    [key: string]: Set<string>;
  }>({});

  const [isAutoScrollEnabled, setIsAutoScrollEnabled] = useState(true);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isUserScrolling = useRef(false);

  const { messages, input, setInput, isLoading } = useChat({
    experimental_throttle: 100,
    onToolCall: (message) => {
      setToolCallTitle((message.toolCall.args as any).title);
    },
    initialMessages: initialMessages,

    body: {
      id: chatId,
      selectedRoiGeometryInChat: selectedRoiGeometryInChat,
      mapLayersNames: getMapLayersNames(),
    },

    onFinish: (message) => {
      mutate("/api/chat-history");
      useUserStore.getState().fetchAndSetUsage();
      const toolCallIds =
        message.toolInvocations?.map(
          (toolInvocation: ToolInvocation) => toolInvocation.toolCallId
        ) || [];

      setPendingToolCallIds((prev) => {
        const newSet = new Set(prev);
        toolCallIds.forEach((id) => newSet.add(id));
        return newSet;
      });

      checkMessageCompletionState(message);
    },
  });

  // Sync rich session into Sidebar project tree + ROI store
  useEffect(() => {
    if (!richSession || richSession.messages.length === 0) return;

    upsertProjectChat(richSession.projectId, {
      id: richSession.id,
      title: richSession.title,
    });

    if (richSession.roiName && richSession.roiPolygon) {
      const existingRois = useROIStore.getState().roiGeometries || [];
      const alreadyExists = existingRois.some(
        (r: any) => r.name === richSession.roiName
      );
      if (!alreadyExists) {
        addRoiGeometry({
          id: `roi-${richSession.id}`,
          name: richSession.roiName,
          geometry: richSession.roiPolygon,
          source: "generated",
        });
      }
    }
  }, [richSession, upsertProjectChat, addRoiGeometry]);

  // Apply URL query parameters for deterministic views (?state=streaming|expanded, ?panel=map|layers|report, ?chart=expanded)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const stateParam = params.get("state");
    const panelParam = params.get("panel");
    const chartParam = params.get("chart");

    if (stateParam === "streaming") {
      setQueryStreamingOverride(true);
    } else if (stateParam === "expanded") {
      setQueryExpandedTimeline(true);
    }

    if (chartParam === "expanded") {
      const sessionChart =
        richSession?.messages
          .slice()
          .reverse()
          .find((m) => m.chart)?.chart ?? null;
      if (sessionChart) {
        setExpandedChart(sessionChart);
      }
    }

    if (panelParam === "map") {
      setInsightsTab("map");
      if (!useButtonsStore.getState().isArtifactsSidebarOpen) {
        toggleArtifactsSidebar();
      }
    } else if (panelParam === "layers") {
      setInsightsTab("map");
      setInitialLayersDrawerOpen(true);
      if (!useButtonsStore.getState().isArtifactsSidebarOpen) {
        toggleArtifactsSidebar();
      }
    } else if (panelParam === "report") {
      const firstReportId = richSession?.reports[0]?.id ?? null;
      if (firstReportId) {
        setActiveReportId(firstReportId);
      }
      setInsightsTab("report");
      if (!useButtonsStore.getState().isArtifactsSidebarOpen) {
        toggleArtifactsSidebar();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId]);

  // Hydrate persisted chat session from backend API when visiting a saved /chat/[id]
  useEffect(() => {
    if (!chatId || richSession) return;
    let cancelled = false;
    fetch(`/api/v1/chats/${encodeURIComponent(chatId)}/messages`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.session) return;
        const s = data.session;
        replaceSession({
          id: s.id,
          title: s.title,
          projectId: s.projectId,
          projectName: s.projectName,
          messages: s.messages ?? [],
          layers: s.layers ?? [],
          reports: s.reports ?? [],
          roiName: s.roiName,
          roiPolygon: s.roiPolygon,
        });
        if (Array.isArray(s.messages) && s.messages.length > 0) {
          setIsChatStarted(true);
        }
      })
      .catch(() => {
        // New chat not yet persisted on server
      });
    return () => {
      cancelled = true;
    };
  }, [chatId, richSession, replaceSession]);

  // Clean up timers & SSE abort controller on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      streamTimersRef.current.forEach((t) => window.clearTimeout(t));
      streamTimersRef.current = [];
      if (elapsedIntervalRef.current !== null) {
        window.clearInterval(elapsedIntervalRef.current);
      }
    };
  }, []);

  const clearStreamTimers = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    streamTimersRef.current.forEach((t) => window.clearTimeout(t));
    streamTimersRef.current = [];
    if (elapsedIntervalRef.current !== null) {
      window.clearInterval(elapsedIntervalRef.current);
      elapsedIntervalRef.current = null;
    }
  }, []);

  const openLayerInMap = useCallback(
    (layerId?: string, openLayersDrawer = false) => {
      const targetId = layerId ?? richSession?.layers[0]?.id ?? null;
      if (targetId) {
        setFocusedLayerId(targetId);
      }
      setInsightsTab("map");
      if (openLayersDrawer) {
        setInitialLayersDrawerOpen(true);
      }
      if (!useButtonsStore.getState().isArtifactsSidebarOpen) {
        toggleArtifactsSidebar();
      }
    },
    [richSession, setFocusedLayerId, setInsightsTab, toggleArtifactsSidebar]
  );

  const openReportInViewer = useCallback(
    (reportId?: string) => {
      const targetReport = reportId ?? richSession?.reports[0]?.id ?? null;
      if (!targetReport) {
        useToastMessageStore
          .getState()
          .setToastMessage("No report has been generated for this chat yet.", "error");
        return;
      }
      setActiveReportId(targetReport);
      setInsightsTab("report");
      if (!useButtonsStore.getState().isArtifactsSidebarOpen) {
        toggleArtifactsSidebar();
      }
    },
    [richSession, setActiveReportId, setInsightsTab, toggleArtifactsSidebar]
  );

  const handleOpenArtifact = useCallback(
    (artifact: ResultArtifact) => {
      if (artifact.kind === "report") {
        openReportInViewer(artifact.reportId);
      } else {
        openLayerInMap(artifact.layerId, true);
      }
    },
    [openLayerInMap, openReportInViewer]
  );

  const handleExportArtifact = useCallback(
    (artifact: ResultArtifact, target: ArtifactExportDestination) => {
      const slugify = (s: string) =>
        s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") ||
        "artifact";

      if (target !== "Download") {
        const providerId: "arcgis_online" | "google_drive" | "onedrive" =
          target === "ArcGIS Online"
            ? "arcgis_online"
            : target === "Google Drive"
            ? "google_drive"
            : "onedrive";
        const status = integrations[providerId];
        useToastMessageStore
          .getState()
          .setToastMessage(
            !status?.connected
              ? `${target} is not connected. Configure OAuth in Integrations or choose Download.`
              : `Direct server-to-${target} upload is not configured in this deployment. Use Download to save locally.`,
            "error"
          );
        return;
      }

      const escapeHtml = (str: string) =>
        str
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");

      const safeColor = (raw?: string) =>
        raw && /^#[0-9a-fA-F]{3,8}$|^rgb\([\d,\s.]+\)$/.test(raw.trim())
          ? raw.trim()
          : "#10b981";

      if (artifact.kind === "report") {
        const report =
          richSession?.reports.find((r) => r.id === artifact.reportId) ??
          richSession?.reports[0];
        if (!report) {
          useToastMessageStore
            .getState()
            .setToastMessage("Report data is not available yet.", "error");
          return;
        }
        const chartHtml = report.chart
          ? `<div style="margin:24px 0"><h3>${escapeHtml(report.chart.title)}</h3>${report.chart.bars
              .map((item) => {
                const maxVal = Math.max(
                  report.chart?.maxValue || 100,
                  ...report.chart!.bars.map((x) => x.value),
                  1
                );
                const pct = Math.min(100, Math.max(2, (item.value / maxVal) * 100));
                return `<div style="display:grid;grid-template-columns:160px 1fr 80px;gap:10px;align-items:center;margin:6px 0;font-size:13px"><div>${escapeHtml(
                  item.label
                )}</div><div style="height:12px;background:#e4e4e7;border-radius:4px;overflow:hidden"><div style="height:100%;width:${pct.toFixed(
                  1
                )}%;background:${safeColor(item.color)}"></div></div><div style="text-align:right">${escapeHtml(
                  item.displayValue
                )}</div></div>`;
              })
              .join("")}</div>`
          : "";
        const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
<title>${escapeHtml(report.title)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; max-width: 860px; margin: 40px auto; padding: 0 24px; color: #18181b; line-height: 1.6; }
  h1 { font-size: 28px; margin-bottom: 4px; }
  .sub { color: #52525b; margin-top: 0; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin: 24px 0; }
  .kpi { border: 1px solid #e4e4e7; border-radius: 10px; padding: 12px 16px; }
  .kpi-val { font-size: 22px; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px; }
  th, td { border: 1px solid #e4e4e7; padding: 8px 10px; text-align: left; }
  th { background: #f4f4f5; }
</style>
</head>
<body>
  <h1>${escapeHtml(report.title)}</h1>
  <p class="sub">${escapeHtml(report.subtitle)}</p>
  <div class="kpis">
    ${report.kpis
      .map(
        (k) =>
          `<div class="kpi"><div style="font-size:12px;color:#71717a">${escapeHtml(
            k.label
          )}</div><div class="kpi-val">${escapeHtml(k.value)}${
            k.unit ? ` ${escapeHtml(k.unit)}` : ""
          }</div><div style="font-size:12px;color:#52525b">${escapeHtml(
            k.description
          )}</div></div>`
      )
      .join("")}
  </div>
  ${report.sections
    .map(
      (s) =>
        `<h2>${escapeHtml(s.heading)}</h2>${s.paragraphs
          .map((p) => `<p>${escapeHtml(p)}</p>`)
          .join("")}`
    )
    .join("")}
  ${chartHtml}
  ${
    report.table
      ? `<table><thead><tr>${report.table.headers
          .map((h) => `<th>${escapeHtml(h)}</th>`)
          .join("")}</tr></thead><tbody>${report.table.rows
          .map(
            (r) =>
              `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`
          )
          .join("")}</tbody></table>`
      : ""
  }
  <h3>Attributions</h3>
  <ul>${report.attributions.map((a) => `<li>${escapeHtml(a)}</li>`).join("")}</ul>
</body>
</html>`;
        const blob = new Blob([html], { type: "text/html;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${slugify(report.title)}.html`;
        a.click();
        URL.revokeObjectURL(url);
        useToastMessageStore
          .getState()
          .setToastMessage(`Downloaded "${report.title}" as HTML.`);
        return;
      }

      const layer =
        richSession?.layers.find((l) => l.id === artifact.layerId) ??
        richSession?.layers[0];
      const fc: GeoJSON.FeatureCollection = layer?.geojson
        ? layer.geojson
        : {
            type: "FeatureCollection",
            features: richSession?.roiPolygon
              ? [
                  {
                    type: "Feature",
                    properties: {
                      name: layer?.name || artifact.title,
                      kind: layer?.kind || artifact.kind,
                      tileUrl: layer?.tileUrl ?? null,
                    },
                    geometry: richSession.roiPolygon,
                  },
                ]
              : [],
          };
      const blob = new Blob([JSON.stringify(fc, null, 2)], {
        type: "application/geo+json;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slugify(artifact.title)}.geojson`;
      a.click();
      URL.revokeObjectURL(url);
      useToastMessageStore
        .getState()
        .setToastMessage(`Downloaded "${artifact.title}" as GeoJSON.`);
    },
    [integrations, richSession]
  );

  const handleFeedback = useCallback(
    (msgId: string, fb: "up" | "down") => {
      const current = richSession?.messages.find((m) => m.id === msgId)?.feedback;
      const next = current === fb ? null : fb;
      setMessageFeedback(chatId, msgId, fb);
      fetch(`/api/v1/chats/${encodeURIComponent(chatId)}/messages/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: msgId, feedback: next }),
      }).catch(() => {});
    },
    [chatId, richSession?.messages, setMessageFeedback]
  );

  const handleStopGeneration = useCallback(() => {
    clearStreamTimers();
    const active = activeStreamMsgRef.current;
    if (active) {
      const secs = Math.max(1, Math.round((Date.now() - active.startTs) / 1000));
      updateRichMessage(active.chatId, active.messageId, (msg) => ({
        ...msg,
        narrative: msg.narrative
          ? {
              ...msg.narrative,
              status: "completed",
              isThinking: false,
              elapsedSeconds: secs,
              workedLabel: `Stopped after ${secs}s`,
            }
          : undefined,
        introParagraph:
          msg.introParagraph ||
          "Generation was stopped before completion. You can refine your prompt or rerun the analysis at any time.",
      }));
      activeStreamMsgRef.current = null;
    }
    setIsLocalStreaming(false);
    setQueryStreamingOverride(false);
    setActiveStreamingChatId(null);
  }, [clearStreamTimers, updateRichMessage, setActiveStreamingChatId]);

  // Auto-scroll to the bottom of the chat box when new messages are added
  useEffect(() => {
    if (
      isAutoScrollEnabled &&
      messagesEndRef.current &&
      (isChatStarted || (richSession?.messages.length ?? 0) > 0) &&
      !queryStreamingOverride &&
      !queryExpandedTimeline
    ) {
      isUserScrolling.current = true;
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
      setTimeout(() => {
        isUserScrolling.current = false;
      }, 120);
    }
  }, [
    messages,
    richSession?.messages.length,
    isAutoScrollEnabled,
    isChatStarted,
    queryStreamingOverride,
    queryExpandedTimeline,
  ]);

  // Track scroll position for floating Scroll-to-bottom button
  useEffect(() => {
    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) return;

    const handleScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = scrollContainer;
      const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
      const isAtBottom = distanceFromBottom < 100;
      setShowScrollToBottom(distanceFromBottom > 160);
      if (!isUserScrolling.current && !isAtBottom) {
        setIsAutoScrollEnabled(false);
      }
    };

    scrollContainer.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => scrollContainer.removeEventListener("scroll", handleScroll);
  }, []);

  const handleScrollToBottom = useCallback(() => {
    setIsAutoScrollEnabled(true);
    setShowScrollToBottom(false);
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  // Split-panel horizontal resize drag handler
  const handleSplitPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      isDraggingSplitRef.current = true;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (!isDraggingSplitRef.current || !panelGroupRef.current) return;
        const rect = panelGroupRef.current.getBoundingClientRect();
        if (rect.width <= 0) return;
        const rightPx = rect.right - moveEvent.clientX;
        const rightPercent = (rightPx / rect.width) * 100;
        setInsightsPanelPercent(rightPercent);
      };

      const handlePointerUp = () => {
        isDraggingSplitRef.current = false;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerUp);
      };

      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerUp);
    },
    [setInsightsPanelPercent]
  );

  // Live GeoRetina 2.0 Streaming Agent Turn Runner (backed by POST /api/v2/chat SSE)
  const runInteractiveTurn = useCallback(
    (promptText: string, attachments?: AttachedFileContext[]) => {
      clearStreamTimers();

      const now = new Date();
      const timestamp = `${String(now.getHours()).padStart(2, "0")}:${String(
        now.getMinutes()
      ).padStart(2, "0")}`;

      const activeProject =
        projects.find((p) => p.id === activeProjectId) ?? projects[0];
      const session = ensureSession(
        chatId,
        activeProject?.id,
        activeProject?.name ?? "Personal Workspace"
      );

      if (session.messages.length === 0) {
        const cleanTitle =
          promptText.length > 52
            ? `${promptText.slice(0, 49).trim()}...`
            : promptText;
        setSessionTitle(chatId, cleanTitle);
        upsertProjectChat(session.projectId, {
          id: chatId,
          title: cleanTitle,
        });
      }

      const userMsgId = generateUUID();
      const assistantMsgId = generateUUID();

      appendRichMessage(chatId, {
        id: userMsgId,
        role: "user",
        timestamp,
        text: promptText,
      });

      const isReportRequest =
        /\/compose_insights|\bcompose\b.*\breport\b|\bgenerate\b.*\breport\b|\bdraft\b.*\breport\b|summary\s+report|生成报告|撰写报告|分析报告/i.test(
          promptText
        );

      const startTs = Date.now();
      activeStreamMsgRef.current = {
        chatId,
        messageId: assistantMsgId,
        startTs,
      };
      setIsLocalStreaming(true);
      setQueryStreamingOverride(false);
      setActiveStreamingChatId(chatId);

      appendRichMessage(chatId, {
        id: assistantMsgId,
        role: "assistant",
        timestamp,
        text: "",
        narrative: {
          status: "streaming",
          workedLabel: "Working… 0s",
          elapsedSeconds: 0,
          plan: [
            {
              id: "init-1",
              label: isReportRequest
                ? "Collect session metrics, spatial tables, and verified attributions"
                : "Resolve study region & prepare live geospatial pipeline",
              status: "active",
            },
            {
              id: "init-2",
              label: isReportRequest
                ? "Compose executive KPIs, narrative synthesis, and visual blocks"
                : "Run multi-source geospatial analysis and compute spatial metrics",
              status: "pending",
            },
            {
              id: "init-3",
              label: isReportRequest
                ? "Publish interactive GeoRetina report in Insights Viewer"
                : "Render map overlay, inline chart, table, and report artifact",
              status: "pending",
            },
          ],
          commentary: "Connecting to GeoRetina geospatial analysis engine...",
          tools: [
            {
              id: "init-tool",
              label: isReportRequest
                ? "Reading session outputs"
                : "Preparing spatial query",
              icon: isReportRequest ? "document" : "pin",
            },
          ],
          isThinking: true,
          defaultExpanded: true,
        },
      });

      elapsedIntervalRef.current = window.setInterval(() => {
        const secs = Math.max(1, Math.round((Date.now() - startTs) / 1000));
        updateRichMessage(chatId, assistantMsgId, (m) => ({
          ...m,
          narrative: m.narrative
            ? { ...m.narrative, elapsedSeconds: secs, workedLabel: `Working… ${secs}s` }
            : undefined,
        }));
      }, 1000);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      (async () => {
        try {
          const response = await fetch("/api/v2/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              chatId,
              projectId: activeProject?.id,
              projectName: activeProject?.name ?? "Personal Workspace",
              prompt: promptText,
              selectedRoiName: selectedRoiGeometryInChat?.name,
              selectedRoiGeometry: selectedRoiGeometryInChat?.geometry,
              useSavedMemory,
              agentMode,
              unitSystem,
              attachments: attachments?.map((a) => ({
                name: a.name,
                kind: a.kind,
                previewText: a.previewText,
              })),
            }),
          });

          if (!response.ok || !response.body) {
            let errMessage = `Analysis request failed (HTTP ${response.status})`;
            try {
              const errJson = (await response.json()) as { error?: string };
              if (errJson?.error) errMessage = errJson.error;
            } catch {
              // ignore non-JSON error body
            }
            throw new Error(errMessage);
          }

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          const handleSseEvent = (eventName: string, data: any) => {
            if (eventName === "init") {
              if (data.sessionTitle) {
                setSessionTitle(chatId, data.sessionTitle);
                upsertProjectChat(session.projectId, {
                  id: chatId,
                  title: data.sessionTitle,
                });
              }
              updateRichMessage(chatId, assistantMsgId, (m) => ({
                ...m,
                narrative: m.narrative
                  ? {
                      ...m.narrative,
                      plan: data.plan ?? m.narrative.plan,
                      tools: data.tools ?? m.narrative.tools,
                      commentary: data.commentary ?? m.narrative.commentary,
                    }
                  : undefined,
              }));
            } else if (eventName === "progress") {
              updateRichMessage(chatId, assistantMsgId, (m) => ({
                ...m,
                narrative: m.narrative
                  ? {
                      ...m.narrative,
                      plan: data.plan ?? m.narrative.plan,
                      tools: data.tools ?? m.narrative.tools,
                      commentary: data.commentary ?? m.narrative.commentary,
                    }
                  : undefined,
              }));
            } else if (eventName === "delta" && typeof data.text === "string") {
              updateRichMessage(chatId, assistantMsgId, (m) => ({
                ...m,
                introParagraph: `${m.introParagraph || ""}${data.text}`,
              }));
            } else if (eventName === "layer" && data.layer) {
              addLayerToSession(chatId, data.layer);
              setFocusedLayerId(data.layer.id);
              if (data.roiName && data.roiPolygon) {
                setSessionRoi(chatId, data.roiName, data.roiPolygon);
              }
            } else if (eventName === "report" && data.report) {
              addReportToSession(chatId, data.report);
            } else if (eventName === "complete" && data.message) {
              const serverMsg = data.message as RichChatMessage;
              updateRichMessage(chatId, assistantMsgId, () => ({
                ...serverMsg,
                id: assistantMsgId,
              }));
              if (isReportRequest && data.report?.id) {
                openReportInViewer(data.report.id);
              }
              useUserStore.getState().fetchAndSetUsage();
              if (
                typeof window !== "undefined" &&
                typeof document !== "undefined" &&
                document.hidden &&
                useWorkspaceStore.getState().desktopNotifications &&
                "Notification" in window &&
                Notification.permission === "granted"
              ) {
                try {
                  new Notification("GeoRetina AI — Analysis complete", {
                    body:
                      (serverMsg.introParagraph || serverMsg.text || "Your geospatial analysis is ready.")
                        .replace(/\*\*/g, "")
                        .slice(0, 140),
                  });
                } catch {
                  // ignore browser notification errors
                }
              }
            } else if (eventName === "error") {
              throw new Error(data.error || "Analysis failed");
            }
          };

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const blocks = buffer.split("\n\n");
            buffer = blocks.pop() ?? "";

            for (const block of blocks) {
              const lines = block.split("\n");
              let eventName = "message";
              let dataStr = "";
              for (const line of lines) {
                if (line.startsWith(":")) {
                  // SSE keepalive comment (e.g. ": ping")
                  continue;
                } else if (line.startsWith("event:")) {
                  eventName = line.slice(6).trim();
                } else if (line.startsWith("data:")) {
                  dataStr += line.slice(5).trim();
                }
              }
              if (dataStr) {
                let parsed: unknown;
                try {
                  parsed = JSON.parse(dataStr);
                } catch {
                  continue;
                }
                // Intentionally outside JSON.parse try/catch so SSE `event: error` propagates
                handleSseEvent(eventName, parsed);
              }
            }
          }
        } catch (err) {
          if (controller.signal.aborted) {
            return;
          }
          const errMessage =
            err instanceof Error
              ? err.message
              : "Analysis encountered an unexpected error.";
          const secs = Math.max(1, Math.round((Date.now() - startTs) / 1000));
          updateRichMessage(chatId, assistantMsgId, (m) => ({
            ...m,
            narrative: m.narrative
              ? {
                  ...m.narrative,
                  status: "completed",
                  isThinking: false,
                  elapsedSeconds: secs,
                  workedLabel: `Failed after ${secs}s`,
                }
              : undefined,
            introParagraph: `Analysis encountered an error: ${errMessage}`,
          }));
          useToastMessageStore.getState().setToastMessage(errMessage);
        } finally {
          if (elapsedIntervalRef.current !== null) {
            window.clearInterval(elapsedIntervalRef.current);
            elapsedIntervalRef.current = null;
          }
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
          activeStreamMsgRef.current = null;
          setIsLocalStreaming(false);
          setActiveStreamingChatId(null);
        }
      })();
    },
    [
      chatId,
      projects,
      activeProjectId,
      selectedRoiGeometryInChat,
      useSavedMemory,
      agentMode,
      unitSystem,
      ensureSession,
      setSessionTitle,
      setSessionRoi,
      upsertProjectChat,
      appendRichMessage,
      updateRichMessage,
      addLayerToSession,
      addReportToSession,
      setFocusedLayerId,
      setActiveStreamingChatId,
      openReportInViewer,
      clearStreamTimers,
    ]
  );

  // Handle sending a message
  const handleSendMessage = useCallback(
    (overrideText?: string, attachments?: AttachedFileContext[]) => {
      const text = (overrideText ?? input).trim();
      if (!text) return;

      if (!isChatStarted) {
        setIsChatStarted(true);
      }
      if (maxRequests > 0) {
        const userLimitReached = checkUserUsageInChat(
          maxRequests,
          maxArea,
          selectedRoiGeometryInChat?.geometry,
          usageRequests
        );

        if (userLimitReached?.reason) {
          useToastMessageStore
            .getState()
            .setToastMessage(userLimitReached.reason, "error");
          return;
        }
      }

      setIsAutoScrollEnabled(true);
      setInput("");
      runInteractiveTurn(text, attachments);
    },
    [
      input,
      isChatStarted,
      maxRequests,
      maxArea,
      selectedRoiGeometryInChat,
      usageRequests,
      setInput,
      runInteractiveTurn,
    ]
  );

  const handleEditMessage = useCallback(
    (messageId: string, newText: string) => {
      const trimmed = newText.trim();
      if (!trimmed || isLocalStreaming) return;
      truncateMessagesFrom(chatId, messageId);
      setIsAutoScrollEnabled(true);
      runInteractiveTurn(trimmed);
    },
    [chatId, isLocalStreaming, truncateMessagesFrom, runInteractiveTurn]
  );

  const handleRegenerate = useCallback(
    (assistantMessageId: string) => {
      if (isLocalStreaming || !richSession) return;
      const idx = richSession.messages.findIndex((m) => m.id === assistantMessageId);
      let promptToRerun: string | null = null;
      let userMsgId: string | null = null;
      for (let i = idx - 1; i >= 0; i--) {
        if (richSession.messages[i].role === "user") {
          promptToRerun = richSession.messages[i].text;
          userMsgId = richSession.messages[i].id;
          break;
        }
      }
      if (promptToRerun && userMsgId) {
        truncateMessagesFrom(chatId, userMsgId);
        setIsAutoScrollEnabled(true);
        runInteractiveTurn(promptToRerun);
      }
    },
    [chatId, isLocalStreaming, richSession, truncateMessagesFrom, runInteractiveTurn]
  );

  // Open the artifacts sidebar with the raw map
  const handleOpenArtifactsSidebarWithRawMap = () => {
    toggleArtifactsSidebar();
    setDisplayRawMapRequestedFromInsightsViewerIcon(true);
  };

  const checkMessageCompletionState = useCallback(
    (message: any) => {
      const isToolInvocationComplete = !message.toolInvocations?.some(
        (toolInvocation: ToolInvocation) =>
          toolInvocation.toolName && !(toolInvocation as any).result
      );

      if (isToolInvocationComplete) {
        // Get all tool call IDs for this message
        const messageToolCallIds = new Set(
          message.toolInvocations?.map(
            (toolInvocation: ToolInvocation) => toolInvocation.toolCallId
          ) || []
        );

        // Check if all tool results have been processed
        const allToolResultsProcessed = Array.from(messageToolCallIds).every(
          (toolCallId) => !pendingToolCallIds.has(toolCallId as string)
        );

        if (allToolResultsProcessed) {
          setMessageCompletionStates((prev) => ({
            ...prev,
            [message.id]: {
              isComplete: true,
              hasAnalysis: true, // TODO: Update this because it may not be reliable for all cases.
            },
          }));
        }
      }
    },
    [toolCallIdToMessageIdsMap, pendingToolCallIds]
  );

  // Collect the results of the tool calls
  useEffect(() => {
    messages.forEach((m) => {
      m.toolInvocations?.forEach((toolInvocation: ToolInvocation) => {
        const extractedToolCallId = toolInvocation.toolCallId;

        if (
          toolInvocation.toolName &&
          (toolInvocation as any).result &&
          !toolResults.has(extractedToolCallId)
        ) {
          setToolResults((prev) => new Set(prev).add(extractedToolCallId));
          const result = (toolInvocation as any).result;
          setPendingResults((prev) => [
            ...prev,
            {
              ...result,
              toolCallId: extractedToolCallId,
              toolName: toolInvocation.toolName,
            },
          ]);
        }
      });
    });
  }, [messages]);

  //Process the results of the tool calls
  // This optmized effect was given by Claude. Should be tested further
  useEffect(() => {
    if (pendingResults.length === 0 || isLoading) return;

    const processResults = async () => {
      for (const result of pendingResults) {
        if (result.error) {
          continue;
        }

        const { toolCallId, toolName } = result;

        // Find the last assistant message that came after this tool call
        const messageSequence = Array.from(
          toolCallIdToMessageIdsMap[toolCallId] || []
        );

        const lastAssistantMessage = messages
          .filter(
            (m) => messageSequence.includes(m.id) && m.role === "assistant"
          )
          .pop();

        if (!lastAssistantMessage) continue;

        const lastMessageId = lastAssistantMessage.id;

        switch (toolName) {
          /////////////////////////////////////////////////////////////////////////
          // 1. Handle Geospatial ANALYSIS
          /////////////////////////////////////////////////////////////////////////
          case "requestGeospatialAnalysis": {
            const {
              urlFormat,
              legendConfig,
              mapStats,
              layerName,
              uhiMetrics,
              functionType,
              startDate1,
              endDate1,
              startDate2,
              endDate2,
              aggregationMethod,
              selectedRoiGeometry,
              tempCreatedMapInAssetsPath,
            } = result;

            startTransition(() => {
              // Add the result to the message state
              setMessageResults((prev) => ({
                ...prev,
                [lastMessageId]: {
                  ...prev[lastMessageId],
                  geospatialAnalysis: {
                    urlFormat,
                    legendConfig,
                    mapStats,
                    layerName,
                    uhiMetrics,
                    functionType,
                  },
                },
              }));

              addNewGeeOutput({
                urlFormat,
                mapStats,
                legendConfig,
                layerName,
                uhiMetrics,
              });

              if (tempCreatedMapInAssetsPath) {
                addGeeTempMapInAssetsPath(
                  layerName,
                  tempCreatedMapInAssetsPath
                );
              }

              // Save analysis config
              addFunctionConfig({
                functionType,
                layerName,
                selectedRoiGeometry: selectedRoiGeometry?.geometry || null,
                startDate: startDate1,
                endDate: endDate1,
                startDate2,
                endDate2,
                aggregationMethod,
                legendConfig,
              });

              // Add a map layer
              addMapLayer({
                id: generateUUID(),
                layerFunctionType: functionType,
                name: layerName,
                visible: true,
                type: "raster",
                mapStats,
                uhiMetrics,
                roiName: selectedRoiGeometry?.name || "",
              });

              // Add legend
              addLegend(layerName, legendConfig);
            });
            break;
          }

          /////////////////////////////////////////////////////////////////////////
          // 2. Handle Geospatial DATA LOADING
          /////////////////////////////////////////////////////////////////////////
          case "requestLoadingGeospatialData": {
            const {
              urlFormat,
              legendConfig,
              mapStats,
              layerName,
              datasetId,
              startDate,
              endDate,
              geospatialDataType,
              selectedRoiGeometry,
            } = result;

            startTransition(() => {
              // Update message results for data loading
              setMessageResults((prev) => ({
                ...prev,
                [lastMessageId]: {
                  ...prev[lastMessageId],
                  geospatialData: {
                    urlFormat,
                    legendConfig,
                    mapStats,
                    layerName,
                    datasetId,
                    geospatialDataType,
                  },
                },
              }));

              // Possibly use a separate utility if you want different handling
              // for "data loading" vs "analysis."
              addNewGeeOutput({
                urlFormat,
                mapStats,
                legendConfig,
                layerName,
              });

              addFunctionConfig({
                functionType: geospatialDataType,
                layerName,
                selectedRoiGeometry: selectedRoiGeometry?.geometry || null,
                startDate,
                endDate,
                legendConfig,
              });

              addMapLayer({
                id: generateUUID(),
                layerFunctionType: geospatialDataType,
                name: layerName,
                visible: true,
                type: "raster",
                mapStats,
                roiName: selectedRoiGeometry?.name || "",
              });

              addLegend(layerName, legendConfig);
            });
            break;
          }

          /////////////////////////////////////////////////////////////////////////
          // 3. Handle RAG QUERY
          /////////////////////////////////////////////////////////////////////////
          case "requestRagQuery": {
            let sources = result.data;
            // sources = sources.map((source: any) => {
            //   source.metada;
            // });
            const citations = transformMetadataToCitations(sources);
            startTransition(() => {
              setMessageResults((prev) => ({
                ...prev,
                [lastMessageId]: {
                  ...prev[lastMessageId],
                  citationSources: citations,
                  toolCallTitle,
                },
              }));
              setChatResponseSources(toolCallId, sources);
            });
            break;
          }

          /////////////////////////////////////////////////////////////////////////
          // 4. Handle DRAFT REPORT
          /////////////////////////////////////////////////////////////////////////
          case "draftReport": {
            const { report, reportFileName } = result;
            startTransition(() => {
              setMessageResults((prev) => ({
                ...prev,
                [lastMessageId]: {
                  ...prev[lastMessageId],
                  draftedReport: report,
                  toolCallTitle,
                  reportFileName,
                },
              }));
            });
            break;
          }
        }
      }
      setPendingResults([]);
    };

    processResults();
  }, [pendingResults, toolCallIdToMessageIdsMap]);

  // Replaced the previous logic with a more robust one that can handle multiple tool call sequences
  useEffect(() => {
    let localActiveToolCallId: string | null = null;
    const newToolCallIdToMessageIdsMap: { [key: string]: Set<string> } = {};

    messages.forEach((m) => {
      if (m.role === "user") {
        // Every time user speaks, we start fresh
        localActiveToolCallId = null;
      }

      if (m.toolInvocations && m.toolInvocations.length > 0 && !isLoading) {
        // We have a new tool call sequence starting
        m.toolInvocations.forEach((toolInvocation: ToolInvocation) => {
          const toolCallId = toolInvocation.toolCallId;
          if (!newToolCallIdToMessageIdsMap[toolCallId]) {
            newToolCallIdToMessageIdsMap[toolCallId] = new Set();
          }
          newToolCallIdToMessageIdsMap[toolCallId].add(m.id);
          localActiveToolCallId = toolCallId;
        });
      } else if (m.role === "assistant" && localActiveToolCallId) {
        // This assistant message belongs to the currently active tool call
        newToolCallIdToMessageIdsMap[localActiveToolCallId].add(m.id);
        // If this is the final message in the sequence, reset
        // Adjust this logic depending on how you know when the sequence is done
        localActiveToolCallId = null;
      }
    });

    setToolCallIdToMessageIdsMap(newToolCallIdToMessageIdsMap);
  }, [messages, isLoading]);

  // Add the ROI geometries from the initial messages when a history chat is loaded
  useEffect(() => {
    if (!initialMessages?.length) return;

    initialMessages.forEach((message: any) => {
      if (message.role === "assistant" && message.toolInvocations?.length) {
        message.toolInvocations.forEach((invocation: any) => {
          if (invocation.result && invocation.result.selectedRoiGeometry) {
            const retrievedRoiGeometry = invocation.result.selectedRoiGeometry;
            const { id, name, geometry, source } = retrievedRoiGeometry;
            // Add that geometry to your ROI store
            addRoiGeometry({ id, geometry, name, source });
            addMapLayer({
              id: id,
              name: name,
              visible: true,
              type: "roi",
              layerOpacity: 1,
              roiName: null,
            });

            // Set the ROI from the session history: this will notify the map to display the ROI (use-map.ts)
            setRoiGeometryFromSessionHistory(retrievedRoiGeometry);
          }
        });
      }
    });
  }, [initialMessages, addRoiGeometry]);

  const allItems = messages.flatMap((m) => {
    // Add this message to processed messages

    const items: {
      key: string;
      type: "message" | "tool";
      data: any;
      isLoading: boolean;
    }[] = [{ key: m.id, type: "message", data: m, isLoading: isLoading }];

    m.toolInvocations?.forEach((toolInvocation: ToolInvocation) => {
      const toolCallId = toolInvocation.toolCallId;

      if (!(toolInvocation as any).result) {
        items.push({
          key: toolCallId,
          type: "tool",
          data: toolInvocation,
          isLoading: isLoading,
        });
      }
    });

    return items;
  });

  const richMessages: RichChatMessage[] = React.useMemo(() => {
    const base = richSession?.messages ?? [];
    if (!base.length) return [];
    if (queryStreamingOverride) {
      return base.map((m, idx) => {
        if (idx === base.length - 1 && m.role === "assistant") {
          return {
            id: m.id,
            role: "assistant",
            timestamp: m.timestamp,
            text: "",
            narrative: {
              status: "streaming",
              workedLabel: "Working… 9s",
              elapsedSeconds: 9,
              plan: [
                {
                  id: "p1",
                  label: "Creating ROI around Central Park, New York",
                  status: "completed",
                },
                {
                  id: "p2",
                  label: "Mapping summer 2020 land cover in Central ...",
                  status: "active",
                },
              ],
              commentary:
                "First, I'll create a region of interest around Central Park.",
              tools: [
                {
                  id: "t1",
                  label: "Creating ROI around Central Park, New York",
                  icon: "pin",
                },
              ],
              isThinking: true,
              defaultExpanded: true,
            },
          };
        }
        return m;
      });
    }
    if (queryExpandedTimeline) {
      return base.map((m) =>
        m.narrative
          ? { ...m, narrative: { ...m.narrative, defaultExpanded: true } }
          : m
      );
    }
    return base;
  }, [richSession?.messages, queryStreamingOverride, queryExpandedTimeline]);

  const hasRichSessionMessages = richMessages.length > 0;
  const effectiveIsStreaming = isLoading || isLocalStreaming || queryStreamingOverride;

  const firstName =
    (userName || "Explorer").trim().split(/\s+/)[0] || "Explorer";
  const isWelcomeState =
    !isChatStarted && messages.length === 0 && !hasRichSessionMessages;

  const examplePrompts = [
    {
      label: "Land cover changes",
      dotClass: "bg-emerald-500",
      delay: "0ms",
      template:
        "Analyze land cover changes in [@your-region] between 2018 and 2023",
    },
    {
      label: "Forest cover %",
      dotClass: "bg-sky-500",
      delay: "80ms",
      template:
        "What's the forest cover percentage for the summer of 2020 in [@your-region]?",
    },
    {
      label: "Urban heat island",
      dotClass: "bg-violet-500",
      delay: "160ms",
      template:
        "Show the urban heat island effect for the summer of 2023 in [@your-region]",
    },
  ];

  const leftPanelFlex = isArtifactsSidebarOpen
    ? `${100 - insightsPanelPercent} 1 0px`
    : "100 1 0px";

  return (
    <div
      className="min-h-screen"
      style={{ backgroundColor: "hsl(var(--background-chat-area))" }}
    >
      {/* Floating Top-Left Chat Overview Card (visible on full-width active chats) */}
      <ChatOverviewCard
        title={richSession?.title || "New Analysis"}
        projectName={richSession?.projectName || "Personal Workspace"}
        messageCount={
          hasRichSessionMessages ? richMessages.length : messages.length
        }
        layers={richSession?.layers ?? []}
        visible={!isWelcomeState && !isArtifactsSidebarOpen}
        onOpenLayer={(layerId) => openLayerInMap(layerId, true)}
      />

      <div
        className="w-full flex flex-col items-center gap-8 relative isolate h-screen"
        style={{ backgroundColor: "hsl(var(--background-chat-area))" }}
      >
        <div
          ref={panelGroupRef}
          className="flex w-full h-full transition-[margin,width] duration-300 ease-in-out"
          data-panel-group=""
          data-panel-group-direction="horizontal"
          style={{
            display: "flex",
            flexDirection: "row",
            height: "100%",
            overflow: "hidden",
            width: isSidebarCollapsed
              ? "calc(100% - var(--sidebar-collapsed-width))"
              : "calc(100% - var(--sidebar-expanded-width))",
            marginLeft: isSidebarCollapsed
              ? "var(--sidebar-collapsed-width)"
              : "var(--sidebar-expanded-width)",
          }}
        >
          {/* Left Chat Panel */}
          <div
            className="relative"
            data-panel=""
            style={{ flex: leftPanelFlex, overflow: "hidden" }}
          >
            {/* Verbatim 3-layer radial dot grid + hairline + 5-stop soft pastel glow (Welcome state only) */}
            {isWelcomeState && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -z-10"
              >
                {/* Light dot grids */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 dark:hidden"
                  style={{
                    backgroundImage:
                      "radial-gradient(currentcolor 1px, transparent 1.4px)",
                    backgroundSize: "14px 14px",
                    color: "rgba(0, 0, 0, 0.07)",
                    maskImage:
                      "radial-gradient(100% 100%, black 0%, black 18%, transparent 38%)",
                    WebkitMaskImage:
                      "radial-gradient(100% 100%, black 0%, black 18%, transparent 38%)",
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 -z-10 dark:hidden"
                  style={{
                    backgroundImage:
                      "radial-gradient(currentcolor 1px, transparent 1.4px)",
                    backgroundSize: "24px 24px",
                    color: "rgba(0, 0, 0, 0.05)",
                    maskImage:
                      "radial-gradient(100% 100%, transparent 22%, black 40%, black 52%, transparent 68%)",
                    WebkitMaskImage:
                      "radial-gradient(100% 100%, transparent 22%, black 40%, black 52%, transparent 68%)",
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 -z-10 dark:hidden"
                  style={{
                    backgroundImage:
                      "radial-gradient(currentcolor 1px, transparent 1.4px)",
                    backgroundSize: "36px 36px",
                    color: "rgba(0, 0, 0, 0.03)",
                    maskImage:
                      "radial-gradient(100% 100%, transparent 52%, black 68%, transparent 88%)",
                    WebkitMaskImage:
                      "radial-gradient(100% 100%, transparent 52%, black 68%, transparent 88%)",
                  }}
                />
                {/* Dark dot grids */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 -z-10 hidden dark:block"
                  style={{
                    backgroundImage:
                      "radial-gradient(currentcolor 1px, transparent 1.4px)",
                    backgroundSize: "14px 14px",
                    color: "rgba(255, 255, 255, 0.08)",
                    maskImage:
                      "radial-gradient(100% 100%, black 0%, black 18%, transparent 38%)",
                    WebkitMaskImage:
                      "radial-gradient(100% 100%, black 0%, black 18%, transparent 38%)",
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 -z-10 hidden dark:block"
                  style={{
                    backgroundImage:
                      "radial-gradient(currentcolor 1px, transparent 1.4px)",
                    backgroundSize: "24px 24px",
                    color: "rgba(255, 255, 255, 0.055)",
                    maskImage:
                      "radial-gradient(100% 100%, transparent 22%, black 40%, black 52%, transparent 68%)",
                    WebkitMaskImage:
                      "radial-gradient(100% 100%, transparent 22%, black 40%, black 52%, transparent 68%)",
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 -z-10 hidden dark:block"
                  style={{
                    backgroundImage:
                      "radial-gradient(currentcolor 1px, transparent 1.4px)",
                    backgroundSize: "36px 36px",
                    color: "rgba(255, 255, 255, 0.035)",
                    maskImage:
                      "radial-gradient(100% 100%, transparent 52%, black 68%, transparent 88%)",
                    WebkitMaskImage:
                      "radial-gradient(100% 100%, transparent 52%, black 68%, transparent 88%)",
                  }}
                />
                {/* Top hairline */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-px bg-gradient-to-r from-transparent via-zinc-300/70 to-transparent dark:via-white/10"
                />
                {/* Light 5-stop soft radial glow */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 -z-10 dark:hidden"
                  style={{
                    background:
                      "radial-gradient(45% 40% at 35% 50%, rgba(5, 150, 105, 0.09), rgba(5, 150, 105, 0.024) 45%, transparent 80%), radial-gradient(45% 40% at 65% 50%, rgba(139, 92, 246, 0.09), rgba(139, 92, 246, 0.024) 45%, transparent 80%), radial-gradient(35% 30%, rgba(14, 165, 233, 0.024), rgba(14, 165, 233, 0.008) 50%, transparent 75%), radial-gradient(40% 30% at 50% 30%, rgba(236, 72, 153, 0.07), rgba(236, 72, 153, 0.02) 50%, transparent 75%), radial-gradient(35% 30% at 70% 65%, rgba(244, 63, 94, 0.067), rgba(244, 63, 94, 0.016) 50%, transparent 75%)",
                  }}
                />
                {/* Dark 5-stop soft radial glow */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 -z-10 hidden dark:block"
                  style={{
                    background:
                      "radial-gradient(45% 40% at 35% 50%, rgba(52, 211, 153, 0.067), rgba(52, 211, 153, 0.02) 45%, transparent 80%), radial-gradient(45% 40% at 65% 50%, rgba(167, 139, 250, 0.055), rgba(167, 139, 250, 0.016) 45%, transparent 80%), radial-gradient(35% 30%, rgba(56, 189, 248, 0.02), rgba(56, 189, 248, 0.008) 50%, transparent 75%), radial-gradient(40% 30% at 50% 30%, rgba(244, 114, 182, 0.05), rgba(244, 114, 182, 0.016) 50%, transparent 75%), radial-gradient(35% 30% at 70% 65%, rgba(251, 113, 133, 0.043), rgba(251, 113, 133, 0.01) 50%, transparent 75%)",
                  }}
                />
              </div>
            )}

            <div role="presentation" className="relative h-full w-full">
              <div
                ref={scrollContainerRef}
                data-testid="chat-scroll-container"
                className="flex flex-col items-center justify-start h-full overflow-y-auto px-1 sm:px-2 md:px-4 lg:px-6"
                style={{ scrollbarGutter: "stable both-edges" }}
              >
                {isWelcomeState ? (
                  <div
                    className="flex flex-col items-center justify-start gap-3 w-full shrink-0 pt-28 md:pt-20 lg:pt-16"
                    style={{ paddingBottom: "180px" }}
                  >
                    <div className="flex flex-col items-center justify-start pt-32 w-full">
                      <div className="flex flex-col items-center w-full max-w-[25rem] md:max-w-[31.25rem] lg:max-w-[43.75rem]">
                        <div className="flex flex-col items-center justify-center w-full mt-6">
                          <div className="text-center w-full">
                            <h1 className="text-5xl font-medium leading-[1.15] pb-1 mb-3 bg-gradient-to-b from-gray-600 to-gray-700 dark:from-gray-100 dark:via-gray-200 dark:to-gray-400 tracking-tight text-transparent bg-clip-text">
                              <span>Hi,</span> {firstName}
                            </h1>
                            <p className="text-base text-muted-foreground text-center mx-auto mb-4">
                              Explore risks, analyze conservation, and gain insights.
                            </p>
                            <div className="cq-container flex flex-wrap items-center justify-center mb-3 gap-2">
                              <div className="relative">
                                <button
                                  type="button"
                                  onClick={() => startTour()}
                                  className="cq-420-pill relative inline-flex items-center justify-center h-7 rounded-full border border-foreground/10 bg-transparent py-1.5 text-sm font-medium text-foreground/70 transition-all duration-300 hover:bg-foreground/5 hover:border-primary/20 hover:text-foreground cursor-pointer"
                                >
                                  <RouteTourIcon
                                    size={12}
                                    strokeWidth={1.5}
                                    className="text-current"
                                  />
                                  <span className="cq-420-inline">Take Tour</span>
                                </button>
                              </div>
                              <div className="relative">
                                <button
                                  type="button"
                                  onClick={() =>
                                    window.open(
                                      "https://georetina.com/docs",
                                      "_blank",
                                      "noopener,noreferrer"
                                    )
                                  }
                                  className="cq-420-pill relative inline-flex items-center justify-center h-7 rounded-full border border-foreground/10 bg-transparent py-1.5 text-sm font-medium text-foreground/70 transition-all duration-300 hover:bg-foreground/5 hover:border-primary/20 hover:text-foreground cursor-pointer"
                                >
                                  <BookOpenIcon
                                    size={12}
                                    strokeWidth={1.5}
                                    className="text-current"
                                  />
                                  <span className="cq-420-inline">
                                    Documentation
                                  </span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="mt-6 w-full z-10 transition-all duration-700 animate-slide-up-welcome">
                          <ChatInputV2
                            value={input}
                            onChange={setInput}
                            onSubmit={(val, atts) => handleSendMessage(val, atts)}
                            onStop={handleStopGeneration}
                            isLoading={effectiveIsStreaming}
                            sessionLayers={richSession?.layers ?? []}
                            onOpenLayerMap={() => openLayerInMap(undefined, true)}
                          />
                        </div>

                        <div className="mt-6 w-full">
                          <div className="w-full mt-6">
                            <p className="text-center text-[11px] text-muted-foreground/70 mb-4">
                              Try one — use{" "}
                              <span className="font-medium text-foreground/80">
                                @
                              </span>{" "}
                              to mention your region
                            </p>
                            <div className="flex flex-wrap justify-center gap-x-5 gap-y-2">
                              {examplePrompts.map((prompt) => (
                                <button
                                  key={prompt.label}
                                  type="button"
                                  title={prompt.template}
                                  onClick={() => setInput(prompt.template)}
                                  className="group inline-flex items-center gap-2 text-xs text-foreground/60 hover:text-foreground transition-colors animate-example-prompt"
                                  style={{ animationDelay: prompt.delay }}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${prompt.dotClass} opacity-70 group-hover:opacity-100 transition-opacity`}
                                  />
                                  {prompt.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    className="flex flex-col items-center justify-start gap-2 w-full shrink-0 pt-6"
                    style={{ paddingBottom: "200px" }}
                  >
                    {hasRichSessionMessages
                      ? richMessages.map((msg) => (
                          <RichMessageItem
                            key={msg.id}
                            message={msg}
                            onExpandChart={(chart) => setExpandedChart(chart)}
                            onOpenArtifact={handleOpenArtifact}
                            onExportArtifact={handleExportArtifact}
                            onFeedback={handleFeedback}
                            onEditMessage={handleEditMessage}
                            onRegenerate={handleRegenerate}
                          />
                        ))
                      : allItems.map((item) => {
                          if (item.type === "message" || item.type === "tool") {
                            if (
                              item.type === "message" &&
                              (!item.data.content ||
                                item.data.content.trim() === "")
                            ) {
                              return null;
                            }

                            return (
                              <div className="flex w-full" key={item.key}>
                                <div className="justify-center w-full flex mb-3">
                                  <ChatMessage
                                    key={item.key}
                                    message={item.data}
                                    messageResults={messageResults[item.data.id]}
                                  />
                                </div>
                              </div>
                            );
                          }
                          return null;
                        })}
                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>

              {/* Active Chat Bottom Gradient Fade + Scroll-to-Bottom + Sticky Input */}
              {!isWelcomeState && (
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center px-3 sm:px-4 pb-3 pt-10"
                  style={{
                    background:
                      "linear-gradient(to top, hsl(var(--background-chat-area)) 55%, hsl(var(--background-chat-area) / 0.85) 80%, transparent 100%)",
                  }}
                >
                  {/* Floating Scroll-to-bottom pill */}
                  {showScrollToBottom && (
                    <button
                      type="button"
                      onClick={handleScrollToBottom}
                      aria-label="Scroll to bottom"
                      className="pointer-events-auto mb-2.5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-border bg-background/95 text-foreground/80 shadow-md backdrop-blur-sm transition-all hover:bg-background hover:text-foreground"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M12 5v14" />
                        <path d="m19 12-7 7-7-7" />
                      </svg>
                    </button>
                  )}

                  <div className="pointer-events-auto w-full max-w-[25.5rem] md:max-w-lg lg:max-w-[38.75rem] xl:max-w-[43.75rem]">
                    <ChatInputV2
                      value={input}
                      onChange={setInput}
                      onSubmit={(val, atts) => handleSendMessage(val, atts)}
                      onStop={handleStopGeneration}
                      isLoading={effectiveIsStreaming}
                      compactFooter
                      sessionLayers={richSession?.layers ?? []}
                      onOpenLayerMap={() => openLayerInMap(undefined, true)}
                    />
                  </div>
                </div>
              )}

              {/* Top-Right Open Insights Viewer Trigger */}
              {!isArtifactsSidebarOpen && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      id="tour-open-insights-viewer"
                      aria-label="Open Insights Viewer"
                      onClick={handleOpenArtifactsSidebarWithRawMap}
                      className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none disabled:pointer-events-none disabled:opacity-30 fixed right-1 sm:right-10 hover:bg-transparent text-foreground/75 hover:text-foreground p-1 rounded-lg z-30 h-10"
                      style={{
                        top: "calc(var(--notification-height, 0px) + 4rem)",
                      }}
                    >
                      <div className="flex items-center">
                        <ChevronLeftIcon
                          size={18}
                          strokeWidth={1.2}
                          className="mr-1"
                        />
                        <InsightsViewerIcon size={24} strokeWidth={1.2} />
                      </div>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="left">
                    Open Insights Viewer
                  </TooltipContent>
                </Tooltip>
              )}
            </div>
          </div>

          {/* Resizable Split Handle */}
          {isArtifactsSidebarOpen && (
            <div
              role="separator"
              tabIndex={0}
              aria-orientation="vertical"
              aria-label="Resize insights panel"
              onPointerDown={handleSplitPointerDown}
              className="relative flex items-center justify-center bg-transparent after:absolute after:inset-y-0 after:left-1/2 after:w-px after:-translate-x-1/2 after:transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-1 z-[2001] w-px before:absolute before:inset-y-0 before:-left-2 before:-right-2 before:content-[''] after:bg-[hsl(var(--sidebar-border))] hover:after:bg-blue-500 cursor-col-resize"
              style={{ touchAction: "none", userSelect: "none" }}
            >
              <div className="z-10 flex h-5 w-4 items-center justify-center rounded-sm border bg-border">
                <GripDotsIcon size={12} className="h-3 w-3" />
              </div>
            </div>
          )}

          {/* Right Insights Viewer Panel */}
          {isArtifactsSidebarOpen && (
            <div
              className="relative h-full"
              data-panel=""
              style={{ flex: `${insightsPanelPercent} 1 0px`, overflow: "hidden" }}
            >
              <InsightsViewer
                chatId={chatId}
                initialLayersDrawerOpen={initialLayersDrawerOpen}
                onClose={toggleArtifactsSidebar}
              />
            </div>
          )}
        </div>
      </div>

      {/* Expanded Inline Chart Modal (max-w-6xl) */}
      <ChartExpandModal
        chart={expandedChart}
        onClose={() => setExpandedChart(null)}
      />

      {/* Interactive 4-Step Spotlight Guided Tour */}
      <GuidedTourOverlay />
    </div>
  );
};

export default React.memo(ChatResponseBox);
