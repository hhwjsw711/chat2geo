import crypto from "crypto";
import fs from "fs";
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
import type {
  BackendAnalysisJob,
  BackendApiKey,
  BackendChatSession,
  BackendDocument,
  BackendDocumentChunk,
  BackendDocumentGroup,
  BackendMemory,
  BackendProject,
  BackendRoiGeometry,
  BackendTask,
  BackendUsageSummary,
} from "./types";

const DATA_DIR = path.join(process.cwd(), ".chat2geo-data");
const STORE_FILE = path.join(DATA_DIR, "store.json");

export const DEFAULT_PROJECT_ID = "56302d00-5ebb-425b-a602-954d052f7573";
export const LOCAL_DEV_USER_ID = "00000000-0000-4000-8000-000000000001";

interface LocalStoreSchema {
  version: number;
  projects: BackendProject[];
  chats: BackendChatSession[];
  memories: BackendMemory[];
  roiGeometries: BackendRoiGeometry[];
  analysisJobs: BackendAnalysisJob[];
  reports: Record<string, { userId: string; chatId?: string | null; report: GeoRetinaReport }>;
  tasks: BackendTask[];
  apiKeys: BackendApiKey[];
  documentGroups: BackendDocumentGroup[];
  documents: BackendDocument[];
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
          { id: "p1", label: "Locate Central Park, New York and build the bounding square ROI", status: "completed" },
          { id: "p2", label: "Run Google Dynamic World V1 (10 m Sentinel-2) land cover mapping for Summer 2020", status: "completed" },
          { id: "p3", label: "Aggregate class pixel counts, shares, and summarize canopy coverage", status: "completed" },
        ],
        commentary: "Checking the Google Dynamic World V1 composite over Central Park for June–August 2020.",
        tools: [
          { id: "t1", label: "Finding Central Park, New York", icon: "pin" },
          { id: "t2", label: "Running Google Dynamic World V1 land cover analysis (Summer 2020)", icon: "globe" },
        ],
        isThinking: false,
        defaultExpanded: false,
      },
      introParagraph:
        "In the analyzed Central Park area in Summer 2020, trees covered 12.92% of valid pixels (30,849 out of 238,680 total valid pixels).",
      tableLead: "Land cover breakdown (Summer 2020 — Google Dynamic World V1, 10 m):",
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
  return {
    version: 2,
    projects: [
      {
        id: DEFAULT_PROJECT_ID,
        userId: LOCAL_DEV_USER_ID,
        name: "Personal Workspace",
        description: "System-generated personal workspace created on first use.",
        visibility: "private",
        isSystemDefault: true,
        createdAt: "2026-12-03T10:39:00.000Z",
        updatedAt: "2026-12-03T10:39:00.000Z",
      },
    ],
    chats: [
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
        createdAt: "2026-12-03T11:15:00.000Z",
        updatedAt: "2026-12-03T11:16:00.000Z",
      },
    ],
    memories: [],
    roiGeometries: [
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
    ],
    analysisJobs: [],
    reports: {
      [CENTRAL_PARK_REPORT.id]: {
        userId: LOCAL_DEV_USER_ID,
        chatId: CENTRAL_PARK_CHAT_ID,
        report: CENTRAL_PARK_REPORT,
      },
    },
    tasks: [],
    apiKeys: [],
    documentGroups: [],
    documents: [],
    usageByUser: {
      [LOCAL_DEV_USER_ID]: {
        messagesUsed: 1,
        analysisCreditsUsed: 4,
        exportCreditsUsed: 0,
        apiRequestsCount: 0,
      },
    },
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
  const sig = getFileSignature(STORE_FILE);
  if (cachedStore && sig && sig === cachedFileSignature) {
    return cachedStore;
  }
  try {
    if (sig && fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, "utf8");
      const parsed = JSON.parse(raw) as Partial<LocalStoreSchema>;
      const seed = createInitialStore();
      cachedStore = {
        ...seed,
        ...parsed,
        projects: Array.isArray(parsed.projects) && parsed.projects.length > 0 ? parsed.projects : seed.projects,
        chats: Array.isArray(parsed.chats) ? parsed.chats : seed.chats,
        memories: Array.isArray(parsed.memories) ? parsed.memories : [],
        roiGeometries: Array.isArray(parsed.roiGeometries) ? parsed.roiGeometries : seed.roiGeometries,
        analysisJobs: Array.isArray(parsed.analysisJobs) ? parsed.analysisJobs : [],
        reports: parsed.reports && typeof parsed.reports === "object" ? parsed.reports : seed.reports,
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        apiKeys: Array.isArray(parsed.apiKeys) ? parsed.apiKeys : [],
        documentGroups: Array.isArray(parsed.documentGroups) ? parsed.documentGroups : [],
        documents: Array.isArray(parsed.documents) ? parsed.documents : [],
        usageByUser: parsed.usageByUser && typeof parsed.usageByUser === "object" ? parsed.usageByUser : seed.usageByUser,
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

function persistStore(store: LocalStoreSchema): void {
  cachedStore = store;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${STORE_FILE}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmp, STORE_FILE);
    cachedFileSignature = getFileSignature(STORE_FILE);
  } catch (err) {
    console.error("[chat2geo-store] Failed to persist store.json:", err);
  }
}

export function hasSupabaseBackend(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

function ensureUserProject(store: LocalStoreSchema, userId: string): void {
  const hasAny = store.projects.some((p) => p.userId === userId);
  if (!hasAny) {
    const now = new Date().toISOString();
    store.projects.unshift({
      id: userId === LOCAL_DEV_USER_ID ? DEFAULT_PROJECT_ID : crypto.randomUUID(),
      userId,
      name: "Personal Workspace",
      description: "System-generated personal workspace created on first use.",
      visibility: "private",
      isSystemDefault: true,
      createdAt: now,
      updatedAt: now,
    });
    persistStore(store);
  }
}

// ============================================================================
// Projects
// ============================================================================
export function listProjects(userId: string): BackendProject[] {
  const store = loadStore();
  ensureUserProject(store, userId);
  return store.projects.filter((p) => p.userId === userId);
}

export function createProject(
  userId: string,
  input: { name: string; description?: string; visibility?: "private" | "shared" }
): BackendProject {
  const store = loadStore();
  ensureUserProject(store, userId);
  const now = new Date().toISOString();
  const project: BackendProject = {
    id: crypto.randomUUID(),
    userId,
    name: input.name.trim() || "Untitled Project",
    description: (input.description ?? "").trim(),
    visibility: input.visibility ?? "private",
    isSystemDefault: false,
    createdAt: now,
    updatedAt: now,
  };
  store.projects.push(project);
  persistStore(store);
  return project;
}

export function updateProject(
  userId: string,
  projectId: string,
  patch: { name?: string; description?: string; visibility?: "private" | "shared" }
): BackendProject | null {
  const store = loadStore();
  const idx = store.projects.findIndex((p) => p.id === projectId && p.userId === userId);
  if (idx === -1) return null;
  const updated: BackendProject = {
    ...store.projects[idx],
    ...(patch.name !== undefined ? { name: patch.name.trim() || store.projects[idx].name } : {}),
    ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
    ...(patch.visibility !== undefined ? { visibility: patch.visibility } : {}),
    updatedAt: new Date().toISOString(),
  };
  store.projects[idx] = updated;
  persistStore(store);
  return updated;
}

export function deleteProject(userId: string, projectId: string): boolean {
  const store = loadStore();
  const target = store.projects.find((p) => p.id === projectId && p.userId === userId);
  if (!target || target.isSystemDefault) return false;
  store.projects = store.projects.filter((p) => !(p.id === projectId && p.userId === userId));
  // Reassign chats to default project
  const fallback = store.projects.find((p) => p.userId === userId);
  if (fallback) {
    store.chats = store.chats.map((c) =>
      c.userId === userId && c.projectId === projectId
        ? { ...c, projectId: fallback.id, projectName: fallback.name }
        : c
    );
  }
  persistStore(store);
  return true;
}

// ============================================================================
// Chats & Messages
// ============================================================================
export function listChats(userId: string): BackendChatSession[] {
  const store = loadStore();
  return store.chats
    .filter((c) => c.userId === userId)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export function getChatSession(userId: string, chatId: string): BackendChatSession | null {
  const store = loadStore();
  return store.chats.find((c) => c.id === chatId && c.userId === userId) ?? null;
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
  ensureUserProject(store, userId);
  const existing = store.chats.find((c) => c.id === input.id && c.userId === userId);
  const now = new Date().toISOString();

  if (existing) {
    if (input.title) existing.title = input.title;
    if (input.projectId) existing.projectId = input.projectId;
    if (input.projectName) existing.projectName = input.projectName;
    if (input.roiName) existing.roiName = input.roiName;
    if (input.roiPolygon) existing.roiPolygon = input.roiPolygon;
    existing.updatedAt = now;
    persistStore(store);
    return existing;
  }

  const defaultProj =
    store.projects.find((p) => p.userId === userId && p.id === input.projectId) ??
    store.projects.find((p) => p.userId === userId)!;

  const created: BackendChatSession = {
    id: input.id,
    userId,
    projectId: defaultProj.id,
    projectName: input.projectName ?? defaultProj.name,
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
  persistStore(store);
  return created;
}

export function appendChatMessage(
  userId: string,
  chatId: string,
  message: RichChatMessage
): BackendChatSession {
  const session = upsertChatSession(userId, { id: chatId });
  const idx = session.messages.findIndex((m) => m.id === message.id);
  if (idx >= 0) {
    session.messages[idx] = message;
  } else {
    session.messages.push(message);
  }
  session.updatedAt = new Date().toISOString();
  persistStore(loadStore());
  return session;
}

export function addChatLayer(
  userId: string,
  chatId: string,
  layer: AnalysisMapLayer
): void {
  const session = upsertChatSession(userId, { id: chatId });
  const exists = session.layers.some((l) => l.id === layer.id);
  if (!exists) {
    session.layers.unshift(layer);
  }
  session.updatedAt = new Date().toISOString();
  persistStore(loadStore());
}

export function addChatReport(
  userId: string,
  chatId: string | null,
  report: GeoRetinaReport
): void {
  const store = loadStore();
  store.reports[report.id] = { userId, chatId, report };
  if (chatId) {
    const session = upsertChatSession(userId, { id: chatId });
    const exists = session.reports.some((r) => r.id === report.id);
    if (!exists) {
      session.reports.unshift(report);
    }
    session.updatedAt = new Date().toISOString();
  }
  persistStore(store);
}

export function deleteChatSession(userId: string, chatId: string): boolean {
  const store = loadStore();
  const before = store.chats.length;
  store.chats = store.chats.filter((c) => !(c.id === chatId && c.userId === userId));
  if (store.chats.length !== before) {
    persistStore(store);
    return true;
  }
  return false;
}

// ============================================================================
// Memories
// ============================================================================
export function listMemories(userId: string): BackendMemory[] {
  const store = loadStore();
  return store.memories
    .filter((m) => m.userId === userId)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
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
  return memory;
}

export function deleteMemory(userId: string, memoryId: string): boolean {
  const store = loadStore();
  const before = store.memories.length;
  store.memories = store.memories.filter((m) => !(m.id === memoryId && m.userId === userId));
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
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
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
  const roi: BackendRoiGeometry = {
    id: crypto.randomUUID(),
    userId,
    chatId: input.chatId ?? null,
    name: input.name.trim() || "Custom ROI",
    geometry: input.geometry,
    areaSqKm: Number(input.areaSqKm.toFixed(4)),
    source: input.source ?? "api",
    createdAt: new Date().toISOString(),
  };
  store.roiGeometries.unshift(roi);
  persistStore(store);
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
  patch: Partial<BackendAnalysisJob>
): BackendAnalysisJob | null {
  const store = loadStore();
  const idx = store.analysisJobs.findIndex((j) => j.id === jobId);
  if (idx === -1) return null;
  store.analysisJobs[idx] = { ...store.analysisJobs[idx], ...patch };
  persistStore(store);
  return store.analysisJobs[idx];
}

export function getAnalysisJob(userId: string, jobId: string): BackendAnalysisJob | null {
  const store = loadStore();
  return store.analysisJobs.find((j) => j.id === jobId && j.userId === userId) ?? null;
}

export function listAnalysisJobs(userId: string): BackendAnalysisJob[] {
  const store = loadStore();
  return store.analysisJobs.filter((j) => j.userId === userId);
}

export function getReportById(
  userId: string,
  reportId: string
): { chatId?: string | null; report: GeoRetinaReport } | null {
  const store = loadStore();
  const entry = store.reports[reportId];
  if (!entry) return null;
  if (entry.userId !== userId && userId !== LOCAL_DEV_USER_ID) return null;
  return { chatId: entry.chatId, report: entry.report };
}

// ============================================================================
// Tasks & Schedules
// ============================================================================
export function listTasks(userId: string): BackendTask[] {
  const store = loadStore();
  return store.tasks
    .filter((t) => t.userId === userId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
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
  }
): BackendTask {
  const store = loadStore();
  const now = new Date();
  const task: BackendTask = {
    id: crypto.randomUUID(),
    userId,
    projectId: input.projectId ?? DEFAULT_PROJECT_ID,
    title: input.title.trim() || "Scheduled Analysis",
    prompt: input.prompt.trim(),
    analysisType: input.analysisType ?? "lulc_dynamic_world",
    location: input.location?.trim() || "Central Park, New York",
    kind: input.kind ?? "schedule",
    cronExpression: input.cronExpression ?? (input.kind === "run" ? null : "0 9 * * 1"),
    status: "active",
    outcome: null,
    lastRunAt: null,
    nextRunAt:
      input.kind === "run"
        ? null
        : new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    lastResultSummary: null,
    lastJobId: null,
    createdAt: now.toISOString(),
  };
  store.tasks.unshift(task);
  persistStore(store);
  return task;
}

export function updateTask(
  userId: string,
  taskId: string,
  patch: Partial<BackendTask>
): BackendTask | null {
  const store = loadStore();
  const idx = store.tasks.findIndex((t) => t.id === taskId && t.userId === userId);
  if (idx === -1) return null;
  store.tasks[idx] = { ...store.tasks[idx], ...patch };
  persistStore(store);
  return store.tasks[idx];
}

export function deleteTask(userId: string, taskId: string): boolean {
  const store = loadStore();
  const before = store.tasks.length;
  store.tasks = store.tasks.filter((t) => !(t.id === taskId && t.userId === userId));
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
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function createApiKey(
  userId: string,
  input: { name: string; scopes?: string[] }
): { record: BackendApiKey; plaintextKey: string } {
  const store = loadStore();
  const randomSecret = crypto.randomBytes(24).toString("hex");
  const plaintextKey = `gr_live_${randomSecret}`;
  const keyPrefix = `${plaintextKey.slice(0, 15)}...${plaintextKey.slice(-4)}`;
  const record: BackendApiKey = {
    id: crypto.randomUUID(),
    userId,
    name: input.name.trim() || "API Key",
    keyPrefix,
    keyHash: hashApiKey(plaintextKey),
    scopes: input.scopes?.length ? input.scopes : ["read", "write", "analyses", "mcp"],
    requestCount: 0,
    lastUsedAt: null,
    revokedAt: null,
    createdAt: new Date().toISOString(),
  };
  store.apiKeys.unshift(record);
  persistStore(store);
  return { record, plaintextKey };
}

export function revokeApiKey(userId: string, keyId: string): BackendApiKey | null {
  const store = loadStore();
  const idx = store.apiKeys.findIndex((k) => k.id === keyId && k.userId === userId);
  if (idx === -1) return null;
  store.apiKeys[idx] = {
    ...store.apiKeys[idx],
    revokedAt: new Date().toISOString(),
  };
  persistStore(store);
  return store.apiKeys[idx];
}

export function findApiKeyByRawToken(rawToken: string): BackendApiKey | null {
  const store = loadStore();
  const hashed = hashApiKey(rawToken);
  const found = store.apiKeys.find((k) => k.keyHash === hashed && !k.revokedAt) ?? null;
  if (found) {
    found.requestCount += 1;
    found.lastUsedAt = new Date().toISOString();
    incrementUsage(found.userId, { apiRequests: 1 });
    persistStore(store);
  }
  return found;
}

// ============================================================================
// Knowledge Base Documents, Groups & Real Lexical RAG Search
// ============================================================================
export function listDocumentGroups(userId: string): BackendDocumentGroup[] {
  const store = loadStore();
  return store.documentGroups.filter((g) => g.userId === userId);
}

export function createDocumentGroup(userId: string, name: string): BackendDocumentGroup {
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

export function listDocuments(userId: string, groupId?: string | null): BackendDocument[] {
  const store = loadStore();
  return store.documents
    .filter((d) => d.userId === userId && (!groupId || d.groupId === groupId))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

function splitTextIntoChunks(text: string, chunkSize = 900, overlap = 120): BackendDocumentChunk[] {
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
  const doc: BackendDocument = {
    id: crypto.randomUUID(),
    userId,
    groupId: input.groupId ?? null,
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
  return doc;
}

export function deleteDocument(userId: string, docId: string): boolean {
  const store = loadStore();
  const before = store.documents.length;
  store.documents = store.documents.filter((d) => !(d.id === docId && d.userId === userId));
  if (store.documents.length !== before) {
    persistStore(store);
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

export function searchKnowledgeBaseLocal(
  userId: string,
  query: string,
  limit = 5
): RagSearchHit[] {
  const docs = listDocuments(userId);
  if (docs.length === 0) return [];

  const tokens = Array.from(
    new Set(
      query
        .toLowerCase()
        .replace(/[^a-z0-9\u4e00-\u9fff\s]/g, " ")
        .split(/\s+/)
        .filter((t) => t.length >= 2)
    )
  );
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
// Usage Tracking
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
}

export function getUsageSummary(
  userId: string,
  role: string,
  tier: string
): BackendUsageSummary {
  const store = loadStore();
  const u = store.usageByUser[userId] ?? {
    messagesUsed: 0,
    analysisCreditsUsed: 0,
    exportCreditsUsed: 0,
    apiRequestsCount: 0,
  };
  const docsCount = store.documents.filter((d) => d.userId === userId).length;
  const activeApiKeys = store.apiKeys.filter((k) => k.userId === userId && !k.revokedAt).length;
  const isPro = tier === "Pro" || tier === "Enterprise" || role === "ADMIN";

  return {
    plan: isPro ? tier : "Essentials",
    role,
    messagesUsed: u.messagesUsed,
    messagesLimit: isPro ? 500 : 10,
    analysisCreditsUsed: u.analysisCreditsUsed,
    analysisCreditsLimit: isPro ? 200 : 10,
    exportCreditsUsed: u.exportCreditsUsed,
    exportCreditsLimit: isPro ? 100 : 0,
    knowledgeBaseDocsCount: docsCount,
    knowledgeBaseDocsLimit: isPro ? 50 : 0,
    apiRequestsCount: u.apiRequestsCount,
    apiKeysCount: activeApiKeys,
    maxAreaSqKm: isPro ? 5000 : 1000,
    licenseStart: "2026-12-03",
    licenseEnd: "2026-12-17",
    storageMode: hasSupabaseBackend() ? "supabase" : "local",
  };
}
