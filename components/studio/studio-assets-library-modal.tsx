"use client";

import React, { useEffect, useState } from "react";
import { useStudioStore } from "@/stores/use-studio-store";
import { useWorkspaceStore } from "@/stores/use-workspace-store";
import {
  ChevronDownIcon,
  CloseIcon,
  FolderIcon,
  SearchIcon,
} from "@/components/icons/georetina-icons";

type AssetSourceTab = "outputs" | "uploads" | "regions" | "connected";

const SOURCE_TABS: Array<{
  id: AssetSourceTab;
  label: string;
  emptyText: string;
}> = [
  {
    id: "outputs",
    label: "Analysis outputs",
    emptyText: "No analysis outputs yet.",
  },
  {
    id: "uploads",
    label: "Uploaded files",
    emptyText: "No uploaded files yet.",
  },
  {
    id: "regions",
    label: "Regions of interest",
    emptyText: "No saved regions of interest yet.",
  },
  {
    id: "connected",
    label: "Connected accounts",
    emptyText: "No connected account files available.",
  },
];

export default function StudioAssetsLibraryModal() {
  const open = useStudioStore((s) => s.assetsLibraryOpen);
  const setOpen = useStudioStore((s) => s.setAssetsLibraryOpen);
  const projects = useWorkspaceStore((s) => s.projects);

  const [sourceTab, setSourceTab] = useState<AssetSourceTab>("outputs");
  const [query, setQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState<string>("all");
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setOpen]);

  if (!open) return null;

  const activeSource =
    SOURCE_TABS.find((t) => t.id === sourceTab) ?? SOURCE_TABS[0];
  const selectedProjectLabel =
    projectFilter === "all"
      ? "All projects"
      : projects.find((p) => p.id === projectFilter)?.name ?? "All projects";

  return (
    <div className="fixed inset-0 z-[12000] flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/80"
        onClick={() => setOpen(false)}
      />

      {/* Dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="studio-assets-library-title"
        aria-describedby="studio-assets-library-desc"
        data-state="open"
        className="fixed left-[50%] top-[50%] z-[12001] translate-x-[-50%] translate-y-[-50%] border bg-background shadow-lg duration-200 sm:rounded-lg flex h-[min(680px,88vh)] w-[min(960px,92vw)] max-w-none flex-col gap-0 overflow-hidden border-[hsl(var(--sidebar-border))] p-0"
        style={{ backgroundColor: "hsl(var(--background-chat-area))" }}
      >
        {/* Header */}
        <div className="flex flex-col space-y-1.5 sm:text-left px-6 pt-6 pb-4 text-left">
          <h2
            id="studio-assets-library-title"
            className="text-lg font-semibold leading-none tracking-tight"
          >
            Assets Library
          </h2>
          <p
            id="studio-assets-library-desc"
            className="text-sm text-muted-foreground"
          >
            Add files from your analyses, uploads, regions and connected
            accounts as layers. They download to this browser; the originals
            stay as they are.
          </p>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 border-t border-[hsl(var(--sidebar-border))]">
          {/* Left Source Navigation */}
          <nav
            aria-label="Assets library sources"
            className="w-56 shrink-0 space-y-0.5 border-r border-[hsl(var(--sidebar-border))] p-3"
          >
            {SOURCE_TABS.map((tab) => {
              const active = tab.id === sourceTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => setSourceTab(tab.id)}
                  className={`flex h-9 w-full cursor-pointer items-center gap-2 rounded-sm px-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    active
                      ? "bg-foreground/10 font-medium ring-1 ring-foreground/10 ring-inset"
                      : "hover:bg-hover"
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">{tab.label}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    0
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Right File Browser */}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-3 px-4 py-3">
              <label htmlFor="studio-assets-search" className="sr-only">
                Find a file
              </label>
              <div className="relative min-w-0 flex-1">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">
                  <SearchIcon size={16} />
                </span>
                <input
                  id="studio-assets-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find by name, analysis or project"
                  className="flex h-10 w-full rounded-md border border-input bg-input-background px-3 py-2 text-base text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:text-sm pl-10"
                />
              </div>

              <div className="relative w-56 shrink-0">
                <button
                  type="button"
                  role="combobox"
                  aria-expanded={projectMenuOpen}
                  aria-label="Project"
                  onClick={() => setProjectMenuOpen(!projectMenuOpen)}
                  className="flex h-10 w-full cursor-pointer items-center justify-between rounded-md border border-input bg-input-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <FolderIcon
                      size={16}
                      className="shrink-0 text-muted-foreground"
                    />
                    <span className="truncate">{selectedProjectLabel}</span>
                  </div>
                  <ChevronDownIcon size={16} className="opacity-50" />
                </button>

                {projectMenuOpen && (
                  <div className="absolute right-0 top-full z-20 mt-1 w-full rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md">
                    <button
                      type="button"
                      onClick={() => {
                        setProjectFilter("all");
                        setProjectMenuOpen(false);
                      }}
                      className={`flex w-full cursor-pointer items-center rounded-sm px-2.5 py-1.5 text-left text-sm hover:bg-hover ${
                        projectFilter === "all" ? "font-medium bg-hover" : ""
                      }`}
                    >
                      All projects
                    </button>
                    {projects.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setProjectFilter(p.id);
                          setProjectMenuOpen(false);
                        }}
                        className={`flex w-full cursor-pointer items-center rounded-sm px-2.5 py-1.5 text-left text-sm hover:bg-hover ${
                          projectFilter === p.id ? "font-medium bg-hover" : ""
                        }`}
                      >
                        <span className="truncate">{p.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto border-t border-[hsl(var(--sidebar-border))]">
              <div className="flex h-full items-center justify-center px-4 py-10 text-sm text-muted-foreground">
                {activeSource.emptyText}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2 border-t border-[hsl(var(--sidebar-border))] px-6 py-4">
          <p className="mr-2 min-w-0 flex-1 text-xs leading-[18px] text-muted-foreground">
            Choose the files to add. Each opens as a layer in Contents.
          </p>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors hover:bg-hover hover:text-accent-foreground h-9 px-3 rounded-full focus-visible:ring-2 focus-visible:ring-ring"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled
            className="btn-gradient inline-flex cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium whitespace-nowrap text-background transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
          >
            Add
          </button>
        </div>

        {/* Close Button */}
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="absolute right-4 top-4 cursor-pointer rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        >
          <CloseIcon size={16} />
          <span className="sr-only">Close</span>
        </button>
      </div>
    </div>
  );
}
