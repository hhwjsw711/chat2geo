"use client";

import React, { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronDownIcon,
  FolderIcon,
  MoveFolderIcon,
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
import { resetChatStores } from "@/utils/reset-chat-stores";

function ChatHistoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const projects = useWorkspaceStore((s) => s.projects);
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);

  const queryProjectId = searchParams.get("project");
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    queryProjectId || activeProjectId || projects[0]?.id || ""
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedChatIds, setSelectedChatIds] = useState<string[]>([]);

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

  const toggleSelectChat = (id: string) => {
    setSelectedChatIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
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
                <FolderIcon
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
                  onClick={() => setSelectedProjectId(project.id)}
                  className="cursor-pointer gap-2"
                >
                  <FolderIcon size={15} strokeWidth={1.4} className="text-muted-foreground" />
                  <span className="truncate">{project.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Chat list / Empty State */}
        <div className="flex-1 min-h-0">
          {filteredChats.length === 0 ? (
            <div className="rounded-lg border border-[hsl(var(--sidebar-border))] p-10 text-center">
              <h3 className="text-xl font-semibold text-foreground">
                No chats yet
              </h3>
              <p className="mt-2 text-muted-foreground">
                Start a new chat to see your history here.
              </p>
              <div className="mt-6">
                <button
                  type="button"
                  onClick={handleStartNewChat}
                  className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none disabled:pointer-events-none disabled:opacity-30 bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2"
                >
                  Start new chat
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-[hsl(var(--sidebar-border))]">
              <table className="w-full text-sm">
                <thead className="bg-muted border-b border-border">
                  <tr>
                    <th className="h-11 w-10 px-4 text-left" />
                    <th className="h-11 px-4 text-left font-semibold text-foreground">
                      Title
                    </th>
                    <th className="h-11 px-4 text-right font-semibold text-foreground">
                      Updated
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredChats.map((chat) => {
                    const checked = selectedChatIds.includes(chat.id);
                    return (
                      <tr
                        key={chat.id}
                        className="transition-colors hover:bg-[hsl(var(--hover))]"
                      >
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectChat(chat.id)}
                            className="h-4 w-4 rounded border-border"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => router.push(`/chat/${chat.id}`)}
                            className="font-medium text-foreground hover:underline text-left"
                          >
                            {chat.title}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-muted-foreground">
                          {chat.updatedAt}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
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
            disabled={selectedChatIds.length !== 1}
            title="Select one chat to move"
            className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-30 hover:bg-hover hover:text-accent-foreground h-9 px-3 rounded-full"
          >
            <MoveFolderIcon size={14} strokeWidth={1.5} className="mr-1" />
            Move
          </button>
          <button
            type="button"
            onClick={() => setSelectedChatIds([])}
            className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors h-9 px-3 rounded-full bg-destructive hover:bg-destructive/90 text-destructive-foreground"
          >
            <TrashIcon size={14} strokeWidth={1.5} className="mr-1" />
            Delete
          </button>
        </div>
      </div>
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
