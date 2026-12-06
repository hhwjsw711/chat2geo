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
        uiName: "分析积分",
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
        uiName: "单次最大分析面积",
      },
      {
        name: "api_external_users",
        usage: 0,
        limit: summary.plan === "Enterprise" ? 100 : 0,
        unit: "count",
        trackingType: "fixed",
        uiName: "API 外部用户数",
      },
      {
        name: "api_requests",
        usage: summary.apiRequestsCount,
        limit: apiRequestsLimit,
        unit: "count",
        trackingType: "monthly",
        uiName: "API 请求次数",
      },
      {
        name: "api_v1_user_keys",
        usage: summary.apiKeysCount,
        limit: apiKeysLimit,
        unit: "count",
        trackingType: "fixed",
        uiName: "API v1 密钥数",
      },
      {
        name: "concurrent_analysis_jobs",
        usage: 0,
        limit: concurrentJobs,
        unit: "jobs",
        trackingType: "fixed",
        uiName: "并发分析任务数",
      },
      {
        name: "export_credits",
        usage: summary.exportCreditsUsed,
        limit: summary.exportCreditsLimit,
        unit: "credits",
        trackingType: "monthly",
        uiName: "导出积分",
      },
      {
        name: "geospatial_data_upload_size_mb",
        usage: 0,
        limit: maxVectorUploadMb,
        unit: "MB",
        trackingType: "total",
        uiName: "矢量文件单次上传上限",
      },
      {
        name: "knowledge_base_doc_pages",
        usage: 0,
        limit: maxKbPages,
        unit: "count",
        trackingType: "total",
        uiName: "知识库单文档最大页数",
      },
      {
        name: "knowledge_base_docs",
        usage: summary.knowledgeBaseDocsCount,
        limit: summary.knowledgeBaseDocsLimit,
        unit: "count",
        trackingType: "total",
        uiName: "知识库文档数",
      },
      {
        name: "knowledge_base_doc_size_mb",
        usage: 0,
        limit: maxKbSizeMb,
        unit: "MB",
        trackingType: "total",
        uiName: "知识库单文档大小上限",
      },
      {
        name: "messages",
        usage: summary.messagesUsed,
        limit: summary.messagesLimit,
        unit: "count",
        trackingType: "monthly",
        uiName: "对话消息数",
      },
      {
        name: "projects",
        usage: summary.projectsCount ?? 1,
        limit: isTrial ? 1 : summary.plan === "Essentials" ? 10 : summary.plan === "Pro" ? 50 : 250,
        unit: "count",
        trackingType: "fixed",
        uiName: "项目数",
      },
      {
        name: "project_shares",
        usage: summary.chatSharesCount,
        limit: summary.chatSharesLimit,
        unit: "count",
        trackingType: "total",
        uiName: "对话分享数",
      },
      {
        name: "scheduled_tasks",
        usage: summary.scheduledTasksCount ?? 0,
        limit: isTrial ? 0 : summary.plan === "Essentials" ? 3 : summary.plan === "Pro" ? 20 : 100,
        unit: "schedules",
        trackingType: "fixed",
        uiName: "定时任务数",
      },
      {
        name: "storage_gb",
        usage: storageUsedGb,
        limit: storageLimitGb,
        unit: "GB",
        trackingType: "total",
        uiName: "云端存储空间",
      },
    ],
  };
}
