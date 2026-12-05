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

  const contentsOpen = useStudioStore((s) => s.contentsOpen);
  const dockOpen = useStudioStore((s) => s.dockOpen);
  const contentsWidthPct = useStudioStore((s) => s.contentsWidthPct);
  const dockWidthPct = useStudioStore((s) => s.dockWidthPct);
  const resetLayout = useStudioStore((s) => s.resetLayout);

  const pointerCoords = useStudioStore((s) => s.pointerCoords);
  const scaleText = useStudioStore((s) => s.scaleText);
  const crsText = useStudioStore((s) => s.crsText);

  useEffect(() => {
    resetLayout(mode);
  }, [mode, resetLayout]);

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

      {/* Main 3-pane Resizable Workspace powered by react-resizable-panels */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Group orientation="horizontal" className="h-full w-full">
          {contentsOpen && (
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
                aria-label="Resize the Contents pane"
                className="relative flex w-1 shrink-0 cursor-col-resize items-center justify-center bg-transparent after:absolute after:inset-y-0 after:left-[2px] after:w-px after:bg-border after:transition-colors hover:after:bg-foreground/30 data-[separator=active]:after:bg-foreground/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </>
          )}

          <Panel id="map" minSize="25%" className="min-w-0 overflow-hidden">
            <StudioMapCanvas mapActionsRef={mapActionsRef} />
          </Panel>

          {dockOpen && (
            <>
              <Separator
                aria-label="Resize the dock"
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
      </div>

      {/* Bottom Status Bar (h-6 = 24px, verbatim from 11-studio.html) */}
      <footer className="flex h-6 shrink-0 items-center border-t border-border bg-muted/50 px-1 text-xs text-muted-foreground tabular-nums">
        <button
          type="button"
          onClick={handleCopyCoords}
          className="h-5 min-w-[184px] cursor-pointer rounded-full px-2 text-left text-foreground outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring"
        >
          {copiedCoords ? (
            <span className="text-foreground">Copied coordinates</span>
          ) : pointerCoords ? (
            <span>
              {pointerCoords.lat.toFixed(4)}°, {pointerCoords.lng.toFixed(4)}°
            </span>
          ) : (
            <span className="text-muted-foreground">
              Move the pointer over the map
            </span>
          )}
        </button>

        <span aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-border" />

        <span
          tabIndex={0}
          className="flex h-5 items-center rounded-full px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {scaleText}
        </span>

        <span aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-border" />

        <span
          tabIndex={0}
          className="flex h-5 items-center rounded-full px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {crsText}
        </span>
      </footer>

      {/* Assets Library Modal */}
      <StudioAssetsLibraryModal mapActionsRef={mapActionsRef} />
    </div>
  );
}
