import type { BackendUsageSummary, RequestAuthContext } from "./types";

export interface RefUsageFeature {
  name: string;
  usage: number;
  limit: number;
  unit: string;
  trackingType: "monthly" | "fixed" | "total";
  uiName: string;
  analysisCreditBalance?: {
    currentUsage: number;
    includedLimit: number;
    purchasedCredits: number;
    availableCredits: number;
    nextExpiryAt: string | null;
  };
}

export interface RefUsagePayload {
  userId: string;
  flags: {
    isExperimental: boolean;
    hasFullAccess: boolean;
    role: string;
    subscriptionTier: string;
    subscription_status: "trial" | "active";
    license_start: string;
    license_end: string;
    trial_started_at: string | null;
  };
  usagePeriod: {
    start: string;
    endExclusive: string;
    asOf: string;
    timeZone: "UTC";
  };
  features: RefUsageFeature[];
}

function toIsoDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  return parsed.toISOString().slice(0, 10);
}

function addDaysIsoDate(isoDate: string, days: number): string {
  const parsed = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

export function buildRefUsagePayload(
  summary: BackendUsageSummary,
  ctx: Pick<RequestAuthContext, "userId" | "role" | "tier">
): RefUsagePayload {
  const isTrial = summary.plan === "Trial";
  const licenseStart = toIsoDate(summary.licenseStart);
  const licenseEnd = toIsoDate(summary.licenseEnd);
  const storageUsedGb = Number(
    (summary.storageBytesUsed / (1024 * 1024 * 1024)).toFixed(4)
  );
  const storageLimitGb = Number(
    (summary.storageLimitBytes / (1024 * 1024 * 1024)).toFixed(2)
  );
  const availableCredits = Math.max(
    0,
    summary.analysisCreditsLimit - summary.analysisCreditsUsed
  );
  const maxVectorUploadMb = isTrial ? 2 : summary.plan === "Essentials" ? 25 : 100;
  const maxKbPages = isTrial ? 50 : summary.plan === "Essentials" ? 100 : 500;
  const maxKbSizeMb = isTrial ? 2 : summary.plan === "Essentials" ? 25 : 100;
  const concurrentJobs = isTrial ? 1 : summary.plan === "Essentials" ? 2 : 5;
  const apiKeysLimit = isTrial ? 0 : summary.plan === "Essentials" ? 3 : 20;
  const apiRequestsLimit = isTrial ? 0 : summary.plan === "Essentials" ? 5000 : 50000;

  return {
    userId: ctx.userId,
    flags: {
      isExperimental: false,
      hasFullAccess: ctx.role === "ADMIN" || summary.plan === "Enterprise",
      role: ctx.role,
      subscriptionTier: ctx.tier,
      subscription_status: isTrial ? "trial" : "active",
      license_start: licenseStart,
      license_end: licenseEnd,
      trial_started_at: isTrial ? licenseStart : null,
    },
    usagePeriod: {
      start: licenseStart,
      endExclusive: addDaysIsoDate(licenseEnd, 1),
      asOf: new Date().toISOString(),
      timeZone: "UTC",
    },
    features: [
      {
        name: "analysis_credits",
        usage: summary.analysisCreditsUsed,
        limit: summary.analysisCreditsLimit,
        unit: "credits",
        trackingType: "monthly",
        uiName: "Analysis credits",
        analysisCreditBalance: {
          currentUsage: summary.analysisCreditsUsed,
          includedLimit: summary.analysisCreditsLimit,
          purchasedCredits: 0,
          availableCredits,
          nextExpiryAt: null,
        },
      },
      {
        name: "analysis_max_area_sqkm",
        usage: 0,
        limit: summary.maxAreaSqKm,
        unit: "sqkm",
        trackingType: "fixed",
        uiName: "Max analysis area",
      },
      {
        name: "api_external_users",
        usage: 0,
        limit: summary.plan === "Enterprise" ? 100 : 0,
        unit: "count",
        trackingType: "fixed",
        uiName: "API external users",
      },
      {
        name: "api_requests",
        usage: summary.apiRequestsCount,
        limit: apiRequestsLimit,
        unit: "count",
        trackingType: "monthly",
        uiName: "API requests",
      },
      {
        name: "api_v1_user_keys",
        usage: summary.apiKeysCount,
        limit: apiKeysLimit,
        unit: "count",
        trackingType: "fixed",
        uiName: "API v1 user keys",
      },
      {
        name: "concurrent_analysis_jobs",
        usage: 0,
        limit: concurrentJobs,
        unit: "jobs",
        trackingType: "fixed",
        uiName: "Concurrent analyses",
      },
      {
        name: "export_credits",
        usage: summary.exportCreditsUsed,
        limit: summary.exportCreditsLimit,
        unit: "credits",
        trackingType: "monthly",
        uiName: "Export credits",
      },
      {
        name: "geospatial_data_upload_size_mb",
        usage: 0,
        limit: maxVectorUploadMb,
        unit: "MB",
        trackingType: "total",
        uiName: "Max vector-data upload size",
      },
      {
        name: "knowledge_base_doc_pages",
        usage: 0,
        limit: maxKbPages,
        unit: "count",
        trackingType: "total",
        uiName: "Max knowledge-base pages per document",
      },
      {
        name: "knowledge_base_docs",
        usage: summary.knowledgeBaseDocsCount,
        limit: summary.knowledgeBaseDocsLimit,
        unit: "count",
        trackingType: "total",
        uiName: "Knowledge-base documents",
      },
      {
        name: "knowledge_base_doc_size_mb",
        usage: 0,
        limit: maxKbSizeMb,
        unit: "MB",
        trackingType: "total",
        uiName: "Max knowledge-base document size",
      },
      {
        name: "messages",
        usage: summary.messagesUsed,
        limit: summary.messagesLimit,
        unit: "count",
        trackingType: "monthly",
        uiName: "Messages",
      },
      {
        name: "projects",
        usage: summary.projectsCount ?? 1,
        limit: isTrial ? 1 : summary.plan === "Essentials" ? 10 : summary.plan === "Pro" ? 50 : 250,
        unit: "count",
        trackingType: "fixed",
        uiName: "Projects",
      },
      {
        name: "project_shares",
        usage: summary.chatSharesCount,
        limit: summary.chatSharesLimit,
        unit: "count",
        trackingType: "total",
        uiName: "Chat shares",
      },
      {
        name: "scheduled_tasks",
        usage: summary.scheduledTasksCount ?? 0,
        limit: isTrial ? 0 : summary.plan === "Essentials" ? 3 : summary.plan === "Pro" ? 20 : 100,
        unit: "schedules",
        trackingType: "fixed",
        uiName: "Scheduled tasks",
      },
      {
        name: "storage_gb",
        usage: storageUsedGb,
        limit: storageLimitGb,
        unit: "GB",
        trackingType: "total",
        uiName: "Cloud storage",
      },
    ],
  };
}
