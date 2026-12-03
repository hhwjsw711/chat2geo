import { create } from "zustand";

export enum Pages {
  NewChat = "/",
  ChatHistory = "chat-history",
  Projects = "projects",
  Studio = "studio",
  Tasks = "tasks",
  KnowledgeBase = "knowledge-base",
  Integrations = "integrations",
  UsagePlan = "usage",
  ApiKeys = "api-keys",
  BillingRenew = "billing/renew",
  BuildCenter = "build-center",
  DraftedReports = "drafted-reports",
  Profile = "profile",
  Settings = "settings",
}

interface SidebarButtonStoreState {
  pageToOpen: Pages | null;
  setPageToOpen: (page: Pages | null) => void;
}

const useSidebarButtonStores = create<SidebarButtonStoreState>((set) => ({
  pageToOpen: null,
  setPageToOpen: (page) => set({ pageToOpen: page }),
}));

export default useSidebarButtonStores;
