import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { area as turfArea } from "@turf/turf";
import type {
  AnalysisMapLayer,
  GeoRetinaReport,
  RichChatMessage,
} from "@/stores/use-chat-analysis-store";
import {
  CENTRAL_PARK_CHAT_ID,
  CENTRAL_PARK_CHART,
  CENTRAL_PARK_LAYER,
  CENTRAL_PARK_REPORT,
  CENTRAL_PARK_ROI_POLYGON,
  CENTRAL_PARK_TABLE,
} from "@/stores/use-chat-analysis-store";
import {
  ALLOWED_API_KEY_SCOPES,
  type BackendAnalysisJob,
  type BackendApiKey,
  type BackendChatSession,
  type BackendDocument,
  type BackendDocumentChunk,
  type BackendDocumentGroup,
  type BackendIntegrationRecord,
  type BackendMemory,
  type BackendProject,
  type BackendRoiGeometry,
  type BackendTask,
  type BackendUsageSummary,
  type StorageRuntimeMode,
} from "./types";
import {
  deleteChatInSupabase,
  deleteDocumentGroupInSupabase,
  deleteDocumentInSupabase,
  deleteMemoryInSupabase,
  deleteMessagesInSupabase,
  deleteProjectInSupabase,
  deleteRoiInSupabase,
  deleteTaskInSupabase,
  fetchUserDataFromSupabase,
  flushSupabaseSyncs,
  getPublicReportFromSupabaseBySlug,
  hasSupabaseEnv,
  searchEmbeddingsInSupabase,
  syncAnalysisJobToSupabase,
  syncApiKeyToSupabase,
  syncBillingToSupabase,
  syncChatToSupabase,
  syncDocumentGroupToSupabase,
  syncDocumentToSupabase,
  syncIntegrationToSupabase,
  syncMemoryToSupabase,
  syncMessagesToSupabase,
  syncProjectToSupabase,
  syncReportToSupabase,
  syncRoiToSupabase,
  syncTaskToSupabase,
  syncUsageDeltaToSupabase,
  trackSync,
  verifyApiKeyHashInSupabase,
} from "./supabase-sync";
import {
  cosineSimilarity,
  embedTexts,
  getEmbeddingProviderInfo,
} from "@/lib/ai/embeddings";

export { flushSupabaseSyncs, getPublicReportFromSupabaseBySlug };

const DEFAULT_DATA_DIR = path.join(process.cwd(), ".chat2geo-data");
const FALLBACK_DATA_DIR = path.join(os.tmpdir(), "chat2geo-data");
let configuredPrimaryDir =
  process.env.CHAT2GEO_DATA_DIR?.trim() || DEFAULT_DATA_DIR;
let activeDataDir = configuredPrimaryDir;
let usingEphemeralTmp = false;

export const DEFAULT_PROJECT_ID = "56302d00-5ebb-425b-a602-954d052f7573";
export const LOCAL_DEV_USER_ID = "00000000-0000-4000-8000-000000000001";

const ALLOWED_SCOPE_SET = new Set<string>(ALLOWED_API_KEY_SCOPES);

interface StoredReportEntry {
  userId: string;
  chatId?: string | null;
  isPublic?: boolean;
  shareToken?: string | null;
  report: GeoRetinaReport;
}

interface LocalStoreSchema {
  version: number;
  projects: BackendProject[];
  chats: BackendChatSession[];
  memories: BackendMemory[];
  roiGeometries: BackendRoiGeometry[];
  analysisJobs: BackendAnalysisJob[];
  reports: Record<string, StoredReportEntry>;
  tasks: BackendTask[];
  apiKeys: BackendApiKey[];
  documentGroups: BackendDocumentGroup[];
  documents: BackendDocument[];
  integrationsByUser: Record<string, BackendIntegrationRecord[]>;
  usageByUser: Record<
    string,
    {
      messagesUsed: number;
      analysisCreditsUsed: number;
      exportCreditsUsed: number;
      apiRequestsCount: number;
      planOverride?: "Trial" | "Essentials" | "Pro" | "Enterprise";
      bonusAnalysisCredits?: number;
    }
  >;
}

function resolvePrimaryDataDir(): string {
  return process.env.CHAT2GEO_DATA_DIR?.trim() || DEFAULT_DATA_DIR;
}

function syncActiveDataDir(): void {
  const desired = resolvePrimaryDataDir();
  if (desired !== configuredPrimaryDir) {
    configuredPrimaryDir = desired;
    activeDataDir = desired;
    usingEphemeralTmp = false;
    cachedStore = null;
    cachedFileSignature = null;
  }
}

function getStoreFilePath(): string {
  syncActiveDataDir();
  return path.join(activeDataDir, "store.json");
}

export function isUsingEphemeralTmpStore(): boolean {
  return usingEphemeralTmp;
}

export function hasSupabaseBackend(): boolean {
  return hasSupabaseEnv();
}

function buildSeedCentralParkMessages(): RichChatMessage[] {
  return [
    {
      id: "abfea88e-f091-4b8e-8fd3-0e8ed239b3b3",
      role: "user",
      timestamp: "11:15",
      createdAt: "2026-12-03T11:15:00Z",
      text: "纽约中央公园 2020 年夏季的森林覆盖率是多少？请给出简要总结与土地覆盖明细。",
    },
    {
      id: "1a103ce0-f496-4f22-ac4b-4a0a984cd9a6",
      role: "assistant",
      timestamp: "11:16",
      createdAt: "2026-12-03T11:16:00Z",
      text: "",
      narrative: {
        status: "completed",
        workedLabel: "耗时 1 分 44 秒",
        elapsedSeconds: 104,
        plan: [
          {
            id: "p1",
            label: "定位纽约中央公园并构建方形研究区（ROI）",
            status: "completed",
          },
          {
            id: "p2",
            label: "运行 Google Dynamic World V1（10 米 Sentinel-2）绘制 2020 年夏季土地覆盖图",
            status: "completed",
          },
          {
            id: "p3",
            label: "统计各类地物像元数与占比，汇总树冠覆盖率",
            status: "completed",
          },
        ],
        commentary:
          "正在检索纽约中央公园 2020 年 6–8 月的 Google Dynamic World V1 合成影像。",
        tools: [
          { id: "t1", label: "定位纽约中央公园", icon: "pin" },
          {
            id: "t2",
            label: "运行 Google Dynamic World V1 土地覆盖分析（2020 年夏季）",
            icon: "globe",
          },
        ],
        isThinking: false,
        defaultExpanded: false,
      },
      introParagraph:
        "在 2020 年夏季纽约中央公园分析区域内，林地/乔木覆盖了 12.92% 的有效像元（共 238,680 个有效像元中的 30,849 个）。",
      tableLead:
        "土地覆盖明细（2020 年夏季 — Google Dynamic World V1，10 米）：",
      table: CENTRAL_PARK_TABLE,
      contextHeading: "关键解读与说明",
      contextBullets: [
        {
          bold: "方形研究区（ROI）范围：",
          text: "本次分析采用环绕中央公园的方形外包研究区，涵盖了周边高密度的曼哈顿城市街区与邻近河岸水域，因此建设用地（68.62%）与水体（18.24%）在整体面积中占比较高。",
        },
        {
          bold: "影像与置信度：",
          text: "基于 22 景 Sentinel-2 L1C 影像合成，平均分类概率置信度为 0.6754。",
        },
      ],
      chart: CENTRAL_PARK_CHART,
      closingParagraph:
        "您可以在右侧洞察视图地图中直接查看 10 米土地覆盖镶嵌图，或让我为您撰写综合分析报告（/compose_insights）。",
      attributions: ["Google Dynamic World V1（10 米）", "Copernicus Sentinel-2 L1C"],
      artifacts: [
        {
          id: "art-cp-lulc",
          kind: "raster",
          title: "土地利用/覆盖（LULC）— 纽约中央公园 2020 年夏季土地覆盖图",
          subtitle: "GeoTIFF · 10 m · Google Dynamic World V1",
          layerId: CENTRAL_PARK_LAYER.id,
        },
      ],
      feedback: null,
    },
  ];
}

function createInitialStore(): LocalStoreSchema {
  const now = new Date().toISOString();
  const seedDemoData = process.env.NODE_ENV !== "production";

  return {
    version: 3,
    projects: seedDemoData
      ? [
          {
            id: DEFAULT_PROJECT_ID,
            userId: LOCAL_DEV_USER_ID,
            name: "个人工作区",
            description:
              "首次使用时由系统自动创建的个人工作区。",
            icon: "folder",
            visibility: "private",
            isSystemDefault: true,
            createdAt: now,
            updatedAt: now,
          },
        ]
      : [],
    chats: seedDemoData
      ? [
          {
            id: CENTRAL_PARK_CHAT_ID,
            userId: LOCAL_DEV_USER_ID,
            projectId: DEFAULT_PROJECT_ID,
            projectName: "个人工作区",
            title: "纽约中央公园 2020 年夏季森林覆盖率分析",
            roiName: "纽约中央公园",
            roiPolygon: CENTRAL_PARK_ROI_POLYGON,
            messages: buildSeedCentralParkMessages(),
            layers: [CENTRAL_PARK_LAYER],
            reports: [CENTRAL_PARK_REPORT],
            createdAt: now,
            updatedAt: now,
          },
        ]
      : [],
    memories: [],
    roiGeometries: seedDemoData
      ? [
          {
            id: "40782500-7396-4a01-8b22-000000000001",
            userId: LOCAL_DEV_USER_ID,
            chatId: CENTRAL_PARK_CHAT_ID,
            name: "纽约中央公园",
            geometry: CENTRAL_PARK_ROI_POLYGON,
            areaSqKm: 18.49,
            source: "generated",
            createdAt: now,
          },
        ]
      : [],
    analysisJobs: [],
    reports: seedDemoData
      ? {
          [CENTRAL_PARK_REPORT.id]: {
            userId: LOCAL_DEV_USER_ID,
            chatId: CENTRAL_PARK_CHAT_ID,
            isPublic: true,
            shareToken: "central-park-sample",
            report: CENTRAL_PARK_REPORT,
          },
        }
      : {},
    tasks: [],
    apiKeys: [],
    documentGroups: [],
    documents: [],
    integrationsByUser: {},
    usageByUser: seedDemoData
      ? {
          [LOCAL_DEV_USER_ID]: {
            messagesUsed: 1,
            analysisCreditsUsed: 4,
            exportCreditsUsed: 0,
            apiRequestsCount: 0,
          },
        }
      : {},
  };
}

let cachedStore: LocalStoreSchema | null = null;
let cachedFileSignature: string | null = null;

function getFileSignature(filePath: string): string | null {
  try {
    const st = fs.statSync(filePath);
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return null;
  }
}

const LEGACY_DEFAULT_PROJECT_NAME = "Personal Workspace";
const LEGACY_DEFAULT_PROJECT_DESC =
  "System-generated personal workspace created on first use.";
const DEFAULT_PROJECT_NAME_ZH = "个人工作区";
const DEFAULT_PROJECT_DESC_ZH = "首次使用时由系统自动创建的个人工作区。";

function normalizeLegacyDefaultProjectNames(store: LocalStoreSchema): void {
  const defaultProjectIds = new Set<string>([DEFAULT_PROJECT_ID]);
  for (const project of store.projects) {
    if (project.isSystemDefault) {
      defaultProjectIds.add(project.id);
      if (project.name === LEGACY_DEFAULT_PROJECT_NAME) {
        project.name = DEFAULT_PROJECT_NAME_ZH;
      }
      if (project.description === LEGACY_DEFAULT_PROJECT_DESC) {
        project.description = DEFAULT_PROJECT_DESC_ZH;
      }
    }
  }
  for (const chat of store.chats) {
    if (
      chat.projectName === LEGACY_DEFAULT_PROJECT_NAME &&
      (!chat.projectId || defaultProjectIds.has(chat.projectId))
    ) {
      chat.projectName = DEFAULT_PROJECT_NAME_ZH;
    }
  }
  for (const task of store.tasks) {
    if (
      task.projectName === LEGACY_DEFAULT_PROJECT_NAME &&
      (!task.projectId || defaultProjectIds.has(task.projectId))
    ) {
      task.projectName = DEFAULT_PROJECT_NAME_ZH;
    }
  }
}

function loadStore(): LocalStoreSchema {
  const storeFile = getStoreFilePath();
  const sig = getFileSignature(storeFile);
  if (cachedStore && sig && sig === cachedFileSignature) {
    return cachedStore;
  }
  try {
    if (sig && fs.existsSync(storeFile)) {
      const raw = fs.readFileSync(storeFile, "utf8");
      const parsed = JSON.parse(raw) as Partial<LocalStoreSchema>;
      const seed = createInitialStore();
      cachedStore = {
        ...seed,
        ...parsed,
        projects: Array.isArray(parsed.projects) ? parsed.projects : seed.projects,
        chats: Array.isArray(parsed.chats) ? parsed.chats : seed.chats,
        memories: Array.isArray(parsed.memories) ? parsed.memories : [],
        roiGeometries: Array.isArray(parsed.roiGeometries)
          ? parsed.roiGeometries
          : seed.roiGeometries,
        analysisJobs: Array.isArray(parsed.analysisJobs)
          ? parsed.analysisJobs
          : [],
        reports:
          parsed.reports && typeof parsed.reports === "object"
            ? parsed.reports
            : seed.reports,
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        apiKeys: Array.isArray(parsed.apiKeys) ? parsed.apiKeys : [],
        documentGroups: Array.isArray(parsed.documentGroups)
          ? parsed.documentGroups
          : [],
        documents: Array.isArray(parsed.documents) ? parsed.documents : [],
        integrationsByUser:
          parsed.integrationsByUser && typeof parsed.integrationsByUser === "object"
            ? parsed.integrationsByUser
            : {},
        usageByUser:
          parsed.usageByUser && typeof parsed.usageByUser === "object"
            ? parsed.usageByUser
            : seed.usageByUser,
      };
      normalizeLegacyDefaultProjectNames(cachedStore);
      cachedFileSignature = sig;
      return cachedStore;
    }
  } catch (err) {
    console.error("[chat2geo-store] Failed to load store.json, re-initializing:", err);
  }
  cachedStore = createInitialStore();
  persistStore(cachedStore);
  return cachedStore;
}

function writeStoreToDir(dir: string, store: LocalStoreSchema): boolean {
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const target = path.join(dir, "store.json");
    const tmp = `${target}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmp, target);
    activeDataDir = dir;
    cachedFileSignature = getFileSignature(target);
    return true;
  } catch {
    return false;
  }
}

function persistStore(store: LocalStoreSchema): void {
  syncActiveDataDir();
  cachedStore = store;
  if (writeStoreToDir(activeDataDir, store)) {
    return;
  }
  // On read-only serverless filesystems (EROFS), fall back to os.tmpdir()
  if (activeDataDir !== FALLBACK_DATA_DIR && writeStoreToDir(FALLBACK_DATA_DIR, store)) {
    usingEphemeralTmp = true;
    return;
  }
  usingEphemeralTmp = true;
}

const HYDRATION_TTL_MS = process.env.VERCEL ? 3_000 : 10_000;
const globalHydrationState = globalThis as unknown as {
  __chat2geoHydratedAt?: Map<string, number>;
  __chat2geoHydrationInFlight?: Map<string, Promise<void>>;
};

function getHydrationMaps() {
  if (!globalHydrationState.__chat2geoHydratedAt) {
    globalHydrationState.__chat2geoHydratedAt = new Map();
  }
  if (!globalHydrationState.__chat2geoHydrationInFlight) {
    globalHydrationState.__chat2geoHydrationInFlight = new Map();
  }
  return {
    hydratedAt: globalHydrationState.__chat2geoHydratedAt,
    inFlight: globalHydrationState.__chat2geoHydrationInFlight,
  };
}

export function invalidateUserHydrationCache(userId: string): void {
  const { hydratedAt } = getHydrationMaps();
  hydratedAt.delete(userId);
}

/**
 * Hydrates a user's workspace entities from Supabase on serverless cold start
 * or after the short cloud-first TTL expires, replacing the user's local slice
 * with authoritative remote rows.
 */
export async function hydrateUserStoreIfNeeded(
  userId: string,
  force = false
): Promise<void> {
  if (!hasSupabaseEnv() || userId === LOCAL_DEV_USER_ID) return;
  const { hydratedAt, inFlight } = getHydrationMaps();
  const last = hydratedAt.get(userId) ?? 0;
  if (!force && Date.now() - last < HYDRATION_TTL_MS) return;

  const existing = inFlight.get(userId);
  if (existing) {
    await existing;
    return;
  }

  const promise = (async () => {
    try {
      const remote = await fetchUserDataFromSupabase(userId);
      if (!remote) return;
      const store = loadStore();

      const mergeById = <T extends { id: string; userId: string }>(
        localList: T[],
        remoteList: T[]
      ): T[] => {
        const others = localList.filter((item) => item.userId !== userId);
        return [...remoteList, ...others];
      };

      if (remote.ok.projects) {
        store.projects = mergeById(store.projects, remote.projects);
      }
      if (remote.ok.chats) {
        const reportsByChat = new Map<string, GeoRetinaReport[]>();
        for (const r of remote.reports) {
          if (r.chatId) {
            const list = reportsByChat.get(r.chatId) ?? [];
            list.push(r.report);
            reportsByChat.set(r.chatId, list);
          }
        }
        const hydratedChats = remote.chats.map((c) => ({
          ...c,
          reports: reportsByChat.get(c.id) ?? c.reports,
        }));
        store.chats = mergeById(store.chats, hydratedChats);
      }
      if (remote.ok.memories) {
        store.memories = mergeById(store.memories, remote.memories);
      }
      if (remote.ok.roiGeometries) {
        store.roiGeometries = mergeById(store.roiGeometries, remote.roiGeometries);
      }
      if (remote.ok.analysisJobs) {
        store.analysisJobs = mergeById(store.analysisJobs, remote.analysisJobs);
      }
      if (remote.ok.reports) {
        const remoteReportIds = new Set(remote.reports.map((entry) => entry.report.id));
        for (const [rid, entry] of Object.entries(store.reports)) {
          if (entry.userId === userId && !remoteReportIds.has(rid)) {
            delete store.reports[rid];
          }
        }
        for (const entry of remote.reports) {
          store.reports[entry.report.id] = entry;
        }
      }
      if (remote.ok.tasks) {
        store.tasks = mergeById(store.tasks, remote.tasks);
      }
      if (remote.ok.apiKeys) {
        store.apiKeys = mergeById(store.apiKeys, remote.apiKeys);
      }
      if (remote.ok.documentGroups) {
        store.documentGroups = mergeById(store.documentGroups, remote.documentGroups);
      }
      if (remote.ok.documents) {
        store.documents = mergeById(store.documents, remote.documents);
      }
      if (remote.ok.integrations) {
        store.integrationsByUser[userId] = remote.integrations;
      }
      if (remote.ok.usage && remote.usage) {
        const localUsage = store.usageByUser[userId];
        store.usageByUser[userId] = {
          messagesUsed: Math.max(remote.usage.messagesUsed, localUsage?.messagesUsed ?? 0),
          analysisCreditsUsed: Math.max(
            remote.usage.analysisCreditsUsed,
            localUsage?.analysisCreditsUsed ?? 0
          ),
          exportCreditsUsed: Math.max(
            remote.usage.exportCreditsUsed,
            localUsage?.exportCreditsUsed ?? 0
          ),
          apiRequestsCount: Math.max(
            remote.usage.apiRequestsCount,
            localUsage?.apiRequestsCount ?? 0
          ),
          planOverride: remote.usage.planOverride ?? localUsage?.planOverride,
          bonusAnalysisCredits: Math.max(
            remote.usage.bonusAnalysisCredits ?? 0,
            localUsage?.bonusAnalysisCredits ?? 0
          ),
        };
      }

      normalizeLegacyDefaultProjectNames(store);
      persistStore(store);
      hydratedAt.set(userId, Date.now());
    } catch (err) {
      console.warn(
        "[chat2geo-store] Supabase hydration skipped:",
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      inFlight.delete(userId);
    }
  })();

  inFlight.set(userId, promise);
  await promise;
}

const pendingProjectSyncs = new Map<string, Promise<void>>();
const pendingChatSyncs = new Map<string, Promise<void>>();

function syncProjectTracked(project: BackendProject): Promise<void> {
  const prev = pendingProjectSyncs.get(project.id) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(() => syncProjectToSupabase(project))
    .finally(() => {
      if (pendingProjectSyncs.get(project.id) === next) {
        pendingProjectSyncs.delete(project.id);
      }
    });
  pendingProjectSyncs.set(project.id, next);
  trackSync(next);
  return next;
}

function syncChatTracked(session: BackendChatSession): Promise<void> {
  const parentProj = session.projectId
    ? pendingProjectSyncs.get(session.projectId) ?? Promise.resolve()
    : Promise.resolve();
  const prevChat = pendingChatSyncs.get(session.id) ?? Promise.resolve();
  const next = Promise.allSettled([parentProj, prevChat])
    .then(() => syncChatToSupabase(session))
    .finally(() => {
      if (pendingChatSyncs.get(session.id) === next) {
        pendingChatSyncs.delete(session.id);
      }
    });
  pendingChatSyncs.set(session.id, next);
  trackSync(next);
  return next;
}

function afterParentSync(
  ids: { projectId?: string | null; chatId?: string | null },
  task: () => Promise<void>
): void {
  const deps: Promise<void>[] = [];
  if (ids.projectId) {
    const p = pendingProjectSyncs.get(ids.projectId);
    if (p) deps.push(p);
  }
  if (ids.chatId) {
    const c = pendingChatSyncs.get(ids.chatId);
    if (c) deps.push(c);
  }
  const chained =
    deps.length > 0
      ? Promise.allSettled(deps).then(() => task())
      : task();
  trackSync(chained);
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

function constantTimeHexEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    const bufA = Buffer.from(a, "hex");
    const bufB = Buffer.from(b, "hex");
    if (bufA.length !== bufB.length || bufA.length === 0) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

export function sanitizeApiKeyScopes(scopes?: string[]): string[] {
  if (!Array.isArray(scopes) || scopes.length === 0) {
    return [
      "read",
      "chats:read",
      "chats:write",
      "analyses:read",
      "analyses:write",
      "jobs:read",
      "roi:read",
      "roi:write",
      "usage:read",
      "mcp",
    ];
  }
  const filtered = Array.from(
    new Set(
      scopes
        .map((s) => String(s).trim())
        .filter((s) => ALLOWED_SCOPE_SET.has(s))
    )
  );
  return filtered.length > 0 ? filtered : ["chats:read", "analyses:read", "usage:read"];
}

function ensureUserDefaultProject(
  store: LocalStoreSchema,
  userId: string,
  persist = true
): BackendProject {
  const existing = store.projects.find(
    (p) => p.userId === userId && p.isSystemDefault
  );
  if (existing) return existing;
  const anyExisting = store.projects.find((p) => p.userId === userId);
  if (anyExisting) return anyExisting;

  const now = new Date().toISOString();
  const created: BackendProject = {
    id: userId === LOCAL_DEV_USER_ID ? DEFAULT_PROJECT_ID : crypto.randomUUID(),
    userId,
    name: "个人工作区",
    description: "首次使用时由系统自动创建的个人工作区。",
    icon: "folder",
    visibility: "private",
    isSystemDefault: true,
    createdAt: now,
    updatedAt: now,
  };
  store.projects.unshift(created);
  if (persist) {
    persistStore(store);
  }
  // Always sync newly created default project and track it so dependent chats/tasks wait for parent FK
  syncProjectTracked(created);
  return created;
}

// ============================================================================
// Projects
// ============================================================================
export function listProjects(userId: string): BackendProject[] {
  const store = loadStore();
  ensureUserDefaultProject(store, userId);
  return store.projects.filter((p) => p.userId === userId);
}

export function createProject(
  userId: string,
  input: {
    name: string;
    description?: string;
    icon?: string;
    visibility?: "private" | "shared";
  }
): BackendProject {
  const store = loadStore();
  ensureUserDefaultProject(store, userId, false);
  const now = new Date().toISOString();
  const project: BackendProject = {
    id: crypto.randomUUID(),
    userId,
    name: input.name.trim() || "未命名项目",
    description: (input.description ?? "").trim(),
    icon: (input.icon ?? "folder").trim() || "folder",
    visibility: input.visibility ?? "private",
    isSystemDefault: false,
    createdAt: now,
    updatedAt: now,
  };
  store.projects.push(project);
  persistStore(store);
  syncProjectTracked(project);
  return project;
}

export function updateProject(
  userId: string,
  projectId: string,
  patch: {
    name?: string;
    description?: string;
    icon?: string;
    visibility?: "private" | "shared";
  }
): BackendProject | null {
  const store = loadStore();
  const idx = store.projects.findIndex(
    (p) => p.id === projectId && p.userId === userId
  );
  if (idx === -1) return null;
  const updated: BackendProject = {
    ...store.projects[idx],
    ...(patch.name !== undefined
      ? { name: patch.name.trim() || store.projects[idx].name }
      : {}),
    ...(patch.description !== undefined
      ? { description: patch.description.trim() }
      : {}),
    ...(patch.icon !== undefined ? { icon: patch.icon.trim() || "folder" } : {}),
    ...(patch.visibility !== undefined ? { visibility: patch.visibility } : {}),
    updatedAt: new Date().toISOString(),
  };
  store.projects[idx] = updated;
  // Keep chat projectName synchronized
  store.chats = store.chats.map((c) =>
    c.userId === userId && c.projectId === projectId
      ? { ...c, projectName: updated.name }
      : c
  );
  persistStore(store);
  syncProjectTracked(updated);
  return updated;
}

export function deleteProject(userId: string, projectId: string): boolean {
  const store = loadStore();
  const target = store.projects.find(
    (p) => p.id === projectId && p.userId === userId
  );
  if (!target || target.isSystemDefault) return false;
  store.projects = store.projects.filter(
    (p) => !(p.id === projectId && p.userId === userId)
  );
  const fallback = ensureUserDefaultProject(store, userId, false);
  const movedChats: BackendChatSession[] = [];
  store.chats = store.chats.map((c) => {
    if (c.userId === userId && c.projectId === projectId) {
      const moved = { ...c, projectId: fallback.id, projectName: fallback.name };
      movedChats.push(moved);
      return moved;
    }
    return c;
  });
  persistStore(store);
  // Move chats before deleting project so FK references are clean
  const movePromises = movedChats.map((chat) => syncChatTracked(chat));
  trackSync(
    Promise.allSettled(movePromises).then(() =>
      deleteProjectInSupabase(userId, projectId)
    )
  );
  return true;
}

// ============================================================================
// Chats & Messages
// ============================================================================
export function listChats(userId: string): BackendChatSession[] {
  const store = loadStore();
  return store.chats
    .filter((c) => c.userId === userId)
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
}

export function getChatSession(
  userId: string,
  chatId: string
): BackendChatSession | null {
  const store = loadStore();
  return (
    store.chats.find((c) => c.id === chatId && c.userId === userId) ?? null
  );
}

function upsertChatSessionInStore(
  store: LocalStoreSchema,
  userId: string,
  input: {
    id: string;
    title?: string;
    projectId?: string;
    projectName?: string;
    roiName?: string;
    roiPolygon?: GeoJSON.Polygon | GeoJSON.MultiPolygon;
  }
): BackendChatSession {
  const fallbackProj = ensureUserDefaultProject(store, userId, false);
  // Prevent cross-user chatId collision
  const owned = store.chats.find((c) => c.id === input.id && c.userId === userId);
  const now = new Date().toISOString();

  const resolvedProject =
    (input.projectId
      ? store.projects.find(
          (p) => p.id === input.projectId && p.userId === userId
        )
      : undefined) ?? fallbackProj;

  if (owned) {
    if (input.title) owned.title = input.title;
    if (input.projectId && resolvedProject) {
      owned.projectId = resolvedProject.id;
      owned.projectName = resolvedProject.name;
    } else if (input.projectName) {
      owned.projectName = input.projectName;
    }
    if (input.roiName) owned.roiName = input.roiName;
    if (input.roiPolygon) owned.roiPolygon = input.roiPolygon;
    owned.updatedAt = now;
    return owned;
  }

  // If another user already holds input.id, generate a fresh non-colliding UUID
  const collidesOtherUser = store.chats.some(
    (c) => c.id === input.id && c.userId !== userId
  );
  const safeChatId = collidesOtherUser ? crypto.randomUUID() : input.id;

  const created: BackendChatSession = {
    id: safeChatId,
    userId,
    projectId: resolvedProject.id,
    projectName: resolvedProject.name,
    title: input.title ?? "新分析",
    roiName: input.roiName,
    roiPolygon: input.roiPolygon,
    messages: [],
    layers: [],
    reports: [],
    createdAt: now,
    updatedAt: now,
  };
  store.chats.unshift(created);
  return created;
}

export function upsertChatSession(
  userId: string,
  input: {
    id: string;
    title?: string;
    projectId?: string;
    projectName?: string;
    roiName?: string;
    roiPolygon?: GeoJSON.Polygon | GeoJSON.MultiPolygon;
  }
): BackendChatSession {
  const store = loadStore();
  const session = upsertChatSessionInStore(store, userId, input);
  persistStore(store);
  syncChatTracked(session);
  return session;
}

export function appendChatMessage(
  userId: string,
  chatId: string,
  message: RichChatMessage
): BackendChatSession {
  const store = loadStore();
  const session = upsertChatSessionInStore(store, userId, { id: chatId });
  const normalizedMsg: RichChatMessage = {
    ...message,
    createdAt: message.createdAt ?? new Date().toISOString(),
  };
  const idx = session.messages.findIndex((m) => m.id === normalizedMsg.id);
  if (idx >= 0) {
    session.messages[idx] = normalizedMsg;
  } else {
    session.messages.push(normalizedMsg);
  }
  session.updatedAt = new Date().toISOString();
  persistStore(store);
  const chatSync = syncChatTracked(session);
  trackSync(
    chatSync.then(() =>
      syncMessagesToSupabase(userId, session.id, [normalizedMsg])
    )
  );
  return session;
}

/**
 * Truncates a chat session's messages starting from `fromMessageId` (inclusive),
 * used when a user edits a prompt or regenerates an assistant turn so reloads stay consistent.
 */
export function truncateChatMessagesFrom(
  userId: string,
  chatId: string,
  fromMessageId: string
): { removedCount: number; removedIds: string[] } {
  const store = loadStore();
  const session = store.chats.find(
    (c) => c.id === chatId && c.userId === userId
  );
  if (!session) return { removedCount: 0, removedIds: [] };
  const idx = session.messages.findIndex((m) => m.id === fromMessageId);
  if (idx === -1) return { removedCount: 0, removedIds: [] };
  const removed = session.messages.slice(idx);
  const removedIds = removed.map((m) => m.id);
  session.messages = session.messages.slice(0, idx);
  session.updatedAt = new Date().toISOString();
  persistStore(store);
  if (removedIds.length > 0) {
    afterParentSync({ chatId: session.id }, () =>
      deleteMessagesInSupabase(userId, session.id, removedIds)
    );
  }
  return { removedCount: removedIds.length, removedIds };
}

export function updateChatMessageFeedback(
  userId: string,
  chatId: string,
  messageId: string,
  feedback: "up" | "down" | null
): boolean {
  const store = loadStore();
  const session = store.chats.find(
    (c) => c.id === chatId && c.userId === userId
  );
  if (!session) return false;
  const msg = session.messages.find((m) => m.id === messageId);
  if (!msg) return false;
  msg.feedback = feedback;
  session.updatedAt = new Date().toISOString();
  persistStore(store);
  afterParentSync({ chatId: session.id }, () =>
    syncMessagesToSupabase(userId, session.id, [msg])
  );
  return true;
}

export function addChatLayer(
  userId: string,
  chatId: string,
  layer: AnalysisMapLayer
): void {
  const store = loadStore();
  const session = upsertChatSessionInStore(store, userId, { id: chatId });
  const exists = session.layers.some((l) => l.id === layer.id);
  if (!exists) {
    session.layers.unshift(layer);
  }
  session.updatedAt = new Date().toISOString();
  persistStore(store);
  syncChatTracked(session);
}

export function addChatReport(
  userId: string,
  chatId: string | null,
  report: GeoRetinaReport,
  options?: { isPublic?: boolean }
): { isPublic: boolean; shareToken: string | null } {
  const store = loadStore();
  const existing = store.reports[report.id];
  // Reports are private by default unless explicitly published by the owner
  const isPublic = options?.isPublic ?? existing?.isPublic ?? false;
  const shareToken = isPublic
    ? (existing?.shareToken ?? crypto.randomBytes(16).toString("hex"))
    : null;
  let session: BackendChatSession | null = null;
  if (chatId) {
    session = upsertChatSessionInStore(store, userId, { id: chatId });
    const exists = session.reports.some((r) => r.id === report.id);
    if (!exists) {
      session.reports.unshift(report);
    }
    session.updatedAt = new Date().toISOString();
  }
  const resolvedChatId = session ? session.id : chatId;
  store.reports[report.id] = {
    userId,
    chatId: resolvedChatId,
    isPublic,
    shareToken,
    report,
  };
  persistStore(store);
  if (session) {
    const sess = session;
    const chatSync = syncChatTracked(sess);
    trackSync(
      chatSync.then(() =>
        syncReportToSupabase(userId, sess.id, report, isPublic, shareToken)
      )
    );
  } else {
    trackSync(syncReportToSupabase(userId, resolvedChatId, report, isPublic, shareToken));
  }
  return { isPublic, shareToken };
}

export function updateReportVisibility(
  userId: string,
  reportId: string,
  isPublic: boolean
): {
  chatId?: string | null;
  isPublic: boolean;
  shareToken: string | null;
  report: GeoRetinaReport;
} | null {
  const store = loadStore();
  const entry = store.reports[reportId];
  if (!entry || entry.userId !== userId) return null;
  // Revoke shareToken immediately when turning private; mint fresh token when publishing
  const shareToken = isPublic
    ? (entry.shareToken ?? crypto.randomBytes(16).toString("hex"))
    : null;
  entry.isPublic = isPublic;
  entry.shareToken = shareToken;
  persistStore(store);
  afterParentSync({ chatId: entry.chatId }, () =>
    syncReportToSupabase(userId, entry.chatId ?? null, entry.report, isPublic, shareToken)
  );
  return {
    chatId: entry.chatId,
    isPublic,
    shareToken,
    report: entry.report,
  };
}

export function deleteChatSession(userId: string, chatId: string): boolean {
  const store = loadStore();
  const before = store.chats.length;
  store.chats = store.chats.filter(
    (c) => !(c.id === chatId && c.userId === userId)
  );
  if (store.chats.length !== before) {
    persistStore(store);
    trackSync(deleteChatInSupabase(userId, [chatId]));
    return true;
  }
  return false;
}

export function deleteChatSessionsBulk(
  userId: string,
  chatIds: string[]
): number {
  const idSet = new Set(chatIds);
  const store = loadStore();
  const deletedIds: string[] = [];
  store.chats = store.chats.filter((c) => {
    if (c.userId === userId && idSet.has(c.id)) {
      deletedIds.push(c.id);
      return false;
    }
    return true;
  });
  if (deletedIds.length > 0) {
    persistStore(store);
    trackSync(deleteChatInSupabase(userId, deletedIds));
  }
  return deletedIds.length;
}

export function moveChatsToProject(
  userId: string,
  chatIds: string[],
  targetProjectId: string
): { movedCount: number; project: BackendProject } | null {
  const store = loadStore();
  const project = store.projects.find(
    (p) => p.id === targetProjectId && p.userId === userId
  );
  if (!project) return null;
  const idSet = new Set(chatIds);
  const movedChats: BackendChatSession[] = [];
  const now = new Date().toISOString();
  store.chats = store.chats.map((c) => {
    if (c.userId === userId && idSet.has(c.id)) {
      const updated = {
        ...c,
        projectId: project.id,
        projectName: project.name,
        updatedAt: now,
      };
      movedChats.push(updated);
      return updated;
    }
    return c;
  });
  if (movedChats.length > 0) {
    persistStore(store);
    for (const c of movedChats) {
      syncChatTracked(c);
    }
  }
  return { movedCount: movedChats.length, project };
}

// ============================================================================
// Memories
// ============================================================================
export function listMemories(userId: string): BackendMemory[] {
  const store = loadStore();
  return store.memories
    .filter((m) => m.userId === userId)
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
}

export function createMemory(
  userId: string,
  input: { content: string; category?: string; sourceChatId?: string | null }
): BackendMemory {
  const store = loadStore();
  const now = new Date().toISOString();
  const memory: BackendMemory = {
    id: crypto.randomUUID(),
    userId,
    content: input.content.trim(),
    category: (input.category ?? "general").trim() || "general",
    sourceChatId: input.sourceChatId ?? null,
    createdAt: now,
    updatedAt: now,
  };
  store.memories.unshift(memory);
  persistStore(store);
  afterParentSync({ chatId: memory.sourceChatId }, () => syncMemoryToSupabase(memory));
  return memory;
}

export function deleteMemory(userId: string, memoryId: string): boolean {
  const store = loadStore();
  const before = store.memories.length;
  store.memories = store.memories.filter(
    (m) => !(m.id === memoryId && m.userId === userId)
  );
  if (store.memories.length !== before) {
    persistStore(store);
    trackSync(deleteMemoryInSupabase(userId, memoryId));
    return true;
  }
  return false;
}

export function clearMemories(userId: string): number {
  const store = loadStore();
  const before = store.memories.length;
  store.memories = store.memories.filter((m) => m.userId !== userId);
  const removed = before - store.memories.length;
  persistStore(store);
  if (removed > 0) {
    trackSync(deleteMemoryInSupabase(userId));
  }
  return removed;
}

// ============================================================================
// ROI Geometries
// ============================================================================
export function listRoiGeometries(userId: string): BackendRoiGeometry[] {
  const store = loadStore();
  return store.roiGeometries
    .filter((r) => r.userId === userId)
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
}

export function getRoiGeometry(
  userId: string,
  roiId: string
): BackendRoiGeometry | null {
  const store = loadStore();
  return (
    store.roiGeometries.find((r) => r.id === roiId && r.userId === userId) ??
    null
  );
}

export function createRoiGeometry(
  userId: string,
  input: {
    name: string;
    geometry: GeoJSON.Geometry;
    areaSqKm: number;
    source?: BackendRoiGeometry["source"];
    chatId?: string | null;
  }
): BackendRoiGeometry {
  const store = loadStore();
  const normalizedName = input.name.trim() || "自定义研究区";
  // Deduplicate identical ROI names in the same chat to prevent unbounded growth
  if (input.chatId) {
    const existing = store.roiGeometries.find(
      (r) =>
        r.userId === userId &&
        r.chatId === input.chatId &&
        r.name.toLowerCase() === normalizedName.toLowerCase()
    );
    if (existing) {
      existing.geometry = input.geometry;
      existing.areaSqKm = Number(input.areaSqKm.toFixed(4));
      persistStore(store);
      afterParentSync({ chatId: existing.chatId }, () => syncRoiToSupabase(existing));
      return existing;
    }
  }

  const roi: BackendRoiGeometry = {
    id: crypto.randomUUID(),
    userId,
    chatId: input.chatId ?? null,
    name: normalizedName,
    geometry: input.geometry,
    areaSqKm: Number(input.areaSqKm.toFixed(4)),
    source: input.source ?? "api",
    createdAt: new Date().toISOString(),
  };
  store.roiGeometries.unshift(roi);
  persistStore(store);
  afterParentSync({ chatId: roi.chatId }, () => syncRoiToSupabase(roi));
  return roi;
}

export function deleteRoiGeometry(userId: string, roiId: string): boolean {
  const store = loadStore();
  const before = store.roiGeometries.length;
  store.roiGeometries = store.roiGeometries.filter(
    (r) => !(r.id === roiId && r.userId === userId)
  );
  if (store.roiGeometries.length !== before) {
    persistStore(store);
    trackSync(deleteRoiInSupabase(userId, roiId));
    return true;
  }
  return false;
}

// ============================================================================
// Analysis Jobs & Reports
// ============================================================================
export function createAnalysisJob(job: BackendAnalysisJob): BackendAnalysisJob {
  const store = loadStore();
  store.analysisJobs.unshift(job);
  persistStore(store);
  afterParentSync({ chatId: job.chatId }, () => syncAnalysisJobToSupabase(job));
  return job;
}

export function updateAnalysisJob(
  jobId: string,
  patch: Partial<BackendAnalysisJob>,
  userId?: string
): BackendAnalysisJob | null {
  const store = loadStore();
  const idx = store.analysisJobs.findIndex(
    (j) => j.id === jobId && (!userId || j.userId === userId)
  );
  if (idx === -1) return null;
  const safePatch = { ...patch };
  delete safePatch.id;
  delete safePatch.userId;
  store.analysisJobs[idx] = { ...store.analysisJobs[idx], ...safePatch };
  persistStore(store);
  afterParentSync({ chatId: store.analysisJobs[idx].chatId }, () =>
    syncAnalysisJobToSupabase(store.analysisJobs[idx])
  );
  return store.analysisJobs[idx];
}

export function getAnalysisJob(
  userId: string,
  jobId: string
): BackendAnalysisJob | null {
  const store = loadStore();
  return (
    store.analysisJobs.find((j) => j.id === jobId && j.userId === userId) ??
    null
  );
}

export function listAnalysisJobs(userId: string): BackendAnalysisJob[] {
  const store = loadStore();
  return store.analysisJobs.filter((j) => j.userId === userId);
}

export function getReportById(
  userId: string,
  reportId: string
): {
  chatId?: string | null;
  isPublic: boolean;
  shareToken?: string | null;
  report: GeoRetinaReport;
} | null {
  const store = loadStore();
  const entry = store.reports[reportId];
  if (!entry) return null;
  if (entry.userId !== userId && !entry.isPublic) return null;
  return {
    chatId: entry.chatId,
    isPublic: Boolean(entry.isPublic),
    shareToken: entry.userId === userId ? (entry.shareToken ?? null) : null,
    report: entry.report,
  };
}

export function getReportBySlug(
  slug: string,
  requesterUserId?: string | null,
  shareToken?: string | null
): {
  chatId?: string | null;
  isPublic: boolean;
  report: GeoRetinaReport;
} | null {
  const store = loadStore();
  const entries = Object.values(store.reports);
  const entry = entries.find(
    (e) => e.report.slug === slug || e.report.id === slug
  );
  if (!entry) return null;
  const tokenMatches = Boolean(
    shareToken && entry.shareToken && shareToken === entry.shareToken
  );
  if (!entry.isPublic && entry.userId !== requesterUserId && !tokenMatches) {
    return null;
  }
  return {
    chatId: entry.chatId,
    isPublic: Boolean(entry.isPublic),
    report: entry.report,
  };
}

// ============================================================================
// Tasks & Schedules
// ============================================================================
export function computeNextRunFromCron(
  cronExpression?: string | null,
  fromDate = new Date()
): string | null {
  if (!cronExpression) return null;
  const parts = cronExpression.trim().split(/\s+/);
  if (parts.length !== 5) {
    return new Date(fromDate.getTime() + 24 * 60 * 60 * 1000).toISOString();
  }
  const [minPart, hourPart, domPart, , dowPart] = parts;
  const targetMin = /^\d+$/.test(minPart) ? Math.min(59, Math.max(0, Number(minPart))) : 0;
  const targetHour = /^\d+$/.test(hourPart) ? Math.min(23, Math.max(0, Number(hourPart))) : 9;

  // Step day-by-day up to 31 days to find next matching wall-clock UTC occurrence
  const candidate = new Date(fromDate.getTime());
  candidate.setUTCSeconds(0, 0);
  candidate.setUTCMinutes(targetMin);
  candidate.setUTCHours(targetHour);
  if (candidate.getTime() <= fromDate.getTime()) {
    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }

  for (let i = 0; i < 32; i++) {
    const domMatch = domPart === "*" || Number(domPart) === candidate.getUTCDate();
    const dowMatch = dowPart === "*" || Number(dowPart) === candidate.getUTCDay();
    if (domMatch && dowMatch) {
      return candidate.toISOString();
    }
    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }
  return new Date(fromDate.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
}

export function listTasks(userId: string): BackendTask[] {
  const store = loadStore();
  return store.tasks
    .filter((t) => t.userId === userId)
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
}

export function listDueScheduledTasks(now = new Date()): BackendTask[] {
  const store = loadStore();
  const nowMs = now.getTime();
  return store.tasks.filter(
    (t) =>
      t.kind === "schedule" &&
      t.status === "active" &&
      t.nextRunAt &&
      new Date(t.nextRunAt).getTime() <= nowMs
  );
}

export function createTask(
  userId: string,
  input: {
    title: string;
    prompt: string;
    analysisType?: string;
    location?: string;
    kind?: "run" | "schedule";
    cronExpression?: string | null;
    projectId?: string | null;
    durationSeconds?: number | null;
    lastChatId?: string | null;
    outcome?: "succeeded" | "failed" | "cancelled" | null;
    status?: "active" | "completed" | "paused";
    lastResultSummary?: string | null;
    lastJobId?: string | null;
  }
): BackendTask {
  const store = loadStore();
  const defaultProj = ensureUserDefaultProject(store, userId, false);
  const ownedProject = input.projectId
    ? store.projects.find(
        (p) => p.id === input.projectId && p.userId === userId
      ) ?? defaultProj
    : defaultProj;

  const now = new Date();
  const kind = input.kind ?? "schedule";
  const cronExpression =
    kind === "run" ? null : input.cronExpression ?? "0 9 * * 1";

  const task: BackendTask = {
    id: crypto.randomUUID(),
    userId,
    projectId: ownedProject.id,
    projectName: ownedProject.name,
    title: input.title.trim() || "定时分析任务",
    prompt: input.prompt.trim(),
    analysisType: input.analysisType ?? "lulc_dynamic_world",
    location: input.location?.trim() || "自定义研究区",
    kind,
    cronExpression,
    status: input.status ?? (kind === "run" ? "completed" : "active"),
    outcome: input.outcome ?? null,
    durationSeconds: input.durationSeconds ?? null,
    lastRunAt: kind === "run" ? now.toISOString() : null,
    nextRunAt: kind === "run" ? null : computeNextRunFromCron(cronExpression, now),
    lastResultSummary: input.lastResultSummary ?? null,
    lastJobId: input.lastJobId ?? null,
    lastChatId: input.lastChatId ?? null,
    createdAt: now.toISOString(),
  };
  store.tasks.unshift(task);
  persistStore(store);
  afterParentSync({ projectId: task.projectId, chatId: task.lastChatId }, () =>
    syncTaskToSupabase(task)
  );
  return task;
}

export interface AllowedTaskPatch {
  title?: string;
  prompt?: string;
  analysisType?: string;
  location?: string;
  status?: "active" | "completed" | "paused";
  outcome?: "succeeded" | "failed" | "cancelled" | null;
  cronExpression?: string | null;
  durationSeconds?: number | null;
  lastRunAt?: string | null;
  nextRunAt?: string | null;
  lastResultSummary?: string | null;
  lastJobId?: string | null;
  lastChatId?: string | null;
}

export function updateTask(
  userId: string,
  taskId: string,
  patch: AllowedTaskPatch
): BackendTask | null {
  const store = loadStore();
  const idx = store.tasks.findIndex(
    (t) => t.id === taskId && t.userId === userId
  );
  if (idx === -1) return null;

  const current = store.tasks[idx];
  const nextCron =
    patch.cronExpression !== undefined
      ? patch.cronExpression
      : current.cronExpression;

  // Strict field allowlist prevents mass assignment of id / userId / kind
  const updated: BackendTask = {
    ...current,
    ...(typeof patch.title === "string" && patch.title.trim()
      ? { title: patch.title.trim() }
      : {}),
    ...(typeof patch.prompt === "string" ? { prompt: patch.prompt.trim() } : {}),
    ...(typeof patch.analysisType === "string"
      ? { analysisType: patch.analysisType }
      : {}),
    ...(typeof patch.location === "string"
      ? { location: patch.location.trim() }
      : {}),
    ...(patch.status && ["active", "completed", "paused"].includes(patch.status)
      ? { status: patch.status }
      : {}),
    ...(patch.outcome !== undefined ? { outcome: patch.outcome } : {}),
    ...(patch.cronExpression !== undefined
      ? {
          cronExpression: nextCron,
          nextRunAt:
            current.kind === "schedule"
              ? computeNextRunFromCron(nextCron)
              : null,
        }
      : {}),
    ...(patch.durationSeconds !== undefined
      ? { durationSeconds: patch.durationSeconds }
      : {}),
    ...(patch.lastRunAt !== undefined ? { lastRunAt: patch.lastRunAt } : {}),
    ...(patch.nextRunAt !== undefined ? { nextRunAt: patch.nextRunAt } : {}),
    ...(patch.lastResultSummary !== undefined
      ? { lastResultSummary: patch.lastResultSummary }
      : {}),
    ...(patch.lastJobId !== undefined ? { lastJobId: patch.lastJobId } : {}),
    ...(patch.lastChatId !== undefined ? { lastChatId: patch.lastChatId } : {}),
  };

  store.tasks[idx] = updated;
  persistStore(store);
  afterParentSync({ projectId: updated.projectId, chatId: updated.lastChatId }, () =>
    syncTaskToSupabase(updated)
  );
  return updated;
}

export function deleteTask(userId: string, taskId: string): boolean {
  const store = loadStore();
  const before = store.tasks.length;
  store.tasks = store.tasks.filter(
    (t) => !(t.id === taskId && t.userId === userId)
  );
  if (store.tasks.length !== before) {
    persistStore(store);
    trackSync(deleteTaskInSupabase(userId, taskId));
    return true;
  }
  return false;
}

// ============================================================================
// API Keys
// ============================================================================
export function listApiKeys(userId: string): BackendApiKey[] {
  const store = loadStore();
  return store.apiKeys
    .filter((k) => k.userId === userId)
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
}

export function createApiKey(
  userId: string,
  input: {
    name: string;
    scopes?: string[];
    expiresAt?: string | null;
    ownerRole?: BackendApiKey["ownerRole"];
    ownerTier?: BackendApiKey["ownerTier"];
  }
): { record: BackendApiKey; plaintextKey: string } {
  const store = loadStore();
  const randomSecret = crypto.randomBytes(24).toString("hex");
  // Official GeoRetina API v1 prefix is grai_
  const plaintextKey = `grai_live_${randomSecret}`;
  const keyPrefix = `${plaintextKey.slice(0, 16)}...${plaintextKey.slice(-4)}`;
  const validExpiresAt =
    typeof input.expiresAt === "string" && !Number.isNaN(Date.parse(input.expiresAt))
      ? new Date(input.expiresAt).toISOString()
      : null;

  const record: BackendApiKey = {
    id: crypto.randomUUID(),
    userId,
    ownerRole: input.ownerRole ?? "USER",
    ownerTier: input.ownerTier ?? "Essentials",
    name: input.name.trim() || "API Key",
    keyPrefix,
    keyHash: hashApiKey(plaintextKey),
    scopes: sanitizeApiKeyScopes(input.scopes),
    requestCount: 0,
    lastUsedAt: null,
    revokedAt: null,
    expiresAt: validExpiresAt,
    createdAt: new Date().toISOString(),
  };
  store.apiKeys.unshift(record);
  persistStore(store);
  trackSync(syncApiKeyToSupabase(record));
  return { record, plaintextKey };
}

export function revokeApiKey(
  userId: string,
  keyId: string
): BackendApiKey | null {
  const store = loadStore();
  const idx = store.apiKeys.findIndex(
    (k) => k.id === keyId && k.userId === userId
  );
  if (idx === -1) return null;
  store.apiKeys[idx] = {
    ...store.apiKeys[idx],
    revokedAt: new Date().toISOString(),
  };
  persistStore(store);
  trackSync(syncApiKeyToSupabase(store.apiKeys[idx]));
  return store.apiKeys[idx];
}

export function isApiKeyExpired(key: BackendApiKey): boolean {
  if (!key.expiresAt) return false;
  const ts = Date.parse(key.expiresAt);
  return !Number.isNaN(ts) && ts <= Date.now();
}

export function findApiKeyByRawToken(rawToken: string): BackendApiKey | null {
  const store = loadStore();
  const hashed = hashApiKey(rawToken);
  const found =
    store.apiKeys.find(
      (k) =>
        !k.revokedAt &&
        !isApiKeyExpired(k) &&
        constantTimeHexEquals(k.keyHash, hashed)
    ) ?? null;
  if (found) {
    found.requestCount += 1;
    found.lastUsedAt = new Date().toISOString();
    if (!store.usageByUser[found.userId]) {
      store.usageByUser[found.userId] = {
        messagesUsed: 0,
        analysisCreditsUsed: 0,
        exportCreditsUsed: 0,
        apiRequestsCount: 0,
      };
    }
    store.usageByUser[found.userId].apiRequestsCount += 1;
    persistStore(store);
    trackSync(syncApiKeyToSupabase(found));
    trackSync(syncUsageDeltaToSupabase(found.userId, { apiRequests: 1 }));
  }
  return found;
}

/**
 * Verifies an API key against Supabase authoritatively when Supabase is configured
 * so revocations take effect immediately across all serverless instances.
 * Falls back to local store only for non-Supabase self-hosted / local-dev keys.
 */
export async function findApiKeyByRawTokenAsync(
  rawToken: string
): Promise<BackendApiKey | null> {
  const hashed = hashApiKey(rawToken);
  const store = loadStore();

  if (hasSupabaseEnv()) {
    const localCandidate = store.apiKeys.find((k) =>
      constantTimeHexEquals(k.keyHash, hashed)
    );
    // Keys owned by LOCAL_DEV_USER_ID are never stored in Supabase (non-UUID userId)
    if (localCandidate && localCandidate.userId === LOCAL_DEV_USER_ID) {
      return findApiKeyByRawToken(rawToken);
    }

    const remote = await verifyApiKeyHashInSupabase(hashed);
    if (!remote || remote.revokedAt || isApiKeyExpired(remote)) {
      // If cached locally as active, mark revoked locally to stop stale reuse
      if (localCandidate && !localCandidate.revokedAt) {
        localCandidate.revokedAt = new Date().toISOString();
        persistStore(store);
      }
      return null;
    }

    const idx = store.apiKeys.findIndex((k) => k.id === remote.id);
    if (idx >= 0) {
      store.apiKeys[idx] = remote;
    } else {
      store.apiKeys.unshift(remote);
    }
    if (!store.usageByUser[remote.userId]) {
      store.usageByUser[remote.userId] = {
        messagesUsed: 0,
        analysisCreditsUsed: 0,
        exportCreditsUsed: 0,
        apiRequestsCount: 0,
      };
    }
    store.usageByUser[remote.userId].apiRequestsCount += 1;
    persistStore(store);
    trackSync(syncUsageDeltaToSupabase(remote.userId, { apiRequests: 1 }));
    return remote;
  }

  return findApiKeyByRawToken(rawToken);
}

// ============================================================================
// Knowledge Base Documents, Groups & CJK-Aware Lexical RAG Search
// ============================================================================
export function listDocumentGroups(userId: string): BackendDocumentGroup[] {
  const store = loadStore();
  return store.documentGroups.filter((g) => g.userId === userId);
}

export function createDocumentGroup(
  userId: string,
  name: string
): BackendDocumentGroup {
  const store = loadStore();
  const group: BackendDocumentGroup = {
    id: crypto.randomUUID(),
    userId,
    name: name.trim() || "未命名分组",
    createdAt: new Date().toISOString(),
  };
  store.documentGroups.push(group);
  persistStore(store);
  trackSync(syncDocumentGroupToSupabase(group));
  return group;
}

export function renameDocumentGroup(
  userId: string,
  groupId: string,
  name: string
): BackendDocumentGroup | null {
  const store = loadStore();
  const group = store.documentGroups.find(
    (g) => g.id === groupId && g.userId === userId
  );
  if (!group) return null;
  group.name = name.trim() || group.name;
  persistStore(store);
  trackSync(syncDocumentGroupToSupabase(group));
  return group;
}

export function deleteDocumentGroup(userId: string, groupId: string): boolean {
  const store = loadStore();
  const before = store.documentGroups.length;
  store.documentGroups = store.documentGroups.filter(
    (g) => !(g.id === groupId && g.userId === userId)
  );
  if (store.documentGroups.length === before) return false;
  // Move orphaned documents to ungrouped and re-sync them
  const orphaned: BackendDocument[] = [];
  const now = new Date().toISOString();
  store.documents = store.documents.map((d) => {
    if (d.userId === userId && d.groupId === groupId) {
      const updated = { ...d, groupId: null, updatedAt: now };
      orphaned.push(updated);
      return updated;
    }
    return d;
  });
  persistStore(store);
  trackSync(deleteDocumentGroupInSupabase(userId, groupId));
  for (const doc of orphaned) {
    trackSync(syncDocumentToSupabase(doc));
  }
  return true;
}

export function userOwnsDocumentGroup(userId: string, groupId: string): boolean {
  const store = loadStore();
  return store.documentGroups.some(
    (g) => g.id === groupId && g.userId === userId
  );
}

export function listDocuments(
  userId: string,
  groupId?: string | null
): BackendDocument[] {
  const store = loadStore();
  return store.documents
    .filter((d) => d.userId === userId && (!groupId || d.groupId === groupId))
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
}

export function getDocument(
  userId: string,
  docId: string
): BackendDocument | null {
  const store = loadStore();
  return (
    store.documents.find((d) => d.id === docId && d.userId === userId) ?? null
  );
}

export function updateDocument(
  userId: string,
  docId: string,
  patch: { name?: string; groupId?: string | null }
): BackendDocument | null {
  const store = loadStore();
  const idx = store.documents.findIndex(
    (d) => d.id === docId && d.userId === userId
  );
  if (idx === -1) return null;
  const current = store.documents[idx];
  let nextGroupId = current.groupId;
  if (patch.groupId !== undefined) {
    if (patch.groupId === null || patch.groupId === "") {
      nextGroupId = null;
    } else if (
      store.documentGroups.some(
        (g) => g.id === patch.groupId && g.userId === userId
      )
    ) {
      nextGroupId = patch.groupId;
    } else {
      return null;
    }
  }
  const updated: BackendDocument = {
    ...current,
    ...(typeof patch.name === "string" && patch.name.trim()
      ? { name: patch.name.trim().slice(0, 255) }
      : {}),
    groupId: nextGroupId,
    updatedAt: new Date().toISOString(),
  };
  store.documents[idx] = updated;
  persistStore(store);
  trackSync(syncDocumentToSupabase(updated));
  return updated;
}

export function splitTextIntoChunks(
  text: string,
  chunkSize = 900,
  overlap = 120
): BackendDocumentChunk[] {
  const cleaned = text.replace(/\r\n/g, "\n").trim();
  if (!cleaned) return [];
  const chunks: BackendDocumentChunk[] = [];
  let start = 0;
  let index = 0;
  while (start < cleaned.length) {
    const end = Math.min(cleaned.length, start + chunkSize);
    const slice = cleaned.slice(start, end).trim();
    if (slice) {
      chunks.push({
        index,
        page: Math.max(1, Math.floor(start / 2400) + 1),
        content: slice,
      });
      index += 1;
    }
    if (end >= cleaned.length) break;
    start = Math.max(0, end - overlap);
  }
  return chunks;
}

/**
 * Splits document text into chunks and embeds up to 80 chunks BEFORE persisting,
 * so createDocument performs a single atomic local write + Supabase sync with no
 * concurrent double-sync or hydration eviction race.
 */
export async function prepareDocumentChunksWithEmbeddings(
  docName: string,
  contentText: string
): Promise<{
  chunks: BackendDocumentChunk[];
  embedded: boolean;
  embeddingModel: string | null;
}> {
  const baseChunks = splitTextIntoChunks(contentText);
  if (baseChunks.length === 0) {
    return { chunks: [], embedded: false, embeddingModel: null };
  }
  const embeddedBatch = await embedTexts(
    baseChunks.slice(0, 80).map((c) => `${docName}\n${c.content}`)
  );
  if (!embeddedBatch || embeddedBatch.vectors.length === 0) {
    return { chunks: baseChunks, embedded: false, embeddingModel: null };
  }
  const modelId = `${embeddedBatch.provider}/${embeddedBatch.model}`;
  const chunks = baseChunks.map((chunk, idx) =>
    embeddedBatch.vectors[idx]
      ? { ...chunk, embedding: embeddedBatch.vectors[idx], embeddingModel: modelId }
      : chunk
  );
  return {
    chunks,
    embedded: chunks.some(
      (c) => Array.isArray(c.embedding) && c.embedding.length > 0
    ),
    embeddingModel: modelId,
  };
}

export function createDocument(
  userId: string,
  input: {
    name: string;
    type: string;
    mimeType: string;
    ownerName: string;
    pages: number;
    sizeBytes: number;
    contentText: string;
    groupId?: string | null;
    chunks?: BackendDocumentChunk[];
  }
): BackendDocument {
  const store = loadStore();
  const now = new Date().toISOString();
  const safeGroupId =
    input.groupId &&
    store.documentGroups.some(
      (g) => g.id === input.groupId && g.userId === userId
    )
      ? input.groupId
      : null;

  const doc: BackendDocument = {
    id: crypto.randomUUID(),
    userId,
    groupId: safeGroupId,
    name: input.name,
    type: input.type,
    mimeType: input.mimeType,
    ownerName: input.ownerName,
    pages: Math.max(1, input.pages),
    sizeBytes: input.sizeBytes,
    contentText: input.contentText,
    chunks: input.chunks ?? splitTextIntoChunks(input.contentText),
    createdAt: now,
    updatedAt: now,
  };
  store.documents.unshift(doc);
  persistStore(store);
  trackSync(syncDocumentToSupabase(doc));
  trackSync(syncUsageDeltaToSupabase(userId, { docs: 1 }));
  return doc;
}

export function deleteDocument(userId: string, docId: string): boolean {
  const store = loadStore();
  const target = store.documents.find(
    (d) => d.id === docId && d.userId === userId
  );
  if (!target) return false;
  store.documents = store.documents.filter(
    (d) => !(d.id === docId && d.userId === userId)
  );
  persistStore(store);
  trackSync(deleteDocumentInSupabase(userId, docId, target.name));
  trackSync(syncUsageDeltaToSupabase(userId, { docs: -1 }));
  return true;
}

export function attachDocumentChunkEmbeddings(
  userId: string,
  docId: string,
  vectors: number[][],
  model: string
): boolean {
  const store = loadStore();
  const idx = store.documents.findIndex(
    (d) => d.id === docId && d.userId === userId
  );
  if (idx === -1 || vectors.length === 0) return false;
  const current = store.documents[idx];
  const updated: BackendDocument = {
    ...current,
    chunks: current.chunks.map((chunk, cIdx) =>
      vectors[cIdx]
        ? { ...chunk, embedding: vectors[cIdx], embeddingModel: model }
        : chunk
    ),
    updatedAt: new Date().toISOString(),
  };
  store.documents[idx] = updated;
  persistStore(store);
  trackSync(syncDocumentToSupabase(updated));
  return true;
}

export interface RagSearchHit {
  documentId: string;
  documentName: string;
  page: number;
  score: number;
  snippet: string;
  mode?: "hybrid-vector" | "bm25-lexical";
  provider?: string;
}

function tokenizeText(text: string): string[] {
  const normalized = text.toLowerCase();
  const tokens: string[] = [];

  const latinMatches = normalized.match(/[a-z0-9]{2,}/g) ?? [];
  for (const m of latinMatches) tokens.push(m);

  // CJK sequences: emit overlapping bigrams + trigrams (plus single chars for 1-char runs)
  const cjkRuns =
    normalized.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g) ?? [];
  for (const run of cjkRuns) {
    if (run.length === 1) {
      tokens.push(run);
      continue;
    }
    for (let i = 0; i < run.length - 1; i++) {
      tokens.push(run.slice(i, i + 2));
    }
    for (let i = 0; i < run.length - 2; i++) {
      tokens.push(run.slice(i, i + 3));
    }
  }
  return tokens;
}

function tokenizeQuery(query: string): string[] {
  return Array.from(new Set(tokenizeText(query)));
}

/**
 * True Okapi BM25 (k1 = 1.5, b = 0.75) + CJK character bigram/trigram scorer
 * over all Knowledge Base chunks belonging to `userId`.
 */
export function searchKnowledgeBaseLocal(
  userId: string,
  query: string,
  limit = 5
): RagSearchHit[] {
  const docs = listDocuments(userId);
  if (docs.length === 0) return [];

  const qTerms = tokenizeQuery(query);
  if (qTerms.length === 0) return [];

  interface CorpusEntry {
    documentId: string;
    documentName: string;
    chunkIndex: number;
    page: number;
    snippet: string;
    tf: Map<string, number>;
    length: number;
  }

  const corpus: CorpusEntry[] = [];
  const df = new Map<string, number>();

  for (const doc of docs) {
    const chunks = doc.chunks.length
      ? doc.chunks
      : [{ index: 0, page: 1, content: doc.contentText }];
    for (const chunk of chunks) {
      const terms = tokenizeText(`${doc.name} ${chunk.content}`);
      const tf = new Map<string, number>();
      for (const t of terms) {
        tf.set(t, (tf.get(t) ?? 0) + 1);
      }
      for (const uniqueTerm of tf.keys()) {
        df.set(uniqueTerm, (df.get(uniqueTerm) ?? 0) + 1);
      }
      corpus.push({
        documentId: doc.id,
        documentName: doc.name,
        chunkIndex: chunk.index,
        page: chunk.page,
        snippet: chunk.content.slice(0, 420),
        tf,
        length: Math.max(1, terms.length),
      });
    }
  }

  const N = corpus.length;
  if (N === 0) return [];
  const avgLen =
    corpus.reduce((acc, entry) => acc + entry.length, 0) / N || 1;
  const k1 = 1.5;
  const b = 0.75;

  const rawScores: Array<{ entry: CorpusEntry; raw: number }> = [];
  let maxRaw = 0;

  for (const entry of corpus) {
    let bm25 = 0;
    for (const term of qTerms) {
      const freq = entry.tf.get(term) ?? 0;
      if (freq === 0) continue;
      const docFreq = df.get(term) ?? 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      const denom = freq + k1 * (1 - b + (b * entry.length) / avgLen);
      bm25 += idf * ((freq * (k1 + 1)) / denom);
    }
    if (bm25 > 0) {
      if (bm25 > maxRaw) maxRaw = bm25;
      rawScores.push({ entry, raw: bm25 });
    }
  }

  if (rawScores.length === 0) return [];

  return rawScores
    .map(({ entry, raw }) => ({
      documentId: entry.documentId,
      documentName: entry.documentName,
      page: entry.page,
      score: Number(
        Math.min(0.999, (raw / Math.max(maxRaw, 0.001)) * 0.85 + Math.min(0.149, raw * 0.02)).toFixed(3)
      ),
      snippet: entry.snippet,
      mode: "bm25-lexical" as const,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * Hybrid Vector + BM25 Knowledge Base RAG search.
 * - When SiliconFlow BGE / OpenAI / Gemini embedding key is configured, embeds
 *   the query and fuses dense cosine similarity (from local chunk vectors and
 *   Supabase pgvector `public.embeddings`) with BM25 lexical scores via
 *   calibrated Noisy-OR fusion (`p_v + p_l - p_v * p_l`, where `p_l = 0.72 * lexicalScore`).
 *   This is strictly monotonic in both signals without penalizing unembedded,
 *   tail (`index >= 80`), or outside-top-K chunks, while ensuring dual-matched
 *   and strong pure-semantic hits outrank lexical-only hits.
 * - Automatically falls back to pure Okapi BM25 + CJK n-gram search when no
 *   embedding provider key is configured or provider is unreachable.
 */
export async function searchKnowledgeBaseHybrid(
  userId: string,
  query: string,
  limit = 5
): Promise<RagSearchHit[]> {
  if (!query.trim()) return [];
  const docs = listDocuments(userId);
  if (docs.length === 0) {
    return [];
  }

  const lexicalHits = searchKnowledgeBaseLocal(userId, query, Math.max(limit * 3, 15));
  const providerInfo = getEmbeddingProviderInfo();
  if (!providerInfo) {
    return lexicalHits.slice(0, limit);
  }

  const embedded = await embedTexts([query]);
  if (!embedded || embedded.vectors.length === 0) {
    return lexicalHits.slice(0, limit);
  }
  const queryVec = embedded.vectors[0];
  const activeModel = `${embedded.provider}/${embedded.model}`;
  const liveDocNameById = new Map<string, string>(
    docs.map((d) => [d.id, d.name])
  );

  type FusedCandidate = {
    documentId: string;
    documentName: string;
    page: number;
    snippet: string;
    vectorScore: number;
    lexicalScore: number;
  };

  const candidates = new Map<string, FusedCandidate>();
  const keyOf = (docId: string, page: number, snippetPrefix: string) =>
    `${docId}:${page}:${snippetPrefix.slice(0, 48)}`;

  for (const hit of lexicalHits) {
    const k = keyOf(hit.documentId, hit.page, hit.snippet);
    candidates.set(k, {
      documentId: hit.documentId,
      documentName: liveDocNameById.get(hit.documentId) ?? hit.documentName,
      page: hit.page,
      snippet: hit.snippet,
      vectorScore: 0,
      lexicalScore: hit.score,
    });
  }

  // 1. Score local in-memory chunk embeddings matching the active model & vector space
  let hasVectorScores = false;
  for (const doc of docs) {
    for (const chunk of doc.chunks) {
      if (
        chunk.embeddingModel !== activeModel ||
        !Array.isArray(chunk.embedding) ||
        chunk.embedding.length !== queryVec.length
      ) {
        continue;
      }
      const sim = Math.max(0, cosineSimilarity(queryVec, chunk.embedding));
      if (sim <= 0.05) continue;
      hasVectorScores = true;
      const snippet = chunk.content.slice(0, 420);
      const k = keyOf(doc.id, chunk.page, snippet);
      const prev = candidates.get(k);
      if (prev) {
        prev.vectorScore = Math.max(prev.vectorScore, sim);
      } else {
        candidates.set(k, {
          documentId: doc.id,
          documentName: doc.name,
          page: chunk.page,
          snippet,
          vectorScore: sim,
          lexicalScore: 0,
        });
      }
    }
  }

  // 2. Query Supabase pgvector `public.embeddings` filtered to activeModel + live names
  if (hasSupabaseEnv()) {
    try {
      const remoteMatches = await searchEmbeddingsInSupabase(
        userId,
        queryVec,
        Math.max(limit * 5, 30),
        activeModel,
        liveDocNameById
      );
      for (const m of remoteMatches) {
        if (m.similarity <= 0.05) continue;
        hasVectorScores = true;
        const resolvedName = liveDocNameById.get(m.documentId) ?? m.documentName;
        const k = keyOf(m.documentId, m.page, m.snippet);
        const prev = candidates.get(k);
        if (prev) {
          prev.vectorScore = Math.max(prev.vectorScore, m.similarity);
          prev.documentName = resolvedName;
        } else {
          candidates.set(k, {
            documentId: m.documentId,
            documentName: resolvedName,
            page: m.page,
            snippet: m.snippet,
            vectorScore: m.similarity,
            lexicalScore: 0,
          });
        }
      }
    } catch {
      // Non-fatal: continue with local vector + BM25 candidates
    }
  }

  if (!hasVectorScores) {
    return lexicalHits.slice(0, limit);
  }

  const LEXICAL_CAP = 0.72;
  return Array.from(candidates.values())
    .map((c) => {
      const pVec = Math.min(0.999, Math.max(0, c.vectorScore));
      const pLex = Math.min(LEXICAL_CAP, Math.max(0, c.lexicalScore * LEXICAL_CAP));
      const fused = Math.min(0.999, pVec + pLex - pVec * pLex);
      return {
        documentId: c.documentId,
        documentName: c.documentName,
        page: c.page,
        score: Number(fused.toFixed(3)),
        snippet: c.snippet,
        ...(pVec > 0
          ? { mode: "hybrid-vector" as const, provider: activeModel }
          : { mode: "bm25-lexical" as const }),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

// ============================================================================
// Integrations (Persistent Per-User Connections)
// ============================================================================
export function listUserIntegrations(userId: string): BackendIntegrationRecord[] {
  const store = loadStore();
  const saved = store.integrationsByUser[userId] ?? [];
  const defaults: BackendIntegrationRecord["provider"][] = [
    "google_drive",
    "onedrive",
    "arcgis_online",
  ];
  const now = new Date().toISOString();
  return defaults.map((provider) => {
    const found = saved.find((item) => item.provider === provider);
    return (
      found ?? {
        provider,
        connected: false,
        accountLabel: null,
        connectedAt: null,
        updatedAt: now,
      }
    );
  });
}

export function upsertUserIntegration(
  userId: string,
  provider: BackendIntegrationRecord["provider"],
  connected: boolean,
  accountLabel?: string | null
): BackendIntegrationRecord {
  const store = loadStore();
  const list = listUserIntegrations(userId);
  const now = new Date().toISOString();
  const updated: BackendIntegrationRecord = {
    provider,
    connected,
    accountLabel: connected ? accountLabel ?? null : null,
    connectedAt: connected ? now : null,
    updatedAt: now,
  };
  store.integrationsByUser[userId] = list.map((item) =>
    item.provider === provider ? updated : item
  );
  persistStore(store);
  trackSync(syncIntegrationToSupabase(userId, updated));
  return updated;
}

// ============================================================================
// Usage Tracking & Quota Calculation
// ============================================================================
export function incrementUsage(
  userId: string,
  delta: {
    messages?: number;
    analysisCredits?: number;
    exportCredits?: number;
    apiRequests?: number;
  }
): void {
  const store = loadStore();
  if (!store.usageByUser[userId]) {
    store.usageByUser[userId] = {
      messagesUsed: 0,
      analysisCreditsUsed: 0,
      exportCreditsUsed: 0,
      apiRequestsCount: 0,
    };
  }
  const u = store.usageByUser[userId];
  u.messagesUsed += delta.messages ?? 0;
  u.analysisCreditsUsed += delta.analysisCredits ?? 0;
  u.exportCreditsUsed += delta.exportCredits ?? 0;
  u.apiRequestsCount += delta.apiRequests ?? 0;
  persistStore(store);
  if (
    delta.messages ||
    delta.analysisCredits ||
    delta.exportCredits ||
    delta.apiRequests
  ) {
    trackSync(syncUsageDeltaToSupabase(userId, delta));
  }
}

export function updateSelfHostedBilling(
  userId: string,
  input: {
    plan?: "Trial" | "Essentials" | "Pro" | "Enterprise";
    addAnalysisCredits?: number;
  }
): {
  planOverride?: "Trial" | "Essentials" | "Pro" | "Enterprise";
  bonusAnalysisCredits: number;
} {
  const store = loadStore();
  if (!store.usageByUser[userId]) {
    store.usageByUser[userId] = {
      messagesUsed: 0,
      analysisCreditsUsed: 0,
      exportCreditsUsed: 0,
      apiRequestsCount: 0,
    };
  }
  const u = store.usageByUser[userId];
  if (input.plan) {
    u.planOverride = input.plan;
  }
  if (typeof input.addAnalysisCredits === "number" && input.addAnalysisCredits > 0) {
    const safeAdd = Math.min(5000, Math.floor(input.addAnalysisCredits));
    u.bonusAnalysisCredits = (u.bonusAnalysisCredits ?? 0) + safeAdd;
  }
  persistStore(store);
  trackSync(
    syncBillingToSupabase(userId, {
      planOverride: u.planOverride,
      bonusAnalysisCredits: u.bonusAnalysisCredits ?? 0,
    })
  );
  return {
    planOverride: u.planOverride,
    bonusAnalysisCredits: u.bonusAnalysisCredits ?? 0,
  };
}

export function computeGeometryAreaSqKm(
  geometry?: GeoJSON.Geometry | GeoJSON.Feature | GeoJSON.FeatureCollection | null
): number {
  if (!geometry) return 0;
  try {
    const sqMeters = turfArea(geometry);
    if (!Number.isFinite(sqMeters) || sqMeters < 0) return 0;
    return Number((sqMeters / 1_000_000).toFixed(4));
  } catch {
    return 0;
  }
}

export function assertRoiWithinAreaLimit(
  geometry: GeoJSON.Geometry | GeoJSON.Feature | GeoJSON.FeatureCollection | null | undefined,
  usage: BackendUsageSummary,
  role: string
): { ok: true; areaSqKm: number } | { ok: false; areaSqKm: number; maxAreaSqKm: number; message: string } {
  const areaSqKm = computeGeometryAreaSqKm(geometry);
  if (role === "ADMIN" || usage.maxAreaSqKm <= 0 || areaSqKm <= 0) {
    return { ok: true, areaSqKm };
  }
  if (areaSqKm > usage.maxAreaSqKm) {
    const planLabelMap: Record<string, string> = {
      Trial: "免费试用",
      Essentials: "入门版",
      Pro: "专业版",
      Enterprise: "企业版",
    };
    const planLabel = planLabelMap[usage.plan] ?? usage.plan;
    return {
      ok: false,
      areaSqKm,
      maxAreaSqKm: usage.maxAreaSqKm,
      message: `研究区（ROI）面积（${areaSqKm.toFixed(1)} km²）超出了当前${planLabel}套餐的上限（${usage.maxAreaSqKm} km²）。请缩小绘制范围或升级套餐。`,
    };
  }
  return { ok: true, areaSqKm };
}

export function getUsageSummary(
  userId: string,
  role: string,
  tier: string,
  options?: {
    licenseStart?: string;
    licenseEnd?: string;
    storageMode?: StorageRuntimeMode;
  }
): BackendUsageSummary {
  const store = loadStore();
  const u = store.usageByUser[userId] ?? {
    messagesUsed: 0,
    analysisCreditsUsed: 0,
    exportCreditsUsed: 0,
    apiRequestsCount: 0,
  };
  const userDocs = store.documents.filter((d) => d.userId === userId);
  const docsCount = userDocs.length;
  const docsBytes = userDocs.reduce((sum, d) => sum + (d.sizeBytes || 0), 0);
  const roiBytes = store.roiGeometries
    .filter((r) => r.userId === userId)
    .reduce((sum, r) => sum + Buffer.byteLength(JSON.stringify(r.geometry), "utf8"), 0);
  const sharedReportsCount = Object.values(store.reports).filter(
    (r) => r.userId === userId && r.isPublic
  ).length;
  const activeApiKeys = store.apiKeys.filter(
    (k) => k.userId === userId && !k.revokedAt && !isApiKeyExpired(k)
  ).length;

  const effectivePlan =
    u.planOverride ??
    (tier === "Enterprise"
      ? "Enterprise"
      : tier === "Pro" || role === "ADMIN"
        ? "Pro"
        : role === "TRIAL" || tier === "Trial"
          ? "Trial"
          : "Essentials");

  const isEnterprise = effectivePlan === "Enterprise";
  const isPro = effectivePlan === "Pro" || isEnterprise;
  const isTrial = effectivePlan === "Trial";
  const bonusCredits = u.bonusAnalysisCredits ?? 0;

  // Rolling fallback dates (never hardcoded)
  const today = new Date();
  const defaultStart = today.toISOString().slice(0, 10);
  const defaultEnd = new Date(today.getTime() + 14 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const storageMode: StorageRuntimeMode =
    options?.storageMode ??
    (usingEphemeralTmp ? "ephemeral-tmp" : "local-json");

  return {
    plan: effectivePlan,
    role,
    messagesUsed: u.messagesUsed,
    messagesLimit: isEnterprise ? 2000 : isPro ? 300 : isTrial ? 10 : 100,
    analysisCreditsUsed: u.analysisCreditsUsed,
    analysisCreditsLimit:
      (isEnterprise ? 1000 : isPro ? 200 : isTrial ? 10 : 50) + bonusCredits,
    exportCreditsUsed: u.exportCreditsUsed,
    exportCreditsLimit: isEnterprise ? 500 : isPro ? 100 : isTrial ? 0 : 20,
    knowledgeBaseDocsCount: docsCount,
    knowledgeBaseDocsLimit: isEnterprise ? 200 : isPro ? 50 : 0,
    storageBytesUsed: docsBytes + roiBytes,
    storageLimitBytes: isEnterprise
      ? 50 * 1024 ** 3
      : isPro
        ? 10 * 1024 ** 3
        : isTrial
          ? 256 * 1024 ** 2
          : 1024 ** 3,
    chatSharesCount: sharedReportsCount,
    chatSharesLimit: isEnterprise ? 200 : isPro ? 50 : isTrial ? 0 : 10,
    apiRequestsCount: u.apiRequestsCount,
    apiKeysCount: activeApiKeys,
    projectsCount: Math.max(
      1,
      store.projects.filter((p) => p.userId === userId).length
    ),
    scheduledTasksCount: store.tasks.filter(
      (t) => t.userId === userId && t.kind === "schedule"
    ).length,
    maxAreaSqKm: isEnterprise ? 2500 : isPro ? 250 : isTrial ? 20 : 50,
    licenseStart: options?.licenseStart || defaultStart,
    licenseEnd: options?.licenseEnd || defaultEnd,
    storageMode,
    supabaseMigrationNeeded: storageMode === "supabase-partial",
  };
}
