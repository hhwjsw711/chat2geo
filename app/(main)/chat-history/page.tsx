"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import {
  ChevronDownIcon,
  MoveFolderIcon,
  SearchIcon,
  TrashIcon,
} from "@/components/icons/georetina-icons";
import { ProjectIcon } from "@/components/projects/project-icon";
import { Checkbox } from "@/components/ui/checkbox";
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
import { resetChatStores } from "@/utils/reset-chat-stores";
import { formatRelativeTime } from "@/lib/utils/date-format";

function ChatHistoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const projects = useWorkspaceStore((s) => s.projects);
  const projectsHydrated = useWorkspaceStore((s) => s.projectsHydrated);
  const hydrateProjectsFromServer = useWorkspaceStore(
    (s) => s.hydrateProjectsFromServer
  );
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);
  const moveChatsToProject = useWorkspaceStore((s) => s.moveChatsToProject);
  const deleteProjectChatsBulk = useWorkspaceStore(
    (s) => s.deleteProjectChatsBulk
  );

  const queryProjectId = searchParams.get("project");
  const appliedQueryProjectRef = React.useRef<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    queryProjectId || activeProjectId || projects[0]?.id || ""
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedChatIds, setSelectedChatIds] = useState<string[]>([]);
  const [mounted, setMounted] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  // Real Move & Delete dialogs
  const [moveDialogOpen, setMoveDialogOpen] = useState(false);
  const [moveTargetProjectId, setMoveTargetProjectId] = useState<string>("");
  const [moving, setMoving] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadProjects = React.useCallback(async () => {
    setRetrying(true);
    setLoadError(null);
    try {
      await hydrateProjectsFromServer();
    } catch {
      setLoadError("Unable to load chat history from the server.");
    } finally {
      setRetrying(false);
    }
  }, [hydrateProjectsFromServer]);

  useEffect(() => {
    setMounted(true);
    if (!projectsHydrated) {
      void loadProjects();
    }
  }, [projectsHydrated, loadProjects]);

  useEffect(() => {
    if (
      queryProjectId &&
      appliedQueryProjectRef.current !== queryProjectId &&
      projects.some((p) => p.id === queryProjectId)
    ) {
      appliedQueryProjectRef.current = queryProjectId;
      setSelectedProjectId(queryProjectId);
      setSelectedChatIds([]);
    } else if (!projects.some((p) => p.id === selectedProjectId) && projects[0]) {
      setSelectedProjectId(projects[0].id);
    }
  }, [queryProjectId, projects, selectedProjectId]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? projects[0],
    [projects, selectedProjectId]
  );

  const filteredChats = useMemo(() => {
    const chats = selectedProject?.chats ?? [];
    if (!searchQuery.trim()) return chats;
    const q = searchQuery.toLowerCase();
    return chats.filter((c) => c.title.toLowerCase().includes(q));
  }, [selectedProject, searchQuery]);

  // Prune selections that are no longer visible after search or project switch
  useEffect(() => {
    const visibleIds = new Set(filteredChats.map((c) => c.id));
    setSelectedChatIds((prev) => {
      const next = prev.filter((id) => visibleIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [filteredChats]);

  const allVisibleSelected =
    filteredChats.length > 0 &&
    filteredChats.every((c) => selectedChatIds.includes(c.id));
  const someVisibleSelected =
    !allVisibleSelected &&
    filteredChats.some((c) => selectedChatIds.includes(c.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedChatIds([]);
    } else {
      setSelectedChatIds(filteredChats.map((c) => c.id));
    }
  };

  const toggleSelectChat = (id: string) => {
    setSelectedChatIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleOpenMoveDialog = () => {
    const otherProject = projects.find((p) => p.id !== selectedProject?.id);
    setMoveTargetProjectId(otherProject?.id ?? selectedProject?.id ?? "");
    setMoveDialogOpen(true);
  };

  const handleConfirmMove = async () => {
    if (!moveTargetProjectId || selectedChatIds.length === 0 || moving) return;
    setMoving(true);
    try {
      const ok = await moveChatsToProject(selectedChatIds, moveTargetProjectId);
      const targetName =
        projects.find((p) => p.id === moveTargetProjectId)?.name ?? "project";
      if (ok) {
        toast.success(
          `Moved ${selectedChatIds.length} ${
            selectedChatIds.length === 1 ? "chat" : "chats"
          } to ${targetName}`
        );
        setSelectedChatIds([]);
        setMoveDialogOpen(false);
      } else {
        toast.error("Failed to move chats.");
      }
    } finally {
      setMoving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (selectedChatIds.length === 0 || deleting) return;
    setDeleting(true);
    try {
      const count = selectedChatIds.length;
      const ok = await deleteProjectChatsBulk(selectedChatIds);
      if (ok) {
        toast.success(`Deleted ${count} ${count === 1 ? "chat" : "chats"}`);
        setSelectedChatIds([]);
        setDeleteDialogOpen(false);
      } else {
        toast.error("Failed to delete chats.");
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleStartNewChat = () => {
    resetChatStores();
    router.push("/");
  };

  return (
    <div
      className="relative flex h-screen min-w-0 grow flex-col overflow-hidden text-foreground transition-all duration-300"
      style={{
        backgroundColor: "hsl(var(--background-chat-area))",
        marginLeft: isSidebarCollapsed
          ? "var(--sidebar-collapsed-width)"
          : "var(--sidebar-expanded-width)",
      }}
    >
      <div className="container mx-auto flex h-full min-h-0 max-w-6xl flex-col px-6 pt-10 pb-3">
        <h1 className="text-2xl text-foreground font-bold mb-2">
          Chat History
        </h1>
        <p className="text-muted-foreground text-sm mb-4">
          Review and load past chats
        </p>
        <div
          data-orientation="horizontal"
          role="none"
          className="shrink-0 h-px w-full mt-1 mb-3 bg-border"
        />

        {/* Filter Bar */}
        <div className="mt-1 mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full sm:max-w-sm">
            <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">
              <SearchIcon size={16} strokeWidth={1.5} className="h-4 w-4" />
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chats..."
              className="flex h-10 w-full rounded-md border border-input bg-input-background px-3 py-2 text-base text-foreground ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm pl-10"
            />
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Filter by project"
                className="cursor-pointer disabled:cursor-not-allowed group flex h-10 min-w-0 items-center gap-2.5 rounded-lg border border-input bg-secondary pl-2 pr-2.5 text-sm text-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05)] transition-all hover:bg-hover focus:outline-none focus-visible:outline-none data-[state=open]:bg-hover disabled:opacity-50"
              >
                <ProjectIcon
                  iconId={selectedProject?.icon}
                  size={16}
                  strokeWidth={1.5}
                  className="shrink-0 text-muted-foreground"
                />
                <span className="flex min-w-0 flex-col items-start leading-tight">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Project
                  </span>
                  <span className="max-w-[13rem] truncate text-xs font-medium text-foreground">
                    {selectedProject?.name ?? "Personal Workspace"}
                  </span>
                </span>
                <ChevronDownIcon
                  size={14}
                  strokeWidth={1.5}
                  className="ml-1 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="z-[13000] min-w-[200px]">
              {projects.map((project) => (
                <DropdownMenuItem
                  key={project.id}
                  onClick={() => {
                    setSelectedProjectId(project.id);
                    setSelectedChatIds([]);
                  }}
                  className="cursor-pointer gap-2"
                >
                  <ProjectIcon
                    iconId={project.icon}
                    size={15}
                    strokeWidth={1.4}
                    className="text-muted-foreground"
                  />
                  <span className="truncate">{project.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Chat list / Empty State */}
        <div className="flex-1 min-h-0">
          {loadError ? (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-8 text-center">
              <h3 className="text-lg font-semibold text-foreground">
                Failed to load chat history
              </h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{loadError}</p>
              <button
                type="button"
                disabled={retrying}
                onClick={() => void loadProjects()}
                className="mt-4 inline-flex h-9 cursor-pointer items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {retrying ? "Retrying..." : "Retry"}
              </button>
            </div>
          ) : !projectsHydrated ? (
            <div className="h-full max-h-full space-y-2 rounded-lg border border-border p-4">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-11 w-full animate-pulse rounded-md bg-muted/60"
                />
              ))}
            </div>
          ) : filteredChats.length === 0 ? (
            <div className="rounded-lg border border-[hsl(var(--sidebar-border))] p-10 text-center">
              <h3 className="text-xl font-semibold text-foreground">
                {searchQuery.trim() ? "No matching chats" : "No chats yet"}
              </h3>
              <p className="mt-2 text-muted-foreground">
                {searchQuery.trim()
                  ? `No chats in "${selectedProject?.name ?? "this project"}" matched "${searchQuery.trim()}".`
                  : "Start a new chat to see your history here."}
              </p>
              <div className="mt-6">
                {searchQuery.trim() ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm border border-border px-4 py-2 text-sm font-medium transition-colors hover:bg-muted h-10"
                  >
                    Clear search
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartNewChat}
                    className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none disabled:pointer-events-none disabled:opacity-30 bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2"
                  >
                    Start new chat
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="relative h-full max-h-full overflow-hidden rounded-lg border border-border pb-2">
              <div
                className={`h-full w-full overflow-y-auto custom-scrollbar ${
                  selectedChatIds.length > 0 ? "pb-20" : ""
                }`}
              >
                <table className="w-full caption-bottom text-sm mb-3">
                  <thead className="[&_tr]:border-b sticky top-0 z-10 bg-muted">
                    <tr className="border-b transition-colors hover:bg-[hsl(var(--hover))] dark:hover:bg-[hsl(240_2%_22%)]">
                      <th className="h-12 px-4 text-left align-middle font-semibold bg-muted text-foreground [&:has([role=checkbox])]:pr-0 w-10">
                        <Checkbox
                          aria-label="Select all chats"
                          className="border-foreground/40 data-[state=checked]:bg-foreground data-[state=checked]:text-background"
                          checked={
                            allVisibleSelected
                              ? true
                              : someVisibleSelected
                              ? "indeterminate"
                              : false
                          }
                          onCheckedChange={toggleSelectAll}
                        />
                      </th>
                      <th className="h-12 px-4 text-left align-middle font-semibold bg-muted text-foreground">
                        Title
                      </th>
                      <th className="h-12 px-4 text-left align-middle font-semibold bg-muted text-foreground w-[180px] sm:w-[220px] whitespace-nowrap">
                        Created At
                      </th>
                    </tr>
                  </thead>
                  <tbody className="[&_tr:last-child]:border-0 [&_tr]:border-0 [&_td]:py-2 [&_tr:first-child_td]:pt-4">
                    {filteredChats.map((chat) => {
                      const checked = selectedChatIds.includes(chat.id);
                      return (
                        <tr
                          key={chat.id}
                          data-state={checked ? "selected" : undefined}
                          onClick={() => {
                            resetChatStores();
                            router.push(`/chat/${chat.id}`);
                          }}
                          className="group cursor-pointer transition-colors data-[state=selected]:bg-muted hover:bg-[hsl(var(--hover))] dark:hover:bg-[hsl(240_2%_22%)] dark:data-[state=selected]:bg-muted"
                        >
                          <td
                            className="p-4 align-middle text-foreground [&:has([role=checkbox])]:pr-0 w-10"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Checkbox
                              aria-label={`Select ${chat.title}`}
                              className="border-foreground/40 data-[state=checked]:bg-foreground data-[state=checked]:text-background"
                              checked={checked}
                              onCheckedChange={() => toggleSelectChat(chat.id)}
                            />
                          </td>
                          <td className="p-4 align-middle text-foreground max-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="text-sm font-medium truncate leading-tight text-foreground cursor-pointer"
                                title={chat.title}
                              >
                                {chat.title}
                              </span>
                            </div>
                          </td>
                          <td className="p-4 align-middle text-foreground whitespace-nowrap">
                            <div className="text-sm tabular-nums">
                              {formatRelativeTime(
                                chat.createdAt || chat.updatedAt,
                                mounted,
                                "long"
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Floating Bulk Action Bar */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-6 z-40 flex justify-center px-4 transition-all duration-300 ease-out ${
          selectedChatIds.length > 0
            ? "translate-y-0 opacity-100"
            : "translate-y-[calc(100%+2rem)] opacity-0"
        }`}
        aria-hidden={selectedChatIds.length === 0}
      >
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2 shadow-lg">
          <span className="px-2 text-sm font-medium text-foreground">
            {selectedChatIds.length} selected
          </span>
          <div className="h-5 w-px bg-border" />
          <button
            type="button"
            onClick={() => setSelectedChatIds([])}
            className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors hover:bg-hover hover:text-accent-foreground h-9 px-3 rounded-full"
          >
            Clear
          </button>
          <button
            type="button"
            disabled={projects.length < 2}
            onClick={handleOpenMoveDialog}
            title={
              projects.length < 2
                ? "Create another project first to move chats"
                : "Move selected chats to another project"
            }
            className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-30 hover:bg-hover hover:text-accent-foreground h-9 px-3 rounded-full"
          >
            <MoveFolderIcon size={14} strokeWidth={1.5} className="mr-1" />
            Move
          </button>
          <button
            type="button"
            onClick={() => setDeleteDialogOpen(true)}
            className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors h-9 px-3 rounded-full bg-destructive hover:bg-destructive/90 text-destructive-foreground"
          >
            <TrashIcon size={14} strokeWidth={1.5} className="mr-1" />
            Delete
          </button>
        </div>
      </div>

      {/* Move Chats Dialog */}
      <Dialog open={moveDialogOpen} onOpenChange={setMoveDialogOpen}>
        <DialogContent className="max-w-md z-[12001] bg-background">
          <DialogHeader>
            <DialogTitle>Move chats to project</DialogTitle>
            <DialogDescription>
              Choose a destination project for the {selectedChatIds.length}{" "}
              selected {selectedChatIds.length === 1 ? "chat" : "chats"}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 py-2 max-h-60 overflow-y-auto">
            {projects.map((p) => {
              const isCurrent = p.id === selectedProject?.id;
              const isChosen = p.id === moveTargetProjectId;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={isCurrent}
                  onClick={() => setMoveTargetProjectId(p.id)}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-left text-sm transition-colors ${
                    isCurrent
                      ? "cursor-not-allowed border-border/50 opacity-50"
                      : isChosen
                      ? "border-primary bg-primary/10 text-foreground"
                      : "cursor-pointer border-border hover:bg-muted"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <ProjectIcon
                      iconId={p.icon}
                      size={16}
                      className="shrink-0 text-muted-foreground"
                    />
                    <span className="truncate font-medium">{p.name}</span>
                  </span>
                  {isCurrent && (
                    <span className="text-[11px] text-muted-foreground">
                      Current
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <DialogFooter className="gap-2">
            <button
              type="button"
              onClick={() => setMoveDialogOpen(false)}
              className="inline-flex h-9 cursor-pointer items-center justify-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                moving ||
                !moveTargetProjectId ||
                moveTargetProjectId === selectedProject?.id
              }
              onClick={handleConfirmMove}
              className="inline-flex h-9 cursor-pointer items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
            >
              {moving ? "Moving..." : "Move"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="max-w-md z-[12001] bg-background">
          <DialogHeader>
            <DialogTitle>
              Delete {selectedChatIds.length}{" "}
              {selectedChatIds.length === 1 ? "chat" : "chats"}?
            </DialogTitle>
            <DialogDescription>
              This permanently deletes the selected chat sessions and their
              analysis history. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <button
              type="button"
              onClick={() => setDeleteDialogOpen(false)}
              className="inline-flex h-9 cursor-pointer items-center justify-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="inline-flex h-9 cursor-pointer items-center justify-center rounded-md bg-destructive px-4 text-sm font-medium text-destructive-foreground hover:bg-destructive/90 disabled:opacity-40"
            >
              {deleting ? "Deleting..." : "Delete permanently"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function ChatHistoryPage() {
  return (
    <Suspense fallback={null}>
      <ChatHistoryContent />
    </Suspense>
  );
}
