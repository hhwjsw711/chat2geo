"use client";

import { useEffect, useRef } from "react";
import { driver, type DriveStep, type Driver } from "driver.js";
import "driver.js/dist/driver.css";
import { useWorkspaceStore } from "@/stores/use-workspace-store";

const TOUR_STEPS: DriveStep[] = [
  {
    element: "#tour-chat-input-editor",
    popover: {
      title: "Ask Any Geospatial Question",
      description:
        "Describe a location, date window, or hazard. Type '@' to reference saved ROIs or uploaded files, and '/' for quick commands like /compose_insights.",
      side: "top",
      align: "center",
    },
  },
  {
    element: "#tour-chat-add-resources",
    popover: {
      title: "Attach ROIs, Files & Project Assets",
      description:
        "Upload GeoJSON, CSV, or GeoTIFF layers from your device, draw a custom Region of Interest on the map, or pick reusable assets from your Asset Library.",
      side: "top",
      align: "start",
    },
  },
  {
    element: "#tour-chat-agent-mode",
    popover: {
      title: "Choose Agent Mode & Session Controls",
      description:
        "Switch between fast Core analysis and deep multi-step workflows, inspect active Session Assets, or adjust Metric/Imperial units and integrations below.",
      side: "top",
      align: "start",
    },
  },
  {
    element: "#tour-open-insights-viewer, [data-tour='insights-panel']",
    popover: {
      title: "Inspect Live Maps, 3D Terrain & Reports",
      description:
        "Open the Insights Viewer to explore satellite overlays, tilt into interactive 3D terrain, draw ROIs, inspect attribute tables, measure distances, or share reports.",
      side: "left",
      align: "center",
    },
  },
];

export default function GuidedTourOverlay() {
  const tourOpen = useWorkspaceStore((s) => s.tourOpen);
  const tourStep = useWorkspaceStore((s) => s.tourStep);
  const setTourStep = useWorkspaceStore((s) => s.setTourStep);
  const closeTour = useWorkspaceStore((s) => s.closeTour);

  const driverRef = useRef<Driver | null>(null);

  useEffect(() => {
    if (!tourOpen) {
      if (driverRef.current?.isActive()) {
        driverRef.current.destroy();
      }
      driverRef.current = null;
      return;
    }

    const activeSteps: DriveStep[] = TOUR_STEPS.map((step) => {
      const selector = typeof step.element === "string" ? step.element : undefined;
      const found = selector ? document.querySelector(selector) : null;
      return found ? step : { popover: step.popover };
    });

    const instance = driver({
      showProgress: true,
      animate: true,
      allowClose: true,
      overlayOpacity: 0.45,
      stagePadding: 8,
      stageRadius: 12,
      nextBtnText: "Next",
      prevBtnText: "Back",
      doneBtnText: "Done",
      steps: activeSteps,
      onHighlighted: (_el, _step, opts) => {
        const idx = opts.state.activeIndex;
        if (typeof idx === "number") {
          setTourStep(idx);
        }
      },
      onDestroyed: () => {
        driverRef.current = null;
        closeTour();
      },
    });

    driverRef.current = instance;
    instance.drive(Math.min(tourStep, activeSteps.length - 1));

    return () => {
      if (instance.isActive()) {
        instance.destroy();
      }
      driverRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourOpen]);

  return null;
}
