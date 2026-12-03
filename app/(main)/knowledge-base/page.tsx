"use client";

import React from "react";
import Link from "next/link";
import {
  ChevronRightIcon,
  FolderOutlineIcon,
  KnowledgeBaseIcon,
  PlusIcon,
  SearchIcon,
} from "@/components/icons/georetina-icons";
import { useButtonsStore } from "@/stores/use-buttons-store";

export default function KnowledgeBasePage() {
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);
  const sidebarOffset = isSidebarCollapsed
    ? "var(--sidebar-collapsed-width)"
    : "var(--sidebar-expanded-width)";

  return (
    <>
      <div
        className="flex h-screen overflow-hidden grow transition-all duration-300 text-foreground"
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
            className="flex justify-center px-4 py-4"
            style={{ borderBottom: "1px solid hsl(var(--sidebar-border))" }}
          >
            <button
              type="button"
              className="btn-gradient flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-background transition-all"
            >
              <PlusIcon size={14} strokeWidth={1.5} />
              Add Group
            </button>
          </div>

          <nav className="overflow-y-auto h-full px-4 pt-4">
            <ul className="space-y-2">
              <li className="group flex items-center justify-between hover:bg-[hsl(var(--hover))] rounded-md px-3 py-2 cursor-pointer transition-colors bg-foreground/10 text-foreground font-semibold">
                <div className="flex items-center">
                  <FolderOutlineIcon
                    size={20}
                    strokeWidth={1.5}
                    className="text-foreground"
                  />
                  <span className="ml-3 text-sm font-medium">All Documents</span>
                </div>
              </li>
            </ul>
          </nav>
        </aside>

        {/* Main Documents Content */}
        <div className="grow flex flex-col h-full min-h-0 min-w-0 pt-10 pb-3 px-4 sm:px-6 lg:px-10 xl:px-16">
          <h1 className="text-2xl text-foreground font-bold mb-2">
            All Documents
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

          <div className="mb-6">
            <div className="flex items-center">
              <div className="relative w-full max-w-md">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">
                  <SearchIcon size={16} strokeWidth={1.5} className="h-4 w-4" />
                </span>
                <input
                  type="text"
                  readOnly
                  placeholder="Search documents..."
                  className="flex h-10 w-full rounded-md border border-input bg-input-background px-3 py-2 text-base text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm pl-10"
                />
              </div>
              <button
                type="button"
                disabled
                className="btn-gradient ml-4 flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-background transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <PlusIcon size={14} strokeWidth={1.5} />
                Add Document
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0">
            <div className="relative overflow-hidden h-full max-h-full pb-2 rounded-lg border border-border">
              <div className="h-full w-full overflow-auto rounded-[inherit]">
                <table className="w-full caption-bottom text-sm mb-3 min-w-[42rem]">
                  <thead className="[&_tr]:border-b sticky top-0 bg-muted">
                    <tr className="border-b transition-colors hover:bg-[hsl(var(--hover))] dark:hover:bg-[hsl(240_2%_22%)]">
                      <th className="h-12 px-4 text-left align-middle font-semibold bg-muted text-foreground w-10">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked="false"
                          data-state="unchecked"
                          className="grid place-content-center peer h-4 w-4 shrink-0 rounded-sm border border-foreground/40 ring-offset-background"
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
                    <tr className="border-b transition-colors hover:bg-[hsl(var(--hover))] dark:hover:bg-[hsl(240_2%_22%)]">
                      <td
                        className="p-4 align-middle text-center text-muted-foreground"
                        colSpan={7}
                      >
                        No documents found.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Centered Upgrade Gate Overlay */}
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
            Let AI integrate geospatial analyses with your documents for richer,
            project-aware context.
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
    </>
  );
}
