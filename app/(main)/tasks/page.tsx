"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  FolderIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  TasksIcon,
  TrashIcon,
} from "@/components/icons/georetina-icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useButtonsStore } from "@/stores/use-buttons-store";
import { formatShortDateUtc } from "@/lib/utils/date-format";

type TasksTab = "active" | "completed" | "schedules";
type OutcomeFilter = "all" | "succeeded" | "failed" | "cancelled";

interface TaskItem {
  id: string;
  title: string;
  prompt: string;
  analysisType: string;
  location: string;
  projectId?: string | null;
  projectName?: string | null;
  kind: "run" | "schedule";
  cronExpression?: string | null;
  status: "active" | "completed" | "paused";
  outcome?: "succeeded" | "failed" | "cancelled" | null;
  durationSeconds?: number | null;
  lastRunAt?: string | null;
  nextRunAt?: string | null;
  lastResultSummary?: string | null;
  lastJobId?: string | null;
  lastChatId?: string | null;
  createdAt: string;
}

const ANALYSIS_OPTIONS = [
  { id: "lulc_dynamic_world", label: "土地利用与土地覆盖" },
  { id: "lulc_change", label: "土地覆盖变化监测" },
  { id: "urban_heat_island", label: "城市热岛效应" },
  { id: "air_pollution", label: "大气空气质量" },
  { id: "climate_risk", label: "气候与降水风险" },
  { id: "weather_forecast", label: "气象预报" },
  { id: "forest_loss", label: "森林损毁监测" },
  { id: "remote_sensing_flood", label: "遥感洪涝风险" },
  { id: "physics_flood_exposure", label: "物理模型洪水暴露分析" },
  { id: "vegetation_monitoring", label: "植被长势监测" },
  { id: "restoration_trajectory", label: "生态修复轨迹" },
  { id: "wildfire_susceptibility", label: "野火易发性评估" },
  { id: "physical_risk_screening", label: "物理气候风险筛查" },
  { id: "roi_spatial_profile", label: "研究区（ROI）空间画像" },
];

const ANALYSIS_LABEL_MAP = Object.fromEntries(
  ANALYSIS_OPTIONS.map((o) => [o.id, o.label])
);

const OUTCOME_LABELS: Record<OutcomeFilter, string> = {
  all: "全部",
  succeeded: "成功",
  failed: "失败",
  cancelled: "已取消",
};

function formatDuration(seconds?: number | null): string {
  if (!seconds || seconds <= 0) return "—";
  if (seconds < 60) return `${Math.round(seconds)}秒`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}分 ${s}秒`;
}

export default function TasksPage() {
  const router = useRouter();
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const [activeTab, setActiveTab] = useState<TasksTab>("active");
  const [searchQuery, setSearchQuery] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>("all");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [showTrialGate, setShowTrialGate] = useState(false);

  // Create form state
  const [newTitle, setNewTitle] = useState("");
  const [newLocation, setNewLocation] = useState("上海");
  const [newAnalysisType, setNewAnalysisType] = useState("urban_heat_island");
  const [newCron, setNewCron] = useState("0 9 * * 1");
  const [newPrompt, setNewPrompt] = useState(
    "监测城市热岛效应与日间最高地表温度变化。"
  );
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("plan") === "trial") {
        setShowTrialGate(true);
        return;
      }
    }
    fetch("/api/v1/usage")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { usage?: { plan?: string } } | null) => {
        if (data?.usage?.plan?.toLowerCase() === "trial") {
          setShowTrialGate(true);
        }
      })
      .catch(() => {});
  }, []);

  const loadTasks = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch("/api/tasks");
      if (res.ok) {
        const data = (await res.json()) as { tasks?: TaskItem[] };
        setTasks(Array.isArray(data.tasks) ? data.tasks : []);
      }
    } finally {
      setTimeout(() => setIsRefreshing(false), 220);
    }
  }, []);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const activeRuns = useMemo(
    () => tasks.filter((t) => t.kind === "run" && t.status === "active"),
    [tasks]
  );
  const completedRuns = useMemo(
    () => tasks.filter((t) => t.kind === "run" && t.status === "completed"),
    [tasks]
  );
  const schedules = useMemo(
    () => tasks.filter((t) => t.kind === "schedule"),
    [tasks]
  );

  const outcomeCounts = useMemo(() => {
    return {
      all: completedRuns.length,
      succeeded: completedRuns.filter((t) => t.outcome === "succeeded").length,
      failed: completedRuns.filter((t) => t.outcome === "failed").length,
      cancelled: completedRuns.filter((t) => t.outcome === "cancelled").length,
    };
  }, [completedRuns]);

  const visibleItems = useMemo(() => {
    let base =
      activeTab === "active"
        ? activeRuns
        : activeTab === "completed"
        ? completedRuns.filter(
            (t) => outcomeFilter === "all" || t.outcome === outcomeFilter
          )
        : schedules;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      base = base.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.location.toLowerCase().includes(q) ||
          t.prompt.toLowerCase().includes(q)
      );
    }
    return base;
  }, [activeTab, activeRuns, completedRuns, schedules, outcomeFilter, searchQuery]);

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newPrompt.trim() || creating) return;
    setCreating(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim(),
          location: newLocation.trim() || "上海",
          analysisType: newAnalysisType,
          cronExpression: newCron.trim() || "0 9 * * 1",
          prompt: newPrompt.trim(),
          kind: "schedule",
        }),
      });
      if (res.ok) {
        setNewTitle("");
        setCreateOpen(false);
        setActiveTab("schedules");
        toast.success("定时任务已创建");
        await loadTasks();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "创建定时任务失败");
      }
    } finally {
      setCreating(false);
    }
  };

  const handleRunTaskNow = async (taskId: string) => {
    setRunningTaskId(taskId);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/run`, {
        method: "POST",
      });
      if (res.ok) {
        toast.success("任务执行完成");
        await loadTasks();
        setActiveTab("completed");
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "任务执行失败");
        await loadTasks();
      }
    } finally {
      setRunningTaskId(null);
    }
  };

  const handleTogglePause = async (task: TaskItem) => {
    const nextStatus = task.status === "paused" ? "active" : "paused";
    const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      await loadTasks();
    } else {
      toast.error("更新定时任务失败");
    }
  };

  const handleDeleteTask = async (taskId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      toast.success("任务已删除");
    } else {
      toast.error("删除任务失败");
    }
  };

  const handleOpenCompletedTask = async (task: TaskItem) => {
    if (task.lastChatId) {
      router.push(`/chat/${task.lastChatId}`);
      return;
    }
    if (task.lastJobId) {
      try {
        const res = await fetch(`/api/v1/analyses/${encodeURIComponent(task.lastJobId)}`);
        if (res.ok) {
          const data = (await res.json()) as {
            analysis?: { reportId?: string };
            job?: { reportId?: string };
          };
          const reportId = data.analysis?.reportId ?? data.job?.reportId;
          if (reportId) {
            router.push(`/reports/${encodeURIComponent(reportId)}`);
            return;
          }
        }
      } catch {
        // fall through
      }
    }
    toast(task.lastResultSummary || "运行详情已保存。");
  };

  const tabButtonClass =
    "inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap px-2 py-1.5 text-xs font-medium sm:px-3 sm:text-sm ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground group/tab gap-1 sm:gap-1.5 rounded-md border border-transparent data-[state=active]:border-foreground/[0.12] data-[state=active]:shadow-none dark:data-[state=active]:bg-foreground/10 data-[state=inactive]:hover:bg-foreground/5 data-[state=inactive]:hover:text-foreground";

  const outcomeLabel = `${OUTCOME_LABELS[outcomeFilter]}（${outcomeCounts[outcomeFilter]}）`;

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
          <h1 className="mb-2 text-2xl font-bold">定时任务</h1>
          <p className="mb-4 text-sm text-muted-foreground">
            追踪您的分析任务以及定时调度计划。
          </p>
          <div
            data-orientation="horizontal"
            role="none"
            className="shrink-0 h-px w-full mb-5 bg-border"
          />

          {createOpen && !showTrialGate && (
            <form
              onSubmit={handleCreateSchedule}
              className="mb-5 rounded-xl border border-border bg-card p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground">
                  创建周期性地理空间分析定时任务
                </h2>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="cursor-pointer text-xs text-muted-foreground hover:text-foreground"
                >
                  取消
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    任务名称
                  </label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="例如：上海每周热岛监测"
                    className="h-9 w-full rounded-md border border-input bg-input-background px-3 text-sm text-foreground"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    目标区域 / 研究区（ROI）
                  </label>
                  <input
                    type="text"
                    required
                    value={newLocation}
                    onChange={(e) => setNewLocation(e.target.value)}
                    placeholder="例如：上海，中国"
                    className="h-9 w-full rounded-md border border-input bg-input-background px-3 text-sm text-foreground"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    分析模型
                  </label>
                  <select
                    value={newAnalysisType}
                    onChange={(e) => setNewAnalysisType(e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-input-background px-2.5 text-sm text-foreground"
                  >
                    {ANALYSIS_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    Cron 表达式（UTC）
                  </label>
                  <input
                    type="text"
                    value={newCron}
                    onChange={(e) => setNewCron(e.target.value)}
                    placeholder="0 9 * * 1"
                    className="h-9 w-full rounded-md border border-input bg-input-background px-3 font-mono text-xs text-foreground"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  分析提示词
                </label>
                <input
                  type="text"
                  required
                  value={newPrompt}
                  onChange={(e) => setNewPrompt(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-input-background px-3 text-sm text-foreground"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={creating}
                  className="btn-gradient inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-medium text-background disabled:opacity-50"
                >
                  {creating ? "创建中..." : "创建定时任务"}
                </button>
              </div>
            </form>
          )}

          <div
            dir="ltr"
            data-orientation="horizontal"
            className="flex min-h-0 flex-1 flex-col"
          >
            {/* Tabs + Right Toolbar */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-orientation="horizontal"
                className="inline-flex h-10 max-w-full items-center overflow-x-auto border border-border bg-muted p-1 text-muted-foreground rounded-lg"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "active"}
                  data-state={activeTab === "active" ? "active" : "inactive"}
                  onClick={() => setActiveTab("active")}
                  className={tabButtonClass}
                >
                  进行中
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-foreground/10 px-1.5 text-[11px] font-medium leading-5 text-foreground/75">
                    {activeRuns.length}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "completed"}
                  data-state={activeTab === "completed" ? "active" : "inactive"}
                  onClick={() => setActiveTab("completed")}
                  className={tabButtonClass}
                >
                  已完成
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-foreground/10 px-1.5 text-[11px] font-medium leading-5 text-foreground/75">
                    {completedRuns.length}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "schedules"}
                  data-state={activeTab === "schedules" ? "active" : "inactive"}
                  onClick={() => setActiveTab("schedules")}
                  className={tabButtonClass}
                >
                  定时计划
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-foreground/10 px-1.5 text-[11px] font-medium leading-5 text-foreground/75">
                    {schedules.length}
                  </span>
                </button>
              </div>

              <div className="flex min-w-0 grow items-center justify-end gap-2">
                {activeTab === "completed" && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label="按执行结果筛选"
                        className="flex cursor-pointer items-center justify-between border border-input bg-input-background px-3 py-2 ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 h-9 w-40 shrink-0 rounded-lg text-sm"
                      >
                        <span>{outcomeLabel}</span>
                        <ChevronDownIcon
                          size={16}
                          strokeWidth={1.5}
                          className="opacity-50"
                        />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className="z-[13000] min-w-[160px]"
                    >
                      {(
                        ["all", "succeeded", "failed", "cancelled"] as OutcomeFilter[]
                      ).map((opt) => (
                        <DropdownMenuItem
                          key={opt}
                          onClick={() => setOutcomeFilter(opt)}
                          className="cursor-pointer capitalize"
                        >
                          {OUTCOME_LABELS[opt]}（{outcomeCounts[opt]}）
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}

                {activeTab === "schedules" && !showTrialGate && (
                  <button
                    type="button"
                    onClick={() => setCreateOpen((v) => !v)}
                    className="btn-gradient inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-medium text-background transition-opacity hover:opacity-90"
                  >
                    <PlusIcon size={14} strokeWidth={1.8} />
                    新建定时任务
                  </button>
                )}

                <div className="relative min-w-0 flex-1 max-w-xs">
                  <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">
                    <SearchIcon size={16} strokeWidth={1.5} />
                  </span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      activeTab === "schedules"
                        ? "搜索定时计划..."
                        : "搜索任务..."
                    }
                    className="flex h-10 w-full border border-input bg-input-background px-3 py-2 text-base text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:text-sm pl-10 rounded-lg"
                  />
                </div>

                <button
                  type="button"
                  onClick={loadTasks}
                  aria-label={
                    activeTab === "schedules"
                      ? "刷新定时计划"
                      : "刷新任务"
                  }
                  title="刷新"
                  className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none disabled:pointer-events-none disabled:opacity-30 hover:bg-hover hover:text-accent-foreground h-10 w-10 rounded-lg shrink-0"
                >
                  <RefreshIcon
                    size={16}
                    strokeWidth={1.2}
                    className={isRefreshing ? "animate-spin" : ""}
                  />
                </button>
              </div>
            </div>

            {/* Schedules Trial Gate when ?plan=trial */}
            {activeTab === "schedules" && showTrialGate ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-border bg-card/60 px-6 py-16 text-center">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full btn-gradient text-background">
                  <TasksIcon size={22} strokeWidth={1.5} />
                </div>
                <h2 className="text-lg font-semibold text-foreground">
                  当前套餐暂不支持定时任务
                </h2>
                <p className="mt-2 max-w-md text-sm text-muted-foreground">
                  升级至入门版或专业版套餐，通过自定义 Cron 表达式自动执行周期性地理空间监测。
                </p>
                <Link
                  href="/billing/renew"
                  className="btn-gradient mt-6 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-background transition-all"
                >
                  <span>升级套餐</span>
                  <ChevronRightIcon size={14} strokeWidth={1.5} />
                </Link>
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="mt-0 min-h-0 flex-1">
                <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                  {activeTab === "active"
                    ? "当前暂无进行中的任务。您启动的分析任务将显示在这里。"
                    : activeTab === "completed"
                    ? "暂无已完成任务。在对话中运行分析或执行定时计划后，历史记录将显示在这里。"
                    : "暂无定时计划。点击上方「新建定时任务」以自动化周期性地理空间监测。"}
                </div>
              </div>
            ) : activeTab === "completed" ? (
              /* Harvested 3-column Completed Task Card Grid (<article role="button">) */
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {visibleItems.map((task) => {
                  const statusColor =
                    task.outcome === "failed"
                      ? "bg-red-500"
                      : task.outcome === "cancelled"
                      ? "bg-amber-500"
                      : "bg-emerald-500";
                  const categoryLabel =
                    ANALYSIS_LABEL_MAP[task.analysisType] ?? task.analysisType;
                  return (
                    <article
                      key={task.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleOpenCompletedTask(task)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleOpenCompletedTask(task);
                        }
                      }}
                      className="group relative flex h-full cursor-pointer flex-col justify-between rounded-xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))] p-4 transition-all hover:border-foreground/25 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${statusColor}`}
                              aria-label={OUTCOME_LABELS[task.outcome ?? "succeeded"]}
                            />
                            <h3 className="truncate text-sm font-semibold text-foreground">
                              {task.title}
                            </h3>
                          </div>
                          <ChevronRightIcon
                            size={16}
                            strokeWidth={1.6}
                            className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                          />
                        </div>

                        <p className="mt-1.5 text-xs font-medium text-muted-foreground">
                          {categoryLabel}
                        </p>

                        {task.lastResultSummary && (
                          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-foreground/80">
                            {task.lastResultSummary}
                          </p>
                        )}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[hsl(var(--sidebar-border))] pt-3 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5 truncate max-w-[55%]">
                          <FolderIcon size={13} strokeWidth={1.5} className="shrink-0" />
                          <span className="truncate">
                            {task.projectName || "个人工作区"}
                          </span>
                        </span>

                        <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                          <span>
                            {formatShortDateUtc(task.lastRunAt || task.createdAt)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <ClockIcon size={12} strokeWidth={1.5} />
                            {formatDuration(task.durationSeconds)}
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-3">
                {visibleItems.map((task) => (
                  <div
                    key={task.id}
                    className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/20"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-foreground">
                            {task.title}
                          </h3>
                          <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {task.location}
                          </span>
                          <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {ANALYSIS_LABEL_MAP[task.analysisType] ??
                              task.analysisType}
                          </span>
                          {task.cronExpression && (
                            <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-mono text-muted-foreground">
                              Cron: {task.cronExpression}
                            </span>
                          )}
                          {task.nextRunAt && task.kind === "schedule" && (
                            <span className="text-[11px] text-muted-foreground">
                              下次执行：{formatShortDateUtc(task.nextRunAt)}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {task.prompt}
                        </p>
                        {task.lastResultSummary && (
                          <p className="mt-2 rounded-md border border-border/60 bg-muted/40 px-3 py-2 text-xs text-foreground">
                            {task.lastResultSummary}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {task.kind === "schedule" && (
                          <>
                            <button
                              type="button"
                              disabled={runningTaskId === task.id}
                              onClick={() => handleRunTaskNow(task.id)}
                              className="inline-flex h-8 cursor-pointer items-center rounded-md bg-foreground px-3 text-xs font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                            >
                              {runningTaskId === task.id
                                ? "运行中..."
                                : "立即运行"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTogglePause(task)}
                              className="inline-flex h-8 cursor-pointer items-center rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted"
                            >
                              {task.status === "paused" ? "恢复" : "暂停"}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={(e) => handleDeleteTask(task.id, e)}
                          aria-label="删除任务"
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                        >
                          <TrashIcon size={14} strokeWidth={1.6} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
