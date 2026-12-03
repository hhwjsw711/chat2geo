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
