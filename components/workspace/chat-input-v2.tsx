"use client";

import React, { useRef, useState } from "react";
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
  AgentModeCube,
  AssetLibraryIcon,
  AssetsServerIcon,
  ChatSettingsIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  DocumentLinesIcon,
  FolderIcon,
  IntegrationsIcon,
  PlusIcon,
  SelectRoiIcon,
  UploadCloudIcon,
} from "@/components/icons/georetina-icons";
import { useWorkspaceStore } from "@/stores/use-workspace-store";
import { useButtonsStore } from "@/stores/use-buttons-store";
import useROIStore from "@/features/maps/stores/use-roi-store";
import { useRouter } from "next/navigation";

interface ChatInputV2Props {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  onStop?: () => void;
  isLoading?: boolean;
  compactFooter?: boolean;
  onSelectRoiOnMap?: () => void;
  onOpenLayerMap?: () => void;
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
}: ChatInputV2Props) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<string[]>([]);

  const projects = useWorkspaceStore((s) => s.projects);
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);
  const setActiveProjectId = useWorkspaceStore((s) => s.setActiveProjectId);
  const agentMode = useWorkspaceStore((s) => s.agentMode);
  const setAgentMode = useWorkspaceStore((s) => s.setAgentMode);
  const unitSystem = useWorkspaceStore((s) => s.unitSystem);
  const setUnitSystem = useWorkspaceStore((s) => s.setUnitSystem);

  const isArtifactsSidebarOpen = useButtonsStore((s) => s.isArtifactsSidebarOpen);
  const toggleArtifactsSidebar = useButtonsStore((s) => s.toggleArtifactsSidebar);
  const roiGeometries = useROIStore((s) => s.roiGeometries);
  const setIsROIDrawingActive = useROIStore((s) => s.setIsROIDrawingActive);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) ?? projects[0];

  const totalAssetsCount = (roiGeometries?.length ?? 0) + uploadedFiles.length;
  const showSlashPopup = value.trim() === "/" || value.endsWith(" /");
  const atMatch = value.match(/(?:^|\s)@([^\s]*)$/);
  const showAtPopup = Boolean(atMatch) && !showSlashPopup;
  const atQuery = (atMatch?.[1] ?? "").toLowerCase();
  const filteredRois = (roiGeometries ?? []).filter((g: any) =>
    (g.name || "").toLowerCase().includes(atQuery)
  );

  const handleInsertRoiMention = (roiName: string) => {
    const replaced = value.replace(/@[^\s]*$/, `@${roiName} `);
    onChange(replaced);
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showSlashPopup && e.key === "Enter") {
      e.preventDefault();
      onChange(value.replace(/\/$/, "/compose_insights "));
      return;
    }
    if (showAtPopup && e.key === "Enter" && filteredRois.length > 0) {
      e.preventDefault();
      handleInsertRoiMention(filteredRois[0].name || "Region of Interest");
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (value.trim() && !isLoading) {
        onSubmit(value.trim());
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const names = Array.from(files).map((f) => f.name);
    setUploadedFiles((prev) => [...prev, ...names]);
    setAddOpen(false);
  };

  const canSend = value.trim().length > 0 && !isLoading;

  return (
    <div className="flex max-h-full min-h-0 w-full flex-col">
      <div className="mx-auto w-[calc(100%-2.5rem)] max-w-[25rem] md:max-w-[29.5rem] lg:max-w-[34.5rem] xl:max-w-[40rem] shrink-0" />

      {/* @ Mention ROI Picker Popup */}
      {showAtPopup && (
        <div
          data-testid="chat-at-mention-popup"
          className="relative mx-auto mb-2 w-full max-w-[25.5rem] md:max-w-lg lg:max-w-[38.75rem] xl:max-w-[45rem] z-[1100]"
        >
          <div className="overflow-hidden rounded-xl border border-[hsl(var(--sidebar-border))] bg-popover text-popover-foreground shadow-lg">
            <div className="px-3.5 py-2 border-b border-[hsl(var(--sidebar-border))] text-xs font-medium text-muted-foreground">
              Regions of Interest
            </div>
            <div className="max-h-56 overflow-y-auto p-1">
              {filteredRois.length > 0 ? (
                filteredRois.map((roi: any, idx: number) => (
                  <button
                    key={roi.id ?? idx}
                    type="button"
                    onClick={() =>
                      handleInsertRoiMention(
                        roi.name || `Region of Interest ${idx + 1}`
                      )
                    }
                    className="w-full px-3 py-2 cursor-pointer rounded-md transition-colors hover:bg-[hsl(var(--hover))] text-foreground text-sm flex items-center justify-between gap-2 text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <SelectRoiIcon
                        size={15}
                        className="shrink-0 text-muted-foreground"
                      />
                      <span className="truncate font-medium">
                        {roi.name || `Region of Interest ${idx + 1}`}
                      </span>
                    </div>
                    <span className="text-[11px] text-muted-foreground px-1.5 py-0.5 rounded bg-muted shrink-0">
                      Vector · Polygon
                    </span>
                  </button>
                ))
              ) : (
                <div className="px-3 py-2.5 text-xs text-muted-foreground">
                  No matching regions yet.
                </div>
              )}
              <button
                type="button"
                onClick={handleSelectRoi}
                className="w-full px-3 py-2 cursor-pointer rounded-md transition-colors hover:bg-[hsl(var(--hover))] text-xs font-medium text-foreground/80 flex items-center gap-2 text-left border-t border-border/50 mt-1 pt-2"
              >
                <PlusIcon size={14} strokeWidth={2} />
                <span>Draw a new Region of Interest on the map</span>
              </button>
            </div>
            <div className="px-4 py-1.5 bg-[hsl(var(--background-sidebar))] border-t border-[hsl(var(--sidebar-border))]">
              <p className="text-xs text-muted-foreground">
                Use ↑↓ to navigate, Enter to select
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Slash quick-action popup (verbatim from pass2/dom/chat-slash-command-popup.html) */}
      {showSlashPopup && (
        <div className="relative mx-auto mb-2 w-full max-w-[25.5rem] md:max-w-lg lg:max-w-[38.75rem] xl:max-w-[45rem] z-[1100]">
          <div className="overflow-hidden rounded-xl border border-[hsl(var(--sidebar-border))] bg-popover text-popover-foreground shadow-lg">
            <div className="max-h-60 overflow-y-auto">
              <button
                type="button"
                onClick={() => {
                  onChange(value.replace(/\/$/, "/compose_insights "));
                  textareaRef.current?.focus();
                }}
                className="w-full px-4 py-2.5 cursor-pointer transition-colors duration-150 bg-accent-foreground/10 text-foreground text-sm font-medium flex items-center justify-between gap-2 text-left"
              >
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <DocumentLinesIcon size={16} className="shrink-0 text-foreground/80" />
                  <span className="break-words">compose_insights</span>
                </div>
              </button>
            </div>
            <div className="px-4 py-2 bg-[hsl(var(--background-sidebar))] border-t border-[hsl(var(--sidebar-border))]">
              <p className="text-xs text-muted-foreground">
                Use ↑↓ to navigate, Enter to select
              </p>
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
              accept=".zip,.gpkg,.geojson,.json,.parquet,.csv,.tif,.tiff,.fgb,.xlsx"
              className="hidden"
              data-testid="gradient-input-upload-input"
              type="file"
              onChange={handleFileChange}
            />

            {/* Textarea + Placeholder */}
            <div className="relative flex-1 overflow-hidden">
              {!value && (
                <span
                  data-testid="chat-editor-placeholder"
                  className="absolute left-4 top-4 pr-4 leading-normal text-muted-foreground pointer-events-none z-[100] whitespace-nowrap text-base"
                >
                  <span className="cq-380-hidden">Type a message</span>
                  <span className="cq-380-inline">
                    Type a message. Use &apos;@&apos; for ROI selection
                  </span>
                  <span className="cq-500-inline">, &apos;/&apos; for quick actions</span>
                </span>
              )}
              <textarea
                ref={textareaRef}
                id="tour-chat-input-editor"
                rows={1}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={handleKeyDown}
                aria-label="Message input"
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
                      aria-label="Add resources"
                      className="cursor-pointer disabled:cursor-not-allowed group relative inline-flex items-center gap-1.5 rounded-full border border-foreground/10 px-2 py-0.5 text-sm font-medium transition-all duration-300 bg-transparent hover:bg-foreground/5 hover:border-primary/20 text-foreground/70 hover:text-foreground"
                    >
                      <PlusIcon
                        size={20}
                        strokeWidth={2}
                        className="transition-all duration-200"
                      />
                      <span className="cq-480-inline">Add</span>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    id="tour-chat-add-resources-menu"
                    side="top"
                    align="start"
                    sideOffset={8}
                    className="z-[13000] w-80 p-0 shadow-md border border-[hsl(var(--chat-input-border))] rounded-lg overflow-hidden bg-popover"
                  >
                    <div className="text-card-foreground border-0 shadow-none rounded-none bg-popover">
                      <div className="p-3 pb-2 flex flex-row items-center justify-between space-y-0">
                        <div className="tracking-tight text-sm font-medium text-foreground/80">
                          Add Resources
                        </div>
                        <button
                          type="button"
                          onClick={() => setAddOpen(false)}
                          className="inline-flex cursor-pointer items-center justify-center h-5 w-5 p-0 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                        >
                          <CloseIcon size={14} />
                        </button>
                      </div>
                      <div className="shrink-0 h-px mx-3 w-auto bg-[hsl(var(--chat-input-border))]" />
                      <div className="p-3 pt-2 space-y-1 max-h-72 overflow-y-auto">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="cursor-pointer rounded-sm text-sm font-medium transition-colors flex p-2 h-auto justify-start w-full hover:bg-[hsl(var(--hover))] hover:text-foreground"
                        >
                          <span className="flex items-start gap-2 antialiased">
                            <UploadCloudIcon
                              size={20}
                              strokeWidth={2}
                              className="mt-1 text-foreground/70 shrink-0"
                            />
                            <div className="flex flex-col text-left">
                              <span className="text-sm font-medium">Upload files</span>
                              <span className="text-sm text-muted-foreground font-normal">
                                From your device
                              </span>
                            </div>
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={handleSelectRoi}
                          className="cursor-pointer rounded-sm text-sm font-medium transition-colors flex p-2 h-auto justify-start w-full hover:bg-[hsl(var(--hover))] hover:text-foreground"
                        >
                          <span className="flex items-start gap-2 antialiased">
                            <SelectRoiIcon
                              size={20}
                              strokeWidth={2}
                              className="mt-1 text-foreground/70 shrink-0"
                            />
                            <div className="flex flex-col text-left">
                              <span className="text-sm font-medium">
                                Select ROI on map
                              </span>
                              <span className="text-sm text-muted-foreground font-normal">
                                Select Region of Interest on Map
                              </span>
                            </div>
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setAddOpen(false);
                            router.push("/studio");
                          }}
                          className="cursor-pointer rounded-sm text-sm font-medium transition-colors flex p-2 h-auto justify-start w-full hover:bg-[hsl(var(--hover))] hover:text-foreground"
                        >
                          <span className="flex items-start gap-2 antialiased">
                            <AssetLibraryIcon
                              size={20}
                              strokeWidth={2}
                              className="mt-1 text-foreground/70 shrink-0"
                            />
                            <div className="flex flex-col text-left">
                              <span className="text-sm font-medium">Asset library</span>
                              <span className="text-sm text-muted-foreground font-normal">
                                From your chats and projects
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
                      aria-label="Agent mode"
                      className="cursor-pointer group inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-foreground/10 bg-transparent pl-1.5 pr-2 text-sm font-medium leading-none text-foreground/80 transition-colors hover:border-foreground/20 hover:bg-foreground/5 hover:text-foreground"
                    >
                      <AgentModeCube size={11} />
                      <span className="cq-340-inline leading-none">
                        {agentMode === "core" ? "Core" : "Super"}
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
                    sideOffset={8}
                    className="z-[13000] w-80 p-1.5 rounded-xl border border-foreground/10 bg-popover text-popover-foreground shadow-lg"
                  >
                    <div className="py-1.5 px-2 pt-1 pb-1.5 text-sm font-medium text-foreground/80">
                      Agent mode
                    </div>
                    <div
                      role="separator"
                      className="my-1 h-px bg-foreground/10 -mx-1.5 mb-1"
                    />
                    <DropdownMenuItem
                      onClick={() => setAgentMode("core")}
                      className="relative flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 focus:bg-foreground/5"
                    >
                      <AgentModeCube size={12.1} className="mt-0.5" />
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm leading-none text-foreground font-semibold">
                            Core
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
                          Fast analysis with map layers and metrics.
                        </span>
                      </div>
                    </DropdownMenuItem>

                    <DropdownMenuItem
                      disabled
                      className="relative flex items-start gap-3 rounded-lg px-3 py-2.5 cursor-not-allowed opacity-50"
                    >
                      <AgentModeCube size={12.1} muted className="mt-0.5" />
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm leading-none text-foreground font-medium">
                            Super
                          </span>
                        </div>
                        <span className="text-xs leading-snug text-muted-foreground">
                          Subscribe to use deeper outputs and follow-up-ready artifacts.
                        </span>
                      </div>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Assets Pill (verbatim from pass4/dom/10-chat-assets-populated.html) */}
              <div className="z-[1000]">
                <Popover open={assetsOpen} onOpenChange={setAssetsOpen}>
                  <PopoverTrigger asChild>
                    <button
                      id="tour-chat-session-assets"
                      type="button"
                      disabled={totalAssetsCount === 0}
                      aria-label={
                        totalAssetsCount === 0
                          ? "No assets added"
                          : "View your session assets"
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
                      <span className="cq-480-inline">Assets</span>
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
                          Session Assets
                        </div>
                        <button
                          type="button"
                          onClick={() => setAssetsOpen(false)}
                          aria-label="Close session assets"
                          className="h-5 w-5 cursor-pointer rounded-full inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                        >
                          <CloseIcon size={14} />
                        </button>
                      </div>
                      <div className="shrink-0 h-px mx-3 w-auto bg-[hsl(var(--chat-input-border))]" />
                      <div className="p-0 max-h-56 overflow-auto">
                        <div className="p-3 pt-2 space-y-3">
                          {roiGeometries && roiGeometries.length > 0 && (
                            <div className="mt-2 border border-[hsl(var(--chat-input-border))] p-3 rounded-xl">
                              <h3 className="text-sm font-medium text-foreground/80 mb-2">
                                Region Layers
                              </h3>
                              <div className="space-y-2">
                                {roiGeometries.map((g: any, idx: number) => (
                                  <button
                                    key={g.id ?? idx}
                                    type="button"
                                    onClick={() => {
                                      setAssetsOpen(false);
                                      if (!isArtifactsSidebarOpen) {
                                        toggleArtifactsSidebar();
                                      }
                                      onOpenLayerMap?.();
                                    }}
                                    title={`${g.name || `Region of Interest ${idx + 1}`} · Click to open map`}
                                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md p-2 text-left transition-colors hover:bg-foreground/5"
                                  >
                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1.5">
                                        <span className="text-sm text-foreground font-medium break-words min-w-0">
                                          {g.name || `Region of Interest ${idx + 1}`}
                                        </span>
                                        <div className="flex items-center gap-2">
                                          <span className="text-xs text-muted-foreground px-2 py-1 bg-muted-foreground/10 border border-[hsl(var(--chat-input-border))] rounded whitespace-nowrap shrink-0">
                                            Vector · Polygon
                                          </span>
                                          <span className="text-xs text-muted-foreground px-2 py-1 bg-muted-foreground/10 border border-[hsl(var(--chat-input-border))] rounded whitespace-nowrap shrink-0">
                                            {g.source || "generated"}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                          {uploadedFiles.length > 0 && (
                            <div className="border border-[hsl(var(--chat-input-border))] p-3 rounded-xl">
                              <h3 className="text-sm font-medium text-foreground/80 mb-2">
                                Uploaded Files
                              </h3>
                              <div className="space-y-1.5">
                                {uploadedFiles.map((fname, idx) => (
                                  <div
                                    key={`${fname}-${idx}`}
                                    className="flex items-center justify-between rounded-md p-2 text-sm hover:bg-foreground/5"
                                  >
                                    <span className="truncate font-medium text-foreground">
                                      {fname}
                                    </span>
                                    <span className="text-xs text-muted-foreground px-2 py-0.5 bg-muted-foreground/10 border border-[hsl(var(--chat-input-border))] rounded shrink-0">
                                      File
                                    </span>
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
                    aria-label="Stop generating"
                    title="Stop generating"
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
                    onClick={() => {
                      if (canSend) onSubmit(value.trim());
                    }}
                    aria-label="Send message"
                    className="z-[1000] cursor-pointer disabled:cursor-default"
                  >
                    <div
                      className={`h-8 w-8 rounded-full flex items-center justify-center transition-all ${
                        canSend
                          ? "bg-foreground text-background hover:opacity-85"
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
                    aria-label="Project"
                    className="cursor-pointer flex max-w-52 items-center gap-1.5 rounded-md px-2 py-1 text-xs text-foreground/75 transition-colors hover:bg-[hsl(var(--hover))] hover:text-foreground"
                  >
                    <FolderIcon size={14} strokeWidth={1} className="shrink-0" />
                    <span className="cq-340-inline truncate">
                      {activeProject?.name ?? "Personal Workspace"}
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
                  className="z-[13000] w-72 p-1"
                >
                  {projects.map((p) => {
                    const selected = p.id === activeProject?.id;
                    return (
                      <DropdownMenuItem
                        key={p.id}
                        onClick={() => setActiveProjectId(p.id)}
                        className="flex items-start gap-2 px-2.5 py-1.5 cursor-pointer"
                      >
                        <FolderIcon
                          size={14}
                          strokeWidth={1}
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
                  aria-label="Chat settings"
                  className="cursor-pointer flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-foreground/75 transition-colors hover:bg-[hsl(var(--hover))] hover:text-foreground"
                >
                  <ChatSettingsIcon size={14} strokeWidth={1} />
                  <span className="cq-420-inline">Chat settings</span>
                  <ChevronDownIcon size={12} strokeWidth={1} className="opacity-70" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="bottom"
                align="start"
                className="z-[13000] w-64 p-1"
              >
                <div className="flex items-center justify-between w-full gap-3 px-2 py-1.5 text-sm">
                  <span className="text-sm">Unit system</span>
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
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Integrations Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Integrations"
                  className="cursor-pointer flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-foreground/75 transition-colors hover:bg-[hsl(var(--hover))] hover:text-foreground"
                >
                  <IntegrationsIcon size={14} strokeWidth={1} />
                  <span className="cq-420-inline">Integrations</span>
                  <ChevronDownIcon size={12} strokeWidth={1} className="opacity-70" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="bottom"
                align="start"
                className="z-[13000] w-64 p-1"
              >
                {[
                  { name: "ArcGIS Online", logo: "/vendors-logos/arcgis-online.svg" },
                  { name: "Google Drive", logo: "/vendors-logos/google-drive.svg" },
                  {
                    name: "Microsoft OneDrive",
                    logo: "/vendors-logos/microsoft-onedrive.svg",
                  },
                ].map((vendor) => (
                  <DropdownMenuItem
                    key={vendor.name}
                    onClick={() => router.push("/integrations")}
                    className="flex cursor-pointer items-center gap-2.5 px-2 py-1.5"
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
                    <span className="ml-auto text-xs text-muted-foreground">
                      Connect
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
    </div>
  );
}
