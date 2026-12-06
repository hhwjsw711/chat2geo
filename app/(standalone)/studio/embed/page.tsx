"use client";

import React, { useEffect } from "react";
import StudioWorkbench from "@/components/studio/studio-workbench";
import { useStudioStore, type StudioLayer } from "@/stores/use-studio-store";

export default function StudioEmbedPage() {
  const addLayer = useStudioStore((s) => s.addLayer);
  const setBasemap = useStudioStore((s) => s.setBasemap);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as
        | {
            type?: string;
            layer?: StudioLayer;
            layers?: StudioLayer[];
            basemap?: "satellite" | "roadmap" | "hybrid";
          }
        | undefined;
      if (!data || typeof data !== "object") return;
      if (data.type === "studio:add-layer" && data.layer) {
        addLayer(data.layer);
      } else if (data.type === "studio:sync-layers" && Array.isArray(data.layers)) {
        const currentIds = new Set(useStudioStore.getState().layers.map((l) => l.id));
        for (const layer of data.layers) {
          if (!currentIds.has(layer.id)) {
            addLayer(layer);
          }
        }
        if (data.layers.length > 0 && !useStudioStore.getState().compactLayout) {
          useStudioStore.getState().setContentsOpen(true);
        }
      } else if (data.type === "studio:set-basemap" && data.basemap) {
        setBasemap(data.basemap);
      }
    };
    window.addEventListener("message", onMessage);
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: "studio:ready" }, window.location.origin);
    }
    return () => window.removeEventListener("message", onMessage);
  }, [addLayer, setBasemap]);

  return (
    <div className="h-dvh w-screen overflow-hidden bg-background text-foreground">
      <StudioWorkbench mode="embedded" />
    </div>
  );
}
