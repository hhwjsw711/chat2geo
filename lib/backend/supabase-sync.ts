import { createClient as createSupabaseJsClient, type SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import type {
  AnalysisMapLayer,
  GeoRetinaReport,
  RichChatMessage,
} from "@/stores/use-chat-analysis-store";
import type {
  BackendAnalysisJob,
  BackendApiKey,
  BackendChatSession,
  BackendDocument,
  BackendDocumentChunk,
  BackendDocumentGroup,
  BackendIntegrationRecord,
  BackendMemory,
  BackendProject,
  BackendRoiGeometry,
  BackendTask,
  StorageRuntimeMode,
} from "./types";
import {
  cosineSimilarity,
  padEmbeddingToVectorDim,
} from "@/lib/ai/embeddings";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value?: string | null): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

interface ProbeCache {
  checkedAt: number;
  v2TablesReady: boolean;
  baseTablesReady: boolean;
}

const PROBE_TTL_MS = 60_000;
const globalSyncState = globalThis as unknown as {
  __chat2geoSupabaseProbe?: ProbeCache;
  __chat2geoPendingSyncs?: Set<Promise<void>>;
  __chat2geoServiceClient?: SupabaseClient | null;
  __chat2geoDocSyncQueues?: Map<string, Promise<void>>;
};

function getPendingSet(): Set<Promise<void>> {
  if (!globalSyncState.__chat2geoPendingSyncs) {
    globalSyncState.__chat2geoPendingSyncs = new Set();
  }
  return globalSyncState.__chat2geoPendingSyncs;
}

function enqueueDocSync(docId: string, fn: () => Promise<void>): Promise<void> {
  if (!globalSyncState.__chat2geoDocSyncQueues) {
    globalSyncState.__chat2geoDocSyncQueues = new Map();
  }
  const queues = globalSyncState.__chat2geoDocSyncQueues;
  const prev = queues.get(docId) ?? Promise.resolve();
  const next = prev.then(fn);
  const cleanup = next
    .catch(() => undefined)
    .finally(() => {
      if (queues.get(docId) === cleanup) {
        queues.delete(docId);
      }
    });
  queues.set(docId, cleanup);
  return next;
}

/**
 * Registers a write-through sync promise so serverless route handlers can
 * `await flushSupabaseSyncs()` before returning the HTTP Response.
 */
export function trackSync(task: Promise<void>): void {
  const set = getPendingSet();
  const wrapped = task
    .catch((err) => {
      console.warn("[chat2geo-supabase] sync error:", err instanceof Error ? err.message : String(err));
    })
    .finally(() => {
      set.delete(wrapped);
    });
  set.add(wrapped);
}

export async function flushSupabaseSyncs(timeoutMs = 4500): Promise<void> {
  const set = getPendingSet();
  if (set.size === 0) return;
  const snapshot = Array.from(set);
  await Promise.race([
    Promise.allSettled(snapshot),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

export function hasSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

function getServiceRoleClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  if (!globalSyncState.__chat2geoServiceClient) {
    globalSyncState.__chat2geoServiceClient = createSupabaseJsClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return globalSyncState.__chat2geoServiceClient;
}

function getAnonClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return createSupabaseJsClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function probeSupabaseSchema(): Promise<{
  v2TablesReady: boolean;
  baseTablesReady: boolean;
}> {
  if (!hasSupabaseEnv()) {
    return { v2TablesReady: false, baseTablesReady: false };
  }

  const cached = globalSyncState.__chat2geoSupabaseProbe;
  if (cached && Date.now() - cached.checkedAt < PROBE_TTL_MS) {
    return {
      v2TablesReady: cached.v2TablesReady,
      baseTablesReady: cached.baseTablesReady,
    };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const probeKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const headers = { apikey: probeKey, Authorization: `Bearer ${probeKey}` };

  const checkTable = async (table: string): Promise<boolean> => {
    try {
      const res = await fetch(`${url}/rest/v1/${table}?select=id&limit=1`, {
        headers,
        signal: AbortSignal.timeout(3000),
        cache: "no-store",
      });
      if (res.ok) return true;
      // On hardened schemas where `anon` table grants are revoked, PostgREST
      // resolves the table in the schema cache and PostgreSQL returns 42501
      // (insufficient_privilege) rather than 404 PGRST205 (table missing) or
      // invalid-API-key 401. Treat 42501 as proof the table exists.
      if (res.status === 401 || res.status === 403) {
        const body = (await res.json().catch(() => null)) as {
          code?: string;
        } | null;
        return body?.code === "42501";
      }
      return false;
    } catch {
      return false;
    }
  };

  const [baseTablesReady, v2TablesReady] = await Promise.all([
    checkTable("chats"),
    checkTable("projects"),
  ]);

  globalSyncState.__chat2geoSupabaseProbe = {
    checkedAt: Date.now(),
    v2TablesReady,
    baseTablesReady,
  };

  return { v2TablesReady, baseTablesReady };
}

export async function resolveStorageRuntimeMode(
  isEphemeralTmp: boolean
): Promise<StorageRuntimeMode> {
  if (hasSupabaseEnv()) {
    const probe = await probeSupabaseSchema();
    if (probe.v2TablesReady) return "supabase";
    if (probe.baseTablesReady) return "supabase-partial";
  }
  return isEphemeralTmp ? "ephemeral-tmp" : "local-json";
}

/**
 * Resolves a Supabase client authorized to act on behalf of `expectedUserId`:
 * 1. Authenticated cookie session client (preferred, respects RLS directly).
 * 2. Service-role client (for API-key & Cron contexts when SUPABASE_SERVICE_ROLE_KEY is set).
 */
async function getClientForUser(
  expectedUserId: string
): Promise<{ supabase: SupabaseClient; userId: string } | null> {
  if (!hasSupabaseEnv() || !isValidUuid(expectedUserId)) return null;

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (!error && user && user.id === expectedUserId) {
      return { supabase, userId: user.id };
    }
  } catch {
    // Request context may be outside cookies (API key / Cron)
  }

  const serviceClient = getServiceRoleClient();
  if (serviceClient) {
    return { supabase: serviceClient, userId: expectedUserId };
  }

  return null;
}

function logPgError(op: string, error: { message?: string; code?: string } | null): void {
  if (!error) return;
  console.warn(`[chat2geo-supabase] ${op} failed (${error.code ?? "PG"}): ${error.message ?? "unknown"}`);
}

// ============================================================================
// Write / Update / Delete Sync Functions (all PostgREST errors checked!)
// ============================================================================

export async function syncProjectToSupabase(project: BackendProject): Promise<void> {
  if (!isValidUuid(project.id) || !isValidUuid(project.userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getClientForUser(project.userId);
  if (!auth) return;

  const { error } = await auth.supabase.from("projects").upsert(
    {
      id: project.id,
      user_id: project.userId,
      name: project.name.slice(0, 255),
      description: project.description,
      icon: (project.icon ?? "folder").slice(0, 64),
      visibility: project.visibility,
      is_system_default: project.isSystemDefault,
      created_at: project.createdAt,
      updated_at: project.updatedAt,
    },
    { onConflict: "id" }
  );
  logPgError("upsert projects", error);
}

export async function deleteProjectInSupabase(
  userId: string,
  projectId: string
): Promise<void> {
  if (!isValidUuid(projectId) || !isValidUuid(userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getClientForUser(userId);
  if (!auth) return;

  const { error } = await auth.supabase
    .from("projects")
    .delete()
    .eq("id", projectId)
    .eq("user_id", userId);
  logPgError("delete projects", error);
}

export async function syncChatToSupabase(session: BackendChatSession): Promise<void> {
  if (!isValidUuid(session.id) || !isValidUuid(session.userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.baseTablesReady) return;
  const auth = await getClientForUser(session.userId);
  if (!auth) return;

  const baseRow: Record<string, unknown> = {
    id: session.id,
    userId: session.userId,
    chatTitle: session.title.slice(0, 255),
    createdAt: session.createdAt,
  };
  if (probe.v2TablesReady) {
    baseRow.project_id = isValidUuid(session.projectId) ? session.projectId : null;
    baseRow.updated_at = session.updatedAt;
    baseRow.metadata = {
      projectName: session.projectName,
      roiName: session.roiName ?? null,
      roiPolygon: session.roiPolygon ?? null,
      layers: session.layers.slice(0, 25),
      layerCount: session.layers.length,
    };
  }

  const { error } = await auth.supabase.from("chats").upsert(baseRow, { onConflict: "id" });
  logPgError("upsert chats", error);
}

export async function syncMessagesToSupabase(
  userId: string,
  chatId: string,
  messages: RichChatMessage[]
): Promise<void> {
  if (!isValidUuid(chatId) || !isValidUuid(userId) || messages.length === 0) return;
  const probe = await probeSupabaseSchema();
  if (!probe.baseTablesReady) return;
  const auth = await getClientForUser(userId);
  if (!auth) return;

  const rows = messages
    .filter((m) => isValidUuid(m.id))
    .map((m) => ({
      id: m.id,
      chatId,
      role: m.role,
      content: m.role === "user" ? { text: m.text ?? "" } : { text: m.introParagraph ?? m.text ?? "" },
      createdAt: m.createdAt,
      ...(probe.v2TablesReady ? { structured_payload: m } : {}),
    }));

  if (rows.length === 0) return;
  const { error } = await auth.supabase.from("messages").upsert(rows, { onConflict: "id" });
  logPgError("upsert messages", error);
}

export async function deleteChatInSupabase(
  userId: string,
  chatIds: string[]
): Promise<void> {
  const validIds = chatIds.filter((id) => isValidUuid(id));
  if (validIds.length === 0 || !isValidUuid(userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.baseTablesReady) return;
  const auth = await getClientForUser(userId);
  if (!auth) return;

  const { error } = await auth.supabase
    .from("chats")
    .delete()
    .in("id", validIds)
    .eq("userId", userId);
  logPgError("delete chats", error);
}

export async function deleteMessagesInSupabase(
  userId: string,
  chatId: string,
  messageIds: string[]
): Promise<void> {
  const validIds = messageIds.filter((id) => isValidUuid(id));
  if (validIds.length === 0 || !isValidUuid(chatId) || !isValidUuid(userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.baseTablesReady) return;
  const auth = await getClientForUser(userId);
  if (!auth) return;

  const { error } = await auth.supabase
    .from("messages")
    .delete()
    .eq("chatId", chatId)
    .in("id", validIds);
  logPgError("delete messages", error);
}

export async function syncReportToSupabase(
  userId: string,
  chatId: string | null,
  report: GeoRetinaReport,
  isPublic = false,
  shareToken: string | null = null
): Promise<void> {
  if (!isValidUuid(report.id) || !isValidUuid(userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getClientForUser(userId);
  if (!auth) return;

  const { error } = await auth.supabase.from("reports").upsert(
    {
      id: report.id,
      user_id: userId,
      chat_id: isValidUuid(chatId) ? chatId : null,
      slug: report.slug.slice(0, 255),
      category: report.category.slice(0, 255),
      title: report.title.slice(0, 255),
      subtitle: report.subtitle,
      payload: report,
      is_public: isPublic,
      share_token: shareToken,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  logPgError("upsert reports", error);
}

export async function getPublicReportFromSupabaseBySlug(
  slug: string,
  shareToken?: string | null
): Promise<GeoRetinaReport | null> {
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return null;

  // 1. Prefer SECURITY DEFINER RPC (supports both public reports and exact share_token)
  const anon = getAnonClient();
  if (anon) {
    try {
      const { data: rpcRows, error: rpcErr } = await anon.rpc("get_shared_report_by_slug", {
        p_slug: slug,
        p_share_token: shareToken ?? null,
      });
      if (!rpcErr && Array.isArray(rpcRows) && rpcRows[0]?.payload) {
        return rpcRows[0].payload as GeoRetinaReport;
      }
    } catch {
      // Fall through to direct RLS-enforced query if 003 migration not yet applied
    }
  }

  // 2. Fallback direct query (explicitly requires is_public = true unless signed-in owner)
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    let query = supabase.from("reports").select("payload, user_id, is_public");
    if (isValidUuid(slug)) {
      query = query.or(`slug.eq.${slug},id.eq.${slug}`);
    } else {
      query = query.eq("slug", slug);
    }
    if (!user) {
      query = query.eq("is_public", true);
    }

    const { data, error } = await query.order("updated_at", { ascending: false }).limit(1).maybeSingle();
    if (error || !data?.payload) return null;
    if (!data.is_public && data.user_id !== user?.id) return null;
    return data.payload as GeoRetinaReport;
  } catch {
    return null;
  }
}

export async function syncMemoryToSupabase(memory: BackendMemory): Promise<void> {
  if (!isValidUuid(memory.id) || !isValidUuid(memory.userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getClientForUser(memory.userId);
  if (!auth) return;

  const { error } = await auth.supabase.from("memories").upsert(
    {
      id: memory.id,
      user_id: memory.userId,
      content: memory.content,
      category: memory.category.slice(0, 64),
      source_chat_id: isValidUuid(memory.sourceChatId) ? memory.sourceChatId : null,
      created_at: memory.createdAt,
      updated_at: memory.updatedAt,
    },
    { onConflict: "id" }
  );
  logPgError("upsert memories", error);
}

export async function deleteMemoryInSupabase(
  userId: string,
  memoryId?: string
): Promise<void> {
  if (!isValidUuid(userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getClientForUser(userId);
  if (!auth) return;

  const query = auth.supabase.from("memories").delete().eq("user_id", userId);
  const { error } = memoryId && isValidUuid(memoryId) ? await query.eq("id", memoryId) : await query;
  logPgError("delete memories", error);
}

export async function syncRoiToSupabase(roi: BackendRoiGeometry): Promise<void> {
  if (!isValidUuid(roi.id) || !isValidUuid(roi.userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getClientForUser(roi.userId);
  if (!auth) return;

  const { error } = await auth.supabase.from("roi_geometries").upsert(
    {
      id: roi.id,
      user_id: roi.userId,
      chat_id: isValidUuid(roi.chatId) ? roi.chatId : null,
      name: roi.name.slice(0, 255),
      geometry: roi.geometry,
      area_sq_km: roi.areaSqKm,
      source: roi.source.slice(0, 64),
      created_at: roi.createdAt,
    },
    { onConflict: "id" }
  );
  logPgError("upsert roi_geometries", error);
}

export async function deleteRoiInSupabase(userId: string, roiId: string): Promise<void> {
  if (!isValidUuid(roiId) || !isValidUuid(userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getClientForUser(userId);
  if (!auth) return;

  const { error } = await auth.supabase
    .from("roi_geometries")
    .delete()
    .eq("id", roiId)
    .eq("user_id", userId);
  logPgError("delete roi_geometries", error);
}

export async function syncAnalysisJobToSupabase(job: BackendAnalysisJob): Promise<void> {
  if (!isValidUuid(job.id) || !isValidUuid(job.userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getClientForUser(job.userId);
  if (!auth) return;

  const { error } = await auth.supabase.from("analysis_jobs").upsert(
    {
      id: job.id,
      user_id: job.userId,
      chat_id: isValidUuid(job.chatId) ? job.chatId : null,
      analysis_type: job.analysisType.slice(0, 128),
      title: job.title.slice(0, 255),
      status: job.status.slice(0, 32),
      progress: job.progress,
      engine: job.engine.slice(0, 64),
      params: job.params ?? {},
      stats: job.stats ?? null,
      layer_data: job.layerData ?? null,
      report_id: isValidUuid(job.reportId) ? job.reportId : null,
      error_message: job.errorMessage ?? null,
      created_at: job.createdAt,
      completed_at: job.completedAt ?? null,
    },
    { onConflict: "id" }
  );
  logPgError("upsert analysis_jobs", error);
}

export async function syncTaskToSupabase(task: BackendTask): Promise<void> {
  if (!isValidUuid(task.id) || !isValidUuid(task.userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getClientForUser(task.userId);
  if (!auth) return;

  const payload: Record<string, unknown> = {
    id: task.id,
    user_id: task.userId,
    project_id: isValidUuid(task.projectId) ? task.projectId : null,
    title: task.title.slice(0, 255),
    prompt: task.prompt,
    analysis_type: task.analysisType.slice(0, 128),
    location: task.location.slice(0, 255),
    kind: task.kind,
    cron_expression: task.cronExpression ?? null,
    status: task.status,
    outcome: task.outcome ?? null,
    last_run_at: task.lastRunAt ?? null,
    next_run_at: task.nextRunAt ?? null,
    last_result_summary: task.lastResultSummary ?? null,
    last_job_id: isValidUuid(task.lastJobId) ? task.lastJobId : null,
    created_at: task.createdAt,
    project_name: task.projectName ?? null,
    duration_seconds: task.durationSeconds ?? null,
    last_chat_id: isValidUuid(task.lastChatId) ? task.lastChatId : null,
  };

  const { error } = await auth.supabase
    .from("scheduled_tasks")
    .upsert(payload, { onConflict: "id" });

  // Graceful fallback if 003 migration columns aren't applied yet
  if (error?.code === "PGRST204") {
    delete payload.project_name;
    delete payload.duration_seconds;
    delete payload.last_chat_id;
    const retry = await auth.supabase
      .from("scheduled_tasks")
      .upsert(payload, { onConflict: "id" });
    logPgError("upsert scheduled_tasks (v2 fallback)", retry.error);
    return;
  }
  logPgError("upsert scheduled_tasks", error);
}

export async function deleteTaskInSupabase(userId: string, taskId: string): Promise<void> {
  if (!isValidUuid(taskId) || !isValidUuid(userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getClientForUser(userId);
  if (!auth) return;

  const { error } = await auth.supabase
    .from("scheduled_tasks")
    .delete()
    .eq("id", taskId)
    .eq("user_id", userId);
  logPgError("delete scheduled_tasks", error);
}

export async function syncApiKeyToSupabase(key: BackendApiKey): Promise<void> {
  if (!isValidUuid(key.id) || !isValidUuid(key.userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getClientForUser(key.userId);
  if (!auth) return;

  const payload: Record<string, unknown> = {
    id: key.id,
    user_id: key.userId,
    name: key.name.slice(0, 255),
    key_prefix: key.keyPrefix.slice(0, 32),
    key_hash: key.keyHash,
    scopes: key.scopes,
    request_count: key.requestCount,
    last_used_at: key.lastUsedAt ?? null,
    revoked_at: key.revokedAt ?? null,
    created_at: key.createdAt,
    expires_at: key.expiresAt ?? null,
    owner_role: key.ownerRole ?? "USER",
    owner_tier: key.ownerTier ?? "Essentials",
  };

  const { error } = await auth.supabase.from("api_keys").upsert(payload, { onConflict: "id" });
  if (error?.code === "PGRST204") {
    delete payload.expires_at;
    delete payload.owner_role;
    delete payload.owner_tier;
    const retry = await auth.supabase.from("api_keys").upsert(payload, { onConflict: "id" });
    logPgError("upsert api_keys (v2 fallback)", retry.error);
    return;
  }
  logPgError("upsert api_keys", error);
}

/**
 * Verifies an API key SHA-256 hash directly against Supabase across serverless instances.
 * Uses the `verify_api_key_hash` SECURITY DEFINER RPC (from 003 migration), with
 * service-role fallback if available.
 */
export async function verifyApiKeyHashInSupabase(
  keyHash: string
): Promise<BackendApiKey | null> {
  if (!hasSupabaseEnv() || keyHash.length !== 64) return null;

  const anon = getAnonClient();
  if (anon) {
    try {
      const { data, error } = await anon.rpc("verify_api_key_hash", {
        p_key_hash: keyHash,
      });
      if (!error && Array.isArray(data) && data[0]) {
        const row = data[0] as Record<string, unknown>;
        return {
          id: String(row.id),
          userId: String(row.user_id),
          name: String(row.name ?? "API Key"),
          keyPrefix: String(row.key_prefix ?? "grai_"),
          keyHash,
          scopes: Array.isArray(row.scopes) ? row.scopes.map(String) : [],
          requestCount: Number(row.request_count ?? 1),
          lastUsedAt: row.last_used_at ? String(row.last_used_at) : new Date().toISOString(),
          revokedAt: null,
          expiresAt: row.expires_at ? String(row.expires_at) : null,
          createdAt: row.created_at ? String(row.created_at) : new Date().toISOString(),
          ownerRole: (row.owner_role as BackendApiKey["ownerRole"]) ?? "USER",
          ownerTier: (row.owner_tier as BackendApiKey["ownerTier"]) ?? "Essentials",
        };
      }
    } catch {
      // Fall through to service-role client
    }
  }

  const service = getServiceRoleClient();
  if (!service) return null;
  try {
    const { data, error } = await service
      .from("api_keys")
      .select("*")
      .eq("key_hash", keyHash)
      .is("revoked_at", null)
      .maybeSingle();
    if (error || !data) return null;
    if (data.expires_at && new Date(data.expires_at).getTime() <= Date.now()) {
      return null;
    }
    const nextCount = Number(data.request_count ?? 0) + 1;
    const nowIso = new Date().toISOString();
    await service
      .from("api_keys")
      .update({ request_count: nextCount, last_used_at: nowIso })
      .eq("id", data.id);
    return {
      id: String(data.id),
      userId: String(data.user_id),
      name: String(data.name ?? "API Key"),
      keyPrefix: String(data.key_prefix ?? "grai_"),
      keyHash,
      scopes: Array.isArray(data.scopes) ? data.scopes.map(String) : [],
      requestCount: nextCount,
      lastUsedAt: nowIso,
      revokedAt: null,
      expiresAt: data.expires_at ? String(data.expires_at) : null,
      createdAt: String(data.created_at),
      ownerRole: (data.owner_role as BackendApiKey["ownerRole"]) ?? "USER",
      ownerTier: (data.owner_tier as BackendApiKey["ownerTier"]) ?? "Essentials",
    };
  } catch {
    return null;
  }
}

export async function syncDocumentGroupToSupabase(
  group: BackendDocumentGroup
): Promise<void> {
  if (!isValidUuid(group.id) || !isValidUuid(group.userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getClientForUser(group.userId);
  if (!auth) return;

  const { error } = await auth.supabase.from("document_groups").upsert(
    {
      id: group.id,
      user_id: group.userId,
      name: group.name.slice(0, 255),
      created_at: group.createdAt,
    },
    { onConflict: "id" }
  );
  logPgError("upsert document_groups", error);
}

export async function deleteDocumentGroupInSupabase(
  userId: string,
  groupId: string
): Promise<void> {
  if (!isValidUuid(groupId) || !isValidUuid(userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getClientForUser(userId);
  if (!auth) return;

  // Clear folder_id on orphaned documents first so they stay ungrouped in DB
  const { error: orphanErr } = await auth.supabase
    .from("document_files")
    .update({ folder_id: null, updated_at: new Date().toISOString() })
    .eq("owner", userId)
    .eq("folder_id", groupId);
  logPgError("clear orphaned document_files folder_id", orphanErr);

  const { error } = await auth.supabase
    .from("document_groups")
    .delete()
    .eq("id", groupId)
    .eq("user_id", userId);
  logPgError("delete document_groups", error);
}

function parsePgVector(raw: unknown): number[] | null {
  if (Array.isArray(raw)) {
    const nums = raw.map(Number);
    return nums.every(Number.isFinite) ? nums : null;
  }
  if (typeof raw === "string" && raw.startsWith("[") && raw.endsWith("]")) {
    const parts = raw.slice(1, -1).split(",");
    if (parts.length === 0) return null;
    const nums = new Array<number>(parts.length);
    for (let i = 0; i < parts.length; i++) {
      const n = Number(parts[i]);
      if (!Number.isFinite(n)) return null;
      nums[i] = n;
    }
    return nums;
  }
  return null;
}

async function syncDocumentEmbeddingsToSupabase(
  supabase: SupabaseClient,
  fileId: number,
  doc: BackendDocument
): Promise<void> {
  const embeddedChunks = doc.chunks.filter(
    (c) => Array.isArray(c.embedding) && c.embedding.length > 0
  );
  if (embeddedChunks.length === 0) return;

  // Replace existing embeddings for this document file cleanly
  const { error: delErr } = await supabase
    .from("embeddings")
    .delete()
    .eq("file_id", fileId);
  if (delErr) {
    logPgError("delete embeddings", delErr);
    return;
  }

  const rows = embeddedChunks.slice(0, 80).map((chunk) => ({
    file_id: fileId,
    content: chunk.content.slice(0, 8000),
    metadata: {
      userId: doc.userId,
      documentId: doc.id,
      documentName: doc.name,
      chunkIndex: chunk.index,
      page: chunk.page,
      model: chunk.embeddingModel ?? null,
      nativeDim: chunk.embedding!.length,
    },
    embedding: `[${padEmbeddingToVectorDim(chunk.embedding!, 3072).join(",")}]`,
  }));

  const { error: insErr } = await supabase.from("embeddings").insert(rows);
  logPgError("insert embeddings", insErr);
}

/**
 * Queries Supabase `public.embeddings` scoped strictly to files owned by `userId`
 * using PostgreSQL pgvector similarity ordering (`search_documents_by_similarity`),
 * filtered to `expectedModel`, and resolving live filenames from `document_files`.
 */
export async function searchEmbeddingsInSupabase(
  userId: string,
  queryVector: number[],
  limit = 10,
  expectedModel?: string,
  liveDocNames?: Map<string, string>
): Promise<
  Array<{
    documentId: string;
    documentName: string;
    page: number;
    chunkIndex: number;
    snippet: string;
    similarity: number;
  }>
> {
  if (!isValidUuid(userId) || queryVector.length === 0) return [];
  const probe = await probeSupabaseSchema();
  if (!probe.baseTablesReady) return [];
  const auth = await getClientForUser(userId);
  if (!auth) return [];

  // Resolve authoritative live filenames (tiny metadata-only query when caller didn't supply hydrated map)
  let docNameById = liveDocNames;
  let fileMap: Map<number, { documentId: string; documentName: string }> | null = null;

  const ensureFileMap = async (): Promise<
    Map<number, { documentId: string; documentName: string }>
  > => {
    if (fileMap) return fileMap;
    fileMap = new Map();
    const { data: files, error: filesErr } = await auth.supabase
      .from("document_files")
      .select("id, external_id, name")
      .eq("owner", userId);
    if (filesErr || !files) return fileMap;
    const resolvedNames = new Map<string, string>();
    for (const f of files) {
      const numId = Number(f.id);
      if (!Number.isFinite(numId)) continue;
      const docId = f.external_id ? String(f.external_id) : `doc-pg-${numId}`;
      const liveName = String(f.name ?? "Document");
      fileMap.set(numId, { documentId: docId, documentName: liveName });
      resolvedNames.set(docId, liveName);
      resolvedNames.set(String(numId), liveName);
    }
    if (!docNameById) {
      docNameById = resolvedNames;
    }
    return fileMap;
  };

  if (!docNameById) {
    const loaded = await ensureFileMap();
    if (loaded.size === 0) return [];
  } else if (docNameById.size === 0) {
    return [];
  }

  const paddedQuery = padEmbeddingToVectorDim(queryVector, 3072);
  const queryVectorLiteral = `[${paddedQuery.join(",")}]`;
  const metadataFilter = expectedModel ? { model: expectedModel } : {};

  // 1. Primary path: native PostgreSQL pgvector `<=>` ranking across all user chunks
  const { data: rpcRows, error: rpcErr } = await auth.supabase.rpc(
    "search_documents_by_similarity",
    {
      query_embedding: queryVectorLiteral,
      match_count: limit,
      owner_uuid: userId,
      metadata_filter: metadataFilter,
    }
  );

  if (!rpcErr && Array.isArray(rpcRows)) {
    const matches: Array<{
      documentId: string;
      documentName: string;
      page: number;
      chunkIndex: number;
      snippet: string;
      similarity: number;
    }> = [];

    for (const row of rpcRows as Array<{
      id: number;
      content: string | null;
      metadata: Record<string, unknown> | null;
    }>) {
      const meta = (row.metadata ?? {}) as Record<string, unknown>;
      if (expectedModel && meta.model !== expectedModel) continue;
      const sim = Number(meta.similarity);
      if (!Number.isFinite(sim) || sim <= 0) continue;
      const documentId =
        typeof meta.documentId === "string" ? meta.documentId : String(row.id);
      const liveName = docNameById?.get(documentId);
      matches.push({
        documentId,
        documentName:
          liveName ??
          (typeof meta.documentName === "string"
            ? meta.documentName
            : "Document"),
        page: Number(meta.page) || 1,
        chunkIndex: Number(meta.chunkIndex) || 0,
        snippet: String(row.content ?? "").slice(0, 420),
        similarity: sim,
      });
    }
    return matches.sort((a, b) => b.similarity - a.similarity).slice(0, limit);
  }

  // 2. Fallback path if pgvector RPC is unavailable on an unmigrated DB:
  //    ordered pagination filtered by model so chunks past row 400 are never dropped.
  logPgError("rpc search_documents_by_similarity", rpcErr);
  const files = await ensureFileMap();
  const fileIds = Array.from(files.keys());
  if (fileIds.length === 0) return [];

  const scored: Array<{
    documentId: string;
    documentName: string;
    page: number;
    chunkIndex: number;
    snippet: string;
    similarity: number;
  }> = [];

  const PAGE_SIZE = 200;
  const MAX_SCAN_ROWS = 10_000;
  for (let offset = 0; offset < MAX_SCAN_ROWS; offset += PAGE_SIZE) {
    let q = auth.supabase
      .from("embeddings")
      .select("id, file_id, content, metadata, embedding")
      .in("file_id", fileIds)
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (expectedModel) {
      q = q.contains("metadata", { model: expectedModel });
    }
    const { data: rows, error: embErr } = await q;
    if (embErr || !rows || rows.length === 0) break;

    for (const row of rows) {
      const meta = (row.metadata ?? {}) as Record<string, unknown>;
      if (expectedModel && meta.model !== expectedModel) continue;
      const vec = parsePgVector(row.embedding);
      if (!vec) continue;
      const sim = cosineSimilarity(paddedQuery, vec);
      if (sim <= 0) continue;
      const fileInfo = files.get(Number(row.file_id));
      const documentId =
        typeof meta.documentId === "string"
          ? meta.documentId
          : fileInfo?.documentId ?? `doc-pg-${String(row.file_id)}`;
      scored.push({
        documentId,
        documentName:
          fileInfo?.documentName ??
          docNameById?.get(documentId) ??
          (typeof meta.documentName === "string"
            ? meta.documentName
            : "Document"),
        page: Number(meta.page) || 1,
        chunkIndex: Number(meta.chunkIndex) || 0,
        snippet: String(row.content ?? "").slice(0, 420),
        similarity: sim,
      });
    }

    if (rows.length < PAGE_SIZE) break;
  }

  return scored.sort((a, b) => b.similarity - a.similarity).slice(0, limit);
}

/**
 * Syncs to `document_files` using the REAL schema.sql columns:
 * (name, owner, number_of_pages, file_path, folder_id, mime_type, content_text, updated_at)
 * plus optional v3 columns (external_id, file_type, size_bytes, owner_name, chunks).
 * Never sends UUID into bigint IDENTITY `id`!
 * Also syncs dense chunk vectors into `public.embeddings` when present.
 * Serialized per document ID on an immutable snapshot to prevent concurrent races.
 */
export async function syncDocumentToSupabase(doc: BackendDocument): Promise<void> {
  if (!isValidUuid(doc.userId)) return;
  const snapshot: BackendDocument = {
    ...doc,
    chunks: doc.chunks.map((c) => ({
      ...c,
      ...(c.embedding ? { embedding: [...c.embedding] } : {}),
    })),
  };

  return enqueueDocSync(snapshot.id, async () => {
    const probe = await probeSupabaseSchema();
    if (!probe.baseTablesReady) return;
    const auth = await getClientForUser(snapshot.userId);
    if (!auth) return;

    const compactChunks = snapshot.chunks.slice(0, 80).map((c) => ({
      index: c.index,
      page: c.page,
      content: c.content,
      ...(c.embeddingModel ? { embeddingModel: c.embeddingModel } : {}),
    }));

    const filePath = `kb/${snapshot.userId}/${snapshot.id}/${snapshot.name}`;
    const payload: Record<string, unknown> = {
      name: snapshot.name,
      owner: snapshot.userId,
      number_of_pages: snapshot.pages,
      file_path: filePath,
      folder_id: snapshot.groupId ?? null,
      ...(probe.v2TablesReady
        ? {
            mime_type: snapshot.mimeType.slice(0, 128),
            content_text: snapshot.contentText.slice(0, 100_000),
            updated_at: snapshot.updatedAt,
            external_id: isValidUuid(snapshot.id) ? snapshot.id : null,
            file_type: snapshot.type.slice(0, 32),
            size_bytes: snapshot.sizeBytes,
            owner_name: snapshot.ownerName.slice(0, 255),
            chunks: compactChunks,
          }
        : {}),
    };

    // If updating an existing doc (e.g. rename, group move, or embedding attachment), update in-place by external_id first
    if (probe.v2TablesReady && isValidUuid(snapshot.id)) {
      const { data: updatedRows, error: updateErr } = await auth.supabase
        .from("document_files")
        .update(payload)
        .eq("owner", snapshot.userId)
        .eq("external_id", snapshot.id)
        .select("id");
      if (!updateErr && Array.isArray(updatedRows) && updatedRows.length > 0) {
        const fileId = Number(updatedRows[0]?.id);
        if (Number.isFinite(fileId)) {
          await syncDocumentEmbeddingsToSupabase(auth.supabase, fileId, snapshot);
        }
        return;
      }
    }

    // Upsert on unique file_path (avoids colliding on duplicate filenames)
    let { data: upsertedRows, error } = await auth.supabase
      .from("document_files")
      .upsert(payload, { onConflict: "file_path" })
      .select("id");

    if (error?.code === "PGRST204") {
      delete payload.external_id;
      delete payload.file_type;
      delete payload.size_bytes;
      delete payload.owner_name;
      delete payload.chunks;
      const retry = await auth.supabase
        .from("document_files")
        .upsert(payload, { onConflict: "file_path" })
        .select("id");
      upsertedRows = retry.data;
      error = retry.error;
    }
    logPgError("upsert document_files", error);

    const fileId = Number(upsertedRows?.[0]?.id);
    if (!error && Number.isFinite(fileId)) {
      await syncDocumentEmbeddingsToSupabase(auth.supabase, fileId, snapshot);
    }
  });
}

export async function deleteDocumentInSupabase(
  userId: string,
  docId: string,
  docName?: string
): Promise<void> {
  if (!isValidUuid(userId)) return;
  return enqueueDocSync(docId, async () => {
    const probe = await probeSupabaseSchema();
    if (!probe.baseTablesReady) return;
    const auth = await getClientForUser(userId);
    if (!auth) return;

    // 1. Delete by external_id if valid UUID
    if (probe.v2TablesReady && isValidUuid(docId)) {
      const byExt = await auth.supabase
        .from("document_files")
        .delete()
        .eq("owner", userId)
        .eq("external_id", docId);
      if (!byExt.error) {
        // Also clean up any legacy row matching file_path prefix
        await auth.supabase
          .from("document_files")
          .delete()
          .eq("owner", userId)
          .like("file_path", `kb/${userId}/${docId}/%`);
        return;
      }
    }

    // 2. Fallback: file_path prefix
    const filePathPrefix = `kb/${userId}/${docId}/%`;
    let res = await auth.supabase
      .from("document_files")
      .delete()
      .eq("owner", userId)
      .like("file_path", filePathPrefix);

    if (res.error && docName) {
      res = await auth.supabase
        .from("document_files")
        .delete()
        .eq("owner", userId)
        .eq("name", docName);
    }
    logPgError("delete document_files", res.error);
  });
}

export async function syncIntegrationToSupabase(
  userId: string,
  record: BackendIntegrationRecord
): Promise<void> {
  if (!isValidUuid(userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getClientForUser(userId);
  if (!auth) return;

  const { error } = await auth.supabase.from("user_integrations").upsert(
    {
      user_id: userId,
      provider: record.provider,
      status: record.connected ? "connected" : "disconnected",
      account_label: record.accountLabel ?? null,
      connected_at: record.connectedAt ?? null,
      updated_at: record.updatedAt,
    },
    { onConflict: "user_id,provider" }
  );
  logPgError("upsert user_integrations", error);
}

export async function syncUsageDeltaToSupabase(
  userId: string,
  delta: {
    messages?: number;
    analysisCredits?: number;
    exportCredits?: number;
    apiRequests?: number;
    docs?: number;
  }
): Promise<void> {
  if (!isValidUuid(userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.baseTablesReady) return;
  const auth = await getClientForUser(userId);
  if (!auth) return;

  const { data: current } = await auth.supabase
    .from("user_usage")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  const nextRequests = (Number(current?.requests_count ?? 0)) + (delta.messages ?? 0);
  const nextDocs = Math.max(
    0,
    Number(current?.knowledge_base_docs_count ?? 0) + (delta.docs ?? 0)
  );
  const nextCredits =
    Number(current?.analysis_credits_used ?? 0) + (delta.analysisCredits ?? 0);
  const nextExports =
    Number(current?.export_credits_used ?? 0) + (delta.exportCredits ?? 0);
  const nextApiReqs =
    Number(current?.api_requests_count ?? 0) + (delta.apiRequests ?? 0);

  const payload: Record<string, unknown> = {
    user_id: userId,
    requests_count: nextRequests,
    knowledge_base_docs_count: nextDocs,
    analysis_credits_used: nextCredits,
    export_credits_used: nextExports,
    api_requests_count: nextApiReqs,
    updated_at: new Date().toISOString(),
  };

  const { error } = await auth.supabase
    .from("user_usage")
    .upsert(payload, { onConflict: "user_id" });

  if (error?.code === "PGRST204") {
    delete payload.analysis_credits_used;
    delete payload.export_credits_used;
    delete payload.api_requests_count;
    const retry = await auth.supabase
      .from("user_usage")
      .upsert(payload, { onConflict: "user_id" });
    logPgError("upsert user_usage (base fallback)", retry.error);
    return;
  }
  logPgError("upsert user_usage", error);
}

export async function syncBillingToSupabase(
  userId: string,
  billing: {
    planOverride?: "Trial" | "Essentials" | "Pro" | "Enterprise";
    bonusAnalysisCredits?: number;
  }
): Promise<void> {
  if (!isValidUuid(userId)) return;
  const probe = await probeSupabaseSchema();
  if (!probe.baseTablesReady) return;
  const auth = await getClientForUser(userId);
  if (!auth) return;

  const { data: current } = await auth.supabase
    .from("user_usage")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  const payload: Record<string, unknown> = {
    user_id: userId,
    requests_count: Number(current?.requests_count ?? 0),
    knowledge_base_docs_count: Number(current?.knowledge_base_docs_count ?? 0),
    analysis_credits_used: Number(current?.analysis_credits_used ?? 0),
    export_credits_used: Number(current?.export_credits_used ?? 0),
    api_requests_count: Number(current?.api_requests_count ?? 0),
    plan_override:
      billing.planOverride !== undefined
        ? billing.planOverride
        : (current?.plan_override ?? null),
    bonus_analysis_credits:
      typeof billing.bonusAnalysisCredits === "number"
        ? billing.bonusAnalysisCredits
        : Number(current?.bonus_analysis_credits ?? 0),
    updated_at: new Date().toISOString(),
  };

  const { error } = await auth.supabase
    .from("user_usage")
    .upsert(payload, { onConflict: "user_id" });

  if (error?.code === "PGRST204") {
    // 004 migration not yet applied; silently skip billing columns
    return;
  }
  logPgError("upsert user_usage billing", error);
}

/**
 * Fetches due scheduled tasks directly from Supabase using the service-role client
 * so Vercel Cron executes reliably on cold starts across serverless instances.
 */
export async function fetchAllDueScheduledTasksFromSupabase(
  nowIso: string,
  limit = 10
): Promise<BackendTask[]> {
  const service = getServiceRoleClient();
  if (!service) return [];
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return [];

  const { data, error } = await service
    .from("scheduled_tasks")
    .select("*")
    .eq("kind", "schedule")
    .eq("status", "active")
    .lte("next_run_at", nowIso)
    .order("next_run_at", { ascending: true })
    .limit(limit);

  if (error) {
    logPgError("select due scheduled_tasks", error);
    return [];
  }

  return (data ?? []).map((t) => ({
    id: String(t.id),
    userId: String(t.user_id),
    projectId: t.project_id ? String(t.project_id) : null,
    projectName: t.project_name ? String(t.project_name) : null,
    title: String(t.title),
    prompt: String(t.prompt),
    analysisType: String(t.analysis_type ?? "lulc_dynamic_world"),
    location: String(t.location ?? ""),
    kind: "schedule" as const,
    cronExpression: t.cron_expression ? String(t.cron_expression) : null,
    status: (t.status as BackendTask["status"]) ?? "active",
    outcome: (t.outcome as BackendTask["outcome"]) ?? null,
    durationSeconds:
      typeof t.duration_seconds === "number" ? t.duration_seconds : null,
    lastRunAt: t.last_run_at ? String(t.last_run_at) : null,
    nextRunAt: t.next_run_at ? String(t.next_run_at) : null,
    lastResultSummary: t.last_result_summary ? String(t.last_result_summary) : null,
    lastJobId: t.last_job_id ? String(t.last_job_id) : null,
    lastChatId: t.last_chat_id ? String(t.last_chat_id) : null,
    createdAt: String(t.created_at),
  }));
}

export async function fetchUserRoleFromSupabase(userId: string): Promise<{
  role: "ADMIN" | "USER" | "TRIAL" | "VIEWER";
  tier: "Essentials" | "Pro" | "Enterprise";
  licenseStart?: string;
  licenseEnd?: string;
} | null> {
  if (!isValidUuid(userId)) return null;
  const service = getServiceRoleClient();
  if (!service) return null;

  const { data, error } = await service
    .from("user_roles")
    .select("role, subscription_tier, license_start, license_end")
    .eq("id", userId)
    .maybeSingle();

  if (error || !data) return null;
  const rawRole = String(data.role ?? "USER").toUpperCase();
  const role: "ADMIN" | "USER" | "TRIAL" | "VIEWER" =
    rawRole === "ADMIN" || rawRole === "TRIAL" || rawRole === "VIEWER"
      ? rawRole
      : "USER";
  const rawTier = String(data.subscription_tier ?? "Essentials");
  const tier: "Essentials" | "Pro" | "Enterprise" =
    rawTier === "Enterprise" || rawTier === "Pro" ? rawTier : "Essentials";

  return {
    role,
    tier,
    licenseStart: data.license_start ? String(data.license_start) : undefined,
    licenseEnd: data.license_end ? String(data.license_end) : undefined,
  };
}

// ============================================================================
// Full Per-User Cold-Start Hydration from Supabase
// ============================================================================

export interface HydratedUserData {
  ok: {
    projects: boolean;
    chats: boolean;
    memories: boolean;
    roiGeometries: boolean;
    analysisJobs: boolean;
    reports: boolean;
    tasks: boolean;
    apiKeys: boolean;
    documentGroups: boolean;
    documents: boolean;
    integrations: boolean;
    usage: boolean;
  };
  projects: BackendProject[];
  chats: BackendChatSession[];
  memories: BackendMemory[];
  roiGeometries: BackendRoiGeometry[];
  analysisJobs: BackendAnalysisJob[];
  reports: Array<{
    userId: string;
    chatId: string | null;
    isPublic: boolean;
    shareToken: string | null;
    report: GeoRetinaReport;
  }>;
  tasks: BackendTask[];
  apiKeys: BackendApiKey[];
  documentGroups: BackendDocumentGroup[];
  documents: BackendDocument[];
  integrations: BackendIntegrationRecord[];
  usage: {
    messagesUsed: number;
    analysisCreditsUsed: number;
    exportCreditsUsed: number;
    apiRequestsCount: number;
    planOverride?: "Trial" | "Essentials" | "Pro" | "Enterprise";
    bonusAnalysisCredits?: number;
  } | null;
}

export async function fetchUserDataFromSupabase(
  userId: string
): Promise<HydratedUserData | null> {
  if (!isValidUuid(userId)) return null;
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return null;
  const auth = await getClientForUser(userId);
  if (!auth) return null;

  const sb = auth.supabase;

  const [
    projectsRes,
    chatsRes,
    memoriesRes,
    roisRes,
    jobsRes,
    reportsRes,
    tasksRes,
    keysRes,
    groupsRes,
    docsRes,
    integrationsRes,
    usageRes,
  ] = await Promise.all([
    sb.from("projects").select("*").eq("user_id", userId).order("updated_at", { ascending: false }),
    sb.from("chats").select("*").eq("userId", userId).order("createdAt", { ascending: false }),
    sb.from("memories").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    sb.from("roi_geometries").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    sb.from("analysis_jobs").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(100),
    sb.from("reports").select("*").eq("user_id", userId).order("updated_at", { ascending: false }).limit(100),
    sb.from("scheduled_tasks").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    sb.from("api_keys").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    sb.from("document_groups").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    sb.from("document_files").select("*").eq("owner", userId).order("created_at", { ascending: false }),
    sb.from("user_integrations").select("*").eq("user_id", userId),
    sb.from("user_usage").select("*").eq("user_id", userId).maybeSingle(),
  ]);

  const projects: BackendProject[] = (projectsRes.data ?? []).map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    name: String(r.name ?? "Project"),
    description: String(r.description ?? ""),
    icon: r.icon ? String(r.icon) : "folder",
    visibility: r.visibility === "shared" ? "shared" : "private",
    isSystemDefault: Boolean(r.is_system_default),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at ?? r.created_at),
  }));

  const projectNameMap = new Map(projects.map((p) => [p.id, p.name]));

  const chatRows = chatsRes.data ?? [];
  const chatIds = chatRows.map((c) => String(c.id)).filter(isValidUuid);
  const messagesByChat = new Map<string, RichChatMessage[]>();

  if (chatIds.length > 0) {
    const { data: msgRows } = await sb
      .from("messages")
      .select("*")
      .in("chatId", chatIds)
      .order("createdAt", { ascending: true });
    for (const m of msgRows ?? []) {
      const cid = String(m.chatId);
      const list = messagesByChat.get(cid) ?? [];
      if (m.structured_payload && typeof m.structured_payload === "object") {
        list.push(m.structured_payload as RichChatMessage);
      } else {
        const text =
          typeof m.content === "string"
            ? m.content
            : typeof m.content?.text === "string"
              ? m.content.text
              : JSON.stringify(m.content ?? "");
        const createdAtIso = String(m.createdAt ?? new Date().toISOString());
        const dt = new Date(createdAtIso);
        const clock = Number.isNaN(dt.getTime())
          ? ""
          : `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
        list.push({
          id: String(m.id),
          role: m.role === "user" ? "user" : "assistant",
          timestamp: clock,
          text: m.role === "user" ? text : "",
          introParagraph: m.role !== "user" ? text : undefined,
          createdAt: createdAtIso,
        });
      }
      messagesByChat.set(cid, list);
    }
  }

  const reports = (reportsRes.data ?? [])
    .filter((r) => r.payload && typeof r.payload === "object")
    .map((r) => ({
      userId: String(r.user_id),
      chatId: r.chat_id ? String(r.chat_id) : null,
      isPublic: Boolean(r.is_public),
      shareToken: r.share_token ? String(r.share_token) : null,
      report: r.payload as GeoRetinaReport,
    }));

  const reportsByChat = new Map<string, GeoRetinaReport[]>();
  for (const r of reports) {
    if (r.chatId) {
      const list = reportsByChat.get(r.chatId) ?? [];
      list.push(r.report);
      reportsByChat.set(r.chatId, list);
    }
  }

  const chats: BackendChatSession[] = chatRows.map((c) => {
    const cid = String(c.id);
    const meta = (c.metadata && typeof c.metadata === "object" ? c.metadata : {}) as Record<
      string,
      unknown
    >;
    const pid = c.project_id ? String(c.project_id) : projects[0]?.id ?? "";
    return {
      id: cid,
      userId: String(c.userId),
      projectId: pid,
      projectName:
        projectNameMap.get(pid) ||
        (typeof meta.projectName === "string" && meta.projectName) ||
        "My Project",
      title: String(c.chatTitle ?? "Untitled Chat"),
      roiName: typeof meta.roiName === "string" ? meta.roiName : undefined,
      roiPolygon: (meta.roiPolygon as GeoJSON.Polygon | GeoJSON.MultiPolygon | undefined) ?? undefined,
      messages: messagesByChat.get(cid) ?? [],
      layers: Array.isArray(meta.layers) ? (meta.layers as AnalysisMapLayer[]) : [],
      reports: reportsByChat.get(cid) ?? [],
      createdAt: String(c.createdAt),
      updatedAt: String(c.updated_at ?? c.createdAt),
    };
  });

  const memories: BackendMemory[] = (memoriesRes.data ?? []).map((m) => ({
    id: String(m.id),
    userId: String(m.user_id),
    content: String(m.content),
    category: String(m.category ?? "general"),
    sourceChatId: m.source_chat_id ? String(m.source_chat_id) : null,
    createdAt: String(m.created_at),
    updatedAt: String(m.updated_at ?? m.created_at),
  }));

  const roiGeometries: BackendRoiGeometry[] = (roisRes.data ?? []).map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    chatId: r.chat_id ? String(r.chat_id) : null,
    name: String(r.name),
    geometry: r.geometry as GeoJSON.Geometry,
    areaSqKm: Number(r.area_sq_km ?? 0),
    source: (r.source as BackendRoiGeometry["source"]) ?? "drawn",
    createdAt: String(r.created_at),
  }));

  const analysisJobs: BackendAnalysisJob[] = (jobsRes.data ?? []).map((j) => ({
    id: String(j.id),
    userId: String(j.user_id),
    chatId: j.chat_id ? String(j.chat_id) : null,
    analysisType: String(j.analysis_type),
    title: String(j.title),
    status: (j.status as BackendAnalysisJob["status"]) ?? "succeeded",
    progress: Number(j.progress ?? 100),
    engine: (j.engine as BackendAnalysisJob["engine"]) ?? "gee",
    params: (j.params as Record<string, unknown>) ?? {},
    stats: (j.stats as BackendAnalysisJob["stats"]) ?? undefined,
    layerData: (j.layer_data as AnalysisMapLayer | undefined) ?? undefined,
    reportId: j.report_id ? String(j.report_id) : undefined,
    errorMessage: j.error_message ? String(j.error_message) : undefined,
    createdAt: String(j.created_at),
    completedAt: j.completed_at ? String(j.completed_at) : undefined,
  }));

  const tasks: BackendTask[] = (tasksRes.data ?? []).map((t) => ({
    id: String(t.id),
    userId: String(t.user_id),
    projectId: t.project_id ? String(t.project_id) : null,
    projectName: t.project_name
      ? String(t.project_name)
      : t.project_id
        ? projectNameMap.get(String(t.project_id)) ?? null
        : null,
    title: String(t.title),
    prompt: String(t.prompt),
    analysisType: String(t.analysis_type ?? "lulc_dynamic_world"),
    location: String(t.location ?? ""),
    kind: t.kind === "run" ? "run" : "schedule",
    cronExpression: t.cron_expression ? String(t.cron_expression) : null,
    status: (t.status as BackendTask["status"]) ?? "active",
    outcome: (t.outcome as BackendTask["outcome"]) ?? null,
    durationSeconds: typeof t.duration_seconds === "number" ? t.duration_seconds : null,
    lastRunAt: t.last_run_at ? String(t.last_run_at) : null,
    nextRunAt: t.next_run_at ? String(t.next_run_at) : null,
    lastResultSummary: t.last_result_summary ? String(t.last_result_summary) : null,
    lastJobId: t.last_job_id ? String(t.last_job_id) : null,
    lastChatId: t.last_chat_id ? String(t.last_chat_id) : null,
    createdAt: String(t.created_at),
  }));

  const apiKeys: BackendApiKey[] = (keysRes.data ?? []).map((k) => ({
    id: String(k.id),
    userId: String(k.user_id),
    name: String(k.name),
    keyPrefix: String(k.key_prefix),
    keyHash: String(k.key_hash),
    scopes: Array.isArray(k.scopes) ? k.scopes.map(String) : [],
    requestCount: Number(k.request_count ?? 0),
    lastUsedAt: k.last_used_at ? String(k.last_used_at) : null,
    revokedAt: k.revoked_at ? String(k.revoked_at) : null,
    expiresAt: k.expires_at ? String(k.expires_at) : null,
    createdAt: String(k.created_at),
    ownerRole: (k.owner_role as BackendApiKey["ownerRole"]) ?? "USER",
    ownerTier: (k.owner_tier as BackendApiKey["ownerTier"]) ?? "Essentials",
  }));

  const documentGroups: BackendDocumentGroup[] = (groupsRes.data ?? []).map((g) => ({
    id: String(g.id),
    userId: String(g.user_id),
    name: String(g.name),
    createdAt: String(g.created_at),
  }));

  const documents: BackendDocument[] = (docsRes.data ?? []).map((d) => {
    const contentText = String(d.content_text ?? "");
    const rawChunks = Array.isArray(d.chunks) ? (d.chunks as BackendDocumentChunk[]) : [];
    const fallbackChunks: BackendDocumentChunk[] =
      rawChunks.length > 0
        ? rawChunks
        : contentText
          ? [{ index: 0, page: 1, content: contentText.slice(0, 1200) }]
          : [];
    return {
      id: d.external_id ? String(d.external_id) : `doc-pg-${String(d.id)}`,
      userId: String(d.owner),
      groupId: d.folder_id ? String(d.folder_id) : null,
      name: String(d.name),
      type: String(d.file_type ?? "PDF"),
      mimeType: String(d.mime_type ?? "application/pdf"),
      ownerName: String(d.owner_name ?? ""),
      pages: Number(d.number_of_pages ?? 1),
      sizeBytes: Number(d.size_bytes ?? contentText.length),
      contentText,
      chunks: fallbackChunks,
      createdAt: String(d.created_at),
      updatedAt: String(d.updated_at ?? d.created_at),
    };
  });

  const integrations: BackendIntegrationRecord[] = (integrationsRes.data ?? [])
    .filter((i) =>
      ["google_drive", "onedrive", "arcgis_online"].includes(String(i.provider))
    )
    .map((i) => ({
      provider: i.provider as BackendIntegrationRecord["provider"],
      connected: i.status === "connected",
      accountLabel: i.account_label ? String(i.account_label) : null,
      connectedAt: i.connected_at ? String(i.connected_at) : null,
      updatedAt: String(i.updated_at ?? new Date().toISOString()),
    }));

  const usageRow = usageRes.data;
  const rawPlanOverride = usageRow?.plan_override
    ? String(usageRow.plan_override)
    : undefined;
  const planOverride:
    | "Trial"
    | "Essentials"
    | "Pro"
    | "Enterprise"
    | undefined =
    rawPlanOverride === "Trial" ||
    rawPlanOverride === "Essentials" ||
    rawPlanOverride === "Pro" ||
    rawPlanOverride === "Enterprise"
      ? rawPlanOverride
      : undefined;

  const usage = usageRow
    ? {
        messagesUsed: Number(usageRow.requests_count ?? 0),
        analysisCreditsUsed: Number(usageRow.analysis_credits_used ?? 0),
        exportCreditsUsed: Number(usageRow.export_credits_used ?? 0),
        apiRequestsCount: Number(usageRow.api_requests_count ?? 0),
        planOverride,
        bonusAnalysisCredits:
          typeof usageRow.bonus_analysis_credits === "number"
            ? usageRow.bonus_analysis_credits
            : undefined,
      }
    : null;

  return {
    ok: {
      projects: !projectsRes.error,
      chats: !chatsRes.error,
      memories: !memoriesRes.error,
      roiGeometries: !roisRes.error,
      analysisJobs: !jobsRes.error,
      reports: !reportsRes.error,
      tasks: !tasksRes.error,
      apiKeys: !keysRes.error,
      documentGroups: !groupsRes.error,
      documents: !docsRes.error,
      integrations: !integrationsRes.error,
      usage: !usageRes.error,
    },
    projects,
    chats,
    memories,
    roiGeometries,
    analysisJobs,
    reports,
    tasks,
    apiKeys,
    documentGroups,
    documents,
    integrations,
    usage,
  };
}
