import { create } from "zustand";

export interface WorkspaceProject {
  id: string;
  name: string;
  description: string;
  visibility?: "private" | "shared";
  createdAt?: string;
  updatedAt?: string;
  isSystemDefault?: boolean;
  chats: Array<{
    id: string;
    title: string;
    updatedAt: string;
  }>;
}

export type SettingsTabId =
  | "account"
  | "security"
  | "general"
  | "memory"
  | "connected-apps"
  | "help"
  | "about";

export type BasemapOption = "satellite" | "roadmap" | "hybrid";

interface WorkspaceState {
  sidebarWidth: number;
  setSidebarWidth: (width: number) => void;

  projects: WorkspaceProject[];
  projectsHydrated: boolean;
  hydrateProjectsFromServer: () => Promise<void>;
  activeProjectId: string;
  setActiveProjectId: (id: string) => void;
  updateProject: (id: string, patch: Partial<Pick<WorkspaceProject, "name" | "description">>) => void;
  addProject: (name: string, description: string) => WorkspaceProject;
  deleteProject: (id: string) => void;
  upsertProjectChat: (projectId: string, chat: { id: string; title: string; updatedAt?: string }) => void;
  removeProjectChat: (chatId: string) => void;

  agentMode: "core" | "super";
  setAgentMode: (mode: "core" | "super") => void;

  unitSystem: "metric" | "imperial";
  setUnitSystem: (unit: "metric" | "imperial") => void;

  desktopNotifications: boolean;
  setDesktopNotifications: (enabled: boolean) => void;

  useSavedMemory: boolean;
  setUseSavedMemory: (enabled: boolean) => void;

  isSettingsOpen: boolean;
  settingsTab: SettingsTabId;
  openSettings: (tab?: SettingsTabId) => void;
  closeSettings: () => void;
  setSettingsTab: (tab: SettingsTabId) => void;

  editingProjectId: string | null;
  setEditingProjectId: (id: string | null) => void;

  insightsTab: "map" | "3d" | "report";
  setInsightsTab: (tab: "map" | "3d" | "report") => void;
  isStudioLayout: boolean;
  setIsStudioLayout: (enabled: boolean) => void;
  basemapOption: BasemapOption;
  setBasemapOption: (basemap: BasemapOption) => void;
  insightsPanelPercent: number;
  setInsightsPanelPercent: (percent: number) => void;
}

const DEFAULT_PROJECTS: WorkspaceProject[] = [
  {
    id: "56302d00-5ebb-425b-a602-954d052f7573",
    name: "Personal Workspace",
    description: "System-generated personal workspace created on first use.",
    visibility: "private",
    createdAt: "2026-12-03T10:39:00",
    updatedAt: "2026-12-03T10:39:00",
    isSystemDefault: true,
    chats: [],
  },
];

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  sidebarWidth: 208,
  setSidebarWidth: (width) => {
    const clamped = Math.max(208, Math.min(384, Math.round(width)));
    if (typeof document !== "undefined") {
      document.documentElement.style.setProperty("--sidebar-expanded-width", `${clamped}px`);
    }
    set({ sidebarWidth: clamped });
  },

  projects: DEFAULT_PROJECTS,
  projectsHydrated: false,
  hydrateProjectsFromServer: async () => {
    if (typeof window === "undefined") return;
    try {
      const res = await fetch("/api/v1/projects");
      if (!res.ok) return;
      const data = (await res.json()) as { projects?: WorkspaceProject[] };
      if (Array.isArray(data.projects) && data.projects.length > 0) {
        const currentActive = get().activeProjectId;
        const stillExists = data.projects.some((p) => p.id === currentActive);
        set({
          projects: data.projects,
          projectsHydrated: true,
          activeProjectId: stillExists ? currentActive : data.projects[0].id,
        });
      }
    } catch {
      // ignore network error during SSR/offline
    }
  },
  activeProjectId: DEFAULT_PROJECTS[0].id,
  setActiveProjectId: (id) => set({ activeProjectId: id }),
  updateProject: (id, patch) => {
    set((state) => ({
      projects: state.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
    if (typeof window !== "undefined") {
      fetch(`/api/v1/projects/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }).catch(() => {});
    }
  },
  addProject: (name, description) => {
    const optimisticId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `proj-${Date.now()}`;
    const now = new Date().toISOString();
    const next: WorkspaceProject = {
      id: optimisticId,
      name,
      description,
      visibility: "private",
      createdAt: now,
      updatedAt: now,
      isSystemDefault: false,
      chats: [],
    };
    set((state) => ({ projects: [...state.projects, next] }));
    if (typeof window !== "undefined") {
      fetch("/api/v1/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.project?.id) {
            set((state) => ({
              projects: state.projects.map((p) =>
                p.id === optimisticId ? { ...p, ...data.project } : p
              ),
              activeProjectId:
                state.activeProjectId === optimisticId
                  ? data.project.id
                  : state.activeProjectId,
            }));
          }
        })
        .catch(() => {});
    }
    return next;
  },
  deleteProject: (id) => {
    set((state) => {
      const remaining = state.projects.filter((p) => p.id !== id || p.isSystemDefault);
      return {
        projects: remaining,
        activeProjectId:
          state.activeProjectId === id ? remaining[0]?.id ?? DEFAULT_PROJECTS[0].id : state.activeProjectId,
      };
    });
    if (typeof window !== "undefined") {
      fetch(`/api/v1/projects/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }).catch(() => {});
    }
  },
  upsertProjectChat: (projectId, chat) =>
    set((state) => {
      const targetId = state.projects.some((p) => p.id === projectId)
        ? projectId
        : state.projects[0]?.id;
      return {
        projects: state.projects.map((p) => {
          if (p.id !== targetId) return p;
          const exists = p.chats.some((c) => c.id === chat.id);
          const entry = {
            id: chat.id,
            title: chat.title,
            updatedAt: chat.updatedAt ?? new Date().toISOString(),
          };
          return {
            ...p,
            chats: exists
              ? p.chats.map((c) => (c.id === chat.id ? entry : c))
              : [entry, ...p.chats],
          };
        }),
      };
    }),
  removeProjectChat: (chatId) => {
    set((state) => ({
      projects: state.projects.map((p) => ({
        ...p,
        chats: p.chats.filter((c) => c.id !== chatId),
      })),
    }));
    if (typeof window !== "undefined") {
      fetch(`/api/v1/chats/${encodeURIComponent(chatId)}/messages`, {
        method: "DELETE",
      }).catch(() => {});
    }
  },

  agentMode: "core",
  setAgentMode: (mode) => set({ agentMode: mode }),

  unitSystem: "metric",
  setUnitSystem: (unit) => set({ unitSystem: unit }),

  desktopNotifications: false,
  setDesktopNotifications: (enabled) => set({ desktopNotifications: enabled }),

  useSavedMemory: false,
  setUseSavedMemory: (enabled) => set({ useSavedMemory: enabled }),

  isSettingsOpen: false,
  settingsTab: "account",
  openSettings: (tab = "account") => set({ isSettingsOpen: true, settingsTab: tab }),
  closeSettings: () => set({ isSettingsOpen: false }),
  setSettingsTab: (tab) => set({ settingsTab: tab }),

  editingProjectId: null,
  setEditingProjectId: (id) => set({ editingProjectId: id }),

  insightsTab: "map",
  setInsightsTab: (tab) => set({ insightsTab: tab }),
  isStudioLayout: false,
  setIsStudioLayout: (enabled) => set({ isStudioLayout: enabled }),
  basemapOption: "satellite",
  setBasemapOption: (basemap) => set({ basemapOption: basemap }),
  insightsPanelPercent: 45,
  setInsightsPanelPercent: (percent) =>
    set({ insightsPanelPercent: Math.max(25, Math.min(75, percent)) }),
}));
