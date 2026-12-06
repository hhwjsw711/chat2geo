"use client";

import React, { useEffect, useRef } from "react";
import { useStudioStore } from "@/stores/use-studio-store";

export default function EmbeddedStudioFrame() {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const studioLayers = useStudioStore((s) => s.layers);

  useEffect(() => {
    const pushLayers = () => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      win.postMessage(
        { type: "studio:sync-layers", layers: useStudioStore.getState().layers },
        window.location.origin
      );
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string } | undefined;
      if (data?.type === "studio:ready") {
        pushLayers();
      }
    };

    window.addEventListener("message", onMessage);
    pushLayers();
    return () => window.removeEventListener("message", onMessage);
  }, [studioLayers]);

  return (
    <iframe
      ref={iframeRef}
      src="/studio/embed"
      title="Chat2Geo 空间工作室"
      className="h-full w-full border-0 bg-background"
      allow="clipboard-read; clipboard-write"
    />
  );
}
