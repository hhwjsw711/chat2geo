"use client";

import React from "react";
import type { GeoRetinaReport } from "@/stores/use-chat-analysis-store";
import ReportViewer from "./report-viewer";

export default function StandaloneReportClient({
  report,
}: {
  report: GeoRetinaReport;
}) {
  return (
    <div className="h-[calc(100vh-49px)] print:h-auto">
      <ReportViewer
        report={report}
        isMaximized={true}
        onToggleMaximize={() => {}}
        standalone={true}
      />
    </div>
  );
}
