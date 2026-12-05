"use client";

import React, { useState } from "react";
import {
  DataTableBlock,
  InlineChartBlock,
  ResultArtifact,
  RichChatMessage,
} from "@/stores/use-chat-analysis-store";
import AgentPlanTimeline from "./agent-plan-timeline";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import useToastMessageStore from "@/stores/use-toast-message-store";
import VisualFrameChart from "./visual-frame-chart";
import StreamdownMarkdown from "./streamdown-markdown";

/** Renders inline **bold** segments without external parser overhead */
function renderInlineBold(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <span key={i} className="font-semibold" data-streamdown="strong">
          {part.slice(2, -2)}
        </span>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

/** Verbatim Streamdown Data Table with Copy + Download CSV icons */
export function StreamdownDataTable({ table }: { table: DataTableBlock }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    const tsv = [
      table.headers.join("\t"),
      ...table.rows.map((r) => r.join("\t")),
    ].join("\n");
    navigator.clipboard?.writeText(tsv).catch(() => {});
    setCopied(true);
    useToastMessageStore.getState().setToastMessage("Table copied to clipboard.");
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadCsv = () => {
    const escape = (cell: string) =>
      cell.includes(",") || cell.includes('"')
        ? `"${cell.replace(/"/g, '""')}"`
        : cell;
    const csv = [
      table.headers.map(escape).join(","),
      ...table.rows.map((r) => r.map(escape).join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "georetina-analysis-table.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="my-4 flex flex-col space-y-2" data-streamdown="table-wrapper">
      <div className="flex items-center justify-end gap-1">
        <div className="relative">
          <button
            type="button"
            title={copied ? "Copied!" : "Copy table"}
            onClick={handleCopy}
            className="cursor-pointer p-1 text-muted-foreground transition-all hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg
              color="currentColor"
              height="16"
              strokeLinejoin="round"
              viewBox="0 0 16 16"
              width="16"
            >
              <path
                clipRule="evenodd"
                d="M2.75 0.5C1.7835 0.5 1 1.2835 1 2.25V9.75C1 10.7165 1.7835 11.5 2.75 11.5H3.75H4.5V10H3.75H2.75C2.61193 10 2.5 9.88807 2.5 9.75V2.25C2.5 2.11193 2.61193 2 2.75 2H8.25C8.38807 2 8.5 2.11193 8.5 2.25V3H10V2.25C10 1.2835 9.2165 0.5 8.25 0.5H2.75ZM7.75 4.5C6.7835 4.5 6 5.2835 6 6.25V13.75C6 14.7165 6.7835 15.5 7.75 15.5H13.25C14.2165 15.5 15 14.7165 15 13.75V6.25C15 5.2835 14.2165 4.5 13.25 4.5H7.75ZM7.5 6.25C7.5 6.11193 7.61193 6 7.75 6H13.25C13.3881 6 13.5 6.11193 13.5 6.25V13.75C13.5 13.8881 13.3881 14 13.25 14H7.75C7.61193 14 7.5 13.8881 7.5 13.75V6.25Z"
                fill="currentColor"
                fillRule="evenodd"
              />
            </svg>
          </button>
        </div>
        <div className="relative">
          <button
            type="button"
            title="Download table"
            onClick={handleDownloadCsv}
            className="cursor-pointer p-1 text-muted-foreground transition-all hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg
              color="currentColor"
              height="16"
              strokeLinejoin="round"
              viewBox="0 0 16 16"
              width="16"
            >
              <path
                clipRule="evenodd"
                d="M8.75 1V1.75V8.68934L10.7197 6.71967L11.25 6.18934L12.3107 7.25L11.7803 7.78033L8.70711 10.8536C8.31658 11.2441 7.68342 11.2441 7.29289 10.8536L4.21967 7.78033L3.68934 7.25L4.75 6.18934L5.28033 6.71967L7.25 8.68934V1.75V1H8.75ZM13.5 9.25V13.5H2.5V9.25V8.5H1V9.25V14C1 14.5523 1.44771 15 2 15H14C14.5523 15 15 14.5523 15 14V9.25V8.5H13.5V9.25Z"
                fill="currentColor"
                fillRule="evenodd"
              />
            </svg>
          </button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table
          className="w-full border-collapse"
          data-streamdown="table"
        >
          <thead className="bg-muted/80" data-streamdown="table-header">
            <tr className="border-border border-b" data-streamdown="table-row">
              {table.headers.map((header) => (
                <th
                  key={header}
                  className="whitespace-nowrap px-4 py-2 text-left font-semibold text-sm text-foreground"
                  data-streamdown="table-header-cell"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody
            className="divide-y divide-border bg-muted/40"
            data-streamdown="table-body"
          >
            {table.rows.map((row, idx) => (
              <tr
                key={idx}
                className="border-border border-b last:border-b-0"
                data-streamdown="table-row"
              >
                {row.map((cell, cIdx) => (
                  <td
                    key={cIdx}
                    className="px-4 py-2 text-sm text-foreground/90"
                    data-streamdown="table-cell"
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Crisp SVG chart renderer supporting Horizontal Bar, Time-Series Line, and Distribution Histogram */
export function HorizontalShareChart({
  chart,
  expanded = false,
}: {
  chart: InlineChartBlock;
  expanded?: boolean;
}) {
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const inferredUnit =
    chart.unitSuffix !== undefined
      ? chart.unitSuffix
      : chart.xAxisLabel.includes("%") || chart.yAxisLabel?.includes("%")
      ? "%"
      : "";

  const chartType = chart.chartType ?? "bar";

  // ---------------------------------------------------------------------------
  // 1. Time-Series Line Chart (for Weather Forecast, Forest Loss, Restoration)
  // ---------------------------------------------------------------------------
  if (chartType === "line") {
    const svgWidth = expanded ? 1020 : 660;
    const svgHeight = expanded ? 480 : 300;
    const topPad = expanded ? 34 : 24;
    const leftPad = expanded ? 76 : 58;
    const rightPad = expanded ? 36 : 24;
    const bottomPad = expanded ? 86 : 68;
    const plotWidth = svgWidth - leftPad - rightPad;
    const plotHeight = svgHeight - topPad - bottomPad;

    const seriesList =
      chart.series && chart.series.length > 0
        ? chart.series
        : [
            {
              label: chart.yAxisLabel || chart.xAxisLabel,
              color: chart.bars[0]?.color || "#397D49",
              points: chart.bars.map((b) => ({
                x: b.label,
                y: b.value,
                displayValue: b.displayValue,
              })),
            },
          ];

    const primaryPoints = seriesList[0]?.points ?? [];
    const minVal = chart.minValue ?? Math.min(0, ...chart.ticks);
    const maxVal = Math.max(minVal + 1e-6, chart.maxValue);
    const valSpan = maxVal - minVal;

    const getX = (idx: number, total: number) =>
      total <= 1
        ? leftPad + plotWidth / 2
        : leftPad + (idx / (total - 1)) * plotWidth;
    const getY = (val: number) =>
      topPad + plotHeight - ((val - minVal) / valSpan) * plotHeight;

    const xTickStep = Math.max(1, Math.ceil(primaryPoints.length / (expanded ? 12 : 7)));
    const gradientId = `line-area-${chart.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;

    return (
      <div
        className={`w-full h-full flex flex-col ${
          expanded ? "justify-start" : "justify-center"
        }`}
      >
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto max-h-full select-none"
          role="img"
          aria-label={chart.title}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={seriesList[0]?.color || "#397D49"}
                stopOpacity={0.28}
              />
              <stop
                offset="100%"
                stopColor={seriesList[0]?.color || "#397D49"}
                stopOpacity={0.02}
              />
            </linearGradient>
          </defs>

          {/* Horizontal Grid Lines & Y-Axis Ticks */}
          {chart.ticks.map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={leftPad}
                  y1={y}
                  x2={leftPad + plotWidth}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={0.14}
                  strokeWidth={1}
                />
                <text
                  x={leftPad - 10}
                  y={y + 4}
                  textAnchor="end"
                  fill="currentColor"
                  fillOpacity={0.75}
                  fontSize={expanded ? 13 : 11}
                >
                  {tick}
                  {inferredUnit}
                </text>
              </g>
            );
          })}

          {/* Axes */}
          <line
            x1={leftPad}
            y1={topPad}
            x2={leftPad}
            y2={topPad + plotHeight}
            stroke="currentColor"
            strokeOpacity={0.32}
            strokeWidth={1}
          />
          <line
            x1={leftPad}
            y1={topPad + plotHeight}
            x2={leftPad + plotWidth}
            y2={topPad + plotHeight}
            stroke="currentColor"
            strokeOpacity={0.38}
            strokeWidth={1}
          />

          {/* Area under primary series */}
          {primaryPoints.length > 1 && (
            <path
              d={[
                `M ${getX(0, primaryPoints.length)} ${topPad + plotHeight}`,
                ...primaryPoints.map(
                  (pt, i) => `L ${getX(i, primaryPoints.length)} ${getY(pt.y)}`
                ),
                `L ${getX(primaryPoints.length - 1, primaryPoints.length)} ${topPad + plotHeight}`,
                "Z",
              ].join(" ")}
              fill={`url(#${gradientId})`}
            />
          )}

          {/* Lines & Points */}
          {seriesList.map((s) => {
            if (s.points.length === 0) return null;
            const pathD = s.points
              .map(
                (pt, i) =>
                  `${i === 0 ? "M" : "L"} ${getX(i, s.points.length)} ${getY(pt.y)}`
              )
              .join(" ");
            return (
              <g key={s.label}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={expanded ? 2.8 : 2.2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {s.points.map((pt, i) => {
                  const cx = getX(i, s.points.length);
                  const cy = getY(pt.y);
                  const isActive = hoveredIdx === i;
                  return (
                    <g
                      key={`${s.label}-${pt.x}-${i}`}
                      onMouseEnter={() => setHoveredIdx(i)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isActive ? (expanded ? 6 : 4.5) : expanded ? 4 : 3}
                        fill={s.color}
                        stroke="hsl(var(--background))"
                        strokeWidth={1.5}
                      />
                      {isActive && (
                        <text
                          x={cx}
                          y={Math.max(topPad + 12, cy - 10)}
                          textAnchor="middle"
                          fill="currentColor"
                          fontSize={expanded ? 13 : 11}
                          fontWeight={600}
                        >
                          {pt.displayValue ?? `${pt.y}${inferredUnit}`}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* X-Axis Labels */}
          {primaryPoints.map((pt, i) => {
            if (i % xTickStep !== 0 && i !== primaryPoints.length - 1) return null;
            const x = getX(i, primaryPoints.length);
            return (
              <text
                key={`x-${pt.x}-${i}`}
                x={x}
                y={topPad + plotHeight + (expanded ? 22 : 17)}
                textAnchor="middle"
                fill="currentColor"
                fillOpacity={0.78}
                fontSize={expanded ? 13 : 10.5}
              >
                {pt.x}
              </text>
            );
          })}

          {/* Multi-series Legend */}
          {seriesList.length > 1 && (
            <g transform={`translate(${leftPad}, ${expanded ? 14 : 11})`}>
              {seriesList.map((s, idx) => (
                <g key={s.label} transform={`translate(${idx * (expanded ? 175 : 135)}, 0)`}>
                  <rect width={12} height={3} y={-5} rx={1.5} fill={s.color} />
                  <text
                    x={17}
                    y={0}
                    fill="currentColor"
                    fillOpacity={0.85}
                    fontSize={expanded ? 13 : 10.5}
                  >
                    {s.label}
                  </text>
                </g>
              ))}
            </g>
          )}

          {/* X-Axis Title */}
          <text
            x={leftPad + plotWidth / 2}
            y={topPad + plotHeight + (expanded ? 46 : 36)}
            textAnchor="middle"
            fill="currentColor"
            fillOpacity={0.72}
            fontSize={expanded ? 14 : 11.5}
          >
            {chart.xAxisLabel}
          </text>

          {/* Footnote */}
          {chart.footnote && (
            <text
              x={14}
              y={svgHeight - 6}
              textAnchor="start"
              fill="currentColor"
              fillOpacity={0.55}
              fontSize={expanded ? 12 : 10.5}
            >
              {chart.footnote}
            </text>
          )}
        </svg>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. Vertical Column / Distribution Histogram Chart
  // ---------------------------------------------------------------------------
  if (chartType === "histogram") {
    const svgWidth = expanded ? 1020 : 660;
    const svgHeight = expanded ? 470 : 295;
    const topPad = expanded ? 32 : 22;
    const leftPad = expanded ? 76 : 58;
    const rightPad = expanded ? 28 : 20;
    const bottomPad = expanded ? 92 : 72;
    const plotWidth = svgWidth - leftPad - rightPad;
    const plotHeight = svgHeight - topPad - bottomPad;
    const maxVal = Math.max(1e-6, chart.maxValue);
    const count = Math.max(1, chart.bars.length);
    const slotW = plotWidth / count;
    const colW = Math.min(expanded ? 74 : 46, slotW * 0.68);

    return (
      <div
        className={`w-full h-full flex flex-col ${
          expanded ? "justify-start" : "justify-center"
        }`}
      >
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto max-h-full select-none"
          role="img"
          aria-label={chart.title}
        >
          {/* Horizontal Grid Lines */}
          {chart.ticks.map((tick) => {
            const y = topPad + plotHeight - (tick / maxVal) * plotHeight;
            return (
              <g key={tick}>
                <line
                  x1={leftPad}
                  y1={y}
                  x2={leftPad + plotWidth}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={0.14}
                  strokeWidth={1}
                />
                <text
                  x={leftPad - 10}
                  y={y + 4}
                  textAnchor="end"
                  fill="currentColor"
                  fillOpacity={0.75}
                  fontSize={expanded ? 13 : 11}
                >
                  {tick}
                  {inferredUnit}
                </text>
              </g>
            );
          })}

          {/* Baseline X-axis */}
          <line
            x1={leftPad}
            y1={topPad + plotHeight}
            x2={leftPad + plotWidth}
            y2={topPad + plotHeight}
            stroke="currentColor"
            strokeOpacity={0.38}
            strokeWidth={1}
          />

          {/* Vertical Histogram Bins */}
          {chart.bars.map((bar, idx) => {
            const barH = Math.max(
              bar.value > 0 ? 3 : 0,
              (bar.value / maxVal) * plotHeight
            );
            const x = leftPad + idx * slotW + (slotW - colW) / 2;
            const y = topPad + plotHeight - barH;
            const isHovered = hoveredLabel === bar.label;
            return (
              <g
                key={`${bar.label}-${idx}`}
                onMouseEnter={() => setHoveredLabel(bar.label)}
                onMouseLeave={() => setHoveredLabel(null)}
                className="cursor-default"
              >
                <rect
                  x={x}
                  y={y}
                  width={colW}
                  height={barH}
                  rx={4}
                  fill={bar.color}
                  fillOpacity={isHovered ? 0.85 : 1}
                />
                <text
                  x={x + colW / 2}
                  y={Math.max(topPad + 10, y - 6)}
                  textAnchor="middle"
                  fill="currentColor"
                  fillOpacity={bar.highlighted || isHovered ? 0.96 : 0.82}
                  fontSize={expanded ? 13 : 10.5}
                  fontWeight={bar.highlighted ? 600 : 500}
                >
                  {bar.displayValue}
                </text>
                <text
                  x={x + colW / 2}
                  y={topPad + plotHeight + (expanded ? 22 : 17)}
                  textAnchor="middle"
                  fill="currentColor"
                  fillOpacity={0.82}
                  fontSize={expanded ? 13 : 10.5}
                >
                  {bar.label.length > 14 ? `${bar.label.slice(0, 12)}…` : bar.label}
                </text>
              </g>
            );
          })}

          {/* X-Axis Title */}
          <text
            x={leftPad + plotWidth / 2}
            y={topPad + plotHeight + (expanded ? 48 : 38)}
            textAnchor="middle"
            fill="currentColor"
            fillOpacity={0.72}
            fontSize={expanded ? 14 : 11.5}
          >
            {chart.xAxisLabel}
          </text>

          {/* Footnote */}
          {chart.footnote && (
            <text
              x={14}
              y={svgHeight - 6}
              textAnchor="start"
              fill="currentColor"
              fillOpacity={0.55}
              fontSize={expanded ? 12 : 10.5}
            >
              {chart.footnote}
            </text>
          )}
        </svg>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 3. Default Horizontal Bar Chart
  // ---------------------------------------------------------------------------
  const svgWidth = expanded ? 1078 : 676;
  const rowHeight = expanded ? 62 : 38;
  const barHeight = expanded ? 36 : 22;
  const topPad = expanded ? 26 : 16;
  const leftPad = expanded ? 183 : 118;
  const rightPad = expanded ? 162 : 112;
  const plotWidth = svgWidth - leftPad - rightPad;
  const chartAreaHeight = chart.bars.length * rowHeight;
  const axisY = topPad + chartAreaHeight + (expanded ? 10 : 6);
  const svgHeight = axisY + (expanded ? 86 : 69);
  const allBarVals = chart.bars.map((b) => b.value);
  const domainMin = Math.min(0, chart.minValue ?? 0, ...allBarVals);
  const domainMax = Math.max(0, chart.maxValue, ...allBarVals);
  const domainSpan = Math.max(1e-6, domainMax - domainMin);
  const hasNegative = domainMin < 0;
  const valueToX = (val: number) =>
    leftPad + ((val - domainMin) / domainSpan) * plotWidth;
  const zeroX = valueToX(0);

  return (
    <div
      className={`w-full h-full flex flex-col ${
        expanded ? "justify-start" : "justify-center"
      }`}
    >
      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full h-auto max-h-full select-none"
        role="img"
        aria-label={chart.title}
      >
        {/* Vertical Grid Lines */}
        {chart.ticks.map((tick) => {
          const x = valueToX(tick);
          return (
            <g key={tick}>
              <line
                x1={x}
                y1={topPad - 6}
                x2={x}
                y2={axisY}
                stroke="currentColor"
                strokeOpacity={tick === 0 && hasNegative ? 0.42 : 0.14}
                strokeWidth={tick === 0 && hasNegative ? 1.4 : 1}
              />
              <line
                x1={x}
                y1={axisY}
                x2={x}
                y2={axisY + 5}
                stroke="currentColor"
                strokeOpacity={0.35}
                strokeWidth={1}
              />
              <text
                x={x}
                y={axisY + (expanded ? 22 : 17)}
                textAnchor="middle"
                fill="currentColor"
                fillOpacity={0.78}
                fontSize={expanded ? 15 : 12}
              >
                {tick}
                {inferredUnit}
              </text>
            </g>
          );
        })}

        {/* Zero reference axis when chart spans negative and positive values */}
        {hasNegative && !chart.ticks.includes(0) && (
          <line
            x1={zeroX}
            y1={topPad - 6}
            x2={zeroX}
            y2={axisY}
            stroke="currentColor"
            strokeOpacity={0.42}
            strokeWidth={1.4}
          />
        )}

        {/* Baseline X-axis */}
        <line
          x1={leftPad}
          y1={axisY}
          x2={leftPad + plotWidth}
          y2={axisY}
          stroke="currentColor"
          strokeOpacity={0.38}
          strokeWidth={1}
        />

        {/* Bars */}
        {chart.bars.map((bar, idx) => {
          const rowY = topPad + idx * rowHeight;
          const barY = rowY + (rowHeight - barHeight) / 2;
          const targetX = valueToX(Math.max(domainMin, Math.min(domainMax, bar.value)));
          const isNeg = bar.value < 0;
          const barW =
            bar.value === 0
              ? 0
              : Math.max(3, Math.abs(targetX - zeroX));
          const barX = isNeg ? Math.max(leftPad, zeroX - barW) : zeroX;
          const labelX = isNeg ? zeroX + 10 : barX + barW + 10;
          const isHovered = hoveredLabel === bar.label;

          return (
            <g
              key={bar.label}
              onMouseEnter={() => setHoveredLabel(bar.label)}
              onMouseLeave={() => setHoveredLabel(null)}
              className="cursor-default"
            >
              {/* Subtle hover band */}
              {isHovered && !bar.highlighted && (
                <rect
                  x={expanded ? 22 : 12}
                  y={rowY + 2}
                  width={svgWidth - (expanded ? 44 : 24)}
                  height={rowHeight - 4}
                  rx={expanded ? 10 : 8}
                  fill="currentColor"
                  fillOpacity={0.04}
                />
              )}

              {/* Highlighted answer row frame */}
              {bar.highlighted && (
                <rect
                  x={expanded ? 22 : 12}
                  y={rowY + 2}
                  width={svgWidth - (expanded ? 44 : 24)}
                  height={rowHeight - 4}
                  rx={expanded ? 10 : 8}
                  fill="#397D49"
                  fillOpacity={isHovered ? 0.09 : 0.05}
                  stroke="#397D49"
                  strokeOpacity={isHovered ? 0.65 : 0.45}
                  strokeWidth={1}
                />
              )}

              {/* Category Label */}
              <text
                x={leftPad - 14}
                y={rowY + rowHeight / 2 + (expanded ? 5.5 : 4)}
                textAnchor="end"
                fill="currentColor"
                fillOpacity={bar.highlighted || isHovered ? 0.96 : 0.88}
                fontSize={expanded ? 16 : 12.5}
                fontWeight={bar.highlighted || isHovered ? 600 : 400}
              >
                {bar.label}
              </text>

              {/* Colored Bar */}
              <rect
                x={barX}
                y={barY}
                width={barW}
                height={barHeight}
                rx={expanded ? 5 : 4}
                fill={bar.color}
                fillOpacity={isHovered ? 0.9 : 1}
              />

              {/* Value Label */}
              <text
                x={labelX}
                y={rowY + rowHeight / 2 + (expanded ? 5.5 : 4)}
                textAnchor="start"
                fill="currentColor"
                fillOpacity={bar.highlighted || isHovered ? 0.96 : 0.88}
                fontSize={expanded ? 16 : 12.5}
                fontWeight={bar.highlighted || isHovered ? 600 : 400}
              >
                {bar.displayValue}
              </text>
            </g>
          );
        })}

        {/* X-Axis Title */}
        <text
          x={leftPad + plotWidth / 2}
          y={axisY + (expanded ? 48 : 39)}
          textAnchor="middle"
          fill="currentColor"
          fillOpacity={0.72}
          fontSize={expanded ? 15 : 12}
        >
          {chart.xAxisLabel}
        </text>

        {/* Footnote */}
        {chart.footnote && (
          <text
            x={expanded ? 22 : 14}
            y={svgHeight - 6}
            textAnchor="start"
            fill="currentColor"
            fillOpacity={0.55}
            fontSize={expanded ? 12 : 10.5}
          >
            {chart.footnote}
          </text>
        )}
      </svg>
    </div>
  );
}

/** Inline Chart Figure with Expand-to-Modal button */
export function InlineVisualChartCard({
  chart,
  onExpand,
}: {
  chart: InlineChartBlock;
  onExpand: (chart: InlineChartBlock) => void;
}) {
  return (
    <div className="flex justify-start w-full">
      <figure
        data-testid="inline-html-visual"
        className="mx-auto w-full max-w-[44rem] py-1"
      >
        <div className="relative overflow-hidden rounded-xl border border-border/70 bg-[hsl(var(--background-sidebar))]/70 p-2 sm:p-3">
          <div className="relative">
            <div className="relative w-full">
              <VisualFrameChart chart={chart} />
            </div>
          </div>
          <button
            type="button"
            aria-label={`Expand ${chart.title}`}
            onClick={() => onExpand(chart)}
            className="absolute top-1 right-1 z-10 cursor-pointer rounded-lg border border-border/60 bg-[hsl(var(--background-sidebar))]/90 p-1 text-foreground transition hover:bg-[hsl(var(--hover))]"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              color="currentColor"
              className="rotate-90"
            >
              <path
                d="M7.5 3.26621C6.6556 3.25421 3.8591 2.67328 3.2662 3.26621C2.6733 3.85913 3.2542 6.65559 3.2662 7.5M3.49401 3.49097L10.4978 10.4961M20.7338 16.5C20.7458 17.3444 21.3267 20.1409 20.7338 20.7338C20.1409 21.3267 17.3444 20.7458 16.5 20.7338M13.4981 13.4974L20.5019 20.5026"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.5"
              />
            </svg>
          </button>
        </div>
        <figcaption className="mt-2 px-1">
          <h3 className="text-[13px] font-medium text-foreground/80">
            {chart.title}
          </h3>
        </figcaption>
      </figure>
    </div>
  );
}

/** Verbatim Expanded Chart Modal (16-chat-chart-expanded-modal.html) */
export function ChartExpandModal({
  chart,
  onClose,
}: {
  chart: InlineChartBlock | null;
  onClose: () => void;
}) {
  React.useEffect(() => {
    if (!chart) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [chart, onClose]);

  if (!chart) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-[12000] bg-black/80"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        data-testid="expanded-html-visual-dialog"
        onClick={(e) => e.stopPropagation()}
        className="fixed left-1/2 top-1/2 z-[12001] grid w-full max-w-6xl -translate-x-1/2 -translate-y-1/2 gap-4 border border-border/70 bg-background/95 p-4 sm:p-6 shadow-lg sm:rounded-lg"
      >
        <div className="flex flex-col space-y-1.5 text-center sm:text-left pr-8">
          <h2 className="text-lg font-semibold leading-none tracking-tight text-foreground">
            {chart.title}
          </h2>
        </div>
        <div className="h-[80vh] w-full overflow-hidden rounded-2xl border border-border/70 bg-muted/10 p-3 dark:bg-[hsl(var(--background-sidebar))]">
          <VisualFrameChart chart={chart} expanded />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 cursor-pointer rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 text-foreground"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            color="currentColor"
            className="h-4 w-4"
          >
            <path
              d="M18 6L6.00081 17.9992M17.9992 18L6 6.00085"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.5"
            />
          </svg>
          <span className="sr-only">Close</span>
        </button>
      </div>
    </>
  );
}

export type ArtifactExportDestination =
  | "Download"
  | "Google Drive"
  | "Microsoft OneDrive"
  | "ArcGIS Online";

/** Result Artifact Card (Map Layer or Report Document) + Real Download / Cloud Integration Split Button */
export function ResultArtifactCard({
  artifact,
  onOpen,
  onExport,
}: {
  artifact: ResultArtifact;
  onOpen: (artifact: ResultArtifact) => void;
  onExport?: (artifact: ResultArtifact, target: ArtifactExportDestination) => void;
}) {
  const [exportTarget, setExportTarget] =
    useState<ArtifactExportDestination>("Download");

  const vendorLogos: Record<string, string> = {
    "Google Drive": "/vendors-logos/google-drive.svg",
    "Microsoft OneDrive": "/vendors-logos/microsoft-onedrive.svg",
    "ArcGIS Online": "/vendors-logos/arcgis-online.svg",
  };

  const handleTriggerExport = (target: ArtifactExportDestination) => {
    if (onExport) {
      onExport(artifact, target);
      return;
    }
    const payload = JSON.stringify(
      {
        id: artifact.id,
        kind: artifact.kind,
        title: artifact.title,
        subtitle: artifact.subtitle,
        exportedAt: new Date().toISOString(),
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${artifact.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full flex flex-col justify-start px-10">
      <div className="w-full flex flex-wrap justify-start gap-3 items-start">
        <div className="cq-container w-full min-w-0 sm:max-w-2xl">
          <div className="relative flex w-full max-w-full items-center gap-3 px-4 py-[18px] text-sm sm:max-w-2xl rounded-lg border border-[hsl(240_5%_85%)] bg-gradient-to-b from-white/5 to-black/5 dark:to-transparent dark:border-border dark:bg-[hsl(var(--background-chat-card))] transition-colors hover:bg-[hsl(240_5%_96%)] dark:hover:bg-[hsl(240_2%_20%)]">
            <button
              type="button"
              onClick={() => onOpen(artifact)}
              title={artifact.title}
              className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer before:absolute before:inset-0 before:content-['']"
            >
              {artifact.kind === "report" ? (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border/70 bg-muted/60 text-foreground/80">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    color="currentColor"
                  >
                    <path
                      d="M7 18H17M7 14H17M7 10H11M13 2.5V6C13 7.10457 13.8954 8 15 8H18.5M19 22H5C3.89543 22 3 21.1046 3 20V4C3 2.89543 3.89543 2 5 2H13.5858C14.1162 2 14.6249 2.21071 15 2.58579L20.4142 8C20.7893 8.37507 21 8.88378 21 9.41421V20C21 21.1046 20.1046 22 19 22Z"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.5"
                    />
                  </svg>
                </div>
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  alt=""
                  draggable={false}
                  aria-hidden="true"
                  width={32}
                  height={32}
                  className="shrink-0 object-contain"
                  src={
                    artifact.kind === "vector"
                      ? "/file-type-icons/vector.svg"
                      : "/file-type-icons/raster.svg"
                  }
                  style={{ width: "32px", height: "32px" }}
                />
              )}
              <span className="flex flex-1 min-w-0 flex-col text-left">
                <span className="w-full truncate text-left text-sm font-medium text-foreground">
                  {artifact.title}
                </span>
                <span className="w-full truncate text-left text-xs text-muted-foreground">
                  {artifact.subtitle}
                </span>
              </span>
            </button>

            {/* Real Download / Cloud Integration Split Export Button */}
            <div className="relative z-10 inline-flex h-9 shrink-0 items-stretch overflow-hidden rounded-md border border-border bg-background text-sm font-medium text-foreground dark:bg-transparent">
              <button
                type="button"
                aria-label={`Export ${artifact.title} via ${exportTarget}`}
                onClick={() => handleTriggerExport(exportTarget)}
                className="inline-flex h-full min-w-0 cursor-pointer items-center py-0 pr-2.5 pl-3 transition-colors hover:bg-muted dark:hover:bg-[hsl(var(--hover))]"
              >
                {exportTarget === "Download" ? (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4 shrink-0"
                  >
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" x2="12" y1="15" y2="3" />
                  </svg>
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    alt=""
                    width={16}
                    height={16}
                    className="h-4 w-4 shrink-0 object-contain"
                    src={vendorLogos[exportTarget]}
                  />
                )}
                <span className="ml-2 cq-420-inline truncate">
                  {exportTarget === "Download"
                    ? artifact.kind === "report"
                      ? "Export HTML"
                      : "Export GeoJSON"
                    : exportTarget}
                </span>
              </button>
              <span className="my-2 w-px bg-border" aria-hidden="true" />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={`Choose export destination for ${artifact.title}`}
                    className="cursor-pointer inline-flex w-9 items-center justify-center transition-colors hover:bg-muted dark:hover:bg-[hsl(var(--hover))]"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      color="currentColor"
                      className="h-4 w-4 opacity-70"
                    >
                      <path
                        d="M18 9.00005C18 9.00005 13.5811 15 12 15C10.4188 15 6 9 6 9"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.5"
                      />
                    </svg>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  side="top"
                  className="z-[13000] w-56 p-1"
                >
                  <DropdownMenuItem
                    onClick={() => {
                      setExportTarget("Download");
                      handleTriggerExport("Download");
                    }}
                    className="flex cursor-pointer items-center gap-2.5 px-2 py-1.5"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-4 w-4 shrink-0"
                    >
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="7 10 12 15 17 10" />
                      <line x1="12" x2="12" y1="15" y2="3" />
                    </svg>
                    <span className="text-sm">
                      {artifact.kind === "report"
                        ? "Download HTML report"
                        : "Download GeoJSON"}
                    </span>
                  </DropdownMenuItem>
                  <div className="my-1 border-t border-border/60" />
                  <div className="px-2 py-1 text-[11px] text-muted-foreground">
                    Direct cloud export requires enterprise connectors
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface RichMessageItemProps {
  message: RichChatMessage;
  onExpandChart: (chart: InlineChartBlock) => void;
  onOpenArtifact: (artifact: ResultArtifact) => void;
  onExportArtifact?: (
    artifact: ResultArtifact,
    target: ArtifactExportDestination
  ) => void;
  onFeedback: (messageId: string, feedback: "up" | "down") => void;
  onEditMessage?: (messageId: string, newText: string) => void;
  onRegenerate?: (messageId: string) => void;
}

export function RichMessageItem({
  message,
  onExpandChart,
  onOpenArtifact,
  onExportArtifact,
  onFeedback,
  onEditMessage,
  onRegenerate,
}: RichMessageItemProps) {
  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(message.text);

  const handleCopyText = () => {
    const sections: string[] = [];
    if (message.introParagraph) {
      sections.push(message.introParagraph.replace(/\*\*/g, ""));
    } else if (message.text) {
      sections.push(message.text);
    }
    if (message.tableLead) {
      sections.push(message.tableLead);
    }
    if (message.table) {
      const header = `| ${message.table.headers.join(" | ")} |`;
      const sep = `| ${message.table.headers.map(() => "---").join(" | ")} |`;
      const rows = message.table.rows.map((r) => `| ${r.join(" | ")} |`).join("\n");
      sections.push([header, sep, rows].join("\n"));
    }
    if (message.contextHeading) {
      sections.push(message.contextHeading);
    }
    if (message.contextBullets && message.contextBullets.length > 0) {
      sections.push(
        message.contextBullets
          .map((b) => `- ${b.bold ? `${b.bold} ` : ""}${b.text.replace(/\*\*/g, "")}`)
          .join("\n")
      );
    }
    if (message.closingParagraph) {
      sections.push(message.closingParagraph.replace(/\*\*/g, ""));
    }
    if (message.attributions && message.attributions.length > 0) {
      sections.push(
        `Attributions:\n${message.attributions.map((a) => `- ${a}`).join("\n")}`
      );
    }
    const plain = sections.filter(Boolean).join("\n\n");
    navigator.clipboard?.writeText(plain).catch(() => {});
    setCopied(true);
    useToastMessageStore.getState().setToastMessage("Copied full message to clipboard.");
    setTimeout(() => setCopied(false), 1800);
  };

  if (message.role === "user") {
    return (
      <div
        className="flex w-full flex-col relative scroll-mt-4 rounded-2xl"
        data-chat-anchor={message.id}
      >
        <div className="w-full flex justify-center mb-3">
          <div className="w-full max-w-[25.5rem] md:max-w-lg lg:max-w-[38.75rem] xl:max-w-[45rem]">
            <div className="flex flex-col mt-4">
              <div className="flex flex-col gap-4">
                <div className="flex justify-end w-full group/message">
                  <div className="flex flex-col items-end gap-0.5 max-w-[75%] w-full">
                    {isEditing ? (
                      <div className="w-full rounded-2xl border border-border bg-[hsl(var(--user-message-background))] p-3 mr-2 space-y-2">
                        <textarea
                          rows={3}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          aria-label="Edit message"
                          className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditing(false);
                              setEditDraft(message.text);
                            }}
                            className="inline-flex h-7 cursor-pointer items-center rounded-md border border-border px-2.5 text-xs font-medium text-foreground hover:bg-[hsl(var(--hover))]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={!editDraft.trim()}
                            onClick={() => {
                              const next = editDraft.trim();
                              setIsEditing(false);
                              if (next && onEditMessage) {
                                onEditMessage(message.id, next);
                              }
                            }}
                            className="inline-flex h-7 cursor-pointer items-center rounded-md bg-foreground px-3 text-xs font-medium text-background disabled:opacity-50"
                          >
                            Save &amp; resend
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="w-fit bg-[hsl(var(--user-message-background))] dark:bg-[hsl(var(--user-message-background))] p-2 px-5 flex py-3 rounded-2xl text-left overflow-hidden mr-2">
                        <div className="flex flex-col w-full">
                          <div className="w-full overflow-hidden break-words whitespace-pre-wrap text-[15px] leading-relaxed text-foreground">
                            {message.text}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Hover timestamp + Copy + Edit */}
                    {!isEditing && (
                      <div className="flex items-center gap-0.5 mr-2">
                        <time className="text-xs text-muted-foreground tabular-nums opacity-0 group-hover/message:opacity-100 group-focus-within/message:opacity-100 transition-opacity duration-200 mr-1.5">
                          {message.timestamp}
                        </time>
                        <button
                          type="button"
                          onClick={handleCopyText}
                          aria-label="Copy to clipboard"
                          title={copied ? "Copied" : "Copy to clipboard"}
                          className="inline-flex cursor-pointer items-center justify-center rounded-sm h-8 w-8 opacity-0 group-hover/message:opacity-60 hover:opacity-100 hover:bg-transparent transition-opacity duration-200 text-foreground"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="24"
                            height="24"
                            viewBox="0 0 24 24"
                            fill="none"
                            color="currentColor"
                            className="h-4 w-4"
                          >
                            <path
                              d="M9 15C9 12.1716 9 10.7574 9.87868 9.87868C10.7574 9 12.1716 9 15 9L16 9C18.8284 9 20.2426 9 21.1213 9.87868C22 10.7574 22 12.1716 22 15V16C22 18.8284 22 20.2426 21.1213 21.1213C20.2426 22 18.8284 22 16 22H15C12.1716 22 10.7574 22 9.87868 21.1213C9 20.2426 9 18.8284 9 16L9 15Z"
                              stroke="currentColor"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="1.5"
                            />
                            <path
                              d="M16.9999 9C16.9975 6.04291 16.9528 4.51121 16.092 3.46243C15.9258 3.25989 15.7401 3.07418 15.5376 2.90796C14.4312 2 12.7875 2 9.5 2C6.21252 2 4.56878 2 3.46243 2.90796C3.25989 3.07417 3.07418 3.25989 2.90796 3.46243C2 4.56878 2 6.21252 2 9.5C2 12.7875 2 14.4312 2.90796 15.5376C3.07417 15.7401 3.25989 15.9258 3.46243 16.092C4.51121 16.9528 6.04291 16.9975 9 16.9999"
                              stroke="currentColor"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="1.5"
                            />
                          </svg>
                        </button>
                        {onEditMessage && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditDraft(message.text);
                              setIsEditing(true);
                            }}
                            aria-label="Edit message"
                            title="Edit message"
                            className="inline-flex cursor-pointer items-center justify-center rounded-sm h-8 w-8 opacity-0 group-hover/message:opacity-60 hover:opacity-100 hover:bg-transparent transition-opacity duration-200 text-foreground"
                          >
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              className="h-4 w-4"
                            >
                              <path d="M12 20h9" />
                              <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                            </svg>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isStreaming = message.narrative?.status === "streaming";
  const hasFinalBody = Boolean(
    message.introParagraph ||
      message.table ||
      message.chart ||
      message.closingParagraph ||
      (message.artifacts && message.artifacts.length > 0) ||
      (!isStreaming && message.text)
  );

  return (
    <div className="flex w-full flex-col" data-chat-anchor={message.id}>
      {/* Working... / Worked for Xs Execution Timeline */}
      {message.narrative && (
        <AgentPlanTimeline
          messageId={message.id}
          status={message.narrative.status}
          workedLabel={message.narrative.workedLabel}
          elapsedSeconds={message.narrative.elapsedSeconds}
          plan={message.narrative.plan}
          commentary={message.narrative.commentary}
          tools={message.narrative.tools}
          isThinking={message.narrative.isThinking}
          defaultExpanded={message.narrative.defaultExpanded}
        />
      )}

      {/* Assistant Final Content Body */}
      {hasFinalBody && (
        <div className="w-full flex justify-center mb-3">
          <div className="w-full max-w-[25.5rem] md:max-w-lg lg:max-w-[38.75rem] xl:max-w-[45rem]">
            <div className="flex flex-col w-full mb-10 group/message">
              {/* Main Markdown + Table */}
              {(message.introParagraph ||
                message.table ||
                message.contextBullets ||
                (!message.introParagraph && message.text)) && (
                <div className="flex justify-start w-full">
                  <div className="flex flex-col items-start gap-0.5 max-w-[43.75rem] w-full">
                    <div className="w-full dark:bg-transparent p-2 px-5 flex py-3 rounded-3xl text-left overflow-hidden">
                      <div className="w-full overflow-hidden">
                        <div className="space-y-4 whitespace-normal text-[15px] leading-relaxed text-foreground">
                          {message.introParagraph ? (
                            <StreamdownMarkdown content={message.introParagraph} />
                          ) : (
                            <StreamdownMarkdown content={message.text} />
                          )}

                          {message.tableLead && (
                            <p>
                              <span
                                className="font-semibold"
                                data-streamdown="strong"
                              >
                                {message.tableLead}
                              </span>
                            </p>
                          )}

                          {message.table && (
                            <StreamdownDataTable table={message.table} />
                          )}

                          {message.contextHeading && (
                            <p>
                              <span
                                className="font-semibold"
                                data-streamdown="strong"
                              >
                                {message.contextHeading}
                              </span>
                            </p>
                          )}

                          {message.contextBullets &&
                            message.contextBullets.length > 0 && (
                              <ul
                                className="list-inside list-disc whitespace-normal space-y-1"
                                data-streamdown="unordered-list"
                              >
                                {message.contextBullets.map((item, idx) => (
                                  <li
                                    key={idx}
                                    className="py-1"
                                    data-streamdown="list-item"
                                  >
                                    {item.bold && (
                                      <>
                                        <span
                                          className="font-semibold"
                                          data-streamdown="strong"
                                        >
                                          {item.bold}
                                        </span>
                                        {!item.bold.endsWith(" ") &&
                                        !item.text.startsWith(" ")
                                          ? " "
                                          : null}
                                      </>
                                    )}
                                    {renderInlineBold(item.text)}
                                  </li>
                                ))}
                              </ul>
                            )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Inline Chart Card */}
              {message.chart && (
                <InlineVisualChartCard
                  chart={message.chart}
                  onExpand={onExpandChart}
                />
              )}

              {/* Closing Paragraph + Attributions + HR */}
              {(message.closingParagraph ||
                (message.attributions && message.attributions.length > 0)) && (
                <div className="flex justify-start w-full">
                  <div className="flex flex-col items-start gap-0.5 max-w-[43.75rem] w-full">
                    <div className="w-full dark:bg-transparent p-2 px-5 flex py-3 rounded-3xl text-left overflow-hidden">
                      <div className="w-full space-y-4 text-[15px] leading-relaxed text-foreground">
                        {message.closingParagraph && (
                          <StreamdownMarkdown content={message.closingParagraph} />
                        )}
                        {message.attributions &&
                          message.attributions.length > 0 && (
                            <>
                              <hr
                                className="my-6 border-border"
                                data-streamdown="horizontal-rule"
                              />
                              <p>
                                <span
                                  className="font-semibold"
                                  data-streamdown="strong"
                                >
                                  Attributions:
                                </span>
                              </p>
                              <ul
                                className="list-inside list-disc whitespace-normal"
                                data-streamdown="unordered-list"
                              >
                                {message.attributions.map((attr, idx) => (
                                  <li
                                    key={idx}
                                    className="py-1"
                                    data-streamdown="list-item"
                                  >
                                    {attr}
                                  </li>
                                ))}
                              </ul>
                              <hr
                                className="my-6 border-border"
                                data-streamdown="horizontal-rule"
                              />
                            </>
                          )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Result Artifact Cards (Map Layer / Report Document) */}
              {message.artifacts && message.artifacts.length > 0 && (
                <div className="flex flex-col gap-5 mb-2 mt-1">
                  {message.artifacts.map((artifact) => (
                    <ResultArtifactCard
                      key={artifact.id}
                      artifact={artifact}
                      onOpen={onOpenArtifact}
                      onExport={onExportArtifact}
                    />
                  ))}
                </div>
              )}

              {/* Message Action Row: Copy / Regenerate / Thumbs Up / Thumbs Down */}
              <div className="flex items-center gap-1 ml-4 pt-1 mb-2">
                <button
                  type="button"
                  onClick={handleCopyText}
                  aria-label="Copy to clipboard"
                  title={copied ? "Copied" : "Copy to clipboard"}
                  className="inline-flex cursor-pointer items-center justify-center rounded-sm text-sm font-medium transition-all duration-200 h-8 w-8 opacity-60 hover:opacity-100 hover:bg-transparent text-foreground"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    color="currentColor"
                    className="h-4 w-4"
                  >
                    <path
                      d="M9 15C9 12.1716 9 10.7574 9.87868 9.87868C10.7574 9 12.1716 9 15 9L16 9C18.8284 9 20.2426 9 21.1213 9.87868C22 10.7574 22 12.1716 22 15V16C22 18.8284 22 20.2426 21.1213 21.1213C20.2426 22 18.8284 22 16 22H15C12.1716 22 10.7574 22 9.87868 21.1213C9 20.2426 9 18.8284 9 16L9 15Z"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M16.9999 9C16.9975 6.04291 16.9528 4.51121 16.092 3.46243C15.9258 3.25989 15.7401 3.07418 15.5376 2.90796C14.4312 2 12.7875 2 9.5 2C6.21252 2 4.56878 2 3.46243 2.90796C3.25989 3.07417 3.07418 3.25989 2.90796 3.46243C2 4.56878 2 6.21252 2 9.5C2 12.7875 2 14.4312 2.90796 15.5376C3.07417 15.7401 3.25989 15.9258 3.46243 16.092C4.51121 16.9528 6.04291 16.9975 9 16.9999"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.5"
                    />
                  </svg>
                </button>
                {onRegenerate && (
                  <button
                    type="button"
                    onClick={() => onRegenerate(message.id)}
                    aria-label="Regenerate response"
                    title="Regenerate response"
                    className="inline-flex cursor-pointer items-center justify-center rounded-sm text-sm font-medium transition-all duration-200 h-8 w-8 opacity-60 hover:opacity-100 hover:bg-transparent text-foreground"
                  >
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
                      className="h-4 w-4"
                    >
                      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
                      <path d="M21 3v5h-5" />
                      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
                      <path d="M8 16H3v5" />
                    </svg>
                  </button>
                )}
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    aria-label="Good response"
                    aria-pressed={message.feedback === "up"}
                    onClick={() => onFeedback(message.id, "up")}
                    className={`inline-flex cursor-pointer items-center justify-center rounded-sm h-8 w-8 transition-opacity duration-200 hover:bg-transparent ${
                      message.feedback === "up"
                        ? "opacity-100 text-emerald-600 dark:text-emerald-400"
                        : "opacity-60 hover:opacity-100 text-foreground"
                    }`}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      color="currentColor"
                      className="h-4 w-4"
                    >
                      <path
                        d="M2 12.5C2 11.3954 2.89543 10.5 4 10.5C5.65685 10.5 7 11.8431 7 13.5V17.5C7 19.1569 5.65685 20.5 4 20.5C2.89543 20.5 2 19.6046 2 18.5V12.5Z"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.5"
                      />
                      <path
                        d="M15.4787 7.80626L15.2124 8.66634C14.9942 9.37111 14.8851 9.72349 14.969 10.0018C15.0369 10.2269 15.1859 10.421 15.389 10.5487C15.64 10.7065 16.0197 10.7065 16.7791 10.7065H17.1831C19.7532 10.7065 21.0382 10.7065 21.6452 11.4673C21.7145 11.5542 21.7762 11.6467 21.8296 11.7437C22.2965 12.5921 21.7657 13.7351 20.704 16.0211C19.7297 18.1189 19.2425 19.1678 18.338 19.7852C18.2505 19.8449 18.1605 19.9013 18.0683 19.9541C17.116 20.5 15.9362 20.5 13.5764 20.5H13.0646C10.2057 20.5 8.77628 20.5 7.88814 19.6395C7 18.7789 7 17.3939 7 14.6239V13.6503C7 12.1946 7 11.4668 7.25834 10.8006C7.51668 10.1344 8.01135 9.58664 9.00069 8.49112L13.0921 3.96056C13.1947 3.84694 13.246 3.79012 13.2913 3.75075C13.7135 3.38328 14.3652 3.4246 14.7344 3.8423C14.774 3.88711 14.8172 3.9499 14.9036 4.07549C15.0388 4.27203 15.1064 4.3703 15.1654 4.46771C15.6928 5.33909 15.8524 6.3744 15.6108 7.3571C15.5838 7.4669 15.5488 7.5801 15.4787 7.80626Z"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.5"
                      />
                    </svg>
                  </button>
                  <button
                    type="button"
                    aria-label="Bad response"
                    aria-pressed={message.feedback === "down"}
                    onClick={() => onFeedback(message.id, "down")}
                    className={`inline-flex cursor-pointer items-center justify-center rounded-sm h-8 w-8 transition-opacity duration-200 hover:bg-transparent ${
                      message.feedback === "down"
                        ? "opacity-100 text-red-500"
                        : "opacity-60 hover:opacity-100 text-foreground"
                    }`}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      color="currentColor"
                      className="h-4 w-4"
                    >
                      <path
                        d="M2 11.5C2 12.6046 2.89543 13.5 4 13.5C5.65685 13.5 7 12.1569 7 10.5V6.5C7 4.84315 5.65685 3.5 4 3.5C2.89543 3.5 2 4.39543 2 5.5V11.5Z"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.5"
                      />
                      <path
                        d="M15.4787 16.1937L15.2124 15.3337C14.9942 14.6289 14.8851 14.2765 14.969 13.9982C15.0369 13.7731 15.1859 13.579 15.389 13.4513C15.64 13.2935 16.0197 13.2935 16.7791 13.2935H17.1831C19.7532 13.2935 21.0382 13.2935 21.6452 12.5327C21.7145 12.4458 21.7762 12.3533 21.8296 12.2563C22.2965 11.4079 21.7657 10.2649 20.704 7.9789C19.7297 5.88111 19.2425 4.83222 18.338 4.21485C18.2505 4.15508 18.1605 4.0987 18.0683 4.04586C17.116 3.5 15.9362 3.5 13.5764 3.5H13.0646C10.2057 3.5 8.77628 3.5 7.88814 4.36053C7 5.22106 7 6.60607 7 9.37607V10.3497C7 11.8054 7 12.5332 7.25834 13.1994C7.51668 13.8656 8.01135 14.4134 9.00069 15.5089L13.0921 20.0394C13.1947 20.1531 13.246 20.2099 13.2913 20.2493C13.7135 20.6167 14.3652 20.5754 14.7344 20.1577C14.774 20.1129 14.8172 20.0501 14.9036 19.9245C15.0388 19.728 15.1064 19.6297 15.1654 19.5323C15.6928 18.6609 15.8524 17.6256 15.6108 16.6429C15.5838 16.5331 15.5488 16.4199 15.4787 16.1937Z"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.5"
                      />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
