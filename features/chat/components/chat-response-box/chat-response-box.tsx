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
import ChatInputV2 from "@/components/workspace/chat-input-v2";
import InsightsViewer from "@/components/workspace/insights-viewer";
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

  const { messages, input, setInput, append, handleSubmit, isLoading } =
    useChat({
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
        // When a message finishes, track its tool call IDs
        const toolCallIds =
          message.toolInvocations?.map(
            (toolInvocation: ToolInvocation) => toolInvocation.toolCallId
          ) || [];

        setPendingToolCallIds((prev) => {
          const newSet = new Set(prev);
          toolCallIds.forEach((id) => newSet.add(id));
          return newSet;
        });

        // Check completion state after tool results are processed
        checkMessageCompletionState(message);
      },
    });

  // Auto-scroll to the bottom of the chat box when new messages are added
  useEffect(() => {
    if (isAutoScrollEnabled && messagesEndRef.current && isChatStarted) {
      isUserScrolling.current = true;
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });

      // Reset the user scrolling flag after animation completes
      setTimeout(() => {
        isUserScrolling.current = false;
      }, 100);
    }
  }, [messages, isAutoScrollEnabled, isChatStarted]);

  // Check if the user is scrolling up to disable auto-scroll
  useEffect(() => {
    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) return;

    const handleScroll = () => {
      if (!isUserScrolling.current) {
        const { scrollTop, scrollHeight, clientHeight } = scrollContainer;
        const isAtBottom =
          Math.abs(scrollHeight - scrollTop - clientHeight) < 100;

        if (!isAtBottom) {
          setIsAutoScrollEnabled(false);
        }
      }
    };

    scrollContainer.addEventListener("scroll", handleScroll);
    return () => scrollContainer.removeEventListener("scroll", handleScroll);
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

  // Handle sending a message
  const handleSendMessage = useCallback(
    (overrideText?: string) => {
      const text = (overrideText ?? input).trim();
      if (!text) return;

      if (!isChatStarted) {
        setIsChatStarted(true);
      }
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

      setIsAutoScrollEnabled(true);

      if (overrideText !== undefined && overrideText !== input) {
        setInput("");
        append({ role: "user", content: text });
      } else {
        const syntheticEvent = {
          preventDefault: () => {},
        } as React.FormEvent<HTMLFormElement>;
        handleSubmit(syntheticEvent);
      }
    },
    [
      input,
      isChatStarted,
      maxRequests,
      maxArea,
      selectedRoiGeometryInChat,
      usageRequests,
      setInput,
      append,
      handleSubmit,
    ]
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

  const firstName =
    (userName || "Mi Ya").trim().split(/\s+/)[0] || "Mi";
  const isWelcomeState = !isChatStarted && messages.length === 0;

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
            {/* Verbatim 3-layer radial dot grid + hairline + 5-stop soft pastel glow */}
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
                                  onClick={() => {
                                    useToastMessageStore
                                      .getState()
                                      .setToastMessage(
                                        "Tip: Use @ to mention a region, / for quick actions, or open Insights Viewer on the right."
                                      );
                                  }}
                                  className="cq-420-pill relative inline-flex items-center justify-center h-7 rounded-full border border-foreground/10 bg-transparent py-1.5 text-sm font-medium text-foreground/70 transition-all duration-300 hover:bg-foreground/5 hover:border-primary/20 hover:text-foreground"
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
                                  className="cq-420-pill relative inline-flex items-center justify-center h-7 rounded-full border border-foreground/10 bg-transparent py-1.5 text-sm font-medium text-foreground/70 transition-all duration-300 hover:bg-foreground/5 hover:border-primary/20 hover:text-foreground"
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
                            onSubmit={(val) => handleSendMessage(val)}
                            isLoading={isLoading}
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
                    className="flex flex-col items-center justify-start gap-3 w-full max-w-[43.75rem] pt-10"
                    style={{ paddingBottom: "220px" }}
                  >
                    {allItems.map((item) => {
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

              {/* Active Chat Bottom Sticky Input */}
              {!isWelcomeState && (
                <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center px-4">
                  <div className="pointer-events-auto w-full max-w-[43.75rem]">
                    <ChatInputV2
                      value={input}
                      onChange={setInput}
                      onSubmit={(val) => handleSendMessage(val)}
                      isLoading={isLoading}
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
              <InsightsViewer onClose={toggleArtifactsSidebar} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default React.memo(ChatResponseBox);
