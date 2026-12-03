import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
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
  deleteProjectInSupabase,
  hasSupabaseEnv,
  syncApiKeyToSupabase,
  syncChatToSupabase,
  syncDocumentToSupabase,
  syncMemoryToSupabase,
  syncProjectToSupabase,
  syncReportToSupabase,
  syncRoiToSupabase,
  syncTaskToSupabase,
  syncUsageDeltaToSupabase,
} from "./supabase-sync";

const PRIMARY_DATA_DIR = path.join(process.cwd(), ".chat2geo-data");
const FALLBACK_DATA_DIR = path.join(os.tmpdir(), "chat2geo-data");
let activeDataDir = PRIMARY_DATA_DIR;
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
    }
  >;
}

function getStoreFilePath(): string {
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
      id: "msg-user-cp-1",
      role: "user",
      timestamp: "11:15",
      text: "What percentage of Central Park in New York was covered by trees in Summer 2020? Give me a brief summary and land cover breakdown.",
    },
    {
      id: "msg-asst-cp-1",
      role: "assistant",
      timestamp: "11:16",
      text: "",
      narrative: {
        status: "completed",
        workedLabel: "Worked for 1m 44s",
        elapsedSeconds: 104,
        plan: [
          {
            id: "p1",
            label: "Locate Central Park, New York and build the bounding square ROI",
            status: "completed",
          },
          {
            id: "p2",
            label: "Run Google Dynamic World V1 (10 m Sentinel-2) land cover mapping for Summer 2020",
            status: "completed",
          },
          {
            id: "p3",
            label: "Aggregate class pixel counts, shares, and summarize canopy coverage",
            status: "completed",
          },
        ],
        commentary:
          "Checking the Google Dynamic World V1 composite over Central Park for June–August 2020.",
        tools: [
          { id: "t1", label: "Finding Central Park, New York", icon: "pin" },
          {
            id: "t2",
            label: "Running Google Dynamic World V1 land cover analysis (Summer 2020)",
            icon: "globe",
          },
        ],
        isThinking: false,
        defaultExpanded: false,
      },
      introParagraph:
        "In the analyzed Central Park area in Summer 2020, trees covered 12.92% of valid pixels (30,849 out of 238,680 total valid pixels).",
      tableLead:
        "Land cover breakdown (Summer 2020 — Google Dynamic World V1, 10 m):",
      table: CENTRAL_PARK_TABLE,
      contextHeading: "Brief summary and important context",
      contextBullets: [
        {
          bold: "Bounding ROI footprint:",
          text: "The analysis used a square bounding ROI around Central Park that includes substantial surrounding Manhattan urban blocks and adjacent river edges, which is why Built Area (68.62%) and Water (18.24%) dominate the overall area.",
        },
        {
          bold: "Confidence & imagery:",
          text: "Composite generated from 22 Sentinel-2 L1C scenes with a mean class probability confidence of 0.6754.",
        },
      ],
      chart: CENTRAL_PARK_CHART,
      closingParagraph:
        "You can inspect the 10 m land cover mosaic directly in the Insights Viewer map, or ask me to compose an executive report (/compose_insights).",
      attributions: ["Google Dynamic World V1 (10 m)", "Copernicus Sentinel-2 L1C"],
      artifacts: [
        {
          id: "art-cp-lulc",
          kind: "raster",
          title: "Land Use/Land Cover - Central Park Land Cover Map Summer 2020",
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
            name: "Personal Workspace",
            description:
              "System-generated personal workspace created on first use.",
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
            projectName: "Personal Workspace",
            title: "Central Park Tree Coverage Analysis",
            roiName: "Central Park, New York",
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
            id: "roi-central-park-default",
            userId: LOCAL_DEV_USER_ID,
            chatId: CENTRAL_PARK_CHAT_ID,
            name: "Central Park, New York",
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
    name: "Personal Workspace",
    description: "System-generated personal workspace created on first use.",
    icon: "folder",
    visibility: "private",
    isSystemDefault: true,
    createdAt: now,
    updatedAt: now,
  };
  store.projects.unshift(created);
  if (persist) {
    persistStore(store);
    void syncProjectToSupabase(created);
  }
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
    name: input.name.trim() || "Untitled Project",
    description: (input.description ?? "").trim(),
    icon: (input.icon ?? "folder").trim() || "folder",
    visibility: input.visibility ?? "private",
    isSystemDefault: false,
    createdAt: now,
    updatedAt: now,
  };
  store.projects.push(project);
  persistStore(store);
  void syncProjectToSupabase(project);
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
  void syncProjectToSupabase(updated);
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
  store.chats = store.chats.map((c) =>
    c.userId === userId && c.projectId === projectId
      ? { ...c, projectId: fallback.id, projectName: fallback.name }
      : c
  );
  persistStore(store);
  void deleteProjectInSupabase(userId, projectId);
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
    roiPolygon?: GeoJSON.Polygon;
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
    title: input.title ?? "New Analysis",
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
    roiPolygon?: GeoJSON.Polygon;
  }
): BackendChatSession {
  const store = loadStore();
  const session = upsertChatSessionInStore(store, userId, input);
  persistStore(store);
  void syncChatToSupabase(session);
  return session;
}

export function appendChatMessage(
  userId: string,
  chatId: string,
  message: RichChatMessage
): BackendChatSession {
  const store = loadStore();
  const session = upsertChatSessionInStore(store, userId, { id: chatId });
  const idx = session.messages.findIndex((m) => m.id === message.id);
  if (idx >= 0) {
    session.messages[idx] = message;
  } else {
    session.messages.push(message);
  }
  session.updatedAt = new Date().toISOString();
  persistStore(store);
  void syncChatToSupabase(session);
  return session;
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
  void syncChatToSupabase(session);
}

export function addChatReport(
  userId: string,
  chatId: string | null,
  report: GeoRetinaReport,
  options?: { isPublic?: boolean }
): void {
  const store = loadStore();
  const existing = store.reports[report.id];
  const isPublic = options?.isPublic ?? existing?.isPublic ?? true;
  const shareToken =
    existing?.shareToken ?? crypto.randomBytes(12).toString("hex");
  store.reports[report.id] = {
    userId,
    chatId,
    isPublic,
    shareToken,
    report,
  };
  if (chatId) {
    const session = upsertChatSessionInStore(store, userId, { id: chatId });
    const exists = session.reports.some((r) => r.id === report.id);
    if (!exists) {
      session.reports.unshift(report);
    }
    session.updatedAt = new Date().toISOString();
  }
  persistStore(store);
  void syncReportToSupabase(userId, chatId, report, isPublic, shareToken);
}

export function deleteChatSession(userId: string, chatId: string): boolean {
  const store = loadStore();
  const before = store.chats.length;
  store.chats = store.chats.filter(
    (c) => !(c.id === chatId && c.userId === userId)
  );
  if (store.chats.length !== before) {
    persistStore(store);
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
  const before = store.chats.length;
  store.chats = store.chats.filter(
    (c) => !(c.userId === userId && idSet.has(c.id))
  );
  const removed = before - store.chats.length;
  if (removed > 0) {
    persistStore(store);
  }
  return removed;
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
  let movedCount = 0;
  const now = new Date().toISOString();
  store.chats = store.chats.map((c) => {
    if (c.userId === userId && idSet.has(c.id)) {
      movedCount += 1;
      return {
        ...c,
        projectId: project.id,
        projectName: project.name,
        updatedAt: now,
      };
    }
    return c;
  });
  if (movedCount > 0) {
    persistStore(store);
  }
  return { movedCount, project };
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
  void syncMemoryToSupabase(memory);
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
  const normalizedName = input.name.trim() || "Custom ROI";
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
      void syncRoiToSupabase(existing);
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
  void syncRoiToSupabase(roi);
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
): { chatId?: string | null; isPublic: boolean; report: GeoRetinaReport } | null {
  const store = loadStore();
  const entry = store.reports[reportId];
  if (!entry) return null;
  // Strict owner-or-public check (removed LOCAL_DEV_USER_ID IDOR backdoor)
  if (entry.userId !== userId && !entry.isPublic) return null;
  return {
    chatId: entry.chatId,
    isPublic: Boolean(entry.isPublic),
    report: entry.report,
  };
}

export function getReportBySlug(
  slug: string,
  requesterUserId?: string | null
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
  if (!entry.isPublic && entry.userId !== requesterUserId) return null;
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
    title: input.title.trim() || "Scheduled Analysis",
    prompt: input.prompt.trim(),
    analysisType: input.analysisType ?? "lulc_dynamic_world",
    location: input.location?.trim() || "Custom ROI",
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
  void syncTaskToSupabase(task);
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
  void syncTaskToSupabase(updated);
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
    ownerRole?: BackendApiKey["ownerRole"];
    ownerTier?: BackendApiKey["ownerTier"];
  }
): { record: BackendApiKey; plaintextKey: string } {
  const store = loadStore();
  const randomSecret = crypto.randomBytes(24).toString("hex");
  // Official GeoRetina API v1 prefix is grai_
  const plaintextKey = `grai_live_${randomSecret}`;
  const keyPrefix = `${plaintextKey.slice(0, 16)}...${plaintextKey.slice(-4)}`;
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
    createdAt: new Date().toISOString(),
  };
  store.apiKeys.unshift(record);
  persistStore(store);
  void syncApiKeyToSupabase(record);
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
  void syncApiKeyToSupabase(store.apiKeys[idx]);
  return store.apiKeys[idx];
}

export function findApiKeyByRawToken(rawToken: string): BackendApiKey | null {
  const store = loadStore();
  const hashed = hashApiKey(rawToken);
  const found =
    store.apiKeys.find(
      (k) => !k.revokedAt && constantTimeHexEquals(k.keyHash, hashed)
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
    // Single disk write instead of double persist
    persistStore(store);
  }
  return found;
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
    name: name.trim() || "Untitled Group",
    createdAt: new Date().toISOString(),
  };
  store.documentGroups.push(group);
  persistStore(store);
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
  return group;
}

export function deleteDocumentGroup(userId: string, groupId: string): boolean {
  const store = loadStore();
  const before = store.documentGroups.length;
  store.documentGroups = store.documentGroups.filter(
    (g) => !(g.id === groupId && g.userId === userId)
  );
  if (store.documentGroups.length === before) return false;
  // Move orphaned documents to ungrouped
  store.documents = store.documents.map((d) =>
    d.userId === userId && d.groupId === groupId ? { ...d, groupId: null } : d
  );
  persistStore(store);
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

function splitTextIntoChunks(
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
    chunks: splitTextIntoChunks(input.contentText),
    createdAt: now,
    updatedAt: now,
  };
  store.documents.unshift(doc);
  persistStore(store);
  void syncDocumentToSupabase(doc);
  void syncUsageDeltaToSupabase(userId, { docs: 1 });
  return doc;
}

export function deleteDocument(userId: string, docId: string): boolean {
  const store = loadStore();
  const before = store.documents.length;
  store.documents = store.documents.filter(
    (d) => !(d.id === docId && d.userId === userId)
  );
  if (store.documents.length !== before) {
    persistStore(store);
    void syncUsageDeltaToSupabase(userId, { docs: -1 });
    return true;
  }
  return false;
}

export interface RagSearchHit {
  documentId: string;
  documentName: string;
  page: number;
  score: number;
  snippet: string;
}

function tokenizeQuery(query: string): string[] {
  const normalized = query.toLowerCase();
  const tokens = new Set<string>();

  // Latin & alphanumeric words
  const latinMatches = normalized.match(/[a-z0-9]{2,}/g) ?? [];
  for (const m of latinMatches) tokens.add(m);

  // CJK sequences: add both full runs and overlapping bigrams so Chinese/Japanese/Korean queries match reliably
  const cjkRuns = normalized.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g) ?? [];
  for (const run of cjkRuns) {
    if (run.length <= 4) tokens.add(run);
    for (let i = 0; i < run.length - 1; i++) {
      tokens.add(run.slice(i, i + 2));
    }
    if (run.length === 1) tokens.add(run);
  }

  return Array.from(tokens);
}

export function searchKnowledgeBaseLocal(
  userId: string,
  query: string,
  limit = 5
): RagSearchHit[] {
  const docs = listDocuments(userId);
  if (docs.length === 0) return [];

  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return [];

  const scored: RagSearchHit[] = [];
  for (const doc of docs) {
    const chunks = doc.chunks.length
      ? doc.chunks
      : [{ index: 0, page: 1, content: doc.contentText }];
    for (const chunk of chunks) {
      const hay = `${doc.name} ${chunk.content}`.toLowerCase();
      let matchedTokens = 0;
      let totalHits = 0;
      for (const tok of tokens) {
        const occurrences = hay.split(tok).length - 1;
        if (occurrences > 0) {
          matchedTokens += 1;
          totalHits += Math.min(occurrences, 5);
        }
      }
      if (matchedTokens > 0) {
        const coverage = matchedTokens / tokens.length;
        const density = Math.min(1, totalHits / (tokens.length * 2.5));
        const score = Number((coverage * 0.72 + density * 0.28).toFixed(3));
        scored.push({
          documentId: doc.id,
          documentName: doc.name,
          page: chunk.page,
          score,
          snippet: chunk.content.slice(0, 420),
        });
      }
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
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
  if (delta.messages) {
    void syncUsageDeltaToSupabase(userId, { messages: delta.messages });
  }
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
    (k) => k.userId === userId && !k.revokedAt
  ).length;

  const isEnterprise = tier === "Enterprise";
  const isPro = tier === "Pro" || isEnterprise || role === "ADMIN";

  // Rolling fallback dates (never hardcoded to harvested 2026-12-03)
  const today = new Date();
  const defaultStart = today.toISOString().slice(0, 10);
  const defaultEnd = new Date(today.getTime() + 14 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const storageMode: StorageRuntimeMode =
    options?.storageMode ??
    (usingEphemeralTmp ? "ephemeral-tmp" : "local-json");

  return {
    plan: isEnterprise ? "Enterprise" : isPro ? "Pro" : "Essentials",
    role,
    messagesUsed: u.messagesUsed,
    messagesLimit: isEnterprise ? 2000 : isPro ? 300 : 10,
    analysisCreditsUsed: u.analysisCreditsUsed,
    analysisCreditsLimit: isEnterprise ? 1000 : isPro ? 200 : 10,
    exportCreditsUsed: u.exportCreditsUsed,
    exportCreditsLimit: isEnterprise ? 500 : isPro ? 100 : 0,
    knowledgeBaseDocsCount: docsCount,
    knowledgeBaseDocsLimit: isEnterprise ? 200 : isPro ? 50 : 0,
    storageBytesUsed: docsBytes + roiBytes,
    storageLimitBytes: isEnterprise
      ? 50 * 1024 ** 3
      : isPro
        ? 10 * 1024 ** 3
        : 512 * 1024 ** 2,
    chatSharesCount: sharedReportsCount,
    chatSharesLimit: isPro ? 50 : 0,
    apiRequestsCount: u.apiRequestsCount,
    apiKeysCount: activeApiKeys,
    maxAreaSqKm: isEnterprise ? 2500 : isPro ? 250 : 20,
    licenseStart: options?.licenseStart || defaultStart,
    licenseEnd: options?.licenseEnd || defaultEnd,
    storageMode,
    supabaseMigrationNeeded: storageMode === "supabase-partial",
  };
}
