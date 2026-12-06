import Link from "next/link";
import { notFound } from "next/navigation";
import { resolveRequestContext } from "@/lib/backend/auth";
import { getReportBySlug } from "@/lib/backend/store";
import { getPublicReportFromSupabaseBySlug } from "@/lib/backend/supabase-sync";
import {
  CENTRAL_PARK_REPORT,
  FOREST_LOSS_DOC_REPORT,
} from "@/stores/use-chat-analysis-store";
import StandaloneReportClient from "@/components/workspace/standalone-report-client";

export const dynamic = "force-dynamic";

export default async function SharedReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { slug } = await params;
  const { token } = await searchParams;
  const decodedSlug = decodeURIComponent(slug);
  const shareToken = typeof token === "string" && token.trim() ? token.trim() : null;

  const ctx = await resolveRequestContext();
  const localEntry = getReportBySlug(decodedSlug, ctx?.userId ?? null, shareToken);

  let report = localEntry?.report ?? null;
  if (!report) {
    report = await getPublicReportFromSupabaseBySlug(decodedSlug, shareToken);
  }
  if (!report) {
    // Allow built-in reference showcase slugs
    if (decodedSlug === CENTRAL_PARK_REPORT.slug) {
      report = CENTRAL_PARK_REPORT;
    } else if (decodedSlug === FOREST_LOSS_DOC_REPORT.slug) {
      report = FOREST_LOSS_DOC_REPORT;
    }
  }

  if (!report) {
    notFound();
  }

  return (
    <div className="min-h-screen flex flex-col bg-[hsl(var(--report-canvas))]">
      <header className="print:hidden sticky top-0 z-20 flex items-center justify-between border-b border-[hsl(var(--sidebar-border))] bg-background/85 px-4 py-2.5 backdrop-blur-sm">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-semibold text-foreground transition-opacity hover:opacity-80"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/logo_chat2geo_light.svg"
            alt="Chat2Geo"
            width={24}
            height={19}
            className="h-5 w-auto dark:hidden"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/logo_chat2geo.svg"
            alt="Chat2Geo"
            width={24}
            height={19}
            className="hidden h-5 w-auto dark:block"
          />
          <span>Chat2Geo</span>
          <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
            Report
          </span>
        </Link>
        <Link
          href="/"
          className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-[hsl(var(--hover))]"
        >
          Open Workspace
        </Link>
      </header>
      <main className="flex-1">
        <StandaloneReportClient report={report} />
      </main>
    </div>
  );
}
