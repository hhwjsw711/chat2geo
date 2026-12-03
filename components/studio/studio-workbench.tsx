"use client";

import React, { useEffect, useRef, useState } from "react";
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
  const containerRef = useRef<HTMLDivElement>(null);
  const mapActionsRef = useRef<StudioMapActions | null>(null);
  const draggingRef = useRef<"contents" | "dock" | null>(null);

  const [draggingHandle, setDraggingHandle] = useState<"contents" | "dock" | null>(
    null
  );
  const [copiedCoords, setCopiedCoords] = useState(false);

  const contentsOpen = useStudioStore((s) => s.contentsOpen);
  const dockOpen = useStudioStore((s) => s.dockOpen);
  const contentsWidthPct = useStudioStore((s) => s.contentsWidthPct);
  const dockWidthPct = useStudioStore((s) => s.dockWidthPct);
  const setContentsWidthPct = useStudioStore((s) => s.setContentsWidthPct);
  const setDockWidthPct = useStudioStore((s) => s.setDockWidthPct);
  const resetLayout = useStudioStore((s) => s.resetLayout);

  const pointerCoords = useStudioStore((s) => s.pointerCoords);
  const scaleText = useStudioStore((s) => s.scaleText);
  const crsText = useStudioStore((s) => s.crsText);

  // Sync default pane layout for full vs embedded mode on mount
  useEffect(() => {
    resetLayout(mode);
  }, [mode, resetLayout]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!draggingRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;

      if (draggingRef.current === "contents") {
        const pct = ((e.clientX - rect.left) / rect.width) * 100;
        setContentsWidthPct(pct);
      } else if (draggingRef.current === "dock") {
        const pct = ((rect.right - e.clientX) / rect.width) * 100;
        setDockWidthPct(pct);
      }
    };

    const onPointerUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = null;
      setDraggingHandle(null);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [setContentsWidthPct, setDockWidthPct]);

  const startResize = (which: "contents" | "dock") => (e: React.PointerEvent) => {
    e.preventDefault();
    draggingRef.current = which;
    setDraggingHandle(which);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  const activeContentsPct = contentsOpen ? contentsWidthPct : 0;
  const activeDockPct = dockOpen ? dockWidthPct : 0;
  const mapPct = Math.max(20, 100 - activeContentsPct - activeDockPct);

  const handleCopyCoords = () => {
    if (!pointerCoords) return;
    const text = `${pointerCoords.lat.toFixed(5)}, ${pointerCoords.lng.toFixed(5)}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedCoords(true);
    setTimeout(() => setCopiedCoords(false), 1200);
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-background text-foreground">
      {/* Top 3-tab Ribbon */}
      <StudioRibbon mode={mode} mapActionsRef={mapActionsRef} />

      {/* Main 3-pane Resizable Workspace */}
      <div
        ref={containerRef}
        className="flex min-h-0 flex-1 overflow-hidden"
        style={{ display: "flex", flexDirection: "row", width: "100%" }}
      >
        {/* Left Contents Pane */}
        {contentsOpen && (
          <>
            <div
              id="contents"
              data-panel=""
              data-panel-id="contents"
              style={{ flex: `${activeContentsPct} 1 0px`, overflow: "hidden" }}
            >
              <StudioContentsPane mapActionsRef={mapActionsRef} />
            </div>

            {/* Contents Resize Handle */}
            <div
              role="separator"
              tabIndex={0}
              aria-label="Resize the Contents pane"
              aria-controls="contents"
              aria-valuemin={12}
              aria-valuemax={35}
              aria-valuenow={Math.round(activeContentsPct)}
              data-resize-handle-state={
                draggingHandle === "contents" ? "drag" : "inactive"
              }
              onPointerDown={startResize("contents")}
              className="relative flex w-1 shrink-0 cursor-col-resize items-center justify-center bg-transparent after:absolute after:inset-y-0 after:left-1/2 after:w-px after:-translate-x-1/2 after:bg-border after:transition-colors hover:after:bg-foreground/30 data-[resize-handle-state=drag]:after:bg-foreground/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              style={{ touchAction: "none", userSelect: "none" }}
            />
          </>
        )}

        {/* Center Map Pane */}
        <div
          id="map"
          data-panel=""
          data-panel-id="map"
          style={{ flex: `${mapPct} 1 0px`, overflow: "hidden" }}
        >
          <StudioMapCanvas mapActionsRef={mapActionsRef} />
        </div>

        {/* Right Geoprocessing / Jobs Dock */}
        {dockOpen && (
          <>
            {/* Dock Resize Handle */}
            <div
              role="separator"
              tabIndex={0}
              aria-label="Resize the dock"
              aria-controls="dock"
              aria-valuemin={16}
              aria-valuemax={48}
              aria-valuenow={Math.round(activeDockPct)}
              data-resize-handle-state={
                draggingHandle === "dock" ? "drag" : "inactive"
              }
              onPointerDown={startResize("dock")}
              className="relative flex w-1 shrink-0 cursor-col-resize items-center justify-center bg-transparent after:absolute after:inset-y-0 after:left-1/2 after:w-px after:-translate-x-1/2 after:bg-border after:transition-colors hover:after:bg-foreground/30 data-[resize-handle-state=drag]:after:bg-foreground/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              style={{ touchAction: "none", userSelect: "none" }}
            />

            <div
              id="dock"
              data-panel=""
              data-panel-id="dock"
              style={{ flex: `${activeDockPct} 1 0px`, overflow: "hidden" }}
            >
              <StudioDockPane mapActionsRef={mapActionsRef} />
            </div>
          </>
        )}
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
