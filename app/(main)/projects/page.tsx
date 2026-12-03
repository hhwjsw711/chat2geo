"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  FolderOutlineIcon,
  MoreVerticalIcon,
  NewChatIcon,
  PencilEditIcon,
  SearchIcon,
  TrashIcon,
} from "@/components/icons/georetina-icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useButtonsStore } from "@/stores/use-buttons-store";
import { useWorkspaceStore } from "@/stores/use-workspace-store";

type ProjectsTab = "my-projects" | "shared-by-me" | "shared-with-me";
type ShareFilter = "all" | "active" | "revoked";

function formatProjectDate(iso?: string): string {
  const date = iso ? new Date(iso) : new Date("2026-12-03T10:39:00");
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .format(date)
      .replace(",", "");
  } catch {
    return "2026年12月3日 10:39";
  }
}

export default function ProjectsPage() {
  const router = useRouter();
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const projects = useWorkspaceStore((s) => s.projects);
  const setEditingProjectId = useWorkspaceStore((s) => s.setEditingProjectId);
  const deleteProject = useWorkspaceStore((s) => s.deleteProject);

  const [activeTab, setActiveTab] = useState<ProjectsTab>("my-projects");
  const [searchQuery, setSearchQuery] = useState("");
  const [shareFilter, setShareFilter] = useState<ShareFilter>("all");

  const filteredProjects = useMemo(() => {
    if (!searchQuery.trim()) return projects;
    const q = searchQuery.toLowerCase();
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
    );
  }, [projects, searchQuery]);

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
          <h1 className="mb-2 text-2xl font-bold">Projects</h1>
          <p className="mb-4 text-sm text-muted-foreground">
            Manage your projects and the shares you&apos;ve sent or received.
          </p>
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
                    0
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
                        role="combobox"
                        aria-expanded="false"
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
                    <DropdownMenuContent align="end" className="z-[13000] min-w-[128px]">
                      {(["all", "active", "revoked"] as ShareFilter[]).map((opt) => (
                        <DropdownMenuItem
                          key={opt}
                          onClick={() => setShareFilter(opt)}
                          className="cursor-pointer capitalize"
                        >
                          {opt}
                        </DropdownMenuItem>
                      ))}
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
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredProjects.map((project) => (
                    <div
                      key={project.id}
                      className="group flex h-full flex-col gap-3 rounded-lg border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <FolderOutlineIcon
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
                                disabled={project.isSystemDefault}
                                onClick={() => deleteProject(project.id)}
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
                        {project.description}
                      </p>

                      <div className="space-y-1 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <ClockIcon size={14} strokeWidth={1.5} className="h-3.5 w-3.5" />
                          <span suppressHydrationWarning>
                            Created {formatProjectDate(project.createdAt)}
                          </span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <PencilEditIcon size={14} strokeWidth={1.5} className="h-3.5 w-3.5" />
                          <span suppressHydrationWarning>
                            Updated {formatProjectDate(project.updatedAt)}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-center justify-end border-t border-[hsl(var(--sidebar-border))] pt-3">
                        <button
                          type="button"
                          onClick={() =>
                            router.push(`/chat-history?project=${project.id}`)
                          }
                          className="inline-flex cursor-pointer items-center gap-1 text-sm font-medium text-muted-foreground transition-all hover:translate-x-0.5 hover:text-foreground"
                        >
                          Chats
                          <ChevronRightIcon size={16} strokeWidth={1.5} className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === "shared-by-me" && (
              <div role="tabpanel" className="mt-0 flex-1">
                <div className="rounded-lg border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-10 text-center">
                  <h3 className="text-lg font-semibold text-foreground">
                    You haven&apos;t shared anything yet
                  </h3>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Open a chat and click Share to send a read-only copy to someone.
                  </p>
                </div>
              </div>
            )}

            {activeTab === "shared-with-me" && (
              <div role="tabpanel" className="mt-0 flex-1">
                <div className="rounded-lg border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-10 text-center">
                  <h3 className="text-lg font-semibold text-foreground">
                    No shares received
                  </h3>
                  <p className="mt-2 text-sm text-muted-foreground">
                    When someone shares a project with you, it&apos;ll appear here.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
