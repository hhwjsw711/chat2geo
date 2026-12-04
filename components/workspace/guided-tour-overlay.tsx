"use client";

import React, { useEffect, useState } from "react";
import { useWorkspaceStore } from "@/stores/use-workspace-store";
import { CloseIcon } from "@/components/icons/georetina-icons";

interface TourStepDef {
  selector: string;
  title: string;
  description: string;
}

const TOUR_STEPS: TourStepDef[] = [
  {
    selector: "#tour-chat-input-editor",
    title: "Ask Any Geospatial Question",
    description:
      "Describe a location, date window, or hazard. Type '@' to reference saved ROIs or uploaded files, and '/' for quick commands like /compose_insights.",
  },
  {
    selector: "#tour-chat-add-resources",
    title: "Attach ROIs, Files & Project Assets",
    description:
      "Upload GeoJSON, CSV, or GeoTIFF layers from your device, draw a custom Region of Interest on the map, or pick reusable assets from your Asset Library.",
  },
  {
    selector: "#tour-chat-agent-mode",
    title: "Choose Agent Mode & Session Controls",
    description:
      "Switch between fast Core analysis and deep multi-step workflows, inspect active Session Assets, or adjust Metric/Imperial units and integrations below.",
  },
  {
    selector: "#tour-open-insights-viewer, [data-tour='insights-panel']",
    title: "Inspect Live Maps, 3D Terrain & Reports",
    description:
      "Open the Insights Viewer to explore satellite overlays, tilt into interactive 3D terrain, draw ROIs, inspect attribute tables, measure distances, or share reports.",
  },
];

export default function GuidedTourOverlay() {
  const tourOpen = useWorkspaceStore((s) => s.tourOpen);
  const tourStep = useWorkspaceStore((s) => s.tourStep);
  const setTourStep = useWorkspaceStore((s) => s.setTourStep);
  const closeTour = useWorkspaceStore((s) => s.closeTour);

  const [rect, setRect] = useState<DOMRect | null>(null);

  const current = TOUR_STEPS[tourStep] ?? TOUR_STEPS[0];

  useEffect(() => {
    if (!tourOpen) return;

    const updateTarget = () => {
      const el = document.querySelector(current.selector);
      if (el) {
        setRect(el.getBoundingClientRect());
      } else {
        setRect(null);
      }
    };

    updateTarget();
    window.addEventListener("resize", updateTarget);
    window.addEventListener("scroll", updateTarget, true);
    return () => {
      window.removeEventListener("resize", updateTarget);
      window.removeEventListener("scroll", updateTarget, true);
    };
  }, [tourOpen, current.selector]);

  useEffect(() => {
    if (!tourOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeTour();
      if (e.key === "ArrowRight") {
        if (tourStep < TOUR_STEPS.length - 1) setTourStep(tourStep + 1);
        else closeTour();
      }
      if (e.key === "ArrowLeft" && tourStep > 0) {
        setTourStep(tourStep - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tourOpen, tourStep, setTourStep, closeTour]);

  if (!tourOpen) return null;

  const isLast = tourStep >= TOUR_STEPS.length - 1;
  const cardWidth = 340;
  let cardTop = 140;
  let cardLeft = Math.max(16, (typeof window !== "undefined" ? window.innerWidth : 1024) / 2 - cardWidth / 2);

  if (rect && typeof window !== "undefined") {
    const preferBelow = rect.bottom + 18 + 210 < window.innerHeight;
    cardTop = preferBelow
      ? Math.max(16, rect.bottom + 14)
      : Math.max(16, rect.top - 210);
    cardLeft = Math.min(
      Math.max(16, rect.left + rect.width / 2 - cardWidth / 2),
      window.innerWidth - cardWidth - 16
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="GeoRetina Guided Tour"
      className="fixed inset-0 z-[14000]"
    >
      {/* Dimmed backdrop */}
      <div
        onClick={closeTour}
        className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
      />

      {/* Target spotlight ring */}
      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-xl border-2 border-emerald-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)] transition-all duration-200"
          style={{
            top: Math.max(4, rect.top - 6),
            left: Math.max(4, rect.left - 6),
            width: rect.width + 12,
            height: rect.height + 12,
          }}
        />
      )}

      {/* Popover card */}
      <div
        className="fixed z-10 rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-2xl transition-all duration-200"
        style={{ top: cardTop, left: cardLeft, width: cardWidth }}
      >
        <div className="mb-2 flex items-start justify-between gap-2">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Step {tourStep + 1} of {TOUR_STEPS.length}
            </span>
            <h3 className="mt-0.5 text-sm font-semibold text-foreground">
              {current.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={closeTour}
            aria-label="Close tour"
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <CloseIcon size={14} />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          {current.description}
        </p>

        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {TOUR_STEPS.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === tourStep
                    ? "w-4 bg-emerald-500"
                    : "w-1.5 bg-foreground/20"
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {tourStep > 0 && (
              <button
                type="button"
                onClick={() => setTourStep(tourStep - 1)}
                className="h-8 cursor-pointer rounded-md border border-border px-2.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                Back
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) closeTour();
                else setTourStep(tourStep + 1);
              }}
              className="btn-gradient h-8 cursor-pointer rounded-full px-3.5 text-xs font-medium text-background"
            >
              {isLast ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
