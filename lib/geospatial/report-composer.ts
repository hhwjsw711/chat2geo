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

export function composeGeoRetinaReport(input: ComposeReportInput): GeoRetinaReport {
  const id =
    input.reportId ||
    `report-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const slug = input.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);

  const bulletParagraphs = input.contextBullets.map((b) =>
    b.bold ? `${b.bold} ${b.text}` : b.text
  );

  return {
    id,
    slug: slug || "geospatial-insights-report",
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

  const tableHtml = report.table
    ? `<table><thead><tr>${report.table.headers
        .map((h) => `<th>${escapeHtml(h)}</th>`)
        .join("")}</tr></thead><tbody>${report.table.rows
        .map(
          (row) =>
            `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`
        )
        .join("")}</tbody></table>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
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
    table{width:100%;border-collapse:collapse;margin:18px 0;font-size:13px}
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
  ${sectionsHtml}
  ${tableHtml}
  <footer>Sources: ${report.attributions.map(escapeHtml).join(" · ")} · Generated ${escapeHtml(
    report.createdAt
  )}</footer>
</body>
</html>`;
}

