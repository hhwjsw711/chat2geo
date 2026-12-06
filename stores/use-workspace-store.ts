import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface WorkspaceProject {
  id: string;
  name: string;
  description: string;
  icon?: string;
  visibility?: "private" | "shared";
  createdAt?: string;
  updatedAt?: string;
  isSystemDefault?: boolean;
  chats: Array<{
    id: string;
    title: string;
    createdAt?: string;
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

export interface IntegrationStatusItem {
  provider: "arcgis_online" | "google_drive" | "onedrive";
  connected: boolean;
  accountLabel?: string;
  updatedAt?: string;
  oauthReady?: boolean;
}

interface WorkspaceState {
  sidebarWidth: number;
  setSidebarWidth: (width: number) => void;

  projects: WorkspaceProject[];
  projectsHydrated: boolean;
  hydrateProjectsFromServer: () => Promise<void>;
  activeProjectId: string;
  setActiveProjectId: (id: string) => void;
  updateProject: (
    id: string,
    patch: Partial<Pick<WorkspaceProject, "name" | "description" | "icon" | "visibility">>
  ) => Promise<boolean>;
  addProject: (name: string, description: string, icon?: string) => Promise<WorkspaceProject | null>;
  deleteProject: (id: string) => Promise<boolean>;
  upsertProjectChat: (
    projectId: string,
    chat: { id: string; title: string; createdAt?: string; updatedAt?: string }
  ) => void;
  renameProjectChat: (chatId: string, title: string) => Promise<boolean>;
  moveChatsToProject: (chatIds: string[], targetProjectId: string) => Promise<boolean>;
  deleteProjectChatsBulk: (chatIds: string[]) => Promise<boolean>;
  removeProjectChat: (chatId: string) => void;

  integrations: Record<string, IntegrationStatusItem>;
  integrationsHydrated: boolean;
  integrationsLoading: boolean;
  hydrateIntegrationsFromServer: () => Promise<void>;
  setIntegrationState: (
    provider: IntegrationStatusItem["provider"],
    item: IntegrationStatusItem
  ) => void;

  tourOpen: boolean;
  tourStep: number;
  startTour: () => void;
  setTourStep: (step: number) => void;
  closeTour: () => void;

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
    name: "个人工作区",
    description: "首次使用时由系统自动创建的个人工作区。",
    icon: "folder",
    visibility: "private",
    isSystemDefault: true,
    chats: [],
  },
];

const LEGACY_DEFAULT_WORKSPACE_NAME = "Personal Workspace";
const LEGACY_DEFAULT_WORKSPACE_DESC =
  "System-generated personal workspace created on first use.";

function normalizeWorkspaceProject(project: WorkspaceProject): WorkspaceProject {
  const isDefault =
    Boolean(project.isSystemDefault) || project.id === DEFAULT_PROJECTS[0].id;
  const normalizedName =
    isDefault && project.name === LEGACY_DEFAULT_WORKSPACE_NAME
      ? "个人工作区"
      : project.name;
  const normalizedDescription =
    isDefault && project.description === LEGACY_DEFAULT_WORKSPACE_DESC
      ? "首次使用时由系统自动创建的个人工作区。"
      : project.description;
  const normalizedChats = Array.isArray(project.chats)
    ? project.chats.map((c) =>
        c.title === "New Analysis" ? { ...c, title: "新分析" } : c
      )
    : [];
  if (
    normalizedName === project.name &&
    normalizedDescription === project.description &&
    normalizedChats.every((c, i) => c === project.chats?.[i])
  ) {
    return project;
  }
  return {
    ...project,
    name: normalizedName,
    description: normalizedDescription,
    chats: normalizedChats,
  };
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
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
            const normalizedProjects = data.projects.map(normalizeWorkspaceProject);
            const currentActive = get().activeProjectId;
            const stillExists = normalizedProjects.some((p) => p.id === currentActive);
            set({
              projects: normalizedProjects,
              activeProjectId: stillExists ? currentActive : normalizedProjects[0].id,
            });
          }
        } catch {
          // ignore network error during SSR/offline
        } finally {
          set({ projectsHydrated: true });
        }
      },
      activeProjectId: DEFAULT_PROJECTS[0].id,
      setActiveProjectId: (id) => set({ activeProjectId: id }),
      updateProject: async (id, patch) => {
        const previous = get().projects;
        const now = new Date().toISOString();
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === id ? { ...p, ...patch, updatedAt: now } : p
          ),
        }));
        if (typeof window !== "undefined") {
          try {
            const res = await fetch(`/api/v1/projects/${encodeURIComponent(id)}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(patch),
            });
            if (!res.ok) {
              set({ projects: previous });
              return false;
            }
            return true;
          } catch {
            set({ projects: previous });
            return false;
          }
        }
        return true;
      },
      addProject: async (name, description, icon = "folder") => {
        const previous = get().projects;
        const optimisticId =
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `proj-${Date.now()}`;
        const now = new Date().toISOString();
        const next: WorkspaceProject = {
          id: optimisticId,
          name,
          description,
          icon,
          visibility: "private",
          createdAt: now,
          updatedAt: now,
          isSystemDefault: false,
          chats: [],
        };
        set((state) => ({ projects: [...state.projects, next] }));
        if (typeof window !== "undefined") {
          try {
            const res = await fetch("/api/v1/projects", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name, description, icon }),
            });
            if (!res.ok) {
              set({ projects: previous });
              return null;
            }
            const data = (await res.json()) as { project?: WorkspaceProject };
            if (data?.project?.id) {
              const merged: WorkspaceProject = { ...next, ...data.project };
              set((state) => ({
                projects: state.projects.map((p) =>
                  p.id === optimisticId ? merged : p
                ),
                activeProjectId:
                  state.activeProjectId === optimisticId
                    ? data.project!.id
                    : state.activeProjectId,
              }));
              return merged;
            }
            return next;
          } catch {
            set({ projects: previous });
            return null;
          }
        }
        return next;
      },
      deleteProject: async (id) => {
        const previousProjects = get().projects;
        const previousActive = get().activeProjectId;
        const target = previousProjects.find((p) => p.id === id);
        if (!target || target.isSystemDefault) return false;
        const orphanedChats = target.chats ?? [];

        set((state) => {
          const remaining = state.projects.filter(
            (p) => p.id !== id || p.isSystemDefault
          );
          const defaultIdx = remaining.findIndex((p) => p.isSystemDefault);
          const migrateIdx = defaultIdx >= 0 ? defaultIdx : 0;
          const migrated = remaining.map((p, idx) =>
            idx === migrateIdx && orphanedChats.length > 0
              ? {
                  ...p,
                  chats: [
                    ...orphanedChats.filter(
                      (c) => !p.chats.some((existing) => existing.id === c.id)
                    ),
                    ...p.chats,
                  ],
                }
              : p
          );
          return {
            projects: migrated,
            activeProjectId:
              state.activeProjectId === id
                ? migrated[migrateIdx]?.id ?? DEFAULT_PROJECTS[0].id
                : state.activeProjectId,
          };
        });
        if (typeof window !== "undefined") {
          try {
            const res = await fetch(`/api/v1/projects/${encodeURIComponent(id)}`, {
              method: "DELETE",
            });
            if (!res.ok) {
              set({ projects: previousProjects, activeProjectId: previousActive });
              return false;
            }
            return true;
          } catch {
            set({ projects: previousProjects, activeProjectId: previousActive });
            return false;
          }
        }
        return true;
      },
      upsertProjectChat: (projectId, chat) =>
        set((state) => {
          const targetId = state.projects.some((p) => p.id === projectId)
            ? projectId
            : state.projects[0]?.id;
          const now = new Date().toISOString();
          return {
            projects: state.projects.map((p) => {
              if (p.id !== targetId) return p;
              const existing = p.chats.find((c) => c.id === chat.id);
              const entry = {
                id: chat.id,
                title: chat.title,
                createdAt: chat.createdAt ?? existing?.createdAt ?? now,
                updatedAt: chat.updatedAt ?? now,
              };
              return {
                ...p,
                chats: existing
                  ? p.chats.map((c) => (c.id === chat.id ? entry : c))
                  : [entry, ...p.chats],
              };
            }),
          };
        }),
      renameProjectChat: async (chatId, title) => {
        const trimmed = title.trim();
        if (!trimmed) return false;
        const previous = get().projects;
        const now = new Date().toISOString();
        set((state) => ({
          projects: state.projects.map((p) => ({
            ...p,
            chats: p.chats.map((c) =>
              c.id === chatId ? { ...c, title: trimmed, updatedAt: now } : c
            ),
          })),
        }));
        if (typeof window !== "undefined") {
          try {
            const res = await fetch("/api/v1/chats", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ chatId, title: trimmed }),
            });
            if (!res.ok) {
              set({ projects: previous });
              return false;
            }
            return true;
          } catch {
            set({ projects: previous });
            return false;
          }
        }
        return true;
      },
      moveChatsToProject: async (chatIds, targetProjectId) => {
        if (chatIds.length === 0) return false;
        const previous = get().projects;
        const idSet = new Set(chatIds);
        const movedChats: WorkspaceProject["chats"] = [];
        set((state) => {
          const stripped = state.projects.map((p) => {
            const keep: WorkspaceProject["chats"] = [];
            for (const c of p.chats) {
              if (idSet.has(c.id)) {
                movedChats.push(c);
              } else {
                keep.push(c);
              }
            }
            return { ...p, chats: keep };
          });
          return {
            projects: stripped.map((p) =>
              p.id === targetProjectId
                ? { ...p, chats: [...movedChats, ...p.chats] }
                : p
            ),
          };
        });
        if (typeof window !== "undefined") {
          try {
            const res = await fetch("/api/v1/chats", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ chatIds, projectId: targetProjectId }),
            });
            if (!res.ok) {
              set({ projects: previous });
              return false;
            }
            return true;
          } catch {
            set({ projects: previous });
            return false;
          }
        }
        return true;
      },
      deleteProjectChatsBulk: async (chatIds) => {
        if (chatIds.length === 0) return false;
        const previous = get().projects;
        const idSet = new Set(chatIds);
        set((state) => ({
          projects: state.projects.map((p) => ({
            ...p,
            chats: p.chats.filter((c) => !idSet.has(c.id)),
          })),
        }));
        if (typeof window !== "undefined") {
          try {
            const res = await fetch("/api/v1/chats", {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ chatIds }),
            });
            if (!res.ok) {
              set({ projects: previous });
              return false;
            }
            return true;
          } catch {
            set({ projects: previous });
            return false;
          }
        }
        return true;
      },
      removeProjectChat: (chatId) => {
        const previous = get().projects;
        set((state) => ({
          projects: state.projects.map((p) => ({
            ...p,
            chats: p.chats.filter((c) => c.id !== chatId),
          })),
        }));
        if (typeof window !== "undefined") {
          fetch(`/api/v1/chats/${encodeURIComponent(chatId)}/messages`, {
            method: "DELETE",
          })
            .then((res) => {
              if (!res.ok) set({ projects: previous });
            })
            .catch(() => {
              set({ projects: previous });
            });
        }
      },

  integrations: {},
  integrationsHydrated: false,
  integrationsLoading: false,
  hydrateIntegrationsFromServer: async () => {
    if (typeof window === "undefined") return;
    if (get().integrationsLoading) return;
    set({ integrationsLoading: true });
    try {
      const res = await fetch("/api/integrations");
      if (!res.ok) {
        set({ integrationsLoading: false });
        return;
      }
      const data = (await res.json()) as { integrations?: IntegrationStatusItem[] };
      if (Array.isArray(data.integrations)) {
        const map: Record<string, IntegrationStatusItem> = {};
        for (const item of data.integrations) {
          map[item.provider] = item;
        }
        set({
          integrations: map,
          integrationsHydrated: true,
          integrationsLoading: false,
        });
      } else {
        set({ integrationsLoading: false });
      }
    } catch {
      set({ integrationsLoading: false });
    }
  },
  setIntegrationState: (provider, item) =>
    set((state) => ({
      integrations: { ...state.integrations, [provider]: item },
    })),

  tourOpen: false,
  tourStep: 0,
  startTour: () => set({ tourOpen: true, tourStep: 0 }),
  setTourStep: (step) => set({ tourStep: step }),
  closeTour: () => set({ tourOpen: false, tourStep: 0 }),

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
  setIsStudioLayout: (enabled) =>
    set((state) => ({
      isStudioLayout: enabled,
      insightsPanelPercent: enabled
        ? Math.max(47, state.insightsPanelPercent)
        : state.insightsPanelPercent === 47
          ? 45
          : state.insightsPanelPercent,
    })),
  basemapOption: "satellite",
  setBasemapOption: (basemap) => set({ basemapOption: basemap }),
  insightsPanelPercent: 45,
  setInsightsPanelPercent: (percent) =>
    set({ insightsPanelPercent: Math.max(25, Math.min(75, percent)) }),
    }),
    {
      name: "georetina-workspace-prefs",
      partialize: (state) => ({
        unitSystem: state.unitSystem,
        desktopNotifications: state.desktopNotifications,
        useSavedMemory: state.useSavedMemory,
        agentMode: state.agentMode,
        sidebarWidth: state.sidebarWidth,
        basemapOption: state.basemapOption,
        isStudioLayout: state.isStudioLayout,
        insightsPanelPercent: state.insightsPanelPercent,
      }),
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<WorkspaceState>;
        return {
          ...currentState,
          ...persisted,
          projects:
            Array.isArray(persisted.projects) && persisted.projects.length > 0
              ? persisted.projects.map(normalizeWorkspaceProject)
              : currentState.projects,
        };
      },
      onRehydrateStorage: () => (state) => {
        if (state && typeof document !== "undefined") {
          const clamped = Math.max(208, Math.min(384, Math.round(state.sidebarWidth || 208)));
          document.documentElement.style.setProperty("--sidebar-expanded-width", `${clamped}px`);
        }
      },
    }
  )
);
