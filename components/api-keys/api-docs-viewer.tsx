"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  ApiDocBookIcon,
  CalendarGridIcon,
  CheckIcon,
  CopyIcon,
  GlobeBaseUrlIcon,
  HamburgerLinesIcon,
} from "@/components/icons/georetina-icons";
import type { ApiDocTocItem } from "@/lib/georetina-api-docs-data";

import { formatFullDateUtc } from "@/lib/utils/date-format";

function formatDocDate(iso: string): string {
  return formatFullDateUtc(iso || "2026-08-27");
}

export default function ApiDocsViewer({
  baseUrl,
  lastUpdatedIso,
  tocItems,
  articleHtml,
}: {
  baseUrl: string;
  lastUpdatedIso: string;
  tocItems: ApiDocTocItem[];
  articleHtml: string;
}) {
  const [copiedBaseUrl, setCopiedBaseUrl] = useState(false);
  const [activeId, setActiveId] = useState<string>(tocItems[0]?.id || "quick-start");
  const [mobileTocOpen, setMobileTocOpen] = useState(false);
  const [runtimeOrigin, setRuntimeOrigin] = useState("");
  const articleRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location?.origin) {
      setRuntimeOrigin(window.location.origin);
    }
  }, []);

  const runtimeBaseUrl = runtimeOrigin
    ? `${runtimeOrigin}/api/v1`
    : baseUrl;

  const resolvedArticleHtml = useMemo(() => {
    const origin = runtimeOrigin || "";
    const resolvedBase = origin ? `${origin}/api/v1` : baseUrl;
    return articleHtml
      .replaceAll("{{BASE_URL}}", resolvedBase)
      .replaceAll("{{ORIGIN}}", origin);
  }, [articleHtml, baseUrl, runtimeOrigin]);

  const handleCopyBaseUrl = async () => {
    try {
      await navigator.clipboard.writeText(runtimeBaseUrl);
      setCopiedBaseUrl(true);
      toast.success("Copied API base URL");
      setTimeout(() => setCopiedBaseUrl(false), 1800);
    } catch {
      toast.error("Failed to copy");
    }
  };

  // Delegate copy buttons inside the article HTML with visual checkmark feedback
  useEffect(() => {
    const el = articleRef.current;
    if (!el) return;

    const timers = new Map<Element, ReturnType<typeof setTimeout>>();
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest('button[aria-label="Copy code"]');
      if (!btn) return;
      const container = btn.closest(".relative");
      const code = container?.querySelector("pre code");
      if (code?.textContent) {
        navigator.clipboard
          .writeText(code.textContent)
          .then(() => {
            toast.success("Copied code to clipboard");
            const prevTimer = timers.get(btn);
            if (prevTimer) clearTimeout(prevTimer);
            if (!btn.getAttribute("data-orig-html")) {
              btn.setAttribute("data-orig-html", btn.innerHTML);
            }
            btn.setAttribute("data-copied", "true");
            btn.innerHTML =
              '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-emerald-600 dark:text-emerald-400"><path d="M20 6 9 17l-5-5"/></svg>';
            const t = setTimeout(() => {
              const orig = btn.getAttribute("data-orig-html");
              if (orig !== null) btn.innerHTML = orig;
              btn.removeAttribute("data-copied");
              timers.delete(btn);
            }, 1600);
            timers.set(btn, t);
          })
          .catch(() => {
            toast.error("Failed to copy code");
          });
      }
    };

    el.addEventListener("click", handleClick);
    return () => {
      el.removeEventListener("click", handleClick);
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  const handleTocClick = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    const target = document.getElementById(id);
    if (target) {
      e.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      window.history.replaceState(null, "", `#${id}`);
    }
    setActiveId(id);
    setMobileTocOpen(false);
  };

  // Scrollspy for right sticky TOC — re-bind whenever resolvedArticleHtml replaces inner DOM
  useEffect(() => {
    const el = articleRef.current;
    if (!el) return;
    const headings = Array.from(el.querySelectorAll<HTMLElement>("h2[id], h3[id]"));
    if (headings.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveId(entry.target.id);
            break;
          }
        }
      },
      { rootMargin: "-80px 0px -75% 0px", threshold: 0 }
    );

    headings.forEach((h) => observer.observe(h));
    return () => observer.disconnect();
  }, [resolvedArticleHtml]);

  return (
    <main
      className="min-h-screen text-foreground"
      style={{ backgroundColor: "hsl(var(--background-chat-area))" }}
    >
      <div className="px-5 pt-10 pb-10 sm:px-8 lg:pl-16 xl:pl-24">
        <div className="space-y-6">
          {/* Page Header */}
          <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">
                  GeoRetina AI API Key API v1 Reference
                </h1>
                <div className="inline-flex items-center font-semibold border border-border bg-muted text-foreground rounded-md px-2 py-0.5 font-mono text-[11px]">
                  v1
                </div>
              </div>
              <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
                API v1 reference for server-side integrations using GeoRetina AI
                API keys.
              </p>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CalendarGridIcon size={13} strokeWidth={1.5} />
                <span suppressHydrationWarning>
                  Last updated {formatDocDate(lastUpdatedIso)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMobileTocOpen((v) => !v)}
              aria-expanded={mobileTocOpen}
              aria-controls="mobile-on-this-page"
              className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors border border-input bg-transparent hover:bg-hover hover:text-accent-foreground px-3 h-9 self-start xl:hidden"
            >
              <HamburgerLinesIcon size={14} strokeWidth={1.5} className="mr-2" />
              On this page
            </button>
          </header>

          {/* Mobile TOC */}
          {mobileTocOpen && (
            <nav
              id="mobile-on-this-page"
              className="animate-popover-in rounded-lg border border-border bg-card p-4 xl:hidden"
            >
              <ul className="flex flex-col gap-1 max-h-72 overflow-y-auto">
                {tocItems.map((item) => (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      onClick={(e) => handleTocClick(e, item.id)}
                      className={`block rounded py-1 text-sm transition-colors ${
                        item.level === 3 ? "pl-5 text-[0.8125rem]" : "px-2"
                      } ${
                        activeId === item.id
                          ? "font-medium text-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          {/* API Base URL Bar */}
          <div className="flex w-fit max-w-full flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3">
            <span className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <GlobeBaseUrlIcon
                size={14}
                strokeWidth={1.5}
                className="text-muted-foreground"
              />
              API base URL
            </span>
            <code className="rounded-md border border-border bg-background px-2.5 py-1 font-mono text-xs text-foreground">
              {runtimeBaseUrl}
            </code>
            <button
              type="button"
              onClick={handleCopyBaseUrl}
              aria-label="Copy API base URL"
              className="inline-flex cursor-pointer items-center justify-center whitespace-nowrap rounded-sm font-medium transition-colors hover:bg-hover hover:text-accent-foreground h-7 shrink-0 gap-1.5 px-2 text-xs"
            >
              {copiedBaseUrl ? (
                <CheckIcon size={13} strokeWidth={2} className="text-emerald-600" />
              ) : (
                <CopyIcon
                  size={13}
                  strokeWidth={1.5}
                  className="text-muted-foreground"
                />
              )}
              {copiedBaseUrl ? "Copied" : "Copy"}
            </button>
          </div>

          {/* 2-Column Content + Sticky TOC */}
          <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
            <article
              ref={articleRef}
              className="min-w-0 rounded-lg border border-border bg-card px-5 py-6 shadow-xs sm:px-6 sm:py-7 lg:px-8 lg:py-8"
              dangerouslySetInnerHTML={{ __html: resolvedArticleHtml }}
            />

            <aside className="hidden xl:block">
              <div className="sticky top-6">
                <div className="mb-3 inline-flex items-center gap-1.5 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <ApiDocBookIcon size={13} strokeWidth={1.5} />
                  On this page
                </div>
                <nav
                  aria-label="On this page"
                  className="relative max-h-[calc(100vh-6rem)] overflow-y-auto pl-3"
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-px bg-border"
                  />
                  <ul className="flex flex-col gap-0.5">
                    {tocItems.map((item) => {
                      const isActive = activeId === item.id;
                      return (
                        <li key={item.id} className="relative">
                          {isActive && (
                            <span
                              aria-hidden="true"
                              className="absolute -left-3 top-1.5 h-5 w-px bg-primary transition-all duration-200"
                            />
                          )}
                          <a
                            href={`#${item.id}`}
                            onClick={(e) => handleTocClick(e, item.id)}
                            className={`block rounded-r py-1 transition-colors ${
                              item.level === 3
                                ? "pl-6 pr-2 text-[0.8125rem]"
                                : "px-2 text-sm"
                            } ${
                              isActive
                                ? "font-medium text-foreground"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {item.label}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </nav>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </main>
  );
}
