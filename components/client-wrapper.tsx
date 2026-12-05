"use client";

import React from "react";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "sonner";
import ToastMessage from "@/features/ui/toast-message";
import MainSidebar from "@/components/main-sidebar/main-sidebar";
import ClientHydrator, {
  type ClientUserProfile,
} from "@/components/client-hydrator";
import SettingsModal from "@/components/settings/settings-modal";
import EditProjectModal from "@/components/projects/edit-project-modal";
import CommandPalette from "@/components/workspace/command-palette";

export default function ClientWrapper({
  userProfile,
  children,
}: {
  userProfile: ClientUserProfile | null;
  children: React.ReactNode;
}) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <ClientHydrator userProfile={userProfile} />
      <Toaster position="bottom-right" richColors closeButton />
      <ToastMessage />
      <SettingsModal />
      <EditProjectModal />
      <CommandPalette />

      <MainSidebar />
      {children}
    </ThemeProvider>
  );
}
