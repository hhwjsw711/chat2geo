"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { GeoRetinaReport } from "@/stores/use-chat-analysis-store";
import {
  HorizontalShareChart,
  StreamdownDataTable,
} from "@/components/chat/chat-message-blocks";
import { CloseIcon, MaximizeMapIcon } from "@/components/icons/georetina-icons";
import useToastMessageStore from "@/stores/use-toast-message-store";

const BlockNoteReportEditor = dynamic(
  () => import("@/components/workspace/blocknote-report-editor"),
  {
    ssr: false,
    loading: () => (
      <div className="mx-auto max-w-4xl rounded-xl border border-border bg-background p-6 text-sm text-muted-foreground">
        Loading BlockNote editor...
      </div>
    ),
  }
);

interface ReportViewerProps {
  report: GeoRetinaReport;
  isMaximized: boolean;
  onToggleMaximize: () => void;
  standalone?: boolean;
}

function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeColor(raw?: string): string {
  if (!raw) return "#10b981";
  return /^#[0-9a-fA-F]{3,8}$|^rgb\([\d,\s.]+\)$/.test(raw.trim())
    ? raw.trim()
    : "#10b981";
}

export default function ReportViewer({
  report,
  isMaximized,
  onToggleMaximize,
  standalone = false,
}: ReportViewerProps) {
  const [editMode, setEditMode] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareLinkCopied, setShareLinkCopied] = useState(false);
  const [isPublic, setIsPublic] = useState(false);
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [visibilityLoading, setVisibilityLoading] = useState(false);
  const [visibilityLoaded, setVisibilityLoaded] = useState(false);

  useEffect(() => {
    setEditMode(false);
    setShareOpen(false);
    setShareLinkCopied(false);
    setIsPublic(false);
    setShareToken(null);
    setVisibilityLoaded(false);
  }, [report.id]);

  useEffect(() => {
    if (!shareOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShareOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shareOpen]);

  useEffect(() => {
    if (!shareOpen || standalone) return;
    let cancelled = false;
    setVisibilityLoading(true);
    fetch(`/api/v1/reports/${encodeURIComponent(report.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setIsPublic(Boolean(data.is_public));
        setShareToken(typeof data.share_token === "string" ? data.share_token : null);
        setVisibilityLoaded(true);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setVisibilityLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [shareOpen, standalone, report.id]);

  const handleTogglePublic = async () => {
    if (visibilityLoading) return;
    setVisibilityLoading(true);
    try {
      const next = !isPublic;
      const res = await fetch(`/api/v1/reports/${encodeURIComponent(report.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_public: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        useToastMessageStore
          .getState()
          .setToastMessage(data.error || "Unable to update report sharing status.", "error");
        return;
      }
      setIsPublic(Boolean(data.is_public));
      setShareToken(typeof data.share_token === "string" ? data.share_token : null);
      setVisibilityLoaded(true);
      useToastMessageStore
        .getState()
        .setToastMessage(
          data.is_public
            ? "Public share link enabled."
            : "Report set to private (owner access only)."
        );
    } catch {
      useToastMessageStore
        .getState()
        .setToastMessage("Network error updating report sharing.", "error");
    } finally {
      setVisibilityLoading(false);
    }
  };

  const sharePath = `/reports/${encodeURIComponent(report.slug)}${
    isPublic && shareToken ? `?token=${encodeURIComponent(shareToken)}` : ""
  }`;
  const shareUrl =
    typeof window !== "undefined"
      ? standalone
        ? window.location.href
        : `${window.location.origin}${sharePath}`
      : sharePath;

  const handleCopyShareLink = () => {
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setShareLinkCopied(true);
    useToastMessageStore
      .getState()
      .setToastMessage("Share link copied to clipboard.");
    setTimeout(() => setShareLinkCopied(false), 2000);
  };

  const handleDownloadHtml = () => {
    let chartHtml = "";
    if (report.chart) {
      if (
        report.chart.chartType === "line" &&
        report.chart.series &&
        report.chart.series.length > 0
      ) {
        const allPts = report.chart.series.flatMap((s) => s.points);
        const ys = allPts.map((p) => p.y).filter((n) => Number.isFinite(n));
        const minY = report.chart.minValue ?? (ys.length ? Math.min(...ys) : 0);
        const maxY = Math.max(report.chart.maxValue ?? (ys.length ? Math.max(...ys) : 1), minY + 0.001);
        const W = 740;
        const H = 220;
        const padL = 48;
        const padR = 20;
        const padT = 18;
        const padB = 34;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;
        const primaryPts = report.chart.series[0].points;
        const xFor = (i: number, len: number) =>
          padL + (len <= 1 ? plotW / 2 : (i / (len - 1)) * plotW);
        const yFor = (val: number) =>
          padT + plotH - ((val - minY) / (maxY - minY)) * plotH;

        const polylines = report.chart.series
          .map((s) => {
            const coords = s.points
              .map((p, i) => `${xFor(i, s.points.length).toFixed(1)},${yFor(p.y).toFixed(1)}`)
              .join(" ");
            const circles = s.points
              .map(
                (p, i) =>
                  `<circle cx="${xFor(i, s.points.length).toFixed(1)}" cy="${yFor(p.y).toFixed(1)}" r="3.5" fill="${safeColor(s.color)}" />`
              )
              .join("");
            return `<polyline fill="none" stroke="${safeColor(s.color)}" stroke-width="2.2" points="${coords}" />${circles}`;
          })
          .join("");
        const xLabels = primaryPts
          .map((p, i) =>
            i === 0 || i === primaryPts.length - 1 || i % Math.max(1, Math.floor(primaryPts.length / 6)) === 0
              ? `<text x="${xFor(i, primaryPts.length).toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="#a1a1aa" font-size="11">${escapeHtml(p.x)}</text>`
              : ""
          )
          .join("");
        const legendHtml = report.chart.series
          .map(
            (s) =>
              `<span style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#d4d4d8;margin-right:14px"><span style="width:10px;height:10px;border-radius:999px;background:${safeColor(s.color)};display:inline-block"></span>${escapeHtml(s.label)}</span>`
          )
          .join("");
        chartHtml = `<div class="card">
          <h2>${escapeHtml(report.chart.title)}</h2>
          <div style="margin-bottom:8px">${legendHtml}</div>
          <svg viewBox="0 0 ${W} ${H}" width="100%" style="height:auto;display:block">
            <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#26332a" />
            <text x="${padL - 8}" y="${padT + 4}" text-anchor="end" fill="#a1a1aa" font-size="11">${maxY.toFixed(2)}</text>
            <text x="${padL - 8}" y="${padT + plotH}" text-anchor="end" fill="#a1a1aa" font-size="11">${minY.toFixed(2)}</text>
            ${polylines}
            ${xLabels}
          </svg>
        </div>`;
      } else if (report.chart.bars.length > 0) {
        chartHtml = `<div class="card">
          <h2>${escapeHtml(report.chart.title)}</h2>
          <div class="bars">
            ${report.chart.bars
              .map((item) => {
                const maxVal = Math.max(
                  report.chart?.maxValue || 100,
                  ...report.chart!.bars.map((x) => Math.abs(x.value)),
                  1
                );
                const pct = Math.min(100, Math.max(2, (Math.abs(item.value) / maxVal) * 100));
                return `<div class="bar-row">
                  <div class="bar-label">${escapeHtml(item.label)}</div>
                  <div class="bar-track"><div class="bar-fill" style="width:${pct.toFixed(1)}%;background:${safeColor(item.color)}"></div></div>
                  <div class="bar-val">${escapeHtml(item.displayValue)}</div>
                </div>`;
              })
              .join("")}
          </div>
        </div>`;
      }
    }

    const tableHtml = report.table
      ? `<div class="card">
          <h2>Quantitative Breakdown</h2>
          <table>
            <thead>
              <tr>${report.table.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr>
            </thead>
            <tbody>
              ${report.table.rows
                .map(
                  (row) =>
                    `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>`
      : "";

    const attributionsHtml =
      report.attributions.length > 0
        ? `<div class="card">
            <div class="eyebrow" style="color:#a1a1aa">Data Provenance &amp; Attributions</div>
            <ul class="attr-list">
              ${report.attributions.map((a) => `<li>${escapeHtml(a)}</li>`).join("")}
            </ul>
          </div>`
        : "";

    const htmlDoc = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
<title>${escapeHtml(report.title)} — GeoRetina Insights Report</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 32px; background: #0f1712; color: #f4f4f5; }
  .wrap { max-width: 880px; margin: 0 auto; display: flex; flex-direction: column; gap: 20px; }
  .card { background: #161f19; border: 1px solid #26332a; border-radius: 14px; padding: 24px; }
  .eyebrow { color: #4ade80; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; font-weight: 600; }
  h1 { margin: 8px 0; font-size: 28px; }
  h2 { margin: 0 0 12px 0; font-size: 18px; }
  .sub { color: #a1a1aa; font-size: 14px; line-height: 1.6; }
  .meta { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; border-top: 1px solid #26332a; margin-top: 20px; padding-top: 16px; }
  .meta-label { font-size: 10px; letter-spacing: 0.06em; color: #71717a; text-transform: uppercase; }
  .meta-val { font-size: 13px; font-weight: 600; margin-top: 4px; }
  .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
  .kpi-val { font-size: 28px; font-weight: 700; margin: 6px 0; }
  .bars { display: flex; flex-direction: column; gap: 10px; margin-top: 12px; }
  .bar-row { display: grid; grid-template-columns: 160px 1fr 90px; align-items: center; gap: 12px; font-size: 13px; }
  .bar-label { color: #d4d4d8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bar-track { height: 14px; border-radius: 6px; background: #26332a; overflow: hidden; }
  .bar-fill { height: 100%; border-radius: 6px; }
  .bar-val { text-align: right; font-variant-numeric: tabular-nums; color: #f4f4f5; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 12px; }
  th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #26332a; }
  th { color: #a1a1aa; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }
  .attr-list { margin: 10px 0 0 18px; padding: 0; color: #a1a1aa; font-size: 13px; line-height: 1.7; }
  @media print {
    body { background: #ffffff; color: #111827; padding: 12px; }
    .card { background: #ffffff; border-color: #d4d4d8; break-inside: avoid; }
    .sub, th, .attr-list, .bar-label { color: #3f3f46; }
  }
</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="eyebrow">${escapeHtml(report.category)}</div>
      <h1>${escapeHtml(report.title)}</h1>
      <p class="sub">${escapeHtml(report.subtitle)}</p>
      <div class="meta">
        ${report.metadata
          .map(
            (m) =>
              `<div><div class="meta-label">${escapeHtml(m.label)}</div><div class="meta-val">${escapeHtml(m.value)}</div></div>`
          )
          .join("")}
      </div>
    </div>
    <div class="kpis">
      ${report.kpis
        .map(
          (k) =>
            `<div class="card"><div class="sub">${escapeHtml(k.label)}</div><div class="kpi-val">${escapeHtml(k.value)}${
              k.unit
                ? ` <span style="font-size:14px;font-weight:500">${escapeHtml(k.unit)}</span>`
                : ""
            }</div><div class="sub">${escapeHtml(k.description)}</div></div>`
        )
        .join("")}
    </div>
    ${report.sections
      .map(
        (s) =>
          `<div class="card"><h2>${escapeHtml(s.heading)}</h2>${s.paragraphs
            .map((p) => `<p class="sub">${escapeHtml(p)}</p>`)
            .join("")}</div>`
      )
      .join("")}
    ${chartHtml}
    ${tableHtml}
    ${attributionsHtml}
  </div>
</body>
</html>`;
    const blob = new Blob([htmlDoc], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${report.slug.replace(/[^a-zA-Z0-9_-]/g, "_")}.html`;
    a.click();
    URL.revokeObjectURL(url);
    useToastMessageStore
      .getState()
      .setToastMessage(`Downloaded ${report.slug}.html`);
  };

  return (
    <div
      className="report-cq-container flex h-full w-full flex-col overflow-hidden print:block print:h-auto print:overflow-visible"
      style={{ backgroundColor: "hsl(var(--report-canvas))" }}
      data-testid="insights-report-viewer"
    >
      <style>{`
        @media print {
          body * { visibility: hidden; }
          [data-testid="insights-report-viewer"],
          [data-testid="insights-report-viewer"] * { visibility: visible; }
          [data-testid="insights-report-viewer"] {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            height: auto !important;
            overflow: visible !important;
          }
          .report-no-print { display: none !important; }
        }
      `}</style>

      {/* Sub-Header Bar */}
      <div
        className="report-no-print flex shrink-0 items-center justify-between gap-2 px-3 py-2 border-b"
        style={{
          borderColor: "hsl(var(--sidebar-border))",
          backgroundColor: "hsl(var(--report-subheader))",
        }}
      >
        {!standalone ? (
          <button
            type="button"
            onClick={onToggleMaximize}
            aria-label={isMaximized ? "Restore report size" : "Maximize report"}
            title={isMaximized ? "Restore report size" : "Maximize report"}
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border/70 bg-transparent text-foreground/80 transition-colors hover:bg-foreground/10 hover:text-foreground"
          >
            {isMaximized ? (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 14h6v6" />
                <path d="M20 10h-6V4" />
                <path d="M14 10l7-7" />
                <path d="M3 21l7-7" />
              </svg>
            ) : (
              <MaximizeMapIcon size={16} />
            )}
          </button>
        ) : (
          <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-muted-foreground">
            <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
            <span className="truncate">Shared GeoRetina Report</span>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-2">
          {!standalone && (
            <button
              type="button"
              onClick={() => setEditMode((v) => !v)}
              aria-pressed={editMode}
              title={editMode ? "Return to formatted report" : "Edit report blocks with BlockNote"}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                editMode
                  ? "border-emerald-600/60 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300"
                  : "border-border/80 bg-transparent text-foreground hover:bg-foreground/10"
              }`}
            >
              <span className="report-subheader-label whitespace-nowrap">
                {editMode ? "Done Editing" : "Edit"}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadHtml}
            aria-label="Export HTML"
            title="Export standalone HTML report"
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border/80 bg-transparent px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-foreground/10"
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
              className="shrink-0"
            >
              <path d="M12 3v12" />
              <path d="m7 10 5 5 5-5" />
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            </svg>
            <span className="report-subheader-label whitespace-nowrap">Export HTML</span>
          </button>
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border/80 bg-transparent px-3 text-xs font-medium text-foreground transition-colors hover:bg-foreground/10"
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
              className="shrink-0"
            >
              <path d="M12 3v12" />
              <path d="m17 8-5-5-5 5" />
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            </svg>
            <span className="whitespace-nowrap">Share</span>
          </button>
        </div>
      </div>

      {/* Report Document Body */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 print:overflow-visible">
        {editMode ? (
          <BlockNoteReportEditor report={report} />
        ) : (
        <div className="mx-auto flex max-w-4xl flex-col gap-4">
          {/* Hero Summary Card */}
          <section
            className="rounded-xl border report-card-pad shadow-sm"
            style={{
              backgroundImage:
                "linear-gradient(180deg, hsl(var(--report-hero-top)) 0%, hsl(var(--report-hero-bottom)) 100%)",
              borderColor: "hsl(var(--report-border))",
            }}
          >
            <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-emerald-600 dark:text-[#4ade80]">
              {report.category}
            </div>
            <h1 className="mt-2.5 report-hero-title font-bold tracking-[-0.02em] text-foreground">
              {report.title}
            </h1>
            <p className="mt-2.5 text-[13.5px] leading-relaxed text-foreground/75 max-w-2xl">
              {report.subtitle}
            </p>

            {/* Responsive Metadata Strip (2-col in narrow panes, 4-col at >=540px) */}
            <div
              className="mt-6 grid report-meta-grid gap-x-5 gap-y-4 border-t pt-5"
              style={{ borderColor: "hsl(var(--report-divider))" }}
            >
              {report.metadata.map((item) => (
                <div key={item.label} className="min-w-0">
                  <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                    {item.label}
                  </div>
                  <div className="mt-1.5 text-[13px] font-semibold text-foreground leading-snug break-words">
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Responsive KPI Metric Cards (1-col in narrow panes, 3-col at >=520px) */}
          <section className="grid report-kpi-grid gap-4">
            {report.kpis.map((kpi, idx) => (
              <div
                key={kpi.label}
                className="relative flex flex-col justify-between overflow-hidden rounded-xl border p-5 shadow-sm"
                style={{
                  backgroundColor: "hsl(var(--report-card))",
                  borderColor: "hsl(var(--report-border))",
                }}
              >
                {idx === 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-[3.5px]"
                    style={{
                      backgroundColor: kpi.accentColor ?? "#f94c4e",
                    }}
                  />
                )}
                <div>
                  <div className="text-[12.5px] font-medium text-muted-foreground">
                    {kpi.label}
                  </div>
                  <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 report-kpi-value font-bold tracking-tight tabular-nums text-foreground">
                    <span className="break-words">{kpi.value}</span>
                    {kpi.unit && (
                      <span className="text-sm font-medium text-foreground/75">
                        {kpi.unit}
                      </span>
                    )}
                  </div>
                </div>
                <p className="mt-3 text-[12px] leading-[1.55] text-muted-foreground">
                  {kpi.description}
                </p>
              </div>
            ))}
          </section>

          {/* Narrative Sections */}
          {report.sections.map((section) => (
            <section
              key={section.heading}
              className="rounded-xl border report-card-pad shadow-sm"
              style={{
                backgroundColor: "hsl(var(--report-card))",
                borderColor: "hsl(var(--report-border))",
              }}
            >
              <h2 className="text-[18px] font-bold tracking-[-0.015em] text-foreground">
                {section.heading}
              </h2>
              <div
                className="mt-3.5 border-t pt-4 space-y-3.5 text-[13.5px] leading-[1.7] text-foreground/80"
                style={{ borderColor: "hsl(var(--report-divider))" }}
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
              className="min-w-0 overflow-hidden rounded-xl border report-card-pad shadow-sm"
              style={{
                backgroundColor: "hsl(var(--report-card))",
                borderColor: "hsl(var(--report-border))",
              }}
            >
              <h2 className="text-[16px] font-semibold tracking-tight text-foreground mb-3">
                {report.chart.title}
              </h2>
              <HorizontalShareChart chart={report.chart} />
            </section>
          )}

          {/* Embedded Data Table */}
          {report.table && (
            <section
              className="min-w-0 overflow-hidden rounded-xl border report-card-pad shadow-sm"
              style={{
                backgroundColor: "hsl(var(--report-card))",
                borderColor: "hsl(var(--report-border))",
              }}
            >
              <h2 className="text-[16px] font-semibold tracking-tight text-foreground">
                Quantitative Breakdown
              </h2>
              <div className="mt-2 min-w-0 overflow-x-auto">
                <StreamdownDataTable table={report.table} />
              </div>
            </section>
          )}

          {/* Provenance & Attributions */}
          {report.attributions.length > 0 && (
            <section
              className="rounded-xl border report-card-pad shadow-sm"
              style={{
                backgroundColor: "hsl(var(--report-card))",
                borderColor: "hsl(var(--report-border))",
              }}
            >
              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground mb-2.5">
                Data Provenance & Attributions
              </div>
              <ul className="list-disc list-inside space-y-1.5 text-xs leading-relaxed text-muted-foreground">
                {report.attributions.map((attr, idx) => (
                  <li key={idx}>{attr}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
        )}
      </div>

      {/* Share & Export Report Modal (portaled to document.body to escape container-query containment) */}
      {shareOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="report-no-print fixed inset-0 z-[13000] bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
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
                  aria-label="Close share dialog"
                  onClick={() => setShareOpen(false)}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-[hsl(var(--hover))] hover:text-foreground"
                >
                  <CloseIcon size={14} />
                </button>
              </div>
              <p className="text-xs text-muted-foreground mb-3">
                Share a read-only link or download this GeoRetina report for offline review.
              </p>
              {!standalone && (
                <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-muted/30 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground">
                      {isPublic ? "Public link enabled" : "Private (only you)"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {isPublic
                        ? "Anyone with the tokenized link below can view this report."
                        : "Enable public access to generate a shareable read-only link."}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isPublic}
                    aria-label="Toggle public report sharing"
                    disabled={visibilityLoading}
                    onClick={handleTogglePublic}
                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors disabled:opacity-50 ${
                      isPublic ? "bg-emerald-500" : "bg-input"
                    }`}
                  >
                    <span
                      className={`pointer-events-none block h-4 w-4 rounded-full bg-background shadow transition-transform ${
                        isPublic ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              )}
              <div className="flex items-center gap-2 mb-4">
                <input
                  readOnly
                  value={shareUrl}
                  aria-label="Shareable report URL"
                  className="min-w-0 flex-1 h-9 rounded-md border border-input bg-muted/50 px-3 text-xs text-foreground focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="h-9 shrink-0 cursor-pointer rounded-md bg-foreground px-3 text-xs font-medium text-background transition-opacity hover:opacity-85"
                >
                  {shareLinkCopied ? "Copied" : "Copy link"}
                </button>
              </div>
              {!standalone && visibilityLoaded && !isPublic && (
                <p className="mb-3 text-[11px] text-amber-600 dark:text-amber-400">
                  Note: This link currently requires your signed-in session until Public link is enabled.
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-primary underline-offset-4 hover:underline"
                >
                  Open shared page
                </a>
                <div className="flex flex-wrap items-center gap-2">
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
                      setTimeout(() => window.print(), 100);
                    }}
                    className="h-8 cursor-pointer rounded-md border border-border px-3 text-xs font-medium text-foreground hover:bg-[hsl(var(--hover))]"
                  >
                    Print / Save PDF
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
