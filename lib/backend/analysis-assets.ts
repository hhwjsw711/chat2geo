import type { BackendAnalysisJob } from "@/lib/backend/types";

export interface GeoJsonFeatureCollection {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    properties: Record<string, unknown>;
    geometry: {
      type: string;
      coordinates: unknown;
    };
  }>;
}

export function buildJobGeoJson(job: BackendAnalysisJob): GeoJsonFeatureCollection {
  if (job.layerData?.geojson && typeof job.layerData.geojson === "object") {
    return job.layerData.geojson as unknown as GeoJsonFeatureCollection;
  }
  if (job.layerData?.bounds) {
    const [[west, south], [east, north]] = job.layerData.bounds;
    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {
            jobId: job.id,
            title: job.title,
            analysisType: job.analysisType,
            engine: job.engine,
            tileUrl: job.layerData.tileUrl ?? null,
          },
          geometry: {
            type: "Polygon",
            coordinates: [
              [
                [west, south],
                [east, south],
                [east, north],
                [west, north],
                [west, south],
              ],
            ],
          },
        },
      ],
    };
  }
  return { type: "FeatureCollection", features: [] };
}

export function buildJobTableRows(job: BackendAnalysisJob): {
  headers: string[];
  rows: Record<string, string | number | null>[];
  rawRows: string[][];
} {
  const table = job.stats?.table;
  if (table && Array.isArray(table.headers) && Array.isArray(table.rows)) {
    const rows = table.rows.map((cells) => {
      const obj: Record<string, string | number | null> = {};
      table.headers.forEach((header, idx) => {
        obj[header] = cells[idx] ?? null;
      });
      return obj;
    });
    return { headers: table.headers, rows, rawRows: table.rows };
  }
  const kpis = job.stats?.kpis ?? [];
  const headers = ["Metric", "Value"];
  const rawRows = kpis.map((k) => [k.label, `${k.value}${k.unit ? ` ${k.unit}` : ""}`]);
  const rows = kpis.map((k) => ({
    Metric: k.label,
    Value: `${k.value}${k.unit ? ` ${k.unit}` : ""}`,
  }));
  return { headers, rows, rawRows };
}

export function buildJobCsv(job: BackendAnalysisJob): string {
  const { headers, rawRows } = buildJobTableRows(job);
  const esc = (cell: string) =>
    /[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
  return [headers.map(esc).join(","), ...rawRows.map((r) => r.map(esc).join(","))].join("\n");
}

export function buildFigureSvg(job: BackendAnalysisJob, figureId: string): string {
  const metrics =
    job.stats?.kpis && job.stats.kpis.length > 0
      ? job.stats.kpis.map((k) => ({
          label: k.label,
          value: `${k.value}${k.unit ? ` ${k.unit}` : ""}`,
        }))
      : [
          { label: "Status", value: job.status },
          { label: "Progress", value: `${job.progress}%` },
          { label: "Engine", value: job.engine },
        ];
  const safeTitle = job.title.replace(/[<>&"]/g, "");
  const safeFig = figureId.replace(/[<>&"]/g, "");
  const bars = metrics.slice(0, 6).map((m, idx) => {
    const y = 90 + idx * 46;
    const width = Math.max(80, Math.min(460, 140 + ((idx * 73) % 280)));
    const label = `${m.label}: ${m.value}`.replace(/[<>&"]/g, "");
    return `<g transform="translate(36, ${y})">
      <text x="0" y="14" font-family="Inter,system-ui,sans-serif" font-size="13" fill="#334155">${label}</text>
      <rect x="0" y="22" width="${width}" height="14" rx="4" fill="#1b4332" opacity="0.88" />
    </g>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
  <rect width="640" height="400" fill="#ffffff" rx="8"/>
  <text x="36" y="42" font-family="Inter,system-ui,sans-serif" font-size="18" font-weight="600" fill="#0f172a">${safeTitle}</text>
  <text x="36" y="64" font-family="Inter,system-ui,sans-serif" font-size="12" fill="#64748b">Figure ${safeFig} · ${job.analysisType} · ${job.engine}</text>
  ${bars.join("\n  ")}
</svg>`;
}
