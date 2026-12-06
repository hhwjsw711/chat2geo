"use client";

import React, { useMemo } from "react";
import type { PartialBlock } from "@blocknote/core";
import { zh } from "@blocknote/core/locales";
import "@blocknote/core/style.css";
import { BlockNoteViewRaw, useCreateBlockNote } from "@blocknote/react";
import { useTheme } from "next-themes";
import type { GeoRetinaReport } from "@/stores/use-chat-analysis-store";

export default function BlockNoteReportEditor({
  report,
}: {
  report: GeoRetinaReport;
}) {
  const { resolvedTheme } = useTheme();

  const initialContent = useMemo<PartialBlock[]>(() => {
    const blocks: PartialBlock[] = [
      {
        type: "heading",
        props: { level: 1 },
        content: report.title,
      },
    ];
    if (report.subtitle) {
      blocks.push({
        type: "paragraph",
        content: report.subtitle,
      });
    }
    if (report.kpis.length > 0) {
      blocks.push({
        type: "heading",
        props: { level: 2 },
        content: "核心指标",
      });
      for (const kpi of report.kpis) {
        blocks.push({
          type: "bulletListItem",
          content: `${kpi.label}：${kpi.value}${kpi.unit ? ` ${kpi.unit}` : ""} — ${kpi.description}`,
        });
      }
    }
    for (const section of report.sections) {
      blocks.push({
        type: "heading",
        props: { level: 2 },
        content: section.heading,
      });
      for (const para of section.paragraphs) {
        blocks.push({
          type: "paragraph",
          content: para,
        });
      }
    }
    return blocks;
  }, [report]);

  const editor = useCreateBlockNote(
    {
      initialContent,
      dictionary: zh,
    },
    [report.id]
  );

  return (
    <div
      className="bn-report-shell mx-auto max-w-4xl rounded-xl border border-border bg-background p-6 shadow-sm"
      data-color-scheme={resolvedTheme === "dark" ? "dark" : "light"}
    >
      <BlockNoteViewRaw editor={editor} theme={resolvedTheme === "dark" ? "dark" : "light"} />
    </div>
  );
}
