import type {
  AnalysisMapLayer,
  DataTableBlock,
  GeoRetinaReport,
  InlineChartBlock,
  ReportKpiCard,
  RichChatMessage,
} from "@/stores/use-chat-analysis-store";

export interface BackendProject {
  id: string;
  userId: string;
  name: string;
  description: string;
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
  roiPolygon?: GeoJSON.Polygon;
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

export type AnalysisJobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export interface BackendAnalysisJob {
  id: string;
  userId: string;
  chatId?: string | null;
  analysisType: string;
  title: string;
  status: AnalysisJobStatus;
  progress: number;
  engine: "gee" | "open-meteo-era5" | "open-meteo-cams" | "osm-turf" | "hybrid";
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
  title: string;
  prompt: string;
  analysisType: string;
  location: string;
  kind: "run" | "schedule";
  cronExpression?: string | null;
  status: "active" | "completed" | "paused";
  outcome?: "succeeded" | "failed" | "cancelled" | null;
  lastRunAt?: string | null;
  nextRunAt?: string | null;
  lastResultSummary?: string | null;
  lastJobId?: string | null;
  createdAt: string;
}

export interface BackendApiKey {
  id: string;
  userId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  scopes: string[];
  requestCount: number;
  lastUsedAt?: string | null;
  revokedAt?: string | null;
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
  apiRequestsCount: number;
  apiKeysCount: number;
  maxAreaSqKm: number;
  licenseStart: string;
  licenseEnd: string;
  storageMode: "supabase" | "local";
}

export interface RequestAuthContext {
  userId: string;
  email: string;
  name: string;
  role: "ADMIN" | "USER" | "TRIAL" | "VIEWER";
  tier: "Essentials" | "Pro" | "Enterprise";
  authMethod: "supabase" | "api-key" | "local-dev";
  apiKeyId?: string;
}
