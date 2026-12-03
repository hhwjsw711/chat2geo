"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  ApiKeysIcon,
  ChatHistoryIcon,
  ChevronRightIcon,
  CollapseSidebarIcon,
  CreditCardIcon,
  ExpandSidebarIcon,
  FolderIcon,
  IntegrationsIcon,
  KnowledgeBaseIcon,
  MoreVerticalIcon,
  NewChatIcon,
  StudioIcon,
  TasksIcon,
  TrashIcon,
  UsagePlanIcon,
  UserCircleIcon,
} from "@/components/icons/georetina-icons";
import useSidebarButtonStores, {
  Pages,
} from "@/stores/use-sidebar-button-stores";
import { useButtonsStore } from "@/stores/use-buttons-store";
import { useWorkspaceStore } from "@/stores/use-workspace-store";
import { useUserStore } from "@/stores/use-user-profile-store";
import { resetChatStores } from "@/utils/reset-chat-stores";

const NAV_ITEMS: Array<{
  label: string;
  page: Pages;
  href: string;
  matchPrefix?: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
}> = [
  { label: "New Chat", page: Pages.NewChat, href: "/", icon: NewChatIcon },
  {
    label: "Chat History",
    page: Pages.ChatHistory,
    href: "/chat-history",
    matchPrefix: "/chat-history",
    icon: ChatHistoryIcon,
  },
  {
    label: "Projects",
    page: Pages.Projects,
    href: "/projects",
    matchPrefix: "/projects",
    icon: FolderIcon,
  },
  {
    label: "Studio",
    page: Pages.Studio,
    href: "/studio",
    matchPrefix: "/studio",
    icon: StudioIcon,
  },
  {
    label: "Tasks",
    page: Pages.Tasks,
    href: "/tasks",
    matchPrefix: "/tasks",
    icon: TasksIcon,
  },
  {
    label: "Knowledge Base",
    page: Pages.KnowledgeBase,
    href: "/knowledge-base",
    matchPrefix: "/knowledge-base",
    icon: KnowledgeBaseIcon,
  },
  {
    label: "Integrations",
    page: Pages.Integrations,
    href: "/integrations",
    matchPrefix: "/integrations",
    icon: IntegrationsIcon,
  },
  {
    label: "Usage & Plan",
    page: Pages.UsagePlan,
    href: "/usage",
    matchPrefix: "/usage",
    icon: UsagePlanIcon,
  },
  {
    label: "API Keys",
    page: Pages.ApiKeys,
    href: "/api-keys",
    matchPrefix: "/api-keys",
    icon: ApiKeysIcon,
  },
];

export default function MainSidebar() {
  const router = useRouter();
  const pathname = usePathname();

  const setPageToOpen = useSidebarButtonStores((s) => s.setPageToOpen);
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const toggleSidebarCollapse = useButtonsStore((s) => s.toggleSidebarCollapse);

  const sidebarWidth = useWorkspaceStore((s) => s.sidebarWidth);
  const setSidebarWidth = useWorkspaceStore((s) => s.setSidebarWidth);
  const projects = useWorkspaceStore((s) => s.projects);
  const projectsHydrated = useWorkspaceStore((s) => s.projectsHydrated);
  const hydrateProjectsFromServer = useWorkspaceStore((s) => s.hydrateProjectsFromServer);
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);
  const setActiveProjectId = useWorkspaceStore((s) => s.setActiveProjectId);
  const setEditingProjectId = useWorkspaceStore((s) => s.setEditingProjectId);
  const deleteProject = useWorkspaceStore((s) => s.deleteProject);
  const removeProjectChat = useWorkspaceStore((s) => s.removeProjectChat);
  const openSettings = useWorkspaceStore((s) => s.openSettings);

  const userName = useUserStore((s) => s.userName) || "Mi Ya";

  const [isDragging, setIsDragging] = useState(false);
  const [expandedProjectIds, setExpandedProjectIds] = useState<Record<string, boolean>>({
    "56302d00-5ebb-425b-a602-954d052f7573": true,
  });
  const dragActiveRef = useRef(false);

  useEffect(() => {
    if (!projectsHydrated) {
      hydrateProjectsFromServer();
    }
  }, [projectsHydrated, hydrateProjectsFromServer]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!dragActiveRef.current) return;
      setSidebarWidth(e.clientX);
    };
    const onPointerUp = () => {
      if (!dragActiveRef.current) return;
      dragActiveRef.current = false;
      setIsDragging(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [setSidebarWidth]);

  const handleStartResize = (e: React.PointerEvent) => {
    e.preventDefault();
    dragActiveRef.current = true;
    setIsDragging(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  const handleNavClick = (page: Pages, href: string) => {
    setPageToOpen(page);
    if (page === Pages.NewChat) {
      resetChatStores();
    }
    router.push(href);
  };

  const toggleProjectExpand = (id: string) => {
    setActiveProjectId(id);
    setExpandedProjectIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <>
      {/* Resizable right edge separator (expanded only) */}
      {!isSidebarCollapsed && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          aria-valuemin={208}
          aria-valuemax={384}
          aria-valuenow={sidebarWidth}
          onPointerDown={handleStartResize}
          className="fixed top-0 bottom-0 z-[2001] w-2.5 cursor-col-resize after:absolute after:inset-y-0 after:left-px after:w-px after:transition-colors hover:after:bg-blue-500"
          style={{ left: "calc(var(--sidebar-expanded-width) - 2px)" }}
        />
      )}

      {/* Main fixed left sidebar */}
      <div
        className={`fixed top-0 left-0 h-screen z-[2000] flex flex-col shadow-lg overflow-hidden ${
          isDragging ? "" : "transition-[width] duration-300 ease-in-out"
        }`}
        style={{
          backgroundColor: "hsl(var(--background-main-sidebar))",
          borderRight: "1px solid hsl(var(--sidebar-border))",
          width: isSidebarCollapsed
            ? "var(--sidebar-collapsed-width)"
            : "var(--sidebar-expanded-width)",
        }}
      >
        {/* Top collapse/expand header */}
        <div
          className={`flex justify-end pt-1 pb-0 ${
            isSidebarCollapsed ? "px-4" : "px-3"
          }`}
        >
          <Tooltip delayDuration={300}>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={toggleSidebarCollapse}
                aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                className={`flex cursor-pointer items-center text-muted-foreground transition-colors hover:bg-[hsl(var(--hover))] hover:text-foreground justify-center rounded-sm ${
                  isSidebarCollapsed ? "h-8 w-8" : "p-2"
                }`}
              >
                {isSidebarCollapsed ? (
                  <ExpandSidebarIcon size={18} strokeWidth={1} />
                ) : (
                  <CollapseSidebarIcon size={17} strokeWidth={1} />
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">
              {isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            </TooltipContent>
          </Tooltip>
        </div>

        {/* Navigation + Scrollable Projects */}
        <nav className="flex min-h-0 grow flex-col overflow-hidden pl-2 pt-0 text-sm font-normal">
          <div className="shrink-0 pr-2">
            <div className="last:mb-0 mb-0">
              <div className="flex flex-col gap-0.5">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    item.matchPrefix != null &&
                    (pathname === item.matchPrefix ||
                      pathname?.startsWith(`${item.matchPrefix}/`));

                  const btn = (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => handleNavClick(item.page, item.href)}
                      className={`flex h-8 items-center cursor-pointer border text-sm leading-none transition-colors rounded-sm ${
                        isSidebarCollapsed
                          ? "ml-2 w-8 justify-center"
                          : "w-full justify-start gap-3 pl-2 pr-3"
                      } ${
                        isActive
                          ? "bg-foreground/10 border-foreground/10 text-foreground"
                          : "border-transparent text-foreground hover:bg-[hsl(var(--hover))]"
                      }`}
                    >
                      <Icon size={18} strokeWidth={1} className="shrink-0" />
                      <span
                        className={`min-w-0 flex-1 truncate text-left whitespace-nowrap leading-tight ${
                          isSidebarCollapsed ? "hidden" : ""
                        }`}
                      >
                        {item.label}
                      </span>
                    </button>
                  );

                  if (isSidebarCollapsed) {
                    return (
                      <Tooltip key={item.label} delayDuration={200}>
                        <TooltipTrigger asChild>{btn}</TooltipTrigger>
                        <TooltipContent side="right">{item.label}</TooltipContent>
                      </Tooltip>
                    );
                  }
                  return btn;
                })}
              </div>
            </div>
          </div>

          {/* PROJECTS section (hidden when collapsed) */}
          {!isSidebarCollapsed && (
            <ScrollArea className="mt-6 min-h-0 flex-1">
              <div className="pb-4 pr-3">
                <div className="mb-3 last:mb-0">
                  <div
                    aria-hidden="false"
                    className="flex items-center justify-between gap-2 pl-2 pr-3 pt-1 pb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap"
                  >
                    <span>
                      <span className="inline-flex items-center gap-1.5">
                        Projects
                      </span>
                    </span>
                  </div>

                  <div className="flex flex-col gap-0.5">
                    {projects.map((project) => {
                      const isExpanded = Boolean(expandedProjectIds[project.id]);
                      return (
                        <div
                          key={project.id}
                          data-sidebar-project-id={project.id}
                          className="rounded-lg"
                        >
                          <div className="group relative">
                            <button
                              type="button"
                              onClick={() => toggleProjectExpand(project.id)}
                              className={`relative flex h-8 w-full items-center gap-2 rounded-sm border pl-2 pr-3 text-[13px] font-medium leading-none transition-colors border-transparent hover:bg-[hsl(var(--hover))] hover:text-foreground ${
                                activeProjectId === project.id && pathname?.startsWith("/projects")
                                  ? "text-foreground"
                                  : "text-foreground/70"
                              }`}
                            >
                              <span className="relative shrink-0">
                                <FolderIcon
                                  size={17}
                                  strokeWidth={1}
                                  className="shrink-0 text-foreground/75"
                                />
                              </span>
                              <span className="min-w-0 flex-1 truncate text-left whitespace-nowrap leading-tight">
                                {project.name}
                              </span>
                            </button>

                            {/* Hover quick actions */}
                            <div className="absolute top-1/2 right-0 flex -translate-y-1/2 items-center gap-0 rounded-md p-0.5 transition-opacity bg-[hsl(var(--background-main-sidebar))] shadow-md ring-1 ring-black/5 dark:ring-white/10 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveProjectId(project.id);
                                  handleNavClick(Pages.NewChat, "/");
                                }}
                                className="flex h-6 w-6 items-center justify-center rounded-sm text-foreground transition-colors hover:bg-[hsl(var(--hover))]"
                                aria-label={`Create a new chat in ${project.name}`}
                              >
                                <NewChatIcon
                                  size={15}
                                  strokeWidth={1.1}
                                  className="shrink-0"
                                />
                              </button>

                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <button
                                    type="button"
                                    className="cursor-pointer flex h-6 w-6 items-center justify-center rounded-sm text-foreground transition-colors hover:bg-[hsl(var(--hover))]"
                                    aria-label={`Open project actions for ${project.name}`}
                                  >
                                    <MoreVerticalIcon
                                      size={15}
                                      strokeWidth={1.1}
                                      className="shrink-0"
                                    />
                                  </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                  align="start"
                                  side="right"
                                  className="z-[13000] min-w-[160px]"
                                >
                                  <DropdownMenuItem
                                    onClick={() => setEditingProjectId(project.id)}
                                    className="gap-2 cursor-pointer"
                                  >
                                    <NewChatIcon size={15} strokeWidth={1.1} />
                                    Edit project
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    disabled={project.isSystemDefault}
                                    onClick={() => deleteProject(project.id)}
                                    className="gap-2 cursor-pointer text-destructive focus:text-destructive"
                                  >
                                    <TrashIcon size={15} strokeWidth={1.1} />
                                    Delete project
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </div>

                          {/* Expanded nested chats (verbatim from pass4/dom/15-chat-inline-chart-and-actions.html) */}
                          {isExpanded && project.chats.length > 0 && (
                            <div className="mt-1 flex flex-col gap-0.5">
                              {project.chats.map((c) => {
                                const isChatActive = pathname === `/chat/${c.id}`;
                                return (
                                  <div key={c.id} className="group/chat relative">
                                    <button
                                      type="button"
                                      onClick={() => router.push(`/chat/${c.id}`)}
                                      aria-label={c.title}
                                      aria-current={isChatActive ? "page" : undefined}
                                      className={`relative flex w-full cursor-pointer items-center rounded-sm border border-transparent pl-8 pr-3 text-left text-sm leading-normal transition-colors h-7 ${
                                        isChatActive
                                          ? "bg-foreground/10 text-foreground"
                                          : "text-foreground/75 hover:bg-[hsl(var(--hover))] hover:text-foreground"
                                      }`}
                                    >
                                      <span
                                        className="block min-w-0 flex-1 overflow-hidden whitespace-nowrap"
                                        style={{
                                          maskImage:
                                            "linear-gradient(to right, black calc(100% - 1.25rem), transparent)",
                                          WebkitMaskImage:
                                            "linear-gradient(to right, black calc(100% - 1.25rem), transparent)",
                                        }}
                                      >
                                        <span className="inline-block w-max">
                                          {c.title}
                                        </span>
                                      </span>
                                    </button>
                                    <div className="absolute top-1/2 right-0.5 flex -translate-y-1/2 items-center rounded-md p-0.5 transition-opacity bg-[hsl(var(--background-main-sidebar))] shadow-md ring-1 ring-black/5 dark:ring-white/10 opacity-0 pointer-events-none group-hover/chat:opacity-100 group-hover/chat:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto">
                                      <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                          <button
                                            type="button"
                                            className="cursor-pointer flex h-6 w-6 items-center justify-center rounded-sm text-foreground transition-colors hover:bg-[hsl(var(--hover))]"
                                            aria-label={`Open chat actions for ${c.title}`}
                                          >
                                            <MoreVerticalIcon
                                              size={13}
                                              strokeWidth={1.1}
                                              className="shrink-0"
                                            />
                                          </button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent
                                          align="start"
                                          side="right"
                                          className="z-[13000] min-w-[140px]"
                                        >
                                          <DropdownMenuItem
                                            onClick={() => {
                                              removeProjectChat(c.id);
                                              if (isChatActive) router.push("/");
                                            }}
                                            className="gap-2 cursor-pointer text-destructive focus:text-destructive"
                                          >
                                            <TrashIcon size={14} strokeWidth={1.1} />
                                            Delete chat
                                          </DropdownMenuItem>
                                        </DropdownMenuContent>
                                      </DropdownMenu>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </ScrollArea>
          )}
        </nav>

        {/* Bottom Free Trial Card + User Profile Button */}
        <div className="mt-auto flex flex-col gap-1 pl-2 pr-2 pt-2 pb-3">
          {isSidebarCollapsed ? (
            <Tooltip delayDuration={200}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => router.push("/billing/renew")}
                  aria-label="Free trial - Subscribe"
                  className="relative ml-2 flex h-8 w-8 cursor-pointer items-center justify-center overflow-hidden rounded-sm border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 transition-colors hover:bg-emerald-500/20 dark:bg-emerald-500/15 dark:text-emerald-400"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-600/70 to-transparent dark:via-emerald-500/60"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-b from-emerald-600/10 via-transparent to-transparent dark:from-emerald-500/15"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-2 -top-2 h-6 w-6 rounded-full bg-emerald-500/30 blur-md dark:bg-emerald-500/35"
                  />
                  <CreditCardIcon size={18} strokeWidth={1.5} className="relative" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">Free trial · 15 days remaining</TooltipContent>
            </Tooltip>
          ) : (
            <div className="relative overflow-hidden rounded-md border border-border/60 bg-foreground/5 p-3">
              {/* Light dotted mask */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 dark:hidden"
                style={{
                  backgroundImage:
                    "radial-gradient(currentColor 1px, transparent 1.4px)",
                  backgroundSize: "14px 14px",
                  color: "rgb(0 0 0 / 0.07)",
                  maskImage:
                    "radial-gradient(ellipse 120% 100% at 50% 0%, black 30%, transparent 80%)",
                  WebkitMaskImage:
                    "radial-gradient(ellipse 120% 100% at 50% 0%, black 30%, transparent 80%)",
                }}
              />
              {/* Dark dotted mask */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 hidden dark:block"
                style={{
                  backgroundImage:
                    "radial-gradient(currentColor 1px, transparent 1.4px)",
                  backgroundSize: "14px 14px",
                  color: "rgb(255 255 255 / 0.08)",
                  maskImage:
                    "radial-gradient(ellipse 120% 100% at 50% 0%, black 30%, transparent 80%)",
                  WebkitMaskImage:
                    "radial-gradient(ellipse 120% 100% at 50% 0%, black 30%, transparent 80%)",
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-600/70 to-transparent dark:via-emerald-500/60"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-b from-emerald-600/5 via-transparent to-transparent dark:from-emerald-500/[0.07]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-emerald-500/15 blur-2xl dark:bg-emerald-500/20"
              />
              <div className="relative">
                <p className="text-xs font-medium text-foreground">Free trial</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  15 days remaining
                </p>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-foreground/10">
                  <div
                    className="h-full rounded-full bg-foreground/60"
                    style={{ width: "100%" }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => router.push("/billing/renew")}
                  className="btn-gradient mt-2.5 inline-flex h-7 w-full cursor-pointer items-center justify-center gap-1 rounded-full text-xs font-medium text-background"
                >
                  <span>Subscribe</span>
                  <ChevronRightIcon size={12} strokeWidth={1.5} className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}

          {/* User Profile / Settings Trigger */}
          {isSidebarCollapsed ? (
            <Tooltip delayDuration={200}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => openSettings("account")}
                  aria-label={userName}
                  className="flex h-8 items-center cursor-pointer border text-sm leading-none transition-colors ml-2 w-8 justify-center rounded-sm border-transparent text-foreground hover:bg-[hsl(var(--hover))]"
                >
                  <UserCircleIcon size={18} strokeWidth={1} className="shrink-0" />
                  <span className="min-w-0 flex-1 truncate text-left whitespace-nowrap leading-tight hidden">
                    {userName}
                  </span>
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">{userName}</TooltipContent>
            </Tooltip>
          ) : (
            <button
              type="button"
              onClick={() => openSettings("account")}
              className="flex h-8 items-center cursor-pointer border text-sm leading-none transition-colors w-full justify-start gap-3 rounded-sm pl-2 pr-3 border-transparent text-foreground hover:bg-[hsl(var(--hover))]"
            >
              <UserCircleIcon size={18} strokeWidth={1} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate text-left whitespace-nowrap leading-tight">
                {userName}
              </span>
            </button>
          )}
        </div>
      </div>
    </>
  );
}
