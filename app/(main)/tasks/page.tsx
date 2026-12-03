"use client";

import React, { useState } from "react";
import {
  ChevronDownIcon,
  RefreshIcon,
  SearchIcon,
} from "@/components/icons/georetina-icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useButtonsStore } from "@/stores/use-buttons-store";

type TasksTab = "active" | "completed" | "schedules";
type OutcomeFilter = "all" | "succeeded" | "failed" | "cancelled";

export default function TasksPage() {
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const [activeTab, setActiveTab] = useState<TasksTab>("active");
  const [searchQuery, setSearchQuery] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>("all");
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => setIsRefreshing(false), 450);
  };

  const tabButtonClass =
    "inline-flex cursor-pointer items-center justify-center whitespace-nowrap px-3 py-1.5 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground group/tab gap-1.5 rounded-md border border-transparent data-[state=active]:border-foreground/[0.12] data-[state=active]:shadow-none dark:data-[state=active]:bg-foreground/10 data-[state=inactive]:hover:bg-foreground/5 data-[state=inactive]:hover:text-foreground";

  const outcomeLabel =
    outcomeFilter === "all"
      ? "All (0)"
      : outcomeFilter === "succeeded"
      ? "Succeeded (0)"
      : outcomeFilter === "failed"
      ? "Failed (0)"
      : "Cancelled (0)";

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
          <h1 className="mb-2 text-2xl font-bold">Tasks</h1>
          <p className="mb-4 text-sm text-muted-foreground">
            Track your analysis tasks and the schedules that run them.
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
                    0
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
                    0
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
                    0
                  </span>
                </button>
              </div>

              <div className="flex min-w-0 grow items-center justify-end gap-2">
                {activeTab === "completed" && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        role="combobox"
                        aria-expanded="false"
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
                    <DropdownMenuContent align="end" className="z-[13000] min-w-[160px]">
                      {(["all", "succeeded", "failed", "cancelled"] as OutcomeFilter[]).map(
                        (opt) => (
                          <DropdownMenuItem
                            key={opt}
                            onClick={() => setOutcomeFilter(opt)}
                            className="cursor-pointer capitalize"
                          >
                            {opt} (0)
                          </DropdownMenuItem>
                        )
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}

                <div className="relative min-w-[10rem] flex-1 sm:max-w-[18rem]">
                  <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">
                    <SearchIcon size={16} strokeWidth={1.5} className="h-4 w-4" />
                  </span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      activeTab === "schedules"
                        ? "Search schedules..."
                        : "Search tasks..."
                    }
                    className="flex h-10 w-full border border-input bg-input-background px-3 py-2 text-base text-foreground ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm pl-10 rounded-lg"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleRefresh}
                  aria-label={
                    activeTab === "schedules"
                      ? "Refresh schedules"
                      : "Refresh tasks"
                  }
                  className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none hover:bg-hover hover:text-accent-foreground h-10 w-10 rounded-lg"
                >
                  <RefreshIcon
                    size={16}
                    strokeWidth={1.2}
                    className={isRefreshing ? "animate-spin" : ""}
                  />
                </button>
              </div>
            </div>

            {/* Tab Panels */}
            {activeTab === "active" && (
              <div role="tabpanel" className="mt-0 min-h-0 flex-1">
                <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                  No active tasks. Anything you start will show up here.
                </div>
              </div>
            )}

            {activeTab === "completed" && (
              <div role="tabpanel" className="mt-0 min-h-0 flex-1">
                <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                  No completed tasks yet.
                </div>
              </div>
            )}

            {activeTab === "schedules" && (
              <div role="tabpanel" className="mt-0 min-h-0 flex-1">
                <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                  Your plan does not include scheduled tasks.
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
