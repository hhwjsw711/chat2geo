import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { getReportById } from "@/lib/backend/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ reportId: string }> }
) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { reportId } = await context.params;
  const found = getReportById(ctx.userId, reportId);
  if (!found) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }
  const { searchParams } = new URL(request.url);
  if (searchParams.get("format") === "markdown") {
    const r = found.report;
    const metaLine = r.metadata.map((m) => `${m.label}: ${m.value}`).join(" | ");
    const lines: string[] = [
      `# ${r.title}`,
      r.subtitle ? `_${r.subtitle}_` : "",
      "",
      `> ${metaLine}${r.createdAt ? ` | Generated: ${r.createdAt}` : ""}`,
      "",
      ...(r.kpis.length > 0
        ? [
            "## Key Metrics",
            ...r.kpis.map(
              (k) =>
                `- **${k.label}**: ${k.value}${k.unit ? ` ${k.unit}` : ""}${k.description ? ` — ${k.description}` : ""}`
            ),
            "",
          ]
        : []),
      ...r.sections.flatMap((s) => [
        `## ${s.heading}`,
        ...s.paragraphs,
        "",
      ]),
      ...(r.attributions.length > 0
        ? [`_Sources: ${r.attributions.join(", ")}_`]
        : []),
    ];
    return new NextResponse(lines.join("\n"), {
      status: 200,
      headers: { "Content-Type": "text/markdown; charset=utf-8" },
    });
  }
  return NextResponse.json({
    report: found.report,
  });
}
