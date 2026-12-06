"use client";

import React, { useEffect, useRef, useState } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import StudioRibbon, { StudioMapActions } from "./studio-ribbon";
import StudioContentsPane from "./studio-contents-pane";
import StudioMapCanvas from "./studio-map-canvas";
import StudioDockPane from "./studio-dock-pane";
import StudioAssetsLibraryModal from "./studio-assets-library-modal";
import { useStudioStore } from "@/stores/use-studio-store";

interface StudioWorkbenchProps {
  mode: "full" | "embedded";
}

export default function StudioWorkbench({ mode }: StudioWorkbenchProps) {
  const mapActionsRef = useRef<StudioMapActions | null>(null);
  const [copiedCoords, setCopiedCoords] = useState(false);

  const compactLayout = useStudioStore((s) => s.compactLayout);
  const contentsOpen = useStudioStore((s) => s.contentsOpen);
  const dockOpen = useStudioStore((s) => s.dockOpen);
  const contentsWidthPct = useStudioStore((s) => s.contentsWidthPct);
  const dockWidthPct = useStudioStore((s) => s.dockWidthPct);
  const setCompactLayout = useStudioStore((s) => s.setCompactLayout);
  const resetLayout = useStudioStore((s) => s.resetLayout);

  const pointerCoords = useStudioStore((s) => s.pointerCoords);
  const scaleText = useStudioStore((s) => s.scaleText);
  const crsText = useStudioStore((s) => s.crsText);

  useEffect(() => {
    resetLayout(mode);
  }, [mode, resetLayout]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let targetWin: Window = window;
    let query = "(max-width: 767px)";
    if (mode === "embedded") {
      try {
        if (window.top && window.top !== window) {
          void window.top.innerWidth;
          targetWin = window.top;
          query = "(max-width: 767px)";
        } else {
          query = "(max-width: 479px)";
        }
      } catch {
        setCompactLayout(false);
        return;
      }
    }
    const mq = targetWin.matchMedia(query);
    const sync = () => setCompactLayout(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [mode, setCompactLayout]);

  const handleCopyCoords = () => {
    if (!pointerCoords) return;
    const text = `${pointerCoords.lat.toFixed(5)}, ${pointerCoords.lng.toFixed(5)}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedCoords(true);
    setTimeout(() => setCopiedCoords(false), 1200);
  };

  const defaultContents = `${Math.round(contentsWidthPct || 20)}%`;
  const defaultDock = `${Math.round(dockWidthPct || 26)}%`;

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-background text-foreground">
      {/* Top 3-tab Ribbon */}
      <StudioRibbon mode={mode} mapActionsRef={mapActionsRef} />

      {/* Main Workspace: single Group keeps StudioMapCanvas mounted across compact/desktop transitions */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <Group orientation="horizontal" className="h-full w-full">
          {!compactLayout && contentsOpen && (
            <>
              <Panel
                id="contents"
                defaultSize={defaultContents}
                minSize="12%"
                maxSize="35%"
                className="min-w-0 overflow-hidden"
              >
                <StudioContentsPane mapActionsRef={mapActionsRef} />
              </Panel>
              <Separator
                aria-label="调整图层目录宽度"
                className="relative flex w-1 shrink-0 cursor-col-resize items-center justify-center bg-transparent after:absolute after:inset-y-0 after:left-[2px] after:w-px after:bg-border after:transition-colors hover:after:bg-foreground/30 data-[separator=active]:after:bg-foreground/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </>
          )}

          <Panel
            id="map"
            key="map"
            minSize="25%"
            className="min-w-0 overflow-hidden"
          >
            <StudioMapCanvas mapActionsRef={mapActionsRef} />
          </Panel>

          {!compactLayout && dockOpen && (
            <>
              <Separator
                aria-label="调整工具面板宽度"
                className="relative flex w-1 shrink-0 cursor-col-resize items-center justify-center bg-transparent after:absolute after:inset-y-0 after:left-[1px] after:w-px after:bg-border after:transition-colors hover:after:bg-foreground/30 data-[separator=active]:after:bg-foreground/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
              <Panel
                id="dock"
                defaultSize={defaultDock}
                minSize="16%"
                maxSize="48%"
                className="min-w-0 overflow-hidden"
              >
                <StudioDockPane mapActionsRef={mapActionsRef} />
              </Panel>
            </>
          )}
        </Group>

        {compactLayout && contentsOpen && !dockOpen && (
          <div className="absolute inset-0 z-20 min-w-0 overflow-hidden bg-background">
            <StudioContentsPane mapActionsRef={mapActionsRef} />
          </div>
        )}
        {compactLayout && dockOpen && (
          <div className="absolute inset-0 z-20 min-w-0 overflow-hidden bg-background">
            <StudioDockPane mapActionsRef={mapActionsRef} />
          </div>
        )}
      </div>

      {/* Bottom Status Bar (h-6 = 24px, verbatim from 11-studio.html) */}
      <footer className="flex h-6 shrink-0 items-center overflow-x-auto whitespace-nowrap border-t border-border bg-muted/50 px-1 text-xs text-muted-foreground tabular-nums">
        <button
          type="button"
          onClick={handleCopyCoords}
          className="h-5 shrink-0 sm:min-w-[184px] cursor-pointer whitespace-nowrap rounded-full px-2 text-left text-foreground outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring"
        >
          {copiedCoords ? (
            <span className="text-foreground">已复制坐标</span>
          ) : pointerCoords ? (
            <span>
              {pointerCoords.lat.toFixed(4)}°, {pointerCoords.lng.toFixed(4)}°
            </span>
          ) : (
            <span className="text-muted-foreground">
              移动指针至地图上查看坐标
            </span>
          )}
        </button>

        <span aria-hidden="true" className="mx-0.5 h-3.5 w-px shrink-0 bg-border" />

        <span
          tabIndex={0}
          className="flex h-5 shrink-0 items-center whitespace-nowrap rounded-full px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {scaleText}
        </span>

        <span aria-hidden="true" className="mx-0.5 h-3.5 w-px shrink-0 bg-border" />

        <span
          tabIndex={0}
          className="flex h-5 shrink-0 items-center whitespace-nowrap rounded-full px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {crsText}
        </span>
      </footer>

      {/* Assets Library Modal */}
      <StudioAssetsLibraryModal mapActionsRef={mapActionsRef} />
    </div>
  );
}
