"use client";

import React, { useEffect, useState } from "react";
import { GeoRetinaReport } from "@/stores/use-chat-analysis-store";
import {
  HorizontalShareChart,
  StreamdownDataTable,
} from "@/components/chat/chat-message-blocks";
import { CloseIcon, MaximizeMapIcon } from "@/components/icons/georetina-icons";
import useToastMessageStore from "@/stores/use-toast-message-store";

interface ReportViewerProps {
  report: GeoRetinaReport;
  isMaximized: boolean;
  onToggleMaximize: () => void;
}

export default function ReportViewer({
  report,
  isMaximized,
  onToggleMaximize,
}: ReportViewerProps) {
  const [shareOpen, setShareOpen] = useState(false);
  const [shareLinkCopied, setShareLinkCopied] = useState(false);

  useEffect(() => {
    if (!shareOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShareOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shareOpen]);

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/reports/${report.slug}`
      : `https://app.georetina.ai/reports/${report.slug}`;

  const handleCopyShareLink = () => {
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setShareLinkCopied(true);
    useToastMessageStore
      .getState()
      .setToastMessage("Share link copied to clipboard.");
    setTimeout(() => setShareLinkCopied(false), 2000);
  };

  const handleDownloadHtml = () => {
    const htmlDoc = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${report.title} — GeoRetina Insights Report</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 32px; background: #0f1712; color: #f4f4f5; }
  .wrap { max-width: 880px; margin: 0 auto; display: flex; flex-direction: column; gap: 20px; }
  .card { background: #161f19; border: 1px solid #26332a; border-radius: 14px; padding: 24px; }
  .eyebrow { color: #4ade80; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; font-weight: 600; }
  h1 { margin: 8px 0; font-size: 28px; }
  .sub { color: #a1a1aa; font-size: 14px; line-height: 1.6; }
  .meta { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; border-top: 1px solid #26332a; margin-top: 20px; padding-top: 16px; }
  .meta-label { font-size: 10px; letter-spacing: 0.06em; color: #71717a; text-transform: uppercase; }
  .meta-val { font-size: 13px; font-weight: 600; margin-top: 4px; }
  .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
  .kpi-val { font-size: 28px; font-weight: 700; margin: 6px 0; }
</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="eyebrow">${report.category}</div>
      <h1>${report.title}</h1>
      <p class="sub">${report.subtitle}</p>
      <div class="meta">
        ${report.metadata
          .map(
            (m) =>
              `<div><div class="meta-label">${m.label}</div><div class="meta-val">${m.value}</div></div>`
          )
          .join("")}
      </div>
    </div>
    <div class="kpis">
      ${report.kpis
        .map(
          (k) =>
            `<div class="card"><div class="sub">${k.label}</div><div class="kpi-val">${k.value}${
              k.unit ? ` <span style="font-size:14px;font-weight:500">${k.unit}</span>` : ""
            }</div><div class="sub">${k.description}</div></div>`
        )
        .join("")}
    </div>
    ${report.sections
      .map(
        (s) =>
          `<div class="card"><h2>${s.heading}</h2>${s.paragraphs
            .map((p) => `<p class="sub">${p}</p>`)
            .join("")}</div>`
      )
      .join("")}
  </div>
</body>
</html>`;
    const blob = new Blob([htmlDoc], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${report.slug}.html`;
    a.click();
    URL.revokeObjectURL(url);
    useToastMessageStore
      .getState()
      .setToastMessage(`Downloaded ${report.slug}.html`);
  };

  return (
    <div
      className="flex h-full w-full flex-col overflow-hidden"
      style={{ backgroundColor: "hsl(var(--html-visual-background))" }}
      data-testid="insights-report-viewer"
    >
      {/* Verbatim Sub-Header Bar (Maximize left, Share right — matching report-workflow.webp) */}
      <div
        className="flex shrink-0 items-center justify-between px-3 py-2 border-b"
        style={{
          borderColor: "hsl(var(--sidebar-border))",
          backgroundColor: "hsl(var(--muted))",
        }}
      >
        <button
          type="button"
          onClick={onToggleMaximize}
          aria-label={isMaximized ? "Restore report size" : "Maximize report"}
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-border/60 bg-background/70 text-foreground/80 transition-colors hover:bg-background hover:text-foreground"
        >
          <MaximizeMapIcon size={16} />
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border/80 bg-background/70 px-3 text-xs font-medium text-foreground transition-colors hover:bg-background"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 3v12" />
              <path d="m17 8-5-5-5 5" />
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            </svg>
            Share
          </button>
        </div>
      </div>

      {/* Report Document Body */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5">
        <div className="mx-auto flex max-w-4xl flex-col gap-4">
          {/* Hero Summary Card */}
          <section
            className="rounded-xl border p-5 sm:p-6 shadow-sm"
            style={{
              backgroundColor: "hsl(var(--html-visual-card))",
              borderColor: "hsl(var(--html-visual-border))",
            }}
          >
            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-emerald-600 dark:text-emerald-400">
              {report.category}
            </div>
            <h1 className="mt-2 text-2xl sm:text-[26px] font-semibold tracking-tight text-foreground">
              {report.title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground max-w-2xl">
              {report.subtitle}
            </p>

            {/* 4-column Metadata Strip */}
            <div
              className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4 border-t pt-4"
              style={{ borderColor: "hsl(var(--html-visual-border))" }}
            >
              {report.metadata.map((item) => (
                <div key={item.label} className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                    {item.label}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-foreground leading-snug">
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 3-Column KPI Metric Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {report.kpis.map((kpi, idx) => (
              <div
                key={kpi.label}
                className="relative overflow-hidden rounded-xl border p-4 shadow-sm"
                style={{
                  backgroundColor: "hsl(var(--html-visual-card))",
                  borderColor: "hsl(var(--html-visual-border))",
                }}
              >
                {idx === 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-1"
                    style={{
                      backgroundColor: kpi.accentColor ?? "#ef4444",
                    }}
                  />
                )}
                <div className="text-xs font-medium text-muted-foreground">
                  {kpi.label}
                </div>
                <div className="mt-1.5 flex items-baseline gap-1 text-2xl font-bold tracking-tight tabular-nums text-foreground">
                  <span>{kpi.value}</span>
                  {kpi.unit && (
                    <span className="text-sm font-medium text-foreground/80">
                      {kpi.unit}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {kpi.description}
                </p>
              </div>
            ))}
          </section>

          {/* Narrative Sections */}
          {report.sections.map((section) => (
            <section
              key={section.heading}
              className="rounded-xl border p-5 sm:p-6 shadow-sm"
              style={{
                backgroundColor: "hsl(var(--html-visual-card))",
                borderColor: "hsl(var(--html-visual-border))",
              }}
            >
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                {section.heading}
              </h2>
              <div
                className="mt-3 border-t pt-4 space-y-3.5 text-sm leading-relaxed text-foreground/85"
                style={{ borderColor: "hsl(var(--html-visual-border))" }}
              >
                {section.paragraphs.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
            </section>
          ))}

          {/* Embedded Chart Card */}
          {report.chart && (
            <section
              className="rounded-xl border p-5 sm:p-6 shadow-sm"
              style={{
                backgroundColor: "hsl(var(--html-visual-card))",
                borderColor: "hsl(var(--html-visual-border))",
              }}
            >
              <h2 className="text-base font-semibold tracking-tight text-foreground mb-3">
                {report.chart.title}
              </h2>
              <HorizontalShareChart chart={report.chart} />
            </section>
          )}

          {/* Embedded Data Table */}
          {report.table && (
            <section
              className="rounded-xl border p-5 sm:p-6 shadow-sm"
              style={{
                backgroundColor: "hsl(var(--html-visual-card))",
                borderColor: "hsl(var(--html-visual-border))",
              }}
            >
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                Quantitative Breakdown
              </h2>
              <StreamdownDataTable table={report.table} />
            </section>
          )}

          {/* Provenance & Attributions */}
          {report.attributions.length > 0 && (
            <section
              className="rounded-xl border p-5 shadow-sm"
              style={{
                backgroundColor: "hsl(var(--html-visual-card))",
                borderColor: "hsl(var(--html-visual-border))",
              }}
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Data Provenance & Attributions
              </div>
              <ul className="list-disc list-inside space-y-1 text-xs text-muted-foreground">
                {report.attributions.map((attr, idx) => (
                  <li key={idx}>{attr}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {/* Share & Export Report Modal */}
      {shareOpen && (
        <div
          className="fixed inset-0 z-[13000] bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setShareOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Share Report"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-border bg-background p-5 shadow-xl"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-foreground">
                Share & Export Report
              </h3>
              <button
                type="button"
                onClick={() => setShareOpen(false)}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-[hsl(var(--hover))] hover:text-foreground"
              >
                <CloseIcon size={14} />
              </button>
            </div>
            <p className="text-xs text-muted-foreground mb-3">
              Share a read-only link or download this GeoRetina report for offline review.
            </p>
            <div className="flex items-center gap-2 mb-4">
              <input
                readOnly
                value={shareUrl}
                className="flex-1 h-9 rounded-md border border-input bg-muted/50 px-3 text-xs text-foreground focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="h-9 cursor-pointer rounded-md bg-foreground px-3 text-xs font-medium text-background transition-opacity hover:opacity-85"
              >
                {shareLinkCopied ? "Copied" : "Copy link"}
              </button>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={handleDownloadHtml}
                className="h-8 cursor-pointer rounded-md border border-border px-3 text-xs font-medium text-foreground hover:bg-[hsl(var(--hover))]"
              >
                Download HTML
              </button>
              <button
                type="button"
                onClick={() => {
                  setShareOpen(false);
                  window.print();
                }}
                className="h-8 cursor-pointer rounded-md border border-border px-3 text-xs font-medium text-foreground hover:bg-[hsl(var(--hover))]"
              >
                Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
