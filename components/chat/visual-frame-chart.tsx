"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "next-themes";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { InlineChartBlock } from "@/stores/use-chat-analysis-store";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildSandboxedVisualHtml(chart: InlineChartBlock): string {
  const unit =
    chart.unitSuffix !== undefined
      ? chart.unitSuffix
      : chart.xAxisLabel.includes("%") || chart.yAxisLabel?.includes("%")
      ? "%"
      : "";
  const items = chart.bars ?? [];
  const maxVal = Math.max(1, ...items.map((i) => Math.abs(i.value)));
  const rowsHtml = items
    .map((item) => {
      const pct = Math.max(2, Math.round((Math.abs(item.value) / maxVal) * 100));
      const valText = item.displayValue ?? `${item.value}${unit}`;
      return `<div style="display:grid;grid-template-columns:130px 1fr 68px;align-items:center;gap:10px;margin:7px 0;font-size:12px;">
        <div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500;">${escapeHtml(item.label)}</div>
        <div style="height:14px;border-radius:4px;background:rgba(148,163,184,0.18);overflow:hidden;">
          <div style="height:100%;width:${pct}%;border-radius:4px;background:${escapeHtml(item.color || "#1b4332")};"></div>
        </div>
        <div style="text-align:right;font-variant-numeric:tabular-nums;opacity:0.85;">${escapeHtml(valText)}</div>
      </div>`;
    })
    .join("");
  return `<div style="padding:12px 14px;">
    <div style="font-size:13px;font-weight:600;margin-bottom:4px;">${escapeHtml(chart.title)}</div>
    <div style="font-size:11px;opacity:0.65;margin-bottom:10px;">${escapeHtml(chart.xAxisLabel || "")}</div>
    ${rowsHtml || '<div style="font-size:12px;opacity:0.7;">Interactive chart ready.</div>'}
  </div>`;
}

export default function VisualFrameChart({
  chart,
  expanded = false,
}: {
  chart: InlineChartBlock;
  expanded?: boolean;
}) {
  const { resolvedTheme } = useTheme();
  const [sandboxMode, setSandboxMode] = useState(false);
  const [frameHeight, setFrameHeight] = useState(expanded ? 460 : 280);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const isDark = resolvedTheme === "dark";
  const themeParam = isDark ? "dark" : "light";
  const gridStroke = isDark ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.1)";
  const tickColor = isDark ? "#a1a1aa" : "#475569";

  const inferredUnit =
    chart.unitSuffix !== undefined
      ? chart.unitSuffix
      : chart.xAxisLabel.includes("%") || chart.yAxisLabel?.includes("%")
      ? "%"
      : "";

  const chartType = chart.chartType ?? "bar";
  const chartHeight = expanded ? 480 : 280;

  const lineData = useMemo(() => {
    if (chartType !== "line") return [];
    const seriesList =
      chart.series && chart.series.length > 0
        ? chart.series
        : [
            {
              label: chart.yAxisLabel || chart.title,
              color: chart.bars[0]?.color || "#2563eb",
              points: chart.bars.map((it) => ({ x: it.label, y: it.value })),
            },
          ];
    const labels = seriesList[0]?.points.map((p) => p.x) ?? [];
    return labels.map((label, idx) => {
      const row: Record<string, string | number> = { label };
      seriesList.forEach((s) => {
        row[s.label] = s.points[idx]?.y ?? 0;
      });
      return row;
    });
  }, [chart, chartType]);

  const seriesMeta = useMemo(() => {
    if (chart.series && chart.series.length > 0) {
      return chart.series.map((s) => ({ name: s.label, color: s.color }));
    }
    return [
      {
        name: chart.yAxisLabel || chart.title,
        color: chart.bars[0]?.color || "#2563eb",
      },
    ];
  }, [chart]);

  useEffect(() => {
    if (!sandboxMode) return;
    const html = buildSandboxedVisualHtml(chart);
    const sendHtml = () => {
      iframeRef.current?.contentWindow?.postMessage(
        { type: "render-html", html },
        "*"
      );
    };
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; height?: number } | undefined;
      if (data?.type === "visual-frame:ready") {
        sendHtml();
      } else if (data?.type === "visual-frame:resize" && typeof data.height === "number") {
        setFrameHeight(Math.max(180, Math.min(640, data.height + 16)));
      }
    };
    window.addEventListener("message", onMessage);
    sendHtml();
    return () => window.removeEventListener("message", onMessage);
  }, [sandboxMode, chart]);

  return (
    <div className="w-full" data-testid="recharts-visual-wrapper">
      <div className="mb-1.5 flex items-center justify-between gap-2 pr-8">
        <span className="text-[11px] font-medium text-muted-foreground">
          {chart.yAxisLabel || chart.xAxisLabel}
        </span>
        <button
          type="button"
          onClick={() => setSandboxMode((v) => !v)}
          className="cursor-pointer rounded-md border border-border/70 bg-background/80 px-2 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          title="Switch between interactive Recharts and sandboxed visual frame"
        >
          {sandboxMode ? "Recharts View" : "Visual Frame"}
        </button>
      </div>

      {sandboxMode ? (
        <iframe
          ref={iframeRef}
          src={`/api/chat/visual-frame?v=5&theme=${themeParam}`}
          title={chart.title}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          className="w-full rounded-lg border border-border/50 bg-transparent"
          style={{ height: frameHeight }}
        />
      ) : chartType === "line" ? (
        <div style={{ width: "100%", height: chartHeight }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={lineData}
              margin={{ top: 12, right: 20, left: 4, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis
                dataKey="label"
                tick={{ fill: tickColor, fontSize: 11 }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: tickColor, fontSize: 11 }}
                tickLine={false}
                unit={inferredUnit}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: isDark ? "#18181b" : "#ffffff",
                  borderColor: isDark ? "#3f3f46" : "#e2e8f0",
                  borderRadius: 8,
                  fontSize: 12,
                }}
              />
              {seriesMeta.length > 1 && <Legend wrapperStyle={{ fontSize: 11 }} />}
              {seriesMeta.map((s) => (
                <Line
                  key={s.name}
                  type="monotone"
                  dataKey={s.name}
                  stroke={s.color}
                  strokeWidth={2.2}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div style={{ width: "100%", height: chartHeight }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chart.bars}
              layout={chartType === "histogram" ? "horizontal" : "vertical"}
              margin={{
                top: 10,
                right: 24,
                left: chartType === "histogram" ? 4 : 12,
                bottom: 8,
              }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              {chartType === "histogram" ? (
                <>
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickColor, fontSize: 11 }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: tickColor, fontSize: 11 }}
                    tickLine={false}
                    unit={inferredUnit}
                  />
                </>
              ) : (
                <>
                  <XAxis
                    type="number"
                    tick={{ fill: tickColor, fontSize: 11 }}
                    tickLine={false}
                    unit={inferredUnit}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={expanded ? 150 : 115}
                    tick={{ fill: tickColor, fontSize: 11 }}
                    tickLine={false}
                  />
                </>
              )}
              <Tooltip
                formatter={(val) => [`${String(val ?? "")}${inferredUnit}`, chart.xAxisLabel || "Value"]}
                contentStyle={{
                  backgroundColor: isDark ? "#18181b" : "#ffffff",
                  borderColor: isDark ? "#3f3f46" : "#e2e8f0",
                  borderRadius: 8,
                  fontSize: 12,
                }}
              />
              <Bar dataKey="value" radius={chartType === "histogram" ? [4, 4, 0, 0] : [0, 4, 4, 0]}>
                {chart.bars.map((entry, index) => (
                  <Cell
                    key={`cell-${entry.label}-${index}`}
                    fill={entry.color || "#1b4332"}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
