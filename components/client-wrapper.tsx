"use client";

import React from "react";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "react-hot-toast";
import ToastMessage from "@/features/ui/toast-message";
import MainSidebar from "@/components/main-sidebar/main-sidebar";
import ClientHydrator, {
  type ClientUserProfile,
} from "@/components/client-hydrator";
import SettingsModal from "@/components/settings/settings-modal";
import EditProjectModal from "@/components/projects/edit-project-modal";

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
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
    >
      <ClientHydrator userProfile={userProfile} />
      <Toaster />
      <ToastMessage />
      <SettingsModal />
      <EditProjectModal />

      <MainSidebar />
      {children}
    </ThemeProvider>
  );
}
