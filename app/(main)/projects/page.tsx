"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  MoreVerticalIcon,
  NewChatIcon,
  PencilEditIcon,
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

const SHARE_FILTER_LABELS: Record<ShareFilter, string> = {
  all: "全部",
  active: "共享中",
  revoked: "已撤销",
};

function ProjectsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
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

  useEffect(() => {
    if (searchParams.get("new") === "1") {
      setCreateOpen(true);
      const params = new URLSearchParams(searchParams.toString());
      params.delete("new");
      const nextUrl = `/projects${params.toString() ? `?${params.toString()}` : ""}`;
      router.replace(nextUrl);
    }
  }, [searchParams, router]);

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
        toast.success(`已创建项目「${trimmed}」`);
        setNewName("");
        setNewDesc("");
        setNewIcon("folder");
        setCreateOpen(false);
      } else {
        toast.error("创建项目失败，请重试。");
      }
    } finally {
      setCreating(false);
    }
  };

  const searchPlaceholder =
    activeTab === "my-projects"
      ? "搜索我的项目..."
      : activeTab === "shared-by-me"
      ? "按项目或接收者搜索..."
      : "搜索共享项目...";

  const tabButtonClass =
    "inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap px-2 py-1.5 text-xs font-medium sm:px-3 sm:text-sm ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground group/tab gap-1 sm:gap-1.5 rounded-md border border-transparent data-[state=active]:border-foreground/[0.12] data-[state=active]:shadow-none dark:data-[state=active]:bg-foreground/10 data-[state=inactive]:hover:bg-foreground/5 data-[state=inactive]:hover:text-foreground";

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
        <div className="container mx-auto flex min-h-screen max-w-6xl flex-col px-4 pt-10 pb-12 sm:px-6">
          <h1 className="mb-2 text-2xl font-bold">项目</h1>
          <p className="mb-4 text-sm text-muted-foreground">
            管理您的项目以及已发送或收到的共享内容。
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
                className="inline-flex h-10 max-w-full items-center overflow-x-auto border border-border bg-muted p-1 text-muted-foreground rounded-lg self-start"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "my-projects"}
                  data-state={activeTab === "my-projects" ? "active" : "inactive"}
                  onClick={() => setActiveTab("my-projects")}
                  className={tabButtonClass}
                >
                  我的项目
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
                  我共享的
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
                  共享给我的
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
                        aria-label="筛选共享项目"
                        className="flex cursor-pointer items-center justify-between border border-input bg-input-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 h-9 w-full rounded-lg sm:w-32"
                      >
                        <span className="capitalize">
                          {SHARE_FILTER_LABELS[shareFilter]}
                        </span>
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
                            {SHARE_FILTER_LABELS[opt]}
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
                        ? "未找到匹配的项目"
                        : "暂无项目"}
                    </h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {searchQuery.trim()
                        ? `未找到包含「${searchQuery.trim()}」的项目。`
                        : "创建项目以归类相关的对话、研究区（ROI）与分析报告。"}
                    </p>
                    {searchQuery.trim() && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="mt-4 inline-flex h-9 cursor-pointer items-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted"
                      >
                        清除搜索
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
                              默认
                            </div>
                          )}
                          <div className="inline-flex items-center rounded-full py-0.5 font-semibold transition-colors border border-border bg-muted text-foreground h-5 px-1.5 text-[10px] capitalize">
                            {project.visibility === "shared" ? "已共享" : "私有"}
                          </div>
                        </div>

                        <div className="-mr-2 -mt-1 flex shrink-0 items-center gap-1">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                aria-label={`打开项目 ${project.name} 的操作菜单`}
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
                                编辑项目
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
                                        ? `已将「${project.name}」设为共享`
                                        : `已将「${project.name}」设为私有`
                                    );
                                  } else {
                                    toast.error("更新项目可见性失败。");
                                  }
                                }}
                                className="cursor-pointer gap-2"
                              >
                                <PencilEditIcon size={15} strokeWidth={1.1} />
                                {project.visibility === "shared"
                                  ? "设为私有"
                                  : "共享项目"}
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
                                删除项目
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>

                      <p className="line-clamp-2 flex-1 font-medium">
                        {project.name}
                      </p>
                      <p className="line-clamp-2 text-xs text-muted-foreground">
                        {project.description || "暂无描述"}
                      </p>

                      <div className="space-y-1 text-xs text-muted-foreground tabular-nums">
                        <span className="flex items-center gap-1.5">
                          <ClockIcon
                            size={14}
                            strokeWidth={1.5}
                            className="h-3.5 w-3.5"
                          />
                          <span>
                            创建于 {formatDateTimeUtc(project.createdAt)}
                          </span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <PencilEditIcon
                            size={14}
                            strokeWidth={1.5}
                            className="h-3.5 w-3.5"
                          />
                          <span>
                            更新于 {formatDateTimeUtc(project.updatedAt)}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-center justify-between border-t border-[hsl(var(--sidebar-border))] pt-3">
                        <span className="text-xs text-muted-foreground">
                          {project.chats.length} 条对话
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            router.push(`/chat-history?project=${project.id}`)
                          }
                          className="inline-flex cursor-pointer items-center gap-1 text-sm font-medium text-muted-foreground transition-all hover:translate-x-0.5 hover:text-foreground"
                        >
                          对话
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
                        ? "不记录已撤销的共享历史"
                        : "您尚未共享任何项目"}
                    </h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {shareFilter === "revoked"
                        ? "撤销项目共享后，该项目将立即恢复为「我的项目」中的私有状态。"
                        : "您可以在项目菜单中将项目设为共享，或在对话中分享分析报告。"}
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
                              共享中
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await updateProject(project.id, {
                                visibility: "private",
                              });
                              if (ok) {
                                toast.success(`已撤销「${project.name}」的共享`);
                              } else {
                                toast.error("撤销项目共享失败。");
                              }
                            }}
                            className="cursor-pointer text-xs font-medium text-destructive hover:underline"
                          >
                            撤销共享
                          </button>
                        </div>
                        <p className="font-medium">{project.name}</p>
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {project.description || "共享工作区项目"}
                        </p>
                        <div className="mt-auto flex items-center justify-end border-t border-[hsl(var(--sidebar-border))] pt-3">
                          <button
                            type="button"
                            onClick={() =>
                              router.push(`/chat-history?project=${project.id}`)
                            }
                            className="inline-flex cursor-pointer items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
                          >
                            查看对话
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
                    暂未收到共享项目
                  </h3>
                  <p className="mt-2 text-sm text-muted-foreground">
                    单租户自托管部署暂不支持多用户组织级项目共享。您可在任意对话中通过公开链接分享单份分析报告。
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
              <DialogTitle>新建项目</DialogTitle>
              <DialogDescription>
                将相关对话、研究区（ROI）与地理空间分析报告归类至独立工作区。
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">图标</label>
                <div className="grid grid-cols-6 gap-1.5">
                  {PROJECT_ICON_OPTIONS.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      title={label}
                      aria-label={label}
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
                  项目名称
                </label>
                <input
                  id="new-project-name"
                  type="text"
                  required
                  maxLength={120}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="例如：长江流域生态监测"
                  className="flex h-10 w-full rounded-md border border-input bg-input-background px-3 text-sm text-foreground"
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="new-project-desc"
                    className="text-sm font-medium"
                  >
                    项目描述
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
                  placeholder="选填描述"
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
                取消
              </button>
              <button
                type="submit"
                disabled={!newName.trim() || creating}
                className="inline-flex h-9 cursor-pointer items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
              >
                {creating ? "创建中..." : "创建项目"}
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
            <DialogTitle>确认删除项目？</DialogTitle>
            <DialogDescription>
              确定要删除项目「
              <span className="font-medium text-foreground">
                {confirmDeleteProject?.name}
              </span>
              」吗？该项目下的所有对话将自动移回个人工作区。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <button
              type="button"
              disabled={deletingProject}
              onClick={() => setConfirmDeleteProject(null)}
              className="inline-flex h-9 cursor-pointer items-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted disabled:opacity-40"
            >
              取消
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
                    toast.success(`已删除项目「${confirmDeleteProject.name}」`);
                    setConfirmDeleteProject(null);
                  } else {
                    toast.error("删除项目失败。");
                  }
                } finally {
                  setDeletingProject(false);
                }
              }}
              className="inline-flex h-9 cursor-pointer items-center rounded-md bg-destructive px-4 text-sm font-medium text-destructive-foreground hover:bg-destructive/90 disabled:opacity-40"
            >
              {deletingProject ? "删除中..." : "确认删除"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}

export default function ProjectsPage() {
  return (
    <Suspense fallback={null}>
      <ProjectsPageContent />
    </Suspense>
  );
}
