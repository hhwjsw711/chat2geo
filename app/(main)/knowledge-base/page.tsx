"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  ChevronRightIcon,
  FolderOutlineIcon,
  KnowledgeBaseIcon,
  MoreVerticalIcon,
  PencilEditIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
} from "@/components/icons/georetina-icons";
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
import { formatShortDateUtc } from "@/lib/utils/date-format";

interface KbDocument {
  id: string;
  groupId: string | null;
  name: string;
  type: string;
  ownerName: string;
  pages: number;
  chunkCount: number;
  preview: string;
  createdAt: string;
  updatedAt: string;
}

interface KbGroup {
  id: string;
  name: string;
  createdAt: string;
}

interface RagHit {
  documentId: string;
  documentName: string;
  page: number;
  score: number;
  snippet: string;
}

export default function KnowledgeBasePage() {
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const sidebarOffset = isSidebarCollapsed
    ? "var(--sidebar-collapsed-width)"
    : "var(--sidebar-expanded-width)";

  const [showTrialGate, setShowTrialGate] = useState(false);
  const [groups, setGroups] = useState<KbGroup[]>([]);
  const [documents, setDocuments] = useState<KbDocument[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [uploading, setUploading] = useState(false);
  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [renameGroupValue, setRenameGroupValue] = useState("");
  const [ragHits, setRagHits] = useState<RagHit[]>([]);
  const [searchingRag, setSearchingRag] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    text: string;
    tone: "success" | "error";
  } | null>(null);
  const [previewDoc, setPreviewDoc] = useState<KbDocument | null>(null);
  const [previewFullText, setPreviewFullText] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [editingDoc, setEditingDoc] = useState<KbDocument | null>(null);
  const [editDocName, setEditDocName] = useState("");
  const [editDocGroupId, setEditDocGroupId] = useState<string>("");
  const [savingDoc, setSavingDoc] = useState(false);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState<KbGroup | null>(
    null
  );
  const [deletingGroup, setDeletingGroup] = useState(false);
  const [confirmDeleteIds, setConfirmDeleteIds] = useState<string[]>([]);
  const [deletingDocs, setDeletingDocs] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
      .then((data: { usage?: { knowledgeBaseDocsLimit?: number } } | null) => {
        if (data?.usage && data.usage.knowledgeBaseDocsLimit === 0) {
          setShowTrialGate(true);
        }
      })
      .catch(() => {});
  }, []);

  const loadData = useCallback(async () => {
    try {
      const url = selectedGroupId
        ? `/api/knowledge-base/documents?groupId=${encodeURIComponent(selectedGroupId)}`
        : "/api/knowledge-base/documents";
      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as {
          documents?: KbDocument[];
          groups?: KbGroup[];
        };
        setDocuments(Array.isArray(data.documents) ? data.documents : []);
        setGroups(Array.isArray(data.groups) ? data.groups : []);
      }
    } catch {
      // ignore
    }
  }, [selectedGroupId]);

  useEffect(() => {
    loadData();
    setSelectedDocIds([]);
  }, [loadData]);

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setStatusMessage(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (selectedGroupId) formData.append("groupId", selectedGroupId);
      const res = await fetch("/api/knowledge-base/documents", {
        method: "POST",
        body: formData,
      });
      if (res.ok) {
        const data = await res.json();
        setStatusMessage({
          text: `Indexed "${data.document?.name}" (${data.document?.chunkCount ?? 1} searchable RAG chunks).`,
          tone: "success",
        });
        await loadData();
      } else {
        const data = await res.json().catch(() => ({}));
        setStatusMessage({
          text: data.error || "Failed to upload document.",
          tone: "error",
        });
      }
    } catch {
      setStatusMessage({
        text: "Network error while uploading document.",
        tone: "error",
      });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    const res = await fetch("/api/knowledge-base/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newGroupName.trim() }),
    });
    if (res.ok) {
      setNewGroupName("");
      setAddingGroup(false);
      toast.success("Group created");
      await loadData();
    } else {
      toast.error("Failed to create group");
    }
  };

  const handleRenameGroup = async (e: React.FormEvent, groupId: string) => {
    e.preventDefault();
    if (!renameGroupValue.trim()) return;
    const res = await fetch(
      `/api/knowledge-base/groups/${encodeURIComponent(groupId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: renameGroupValue.trim() }),
      }
    );
    if (res.ok) {
      setRenamingGroupId(null);
      setRenameGroupValue("");
      toast.success("Group renamed");
      await loadData();
    } else {
      toast.error("Failed to rename group");
    }
  };

  const executeDeleteGroup = async () => {
    if (!confirmDeleteGroup || deletingGroup) return;
    setDeletingGroup(true);
    try {
      const res = await fetch(
        `/api/knowledge-base/groups/${encodeURIComponent(confirmDeleteGroup.id)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        if (selectedGroupId === confirmDeleteGroup.id) setSelectedGroupId(null);
        toast.success("Group deleted (documents moved to All Documents)");
        setConfirmDeleteGroup(null);
        await loadData();
      } else {
        toast.error("Failed to delete group");
      }
    } finally {
      setDeletingGroup(false);
    }
  };

  const handleOpenPreview = async (doc: KbDocument) => {
    setPreviewDoc(doc);
    setPreviewFullText(null);
    setLoadingPreview(true);
    try {
      const res = await fetch(
        `/api/knowledge-base/documents/${encodeURIComponent(doc.id)}`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          document?: { contentText?: string };
        };
        setPreviewFullText(data.document?.contentText ?? doc.preview);
      } else {
        setPreviewFullText(doc.preview);
      }
    } catch {
      setPreviewFullText(doc.preview);
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleOpenEditDoc = (doc: KbDocument) => {
    setEditingDoc(doc);
    setEditDocName(doc.name);
    setEditDocGroupId(doc.groupId ?? "");
  };

  const handleSaveEditDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc || !editDocName.trim() || savingDoc) return;
    setSavingDoc(true);
    try {
      const res = await fetch(
        `/api/knowledge-base/documents/${encodeURIComponent(editingDoc.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: editDocName.trim(),
            groupId: editDocGroupId || null,
          }),
        }
      );
      if (res.ok) {
        toast.success("Document updated");
        setEditingDoc(null);
        await loadData();
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(data.error || "Failed to update document");
      }
    } finally {
      setSavingDoc(false);
    }
  };

  const executeConfirmedDelete = async () => {
    if (confirmDeleteIds.length === 0 || deletingDocs) return;
    setDeletingDocs(true);
    try {
      const results = await Promise.all(
        confirmDeleteIds.map(async (id) => {
          const res = await fetch(
            `/api/knowledge-base/documents/${encodeURIComponent(id)}`,
            { method: "DELETE" }
          );
          return { id, ok: res.ok };
        })
      );
      const succeeded = results.filter((r) => r.ok).map((r) => r.id);
      const failedCount = results.length - succeeded.length;
      if (succeeded.length > 0) {
        setDocuments((prev) => prev.filter((d) => !succeeded.includes(d.id)));
        setSelectedDocIds((prev) => prev.filter((x) => !succeeded.includes(x)));
        toast.success(
          `Deleted ${succeeded.length} ${succeeded.length === 1 ? "document" : "documents"}`
        );
      }
      if (failedCount > 0) {
        toast.error(
          `Failed to delete ${failedCount} ${failedCount === 1 ? "document" : "documents"}.`
        );
      }
      setConfirmDeleteIds([]);
    } finally {
      setDeletingDocs(false);
    }
  };

  const handleRagSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setRagHits([]);
      return;
    }
    setSearchingRag(true);
    try {
      const res = await fetch("/api/knowledge-base/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: searchQuery.trim(), limit: 5 }),
      });
      if (res.ok) {
        const data = (await res.json()) as { hits?: RagHit[] };
        setRagHits(Array.isArray(data.hits) ? data.hits : []);
      }
    } finally {
      setSearchingRag(false);
    }
  };

  const filteredDocs = useMemo(() => {
    if (!searchQuery.trim()) return documents;
    const q = searchQuery.toLowerCase();
    return documents.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.type.toLowerCase().includes(q) ||
        d.preview.toLowerCase().includes(q)
    );
  }, [documents, searchQuery]);

  const allSelected =
    filteredDocs.length > 0 &&
    filteredDocs.every((d) => selectedDocIds.includes(d.id));
  const someSelected =
    !allSelected && filteredDocs.some((d) => selectedDocIds.includes(d.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedDocIds([]);
    } else {
      setSelectedDocIds(filteredDocs.map((d) => d.id));
    }
  };

  const toggleSelectDoc = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const activeGroupTitle =
    selectedGroupId === null
      ? "All Documents"
      : groups.find((g) => g.id === selectedGroupId)?.name ?? "Documents";

  return (
    <>
      <div
        className="relative flex h-screen overflow-hidden grow transition-all duration-300 text-foreground"
        style={{
          backgroundColor: "hsl(var(--background-chat-area))",
          marginLeft: sidebarOffset,
        }}
      >
        {/* Left Document Groups Sidebar */}
        <aside
          className="w-56 lg:w-64 shrink-0 shadow-md pt-7 bg-[hsl(var(--background-sidebar))] dark:bg-[hsl(240,2%,20%)]"
          style={{ borderRight: "1px solid hsl(var(--sidebar-border))" }}
        >
          <div
            className="flex flex-col gap-2 px-4 py-4"
            style={{ borderBottom: "1px solid hsl(var(--sidebar-border))" }}
          >
            <button
              type="button"
              onClick={() => setAddingGroup((v) => !v)}
              className="btn-gradient mx-auto flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-background transition-all"
            >
              <PlusIcon size={14} strokeWidth={1.5} />
              Add Group
            </button>
            {addingGroup && (
              <form onSubmit={handleCreateGroup} className="mt-2 flex gap-1.5">
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="Group name..."
                  className="h-8 min-w-0 flex-1 rounded-md border border-input bg-input-background px-2 text-xs text-foreground"
                />
                <button
                  type="submit"
                  className="h-8 cursor-pointer rounded-md bg-foreground px-2.5 text-xs font-medium text-background"
                >
                  Save
                </button>
              </form>
            )}
          </div>

          <nav className="overflow-y-auto h-full px-4 pt-4">
            <ul className="space-y-1.5">
              <li
                onClick={() => setSelectedGroupId(null)}
                className={`group flex items-center justify-between hover:bg-[hsl(var(--hover))] rounded-md px-3 py-2 cursor-pointer transition-colors ${
                  selectedGroupId === null
                    ? "bg-foreground/10 text-foreground font-semibold"
                    : "text-muted-foreground"
                }`}
              >
                <div className="flex items-center">
                  <FolderOutlineIcon
                    size={20}
                    strokeWidth={1.5}
                    className="text-foreground"
                  />
                  <span className="ml-3 text-sm font-medium">All Documents</span>
                </div>
              </li>
              {groups.map((grp) => (
                <li
                  key={grp.id}
                  className={`group flex items-center justify-between hover:bg-[hsl(var(--hover))] rounded-md px-3 py-2 transition-colors ${
                    selectedGroupId === grp.id
                      ? "bg-foreground/10 text-foreground font-semibold"
                      : "text-muted-foreground"
                  }`}
                >
                  {renamingGroupId === grp.id ? (
                    <form
                      onSubmit={(e) => handleRenameGroup(e, grp.id)}
                      className="flex w-full items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        autoFocus
                        value={renameGroupValue}
                        onChange={(e) => setRenameGroupValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setRenamingGroupId(null);
                        }}
                        className="h-7 min-w-0 flex-1 rounded border border-input bg-input-background px-2 text-xs text-foreground"
                      />
                      <button
                        type="submit"
                        className="h-7 cursor-pointer rounded bg-foreground px-2 text-[11px] font-medium text-background"
                      >
                        OK
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedGroupId(grp.id)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center text-left"
                      >
                        <FolderOutlineIcon
                          size={18}
                          strokeWidth={1.5}
                          className="shrink-0"
                        />
                        <span className="ml-3 truncate text-sm font-medium">
                          {grp.name}
                        </span>
                      </button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label={`Group actions for ${grp.name}`}
                            className="ml-1 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded opacity-0 transition-opacity hover:bg-foreground/10 group-hover:opacity-100 focus:opacity-100"
                          >
                            <MoreVerticalIcon size={14} strokeWidth={1.3} />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="start"
                          side="right"
                          className="z-[13000] min-w-[140px]"
                        >
                          <DropdownMenuItem
                            onClick={() => {
                              setRenamingGroupId(grp.id);
                              setRenameGroupValue(grp.name);
                            }}
                            className="cursor-pointer gap-2"
                          >
                            <PencilEditIcon size={14} strokeWidth={1.3} />
                            Rename
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => setConfirmDeleteGroup(grp)}
                            className="cursor-pointer gap-2 text-destructive focus:text-destructive"
                          >
                            <TrashIcon size={14} strokeWidth={1.3} />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        {/* Main Documents Content */}
        <div className="grow flex flex-col h-full min-h-0 min-w-0 pt-10 pb-3 px-4 sm:px-6 lg:px-10 xl:px-16">
          <h1 className="text-2xl text-foreground font-bold mb-2">
            {activeGroupTitle}
          </h1>
          <p className="text-muted-foreground text-sm mb-4">
            Here you can add documents that you want your AI Assistants to
            access across the app.
          </p>
          <div
            data-orientation="horizontal"
            role="none"
            className="shrink-0 h-px w-full mt-1 mb-3 bg-border"
          />

          <div className="mb-4">
            <form
              onSubmit={handleRagSearch}
              className="flex flex-wrap items-center"
            >
              <div className="relative w-full max-w-md">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">
                  <SearchIcon size={16} strokeWidth={1.5} className="h-4 w-4" />
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search documents..."
                  className="flex h-10 w-full rounded-md border border-input bg-input-background px-3 py-2 text-base text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:text-sm pl-10 pr-24"
                />
                {searchQuery.trim() && (
                  <button
                    type="submit"
                    disabled={searchingRag}
                    className="absolute inset-y-1.5 right-1.5 inline-flex cursor-pointer items-center rounded border border-border bg-muted px-2 text-xs font-medium text-foreground hover:bg-hover disabled:opacity-50"
                  >
                    {searchingRag ? "Searching..." : "RAG Search"}
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.md,.csv,.json,.geojson"
                onChange={handleUploadFile}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="btn-gradient ml-4 flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-background transition-all disabled:opacity-50"
              >
                <PlusIcon size={14} strokeWidth={1.5} />
                {uploading ? "Indexing..." : "Add Document"}
              </button>
            </form>
            {statusMessage && (
              <p
                className={`mt-2 text-xs ${
                  statusMessage.tone === "error"
                    ? "text-destructive"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {statusMessage.text}
              </p>
            )}
          </div>

          {ragHits.length > 0 && (
            <div className="mb-4 rounded-lg border border-border bg-card p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">
                  RAG Retrieval Matches ({ragHits.length})
                </span>
                <button
                  type="button"
                  onClick={() => setRagHits([])}
                  className="cursor-pointer text-xs text-muted-foreground hover:text-foreground"
                >
                  Clear
                </button>
              </div>
              <div className="space-y-2 max-h-36 overflow-y-auto">
                {ragHits.map((hit, idx) => (
                  <div
                    key={`${hit.documentId}-${idx}`}
                    className="rounded border border-border/60 bg-muted/40 px-2.5 py-1.5 text-xs"
                  >
                    <div className="font-medium text-foreground">
                      {hit.documentName} · p.{hit.page} · relevance{" "}
                      {Math.round(hit.score * 100)}%
                    </div>
                    <p className="mt-0.5 text-muted-foreground line-clamp-2">
                      {hit.snippet}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex-1 min-h-0">
            <div className="relative overflow-hidden h-full max-h-full pb-2 rounded-lg border border-border">
              <div className="h-full w-full overflow-auto rounded-[inherit]">
                <table className="w-full caption-bottom text-sm mb-3 min-w-[42rem]">
                  <thead className="[&_tr]:border-b sticky top-0 bg-muted z-10">
                    <tr className="border-b transition-colors hover:bg-[hsl(var(--hover))] dark:hover:bg-[hsl(240_2%_22%)]">
                      <th className="h-12 px-4 text-left align-middle font-semibold bg-muted text-foreground w-10">
                        <Checkbox
                          aria-label="Select all documents"
                          checked={
                            allSelected
                              ? true
                              : someSelected
                              ? "indeterminate"
                              : false
                          }
                          onCheckedChange={toggleSelectAll}
                        />
                      </th>
                      <th className="h-12 px-4 text-left align-middle font-semibold bg-muted text-foreground">
                        <div className="flex items-center gap-4">
                          <span>Name</span>
                        </div>
                      </th>
                      <th className="h-12 px-4 align-middle font-semibold bg-muted text-foreground text-center">
                        Type
                      </th>
                      <th className="h-12 px-4 align-middle font-semibold bg-muted text-foreground text-center">
                        Owner
                      </th>
                      <th className="h-12 px-4 align-middle font-semibold bg-muted text-foreground text-center">
                        Pages
                      </th>
                      <th className="h-12 px-4 align-middle font-semibold bg-muted text-foreground text-center">
                        Created
                      </th>
                      <th className="h-12 px-4 align-middle font-semibold bg-muted text-foreground text-center">
                        Updated
                      </th>
                    </tr>
                  </thead>
                  <tbody className="[&_tr:last-child]:border-0">
                    {filteredDocs.length === 0 ? (
                      <tr className="border-b transition-colors hover:bg-[hsl(var(--hover))] dark:hover:bg-[hsl(240_2%_22%)]">
                        <td
                          className="p-4 align-middle text-center text-muted-foreground"
                          colSpan={7}
                        >
                          No documents found.
                        </td>
                      </tr>
                    ) : (
                      filteredDocs.map((doc) => {
                        const checked = selectedDocIds.includes(doc.id);
                        return (
                          <tr
                            key={doc.id}
                            className={`group border-b transition-colors hover:bg-[hsl(var(--hover))] dark:hover:bg-[hsl(240_2%_22%)] ${
                              checked ? "bg-foreground/[0.04]" : ""
                            }`}
                          >
                            <td className="px-4 py-3 align-middle">
                              <Checkbox
                                aria-label={`Select ${doc.name}`}
                                checked={checked}
                                onCheckedChange={() => toggleSelectDoc(doc.id)}
                              />
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => void handleOpenPreview(doc)}
                                className="cursor-pointer text-left hover:underline"
                              >
                                <div className="font-medium text-foreground">
                                  {doc.name}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  {doc.chunkCount} indexed RAG chunks
                                </div>
                              </button>
                            </td>
                            <td className="px-4 py-3 text-center">
                              <span className="rounded bg-muted px-2 py-0.5 text-xs font-mono">
                                {doc.type}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-center text-muted-foreground">
                              {doc.ownerName}
                            </td>
                            <td className="px-4 py-3 text-center text-muted-foreground tabular-nums">
                              {doc.pages}
                            </td>
                            <td className="px-4 py-3 text-center text-muted-foreground tabular-nums">
                              {formatShortDateUtc(doc.createdAt)}
                            </td>
                            <td className="px-4 py-3 text-center text-muted-foreground tabular-nums">
                              <div className="inline-flex items-center justify-center gap-2">
                                <span>
                                  {formatShortDateUtc(doc.updatedAt || doc.createdAt)}
                                </span>
                                <span className="inline-flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditDoc(doc)}
                                    aria-label={`Edit ${doc.name}`}
                                    title="Rename or move to group"
                                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                                  >
                                    <PencilEditIcon size={13} strokeWidth={1.6} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteIds([doc.id])}
                                    aria-label={`Delete ${doc.name}`}
                                    title="Delete document"
                                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-destructive"
                                  >
                                    <TrashIcon size={14} strokeWidth={1.6} />
                                  </button>
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        {/* Floating Bulk Delete Bar */}
        {selectedDocIds.length > 0 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-6 z-40 flex justify-center px-4">
            <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2 shadow-lg">
              <span className="px-2 text-sm font-medium text-foreground">
                {selectedDocIds.length} selected
              </span>
              <div className="h-5 w-px bg-border" />
              <button
                type="button"
                onClick={() => setSelectedDocIds([])}
                className="inline-flex h-8 cursor-pointer items-center rounded-full px-3 text-sm font-medium hover:bg-hover"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteIds([...selectedDocIds])}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-destructive px-3 text-sm font-medium text-destructive-foreground hover:bg-destructive/90"
              >
                <TrashIcon size={14} strokeWidth={1.5} />
                Delete
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Document Full Preview Dialog */}
      <Dialog
        open={Boolean(previewDoc)}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewDoc(null);
            setPreviewFullText(null);
          }
        }}
      >
        <DialogContent className="max-w-2xl z-[12001] bg-background">
          <DialogHeader>
            <DialogTitle className="truncate">{previewDoc?.name}</DialogTitle>
            <DialogDescription>
              {previewDoc?.type} · {previewDoc?.pages ?? 1} page(s) ·{" "}
              {previewDoc?.chunkCount ?? 0} indexed RAG chunks
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-96 overflow-y-auto rounded-md border border-border bg-muted/40 p-3 text-xs leading-relaxed text-foreground whitespace-pre-wrap">
            {loadingPreview
              ? "Loading full document text..."
              : previewFullText ||
                previewDoc?.preview ||
                "No text preview available for this document."}
          </div>
          <DialogFooter>
            <button
              type="button"
              onClick={() => {
                setPreviewDoc(null);
                setPreviewFullText(null);
              }}
              className="inline-flex h-9 cursor-pointer items-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted"
            >
              Close
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit / Move Document Dialog */}
      <Dialog
        open={Boolean(editingDoc)}
        onOpenChange={(open) => {
          if (!open && !savingDoc) setEditingDoc(null);
        }}
      >
        <DialogContent className="max-w-md z-[12001] bg-background">
          <form onSubmit={handleSaveEditDoc}>
            <DialogHeader>
              <DialogTitle>Edit document</DialogTitle>
              <DialogDescription>
                Rename this document or move it to another Knowledge Base group.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="edit-kb-doc-name"
                  className="text-sm font-medium"
                >
                  Document Name
                </label>
                <input
                  id="edit-kb-doc-name"
                  type="text"
                  required
                  maxLength={200}
                  value={editDocName}
                  onChange={(e) => setEditDocName(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-input-background px-3 text-sm text-foreground"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="edit-kb-doc-group"
                  className="text-sm font-medium"
                >
                  Document Group
                </label>
                <select
                  id="edit-kb-doc-group"
                  value={editDocGroupId}
                  onChange={(e) => setEditDocGroupId(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-input-background px-3 text-sm text-foreground"
                >
                  <option value="">All Documents (Ungrouped)</option>
                  {groups.map((grp) => (
                    <option key={grp.id} value={grp.id}>
                      {grp.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <DialogFooter className="gap-2">
              <button
                type="button"
                disabled={savingDoc}
                onClick={() => setEditingDoc(null)}
                className="inline-flex h-9 cursor-pointer items-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!editDocName.trim() || savingDoc}
                className="inline-flex h-9 cursor-pointer items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {savingDoc ? "Saving..." : "Save changes"}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete Group Dialog */}
      <Dialog
        open={Boolean(confirmDeleteGroup)}
        onOpenChange={(open) => {
          if (!open && !deletingGroup) setConfirmDeleteGroup(null);
        }}
      >
        <DialogContent className="max-w-md z-[12001] bg-background">
          <DialogHeader>
            <DialogTitle>Delete group?</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete{" "}
              <span className="font-medium text-foreground">
                {confirmDeleteGroup?.name}
              </span>
              ? Documents inside this group will be kept and moved to All
              Documents.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <button
              type="button"
              disabled={deletingGroup}
              onClick={() => setConfirmDeleteGroup(null)}
              className="inline-flex h-9 cursor-pointer items-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deletingGroup}
              onClick={executeDeleteGroup}
              className="inline-flex h-9 cursor-pointer items-center rounded-md bg-destructive px-4 text-sm font-medium text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
            >
              {deletingGroup ? "Deleting..." : "Delete group"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete Documents Dialog */}
      <Dialog
        open={confirmDeleteIds.length > 0}
        onOpenChange={(open) => {
          if (!open && !deletingDocs) setConfirmDeleteIds([]);
        }}
      >
        <DialogContent className="max-w-md z-[12001] bg-background">
          <DialogHeader>
            <DialogTitle>
              Delete {confirmDeleteIds.length}{" "}
              {confirmDeleteIds.length === 1 ? "document" : "documents"}?
            </DialogTitle>
            <DialogDescription>
              This permanently removes the selected{" "}
              {confirmDeleteIds.length === 1 ? "document" : "documents"} and
              their indexed RAG chunks from your Knowledge Base.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <button
              type="button"
              disabled={deletingDocs}
              onClick={() => setConfirmDeleteIds([])}
              className="inline-flex h-9 cursor-pointer items-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deletingDocs}
              onClick={executeConfirmedDelete}
              className="inline-flex h-9 cursor-pointer items-center rounded-md bg-destructive px-4 text-sm font-medium text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
            >
              {deletingDocs ? "Deleting..." : "Delete permanently"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Optional Trial Upgrade Gate Overlay */}
      {showTrialGate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="knowledge-base-upgrade-gate-title"
          className="fixed top-0 right-0 bottom-0 z-50 flex items-center justify-center bg-background/50 backdrop-blur-[2px] transition-all duration-300"
          style={{ left: sidebarOffset }}
        >
          <div className="mx-6 w-full max-w-md rounded-xl border border-border bg-background p-8 text-center shadow-lg">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full btn-gradient text-background">
              <KnowledgeBaseIcon size={22} strokeWidth={1.5} />
            </div>
            <h2
              id="knowledge-base-upgrade-gate-title"
              className="text-lg font-semibold mb-2 tracking-[-0.015em] sm:whitespace-nowrap"
            >
              Knowledge Base is not available on your plan
            </h2>
            <p className="text-sm text-muted-foreground mb-6">
              Let AI integrate geospatial analyses with your documents for
              richer, project-aware context.
            </p>
            <Link
              href="/billing/renew"
              className="btn-gradient inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-background transition-all"
            >
              <span>Upgrade to Pro</span>
              <ChevronRightIcon size={14} strokeWidth={1.5} />
            </Link>
          </div>
        </div>
      )}
    </>
  );
}
