"use client";

import React from "react";
import { useButtonsStore } from "@/stores/use-buttons-store";
import StudioWorkbench from "@/components/studio/studio-workbench";

export default function StudioPage() {
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);

  return (
    <div
      className="relative flex h-dvh min-w-0 flex-col overflow-hidden bg-background text-foreground transition-[margin] duration-300"
      style={{
        marginLeft: isSidebarCollapsed
          ? "var(--sidebar-collapsed-width)"
          : "var(--sidebar-expanded-width)",
      }}
    >
      <StudioWorkbench mode="full" />
    </div>
  );
}
