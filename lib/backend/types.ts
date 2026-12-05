import type {
  AnalysisMapLayer,
  DataTableBlock,
  GeoRetinaReport,
  InlineChartBlock,
  ReportKpiCard,
  RichChatMessage,
} from "@/stores/use-chat-analysis-store";

export const ALLOWED_API_KEY_SCOPES = [
  "read",
  "write",
  "analyses",
  "mcp",
  "chats:read",
  "chats:write",
  "projects:read",
  "projects:write",
  "analyses:read",
  "analyses:write",
  "jobs:read",
  "vectors:read",
  "vectors:write",
  "roi:read",
  "roi:write",
  "usage:read",
] as const;

export type ApiKeyScope = (typeof ALLOWED_API_KEY_SCOPES)[number];

export interface BackendProject {
  id: string;
  userId: string;
  name: string;
  description: string;
  icon?: string;
  visibility: "private" | "shared";
  isSystemDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BackendChatSession {
  id: string;
  userId: string;
  projectId: string;
  projectName: string;
  title: string;
  roiName?: string;
  roiPolygon?: GeoJSON.Polygon | GeoJSON.MultiPolygon;
  messages: RichChatMessage[];
  layers: AnalysisMapLayer[];
  reports: GeoRetinaReport[];
  createdAt: string;
  updatedAt: string;
}

export interface BackendMemory {
  id: string;
  userId: string;
  content: string;
  category: string;
  sourceChatId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BackendRoiGeometry {
  id: string;
  userId: string;
  chatId?: string | null;
  name: string;
  geometry: GeoJSON.Geometry;
  areaSqKm: number;
  source: "drawn" | "uploaded" | "geocoded" | "generated" | "api";
  createdAt: string;
}

export type AnalysisJobStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

export interface BackendAnalysisJob {
  id: string;
  userId: string;
  chatId?: string | null;
  analysisType: string;
  title: string;
  status: AnalysisJobStatus;
  progress: number;
  engine:
    | "gee"
    | "open-meteo-era5"
    | "open-meteo-cams"
    | "open-meteo-forecast"
    | "osm-turf"
    | "hybrid";
  params: Record<string, unknown>;
  stats?: {
    summary: string;
    table?: DataTableBlock;
    chart?: InlineChartBlock;
    kpis?: ReportKpiCard[];
    attributions?: string[];
  };
  layerData?: AnalysisMapLayer;
  reportId?: string;
  errorMessage?: string;
  createdAt: string;
  completedAt?: string;
}

export interface BackendTask {
  id: string;
  userId: string;
  projectId?: string | null;
  projectName?: string | null;
  title: string;
  prompt: string;
  analysisType: string;
  location: string;
  kind: "run" | "schedule";
  cronExpression?: string | null;
  status: "active" | "completed" | "paused";
  outcome?: "succeeded" | "failed" | "cancelled" | null;
  durationSeconds?: number | null;
  lastRunAt?: string | null;
  nextRunAt?: string | null;
  lastResultSummary?: string | null;
  lastJobId?: string | null;
  lastChatId?: string | null;
  createdAt: string;
}

export interface BackendApiKey {
  id: string;
  userId: string;
  ownerRole?: "ADMIN" | "USER" | "TRIAL" | "VIEWER";
  ownerTier?: "Essentials" | "Pro" | "Enterprise";
  name: string;
  keyPrefix: string;
  keyHash: string;
  scopes: string[];
  requestCount: number;
  lastUsedAt?: string | null;
  revokedAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
}

export interface BackendDocumentGroup {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
}

export interface BackendDocumentChunk {
  index: number;
  page: number;
  content: string;
  embedding?: number[];
  embeddingModel?: string;
}

export interface BackendDocument {
  id: string;
  userId: string;
  groupId: string | null;
  name: string;
  type: string;
  mimeType: string;
  ownerName: string;
  pages: number;
  sizeBytes: number;
  contentText: string;
  chunks: BackendDocumentChunk[];
  createdAt: string;
  updatedAt: string;
}

export interface BackendIntegrationRecord {
  provider: "google_drive" | "onedrive" | "arcgis_online";
  connected: boolean;
  accountLabel?: string | null;
  connectedAt?: string | null;
  updatedAt: string;
}

export type StorageRuntimeMode =
  | "supabase"
  | "supabase-partial"
  | "local-json"
  | "ephemeral-tmp";

export interface BackendUsageSummary {
  plan: string;
  role: string;
  messagesUsed: number;
  messagesLimit: number;
  analysisCreditsUsed: number;
  analysisCreditsLimit: number;
  exportCreditsUsed: number;
  exportCreditsLimit: number;
  knowledgeBaseDocsCount: number;
  knowledgeBaseDocsLimit: number;
  storageBytesUsed: number;
  storageLimitBytes: number;
  chatSharesCount: number;
  chatSharesLimit: number;
  apiRequestsCount: number;
  apiKeysCount: number;
  projectsCount?: number;
  scheduledTasksCount?: number;
  maxAreaSqKm: number;
  licenseStart: string;
  licenseEnd: string;
  storageMode: StorageRuntimeMode;
  supabaseMigrationNeeded?: boolean;
}

export interface RequestAuthContext {
  userId: string;
  email: string;
  name: string;
  role: "ADMIN" | "USER" | "TRIAL" | "VIEWER";
  tier: "Essentials" | "Pro" | "Enterprise";
  authMethod: "supabase" | "api-key" | "local-dev";
  apiKeyId?: string;
  scopes?: string[];
  licenseStart?: string;
  licenseEnd?: string;
}
