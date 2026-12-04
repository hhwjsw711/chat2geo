import crypto from "crypto";
import type {
  DataTableBlock,
  GeoRetinaReport,
  InlineChartBlock,
  ReportKpiCard,
} from "@/stores/use-chat-analysis-store";

export interface ComposeReportInput {
  reportId?: string;
  title: string;
  category: string;
  subtitle: string;
  regionName: string;
  periodLabel: string;
  resolutionLabel: string;
  primarySource: string;
  kpis: ReportKpiCard[];
  summaryParagraph: string;
  contextBullets: Array<{ bold?: string; text: string }>;
  closingParagraph: string;
  chart?: InlineChartBlock;
  table?: DataTableBlock;
  attributions: string[];
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function composeGeoRetinaReport(input: ComposeReportInput): GeoRetinaReport {
  const id =
    input.reportId && UUID_REGEX.test(input.reportId)
      ? input.reportId
      : crypto.randomUUID();
  const baseSlug = input.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 56);
  const slug = `${baseSlug || "geospatial-insights-report"}-${id.slice(0, 6)}`;

  const bulletParagraphs = input.contextBullets.map((b) =>
    b.bold ? `${b.bold} ${b.text}` : b.text
  );

  return {
    id,
    slug,
    category: input.category.toUpperCase(),
    title: input.title,
    subtitle: input.subtitle,
    metadata: [
      { label: "STUDY REGION", value: input.regionName },
      { label: "ANALYSIS PERIOD", value: input.periodLabel },
      { label: "DATA RESOLUTIONS", value: input.resolutionLabel },
      { label: "PRIMARY TARGET", value: input.primarySource },
    ],
    kpis: input.kpis,
    sections: [
      {
        heading: "Context & Analysis Objectives",
        paragraphs: [input.summaryParagraph],
      },
      {
        heading: "Key Spatial Findings & Methodology",
        paragraphs:
          bulletParagraphs.length > 0
            ? bulletParagraphs
            : [input.closingParagraph],
      },
      {
        heading: "Interpretation & Recommended Next Steps",
        paragraphs: [input.closingParagraph],
      },
    ],
    chart: input.chart,
    table: input.table,
    attributions: input.attributions,
    createdAt: new Date().toISOString(),
  };
}

function escapeHtml(text: string): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeCssColor(raw?: string): string {
  if (!raw) return "#1E293B";
  return /^#[0-9a-fA-F]{3,8}$/.test(raw.trim()) ? raw.trim() : "#1E293B";
}

function renderChartSvg(chart?: InlineChartBlock): string {
  if (!chart) return "";
  if (chart.chartType === "line" && chart.series && chart.series.length > 0) {
    const pts = chart.series[0].points ?? [];
    if (pts.length === 0) return "";
    const width = 760;
    const height = 220;
    const padL = 48;
    const padR = 20;
    const padT = 18;
    const padB = 34;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const vals = chart.series.flatMap((s) => s.points.map((p) => p.y));
    const minV = chart.minValue ?? Math.min(0, ...vals);
    const rawMax = chart.maxValue ?? Math.max(...vals);
    const maxV = rawMax > minV ? rawMax : minV + 1e-3;
    const polyLines = chart.series
      .map((s) => {
        const coords = s.points
          .map((p, idx) => {
            const x =
              padL + (s.points.length <= 1 ? plotW / 2 : (idx / (s.points.length - 1)) * plotW);
            const y = padT + plotH - ((p.y - minV) / (maxV - minV)) * plotH;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(" ");
        return `<polyline fill="none" stroke="${safeCssColor(s.color)}" stroke-width="2.5" points="${coords}" />`;
      })
      .join("");
    const labels = pts
      .filter((_, i) => pts.length <= 8 || i % Math.ceil(pts.length / 7) === 0 || i === pts.length - 1)
      .map((p) => {
        const idx = pts.indexOf(p);
        const x = padL + (pts.length <= 1 ? plotW / 2 : (idx / (pts.length - 1)) * plotW);
        return `<text x="${x.toFixed(1)}" y="${height - 10}" text-anchor="middle" font-size="10" fill="#64748b">${escapeHtml(p.x)}</text>`;
      })
      .join("");
    return `<section><h2>${escapeHtml(chart.title)}</h2><svg viewBox="0 0 ${width} ${height}" width="100%" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px">${polyLines}${labels}</svg></section>`;
  }

  const bars = chart.bars ?? [];
  if (bars.length === 0) return "";
  const hasNeg = bars.some((b) => b.value < 0) || (chart.minValue ?? 0) < 0;
  const maxAbs = Math.max(
    Math.abs(chart.maxValue || 0),
    Math.abs(chart.minValue || 0),
    ...bars.map((b) => Math.abs(b.value)),
    1e-6
  );
  const rows = bars
    .map((b) => {
      if (hasNeg) {
        const halfPct = Math.min(50, (Math.abs(b.value) / maxAbs) * 50);
        const leftPct = b.value >= 0 ? 50 : 50 - halfPct;
        return `<div class="bar-row"><div class="bar-lbl">${escapeHtml(b.label)}</div><div class="bar-track" style="position:relative"><div style="position:absolute;left:50%;top:0;bottom:0;width:1px;background:#94a3b8"></div><div class="bar-fill" style="position:absolute;left:${leftPct.toFixed(1)}%;width:${halfPct.toFixed(1)}%;background:${safeCssColor(b.color)}"></div></div><div class="bar-val">${escapeHtml(b.displayValue)}</div></div>`;
      }
      const pct = Math.min(100, Math.max(0, (Math.abs(b.value) / maxAbs) * 100));
      return `<div class="bar-row"><div class="bar-lbl">${escapeHtml(b.label)}</div><div class="bar-track"><div class="bar-fill" style="width:${pct.toFixed(1)}%;background:${safeCssColor(b.color)}"></div></div><div class="bar-val">${escapeHtml(b.displayValue)}</div></div>`;
    })
    .join("");
  return `<section><h2>${escapeHtml(chart.title)}</h2><div class="chart-box">${rows}</div></section>`;
}

export function renderReportToStandaloneHtml(report: GeoRetinaReport): string {
  const kpiHtml = report.kpis
    .map(
      (k) => `<div class="kpi"><div class="kpi-label">${escapeHtml(
        k.label
      )}</div><div class="kpi-val" style="color:${safeCssColor(
        k.accentColor
      )}">${escapeHtml(k.value)}${
        k.unit ? `<span class="kpi-unit"> ${escapeHtml(k.unit)}</span>` : ""
      }</div><div class="kpi-desc">${escapeHtml(k.description)}</div></div>`
    )
    .join("");

  const sectionsHtml = report.sections
    .map(
      (s) =>
        `<section><h2>${escapeHtml(s.heading)}</h2>${s.paragraphs
          .map((p) => `<p>${escapeHtml(p)}</p>`)
          .join("")}</section>`
    )
    .join("");

  const chartHtml = renderChartSvg(report.chart);

  const tableHtml = report.table
    ? `<section><h2>Summary Data Table</h2><table><thead><tr>${report.table.headers
        .map((h) => `<th>${escapeHtml(h)}</th>`)
        .join("")}</tr></thead><tbody>${report.table.rows
        .map(
          (row) =>
            `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`
        )
        .join("")}</tbody></table></section>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: https:;" />
  <title>${escapeHtml(report.title)}</title>
  <style>
    body{font-family:Inter,system-ui,-apple-system,sans-serif;max-width:920px;margin:32px auto;padding:0 24px;color:#0f172a;line-height:1.6}
    .cat{font-size:11px;font-weight:700;letter-spacing:.08em;color:#397D49;text-transform:uppercase}
    h1{font-size:28px;margin:6px 0 8px}
    .sub{color:#475569;margin-bottom:20px}
    .meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;padding:12px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;margin-bottom:20px}
    .meta-l{font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:#64748b}
    .meta-v{font-size:13px;font-weight:600}
    .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin:20px 0}
    .kpi{border:1px solid #e2e8f0;border-radius:10px;padding:14px;background:#fff}
    .kpi-label{font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:.05em}
    .kpi-val{font-size:24px;font-weight:700;margin:4px 0}
    .kpi-unit{font-size:13px;font-weight:500;color:#475569}
    .kpi-desc{font-size:12px;color:#475569}
    h2{font-size:18px;margin-top:24px;border-bottom:1px solid #e2e8f0;padding-bottom:6px}
    .chart-box{display:flex;flex-direction:column;gap:8px;padding:14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px}
    .bar-row{display:grid;grid-template-columns:160px 1fr 90px;gap:10px;align-items:center;font-size:12px}
    .bar-lbl{color:#334155;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .bar-track{height:10px;background:#e2e8f0;border-radius:999px;overflow:hidden}
    .bar-fill{height:100%;border-radius:999px}
    .bar-val{text-align:right;font-variant-numeric:tabular-nums;color:#0f172a;font-weight:600}
    table{width:100%;border-collapse:collapse;margin:14px 0;font-size:13px}
    th,td{border:1px solid #e2e8f0;padding:8px 12px;text-align:left}
    th{background:#f1f5f9;font-weight:600}
    footer{margin-top:32px;padding-top:12px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b}
  </style>
</head>
<body>
  <div class="cat">${escapeHtml(report.category)}</div>
  <h1>${escapeHtml(report.title)}</h1>
  <div class="sub">${escapeHtml(report.subtitle)}</div>
  <div class="meta">${report.metadata
    .map(
      (m) =>
        `<div><div class="meta-l">${escapeHtml(m.label)}</div><div class="meta-v">${escapeHtml(
          m.value
        )}</div></div>`
    )
    .join("")}</div>
  <div class="kpis">${kpiHtml}</div>
  ${chartHtml}
  ${sectionsHtml}
  ${tableHtml}
  <footer>Sources: ${report.attributions.map(escapeHtml).join(" · ")} · Generated ${escapeHtml(
    report.createdAt
  )}</footer>
</body>
</html>`;
}

