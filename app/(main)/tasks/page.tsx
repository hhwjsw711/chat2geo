"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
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
  { id: "lulc_dynamic_world", label: "Land Use / Land Cover" },
  { id: "lulc_change", label: "Land Cover Change" },
  { id: "urban_heat_island", label: "Urban Heat Island" },
  { id: "air_pollution", label: "Atmospheric Air Quality" },
  { id: "climate_risk", label: "Climate & Precipitation Risk" },
  { id: "weather_forecast", label: "Weather Forecast" },
  { id: "forest_loss", label: "Forest Loss" },
  { id: "remote_sensing_flood", label: "Remote Sensing Flood Risk" },
  { id: "physics_flood_exposure", label: "Physics Flood Exposure" },
  { id: "vegetation_monitoring", label: "Vegetation Monitoring" },
  { id: "restoration_trajectory", label: "Restoration Trajectory" },
  { id: "wildfire_susceptibility", label: "Wildfire Susceptibility" },
  { id: "physical_risk_screening", label: "Physical Risk Screening" },
  { id: "roi_spatial_profile", label: "ROI Spatial Footprint" },
];

const ANALYSIS_LABEL_MAP = Object.fromEntries(
  ANALYSIS_OPTIONS.map((o) => [o.id, o.label])
);

function formatDuration(seconds?: number | null): string {
  if (!seconds || seconds <= 0) return "—";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m ${s}s`;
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
  const [newLocation, setNewLocation] = useState("Tokyo");
  const [newAnalysisType, setNewAnalysisType] = useState("urban_heat_island");
  const [newCron, setNewCron] = useState("0 9 * * 1");
  const [newPrompt, setNewPrompt] = useState(
    "Monitor urban heat island and daily peak temperatures."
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
          location: newLocation.trim() || "Tokyo, Japan",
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
        toast.success("Schedule created");
        await loadTasks();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to create schedule");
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
        toast.success("Task completed");
        await loadTasks();
        setActiveTab("completed");
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Task run failed");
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
      toast.error("Failed to update schedule");
    }
  };

  const handleDeleteTask = async (taskId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      toast.success("Task deleted");
    } else {
      toast.error("Failed to delete task");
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
    toast(task.lastResultSummary || "Run details saved.");
  };

  const tabButtonClass =
    "inline-flex cursor-pointer items-center justify-center whitespace-nowrap px-3 py-1.5 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground group/tab gap-1.5 rounded-md border border-transparent data-[state=active]:border-foreground/[0.12] data-[state=active]:shadow-none dark:data-[state=active]:bg-foreground/10 data-[state=inactive]:hover:bg-foreground/5 data-[state=inactive]:hover:text-foreground";

  const outcomeLabel =
    outcomeFilter === "all"
      ? `All (${outcomeCounts.all})`
      : outcomeFilter === "succeeded"
      ? `Succeeded (${outcomeCounts.succeeded})`
      : outcomeFilter === "failed"
      ? `Failed (${outcomeCounts.failed})`
      : `Cancelled (${outcomeCounts.cancelled})`;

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
              <h1 className="mb-2 text-2xl font-bold">Tasks</h1>
              <p className="text-sm text-muted-foreground">
                Track your analysis tasks and the schedules that run them.
              </p>
            </div>
            {!showTrialGate && (
              <button
                type="button"
                onClick={() => setCreateOpen((v) => !v)}
                className="btn-gradient inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-medium text-background transition-opacity hover:opacity-90"
              >
                <PlusIcon size={14} strokeWidth={1.8} />
                New Schedule
              </button>
            )}
          </div>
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
                  Create Recurring Geospatial Analysis Schedule
                </h2>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="cursor-pointer text-xs text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    Schedule Name
                  </label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Weekly Tokyo Heat Watch"
                    className="h-9 w-full rounded-md border border-input bg-input-background px-3 text-sm text-foreground"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    Target Location / ROI
                  </label>
                  <input
                    type="text"
                    required
                    value={newLocation}
                    onChange={(e) => setNewLocation(e.target.value)}
                    placeholder="Tokyo, Japan"
                    className="h-9 w-full rounded-md border border-input bg-input-background px-3 text-sm text-foreground"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    Analysis Pipeline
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
                    Cron Expression (UTC)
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
                  Analysis Prompt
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
                  {creating ? "Creating..." : "Create Schedule"}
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
                className="inline-flex h-10 items-center justify-center border border-border bg-muted p-1 text-muted-foreground rounded-lg"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "active"}
                  data-state={activeTab === "active" ? "active" : "inactive"}
                  onClick={() => setActiveTab("active")}
                  className={tabButtonClass}
                >
                  Active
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
                  Completed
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
                  Schedules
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
                        aria-label="Filter by outcome"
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
                          {opt} ({outcomeCounts[opt]})
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}

                <div className="relative min-w-0 flex-1 max-w-xs">
                  <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">
                    <SearchIcon size={16} strokeWidth={1.5} />
                  </span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search tasks..."
                    className="flex w-full border border-input bg-input-background px-3 py-2 text-base text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:text-sm h-9 rounded-lg pl-9"
                  />
                </div>

                <button
                  type="button"
                  onClick={loadTasks}
                  aria-label="Refresh tasks"
                  title="Refresh"
                  className="inline-flex cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border border-input bg-input-background hover:bg-hover h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                >
                  <RefreshIcon
                    size={16}
                    strokeWidth={1.5}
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
                  Scheduled tasks are not available on your plan
                </h2>
                <p className="mt-2 max-w-md text-sm text-muted-foreground">
                  Upgrade to Essentials or Pro to automate recurring geospatial
                  monitoring on custom cron schedules.
                </p>
                <Link
                  href="/billing/renew"
                  className="btn-gradient mt-6 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-background transition-all"
                >
                  <span>Upgrade plan</span>
                  <ChevronRightIcon size={14} strokeWidth={1.5} />
                </Link>
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="mt-0 flex min-h-0 flex-1 flex-col">
                <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border/80 bg-card/40 px-6 py-16 text-center">
                  <p className="text-sm font-medium text-foreground">
                    {activeTab === "active"
                      ? "No active tasks"
                      : activeTab === "completed"
                      ? "No completed tasks yet"
                      : "No schedules yet"}
                  </p>
                  <p className="mt-1 max-w-md text-xs text-muted-foreground">
                    {activeTab === "active"
                      ? "Tasks that are queued or currently running will show up here."
                      : activeTab === "completed"
                      ? "Run any analysis in chat or execute a schedule to see completed runs here."
                      : "Create a recurring schedule to automatically monitor land cover, urban heat, or air quality."}
                  </p>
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
                              aria-label={task.outcome ?? "succeeded"}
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
                            {task.projectName || "Personal Workspace"}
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
                              cron: {task.cronExpression}
                            </span>
                          )}
                          {task.nextRunAt && task.kind === "schedule" && (
                            <span className="text-[11px] text-muted-foreground">
                              Next: {formatShortDateUtc(task.nextRunAt)}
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
                                ? "Running..."
                                : "Run Now"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTogglePause(task)}
                              className="inline-flex h-8 cursor-pointer items-center rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted"
                            >
                              {task.status === "paused" ? "Resume" : "Pause"}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={(e) => handleDeleteTask(task.id, e)}
                          aria-label="Delete task"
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
