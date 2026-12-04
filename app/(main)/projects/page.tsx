"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  MoreVerticalIcon,
  NewChatIcon,
  PencilEditIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
} from "@/components/icons/georetina-icons";
import {
  PROJECT_ICON_OPTIONS,
  ProjectIcon,
} from "@/components/projects/project-icon";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useButtonsStore } from "@/stores/use-buttons-store";
import { useWorkspaceStore } from "@/stores/use-workspace-store";
import { formatDateTimeUtc } from "@/lib/utils/date-format";

type ProjectsTab = "my-projects" | "shared-by-me" | "shared-with-me";
type ShareFilter = "all" | "active" | "revoked";

export default function ProjectsPage() {
  const router = useRouter();
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const projects = useWorkspaceStore((s) => s.projects);
  const projectsHydrated = useWorkspaceStore((s) => s.projectsHydrated);
  const hydrateProjectsFromServer = useWorkspaceStore(
    (s) => s.hydrateProjectsFromServer
  );
  const setEditingProjectId = useWorkspaceStore((s) => s.setEditingProjectId);
  const addProject = useWorkspaceStore((s) => s.addProject);
  const updateProject = useWorkspaceStore((s) => s.updateProject);
  const deleteProject = useWorkspaceStore((s) => s.deleteProject);

  const [activeTab, setActiveTab] = useState<ProjectsTab>("my-projects");
  const [searchQuery, setSearchQuery] = useState("");
  const [shareFilter, setShareFilter] = useState<ShareFilter>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newIcon, setNewIcon] = useState<string>("folder");
  const [confirmDeleteProject, setConfirmDeleteProject] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [creating, setCreating] = useState(false);
  const [deletingProject, setDeletingProject] = useState(false);

  useEffect(() => {
    if (!projectsHydrated) {
      void hydrateProjectsFromServer();
    }
  }, [projectsHydrated, hydrateProjectsFromServer]);

  const sharedByMeProjects = useMemo(
    () => projects.filter((p) => p.visibility === "shared"),
    [projects]
  );

  const filteredMyProjects = useMemo(() => {
    if (!searchQuery.trim()) return projects;
    const q = searchQuery.toLowerCase();
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
    );
  }, [projects, searchQuery]);

  const filteredSharedByMe = useMemo(() => {
    if (shareFilter === "revoked") return [];
    const base = sharedByMeProjects;
    if (!searchQuery.trim()) return base;
    const q = searchQuery.toLowerCase();
    return base.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
    );
  }, [sharedByMeProjects, shareFilter, searchQuery]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    try {
      const created = await addProject(trimmed, newDesc.trim(), newIcon);
      if (created) {
        toast.success(`Created project "${trimmed}"`);
        setNewName("");
        setNewDesc("");
        setNewIcon("folder");
        setCreateOpen(false);
      } else {
        toast.error("Failed to create project. Please try again.");
      }
    } finally {
      setCreating(false);
    }
  };

  const searchPlaceholder =
    activeTab === "my-projects"
      ? "Search your projects..."
      : activeTab === "shared-by-me"
      ? "Search by project or recipient..."
      : "Search shared projects...";

  const tabButtonClass =
    "inline-flex cursor-pointer items-center justify-center whitespace-nowrap px-3 py-1.5 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground group/tab gap-1.5 rounded-md border border-transparent data-[state=active]:border-foreground/[0.12] data-[state=active]:shadow-none dark:data-[state=active]:bg-foreground/10 data-[state=inactive]:hover:bg-foreground/5 data-[state=inactive]:hover:text-foreground";

  return (
    <main className="grow">
      <div
        className="relative flex min-h-screen flex-col text-foreground transition-all duration-300"
        style={{
          backgroundColor: "hsl(var(--background-chat-area))",
          marginLeft: isSidebarCollapsed
            ? "var(--sidebar-collapsed-width)"
            : "var(--sidebar-expanded-width)",
        }}
      >
        <div className="container mx-auto flex min-h-screen max-w-6xl flex-col px-6 pt-10 pb-12">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="mb-2 text-2xl font-bold">Projects</h1>
              <p className="text-sm text-muted-foreground">
                Manage your projects and the shares you&apos;ve sent or received.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="btn-gradient inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-medium text-background transition-opacity hover:opacity-90"
            >
              <PlusIcon size={14} strokeWidth={1.8} />
              New project
            </button>
          </div>
          <div
            data-orientation="horizontal"
            role="none"
            className="shrink-0 h-px w-full mb-5 bg-border"
          />

          <div
            dir="ltr"
            data-orientation="horizontal"
            className="flex min-h-0 flex-1 flex-col"
          >
            {/* Tabs + Search Toolbar */}
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="tablist"
                aria-orientation="horizontal"
                className="inline-flex h-10 items-center justify-center border border-border bg-muted p-1 text-muted-foreground rounded-lg self-start"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "my-projects"}
                  data-state={activeTab === "my-projects" ? "active" : "inactive"}
                  onClick={() => setActiveTab("my-projects")}
                  className={tabButtonClass}
                >
                  My projects
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-foreground/10 px-1.5 text-[11px] font-medium leading-5 text-foreground/75">
                    {projects.length}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "shared-by-me"}
                  data-state={activeTab === "shared-by-me" ? "active" : "inactive"}
                  onClick={() => setActiveTab("shared-by-me")}
                  className={tabButtonClass}
                >
                  Shared by me
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-foreground/10 px-1.5 text-[11px] font-medium leading-5 text-foreground/75">
                    {sharedByMeProjects.length}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "shared-with-me"}
                  data-state={activeTab === "shared-with-me" ? "active" : "inactive"}
                  onClick={() => setActiveTab("shared-with-me")}
                  className={tabButtonClass}
                >
                  Shared with me
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-foreground/10 px-1.5 text-[11px] font-medium leading-5 text-foreground/75">
                    0
                  </span>
                </button>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                {activeTab === "shared-by-me" && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label="Filter shared projects"
                        className="flex cursor-pointer items-center justify-between border border-input bg-input-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 h-9 w-full rounded-lg sm:w-32"
                      >
                        <span className="capitalize">{shareFilter}</span>
                        <ChevronDownIcon
                          size={16}
                          strokeWidth={1.5}
                          className="opacity-50"
                        />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className="z-[13000] min-w-[128px]"
                    >
                      {(["all", "active", "revoked"] as ShareFilter[]).map(
                        (opt) => (
                          <DropdownMenuItem
                            key={opt}
                            onClick={() => setShareFilter(opt)}
                            className="cursor-pointer capitalize"
                          >
                            {opt}
                          </DropdownMenuItem>
                        )
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}

                <div className="relative w-full sm:max-w-xs">
                  <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">
                    <SearchIcon size={16} strokeWidth={1.5} className="h-4 w-4" />
                  </span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="flex h-10 w-full border border-input bg-input-background px-3 py-2 text-base text-foreground ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm pl-10 rounded-lg"
                  />
                </div>
              </div>
            </div>

            {/* Tab Panels */}
            {activeTab === "my-projects" && (
              <div role="tabpanel" className="mt-0 flex-1">
                {!projectsHydrated ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[0, 1, 2].map((idx) => (
                      <div
                        key={idx}
                        className="h-48 animate-pulse rounded-lg border border-[hsl(var(--sidebar-border))] bg-muted/40"
                      />
                    ))}
                  </div>
                ) : filteredMyProjects.length === 0 ? (
                  <div className="rounded-lg border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-10 text-center">
                    <h3 className="text-lg font-semibold text-foreground">
                      {searchQuery.trim()
                        ? "No matching projects"
                        : "No projects yet"}
                    </h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {searchQuery.trim()
                        ? `No projects matched "${searchQuery.trim()}".`
                        : "Create a project to group related chats, ROIs, and reports."}
                    </p>
                    {searchQuery.trim() && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="mt-4 inline-flex h-9 cursor-pointer items-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted"
                      >
                        Clear search
                      </button>
                    )}
                  </div>
                ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredMyProjects.map((project) => (
                    <div
                      key={project.id}
                      className="group flex h-full flex-col gap-3 rounded-lg border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <ProjectIcon
                            iconId={project.icon}
                            size={20}
                            strokeWidth={1.5}
                            className="shrink-0 text-muted-foreground"
                          />
                          {project.isSystemDefault && (
                            <div className="inline-flex items-center rounded-full py-0.5 font-semibold transition-colors border border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-700 dark:bg-amber-900/50 dark:text-amber-400 h-5 px-1.5 text-[10px]">
                              Default
                            </div>
                          )}
                          <div className="inline-flex items-center rounded-full py-0.5 font-semibold transition-colors border border-border bg-muted text-foreground h-5 px-1.5 text-[10px] capitalize">
                            {project.visibility ?? "private"}
                          </div>
                        </div>

                        <div className="-mr-2 -mt-1 flex shrink-0 items-center gap-1">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                aria-label={`Open actions for ${project.name}`}
                                className="cursor-pointer flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[hsl(var(--hover))] hover:text-foreground"
                              >
                                <MoreVerticalIcon size={15} strokeWidth={1.1} />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                              align="start"
                              side="bottom"
                              className="z-[13000] min-w-[144px]"
                            >
                              <DropdownMenuItem
                                onClick={() => setEditingProjectId(project.id)}
                                className="cursor-pointer gap-2"
                              >
                                <NewChatIcon size={15} strokeWidth={1.1} />
                                Edit project
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={async () => {
                                  const nextVis =
                                    project.visibility === "shared"
                                      ? "private"
                                      : "shared";
                                  const ok = await updateProject(project.id, {
                                    visibility: nextVis,
                                  });
                                  if (ok) {
                                    toast.success(
                                      nextVis === "shared"
                                        ? `Marked "${project.name}" as shared`
                                        : `Set "${project.name}" back to private`
                                    );
                                  } else {
                                    toast.error("Failed to update project visibility.");
                                  }
                                }}
                                className="cursor-pointer gap-2"
                              >
                                <PencilEditIcon size={15} strokeWidth={1.1} />
                                {project.visibility === "shared"
                                  ? "Make private"
                                  : "Share project"}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                disabled={project.isSystemDefault}
                                onClick={() =>
                                  setConfirmDeleteProject({
                                    id: project.id,
                                    name: project.name,
                                  })
                                }
                                className="cursor-pointer gap-2 text-destructive focus:text-destructive"
                              >
                                <TrashIcon size={15} strokeWidth={1.1} />
                                Delete project
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>

                      <p className="line-clamp-2 flex-1 font-medium">
                        {project.name}
                      </p>
                      <p className="line-clamp-2 text-xs text-muted-foreground">
                        {project.description || "No description"}
                      </p>

                      <div className="space-y-1 text-xs text-muted-foreground tabular-nums">
                        <span className="flex items-center gap-1.5">
                          <ClockIcon
                            size={14}
                            strokeWidth={1.5}
                            className="h-3.5 w-3.5"
                          />
                          <span>
                            Created {formatDateTimeUtc(project.createdAt)}
                          </span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <PencilEditIcon
                            size={14}
                            strokeWidth={1.5}
                            className="h-3.5 w-3.5"
                          />
                          <span>
                            Updated {formatDateTimeUtc(project.updatedAt)}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-center justify-between border-t border-[hsl(var(--sidebar-border))] pt-3">
                        <span className="text-xs text-muted-foreground">
                          {project.chats.length}{" "}
                          {project.chats.length === 1 ? "chat" : "chats"}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            router.push(`/chat-history?project=${project.id}`)
                          }
                          className="inline-flex cursor-pointer items-center gap-1 text-sm font-medium text-muted-foreground transition-all hover:translate-x-0.5 hover:text-foreground"
                        >
                          Chats
                          <ChevronRightIcon
                            size={16}
                            strokeWidth={1.5}
                            className="h-4 w-4"
                          />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                )}
              </div>
            )}

            {activeTab === "shared-by-me" && (
              <div role="tabpanel" className="mt-0 flex-1">
                {filteredSharedByMe.length === 0 ? (
                  <div className="rounded-lg border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-10 text-center">
                    <h3 className="text-lg font-semibold text-foreground">
                      {shareFilter === "revoked"
                        ? "Revoked share history is not tracked"
                        : "You haven't shared anything yet"}
                    </h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {shareFilter === "revoked"
                        ? "When you revoke a shared project, it immediately returns to Private in My projects."
                        : "Mark a project as shared from its menu or share a report from an active chat."}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredSharedByMe.map((project) => (
                      <div
                        key={project.id}
                        className="flex h-full flex-col gap-3 rounded-lg border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <ProjectIcon
                              iconId={project.icon}
                              size={18}
                              className="text-muted-foreground"
                            />
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                              Active share
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await updateProject(project.id, {
                                visibility: "private",
                              });
                              if (ok) {
                                toast.success(`Revoked share for "${project.name}"`);
                              } else {
                                toast.error("Failed to revoke project share.");
                              }
                            }}
                            className="cursor-pointer text-xs font-medium text-destructive hover:underline"
                          >
                            Revoke
                          </button>
                        </div>
                        <p className="font-medium">{project.name}</p>
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {project.description || "Shared workspace project"}
                        </p>
                        <div className="mt-auto flex items-center justify-end border-t border-[hsl(var(--sidebar-border))] pt-3">
                          <button
                            type="button"
                            onClick={() =>
                              router.push(`/chat-history?project=${project.id}`)
                            }
                            className="inline-flex cursor-pointer items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
                          >
                            View chats
                            <ChevronRightIcon size={16} strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "shared-with-me" && (
              <div role="tabpanel" className="mt-0 flex-1">
                <div className="rounded-lg border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-10 text-center">
                  <h3 className="text-lg font-semibold text-foreground">
                    No shares received
                  </h3>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Multi-user organization project sharing is not enabled on
                    single-tenant self-hosted deployments. Share individual
                    reports via Public Links from any chat.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Create New Project Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md z-[12001] bg-background">
          <form onSubmit={handleCreateProject}>
            <DialogHeader>
              <DialogTitle>Create new project</DialogTitle>
              <DialogDescription>
                Organize chats, ROIs, and geospatial reports into a dedicated
                workspace.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Icon</label>
                <div className="grid grid-cols-6 gap-1.5">
                  {PROJECT_ICON_OPTIONS.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      title={label}
                      onClick={() => setNewIcon(id)}
                      className={`flex h-9 cursor-pointer items-center justify-center rounded-md border transition-colors ${
                        newIcon === id
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                      }`}
                    >
                      <Icon size={16} strokeWidth={1.6} />
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="new-project-name"
                  className="text-sm font-medium"
                >
                  Name
                </label>
                <input
                  id="new-project-name"
                  type="text"
                  required
                  maxLength={120}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Pacific Northwest Forest Watch"
                  className="flex h-10 w-full rounded-md border border-input bg-input-background px-3 text-sm text-foreground"
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="new-project-desc"
                    className="text-sm font-medium"
                  >
                    Description
                  </label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {newDesc.length} / 500
                  </span>
                </div>
                <textarea
                  id="new-project-desc"
                  rows={3}
                  maxLength={500}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Optional description"
                  className="flex w-full rounded-md border border-input bg-input-background px-3 py-2 text-sm text-foreground"
                />
              </div>
            </div>
            <DialogFooter className="gap-2">
              <button
                type="button"
                disabled={creating}
                onClick={() => setCreateOpen(false)}
                className="inline-flex h-9 cursor-pointer items-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newName.trim() || creating}
                className="inline-flex h-9 cursor-pointer items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
              >
                {creating ? "Creating..." : "Create project"}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete Project Dialog */}
      <Dialog
        open={Boolean(confirmDeleteProject)}
        onOpenChange={(open) => {
          if (!open && !deletingProject) setConfirmDeleteProject(null);
        }}
      >
        <DialogContent className="max-w-md z-[12001] bg-background">
          <DialogHeader>
            <DialogTitle>Delete project?</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete{" "}
              <span className="font-medium text-foreground">
                {confirmDeleteProject?.name}
              </span>
              ? Any chats in this project will be moved back to Personal
              Workspace.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <button
              type="button"
              disabled={deletingProject}
              onClick={() => setConfirmDeleteProject(null)}
              className="inline-flex h-9 cursor-pointer items-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deletingProject}
              onClick={async () => {
                if (!confirmDeleteProject || deletingProject) return;
                setDeletingProject(true);
                try {
                  const ok = await deleteProject(confirmDeleteProject.id);
                  if (ok) {
                    toast.success(`Deleted "${confirmDeleteProject.name}"`);
                    setConfirmDeleteProject(null);
                  } else {
                    toast.error("Failed to delete project.");
                  }
                } finally {
                  setDeletingProject(false);
                }
              }}
              className="inline-flex h-9 cursor-pointer items-center rounded-md bg-destructive px-4 text-sm font-medium text-destructive-foreground hover:bg-destructive/90 disabled:opacity-40"
            >
              {deletingProject ? "Deleting..." : "Delete project"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
