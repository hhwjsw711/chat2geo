import { createClient } from "@/utils/supabase/server";
import type { GeoRetinaReport } from "@/stores/use-chat-analysis-store";
import type {
  BackendApiKey,
  BackendChatSession,
  BackendDocument,
  BackendMemory,
  BackendProject,
  BackendRoiGeometry,
  BackendTask,
  StorageRuntimeMode,
} from "./types";

interface ProbeCache {
  checkedAt: number;
  v2TablesReady: boolean;
  baseTablesReady: boolean;
}

const PROBE_TTL_MS = 60_000;
const globalProbe = globalThis as unknown as { __chat2geoSupabaseProbe?: ProbeCache };

export function hasSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/**
 * Probes Supabase PostgREST once per minute to report the honest storage state:
 * - "supabase": 002_georetina_v2.sql tables (projects, reports, etc.) are live.
 * - "supabase-partial": base schema.sql tables exist, but 002_georetina_v2.sql is not yet applied.
 * - null: Supabase env vars are absent or unreachable.
 */
export async function probeSupabaseSchema(): Promise<{
  v2TablesReady: boolean;
  baseTablesReady: boolean;
}> {
  if (!hasSupabaseEnv()) {
    return { v2TablesReady: false, baseTablesReady: false };
  }

  const cached = globalProbe.__chat2geoSupabaseProbe;
  if (cached && Date.now() - cached.checkedAt < PROBE_TTL_MS) {
    return {
      v2TablesReady: cached.v2TablesReady,
      baseTablesReady: cached.baseTablesReady,
    };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const headers = { apikey: anonKey, Authorization: `Bearer ${anonKey}` };

  const checkTable = async (table: string): Promise<boolean> => {
    try {
      const res = await fetch(`${url}/rest/v1/${table}?select=id&limit=1`, {
        headers,
        signal: AbortSignal.timeout(3000),
        cache: "no-store",
      });
      // 200 (empty/rows) or 401/403 (RLS active) means the table exists; 404 PGRST205 means missing
      return res.status !== 404;
    } catch {
      return false;
    }
  };

  const [baseTablesReady, v2TablesReady] = await Promise.all([
    checkTable("chats"),
    checkTable("projects"),
  ]);

  globalProbe.__chat2geoSupabaseProbe = {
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

async function getAuthenticatedSupabaseClient() {
  if (!hasSupabaseEnv()) return null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) return null;
    return { supabase, userId: user.id };
  } catch {
    return null;
  }
}

export async function syncProjectToSupabase(project: BackendProject): Promise<void> {
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getAuthenticatedSupabaseClient();
  if (!auth || auth.userId !== project.userId) return;
  try {
    await auth.supabase.from("projects").upsert(
      {
        id: project.id,
        user_id: project.userId,
        name: project.name,
        description: project.description,
        icon: project.icon ?? "folder",
        visibility: project.visibility,
        is_system_default: project.isSystemDefault,
        created_at: project.createdAt,
        updated_at: project.updatedAt,
      },
      { onConflict: "id" }
    );
  } catch {
    // Non-fatal write-through sync
  }
}

export async function deleteProjectInSupabase(
  userId: string,
  projectId: string
): Promise<void> {
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getAuthenticatedSupabaseClient();
  if (!auth || auth.userId !== userId) return;
  try {
    await auth.supabase
      .from("projects")
      .delete()
      .eq("id", projectId)
      .eq("user_id", userId);
  } catch {
    // Non-fatal
  }
}

export async function syncChatToSupabase(session: BackendChatSession): Promise<void> {
  const probe = await probeSupabaseSchema();
  if (!probe.baseTablesReady) return;
  const auth = await getAuthenticatedSupabaseClient();
  if (!auth || auth.userId !== session.userId) return;
  try {
    const baseRow: Record<string, unknown> = {
      id: session.id,
      userId: session.userId,
      chatTitle: session.title,
      createdAt: session.createdAt,
    };
    if (probe.v2TablesReady) {
      baseRow.project_id = session.projectId;
      baseRow.updated_at = session.updatedAt;
      baseRow.metadata = {
        projectName: session.projectName,
        roiName: session.roiName ?? null,
        layerCount: session.layers.length,
      };
    }
    await auth.supabase.from("chats").upsert(baseRow, { onConflict: "id" });
  } catch {
    // Non-fatal
  }
}

export async function syncReportToSupabase(
  userId: string,
  chatId: string | null,
  report: GeoRetinaReport,
  isPublic = false,
  shareToken: string | null = null
): Promise<void> {
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getAuthenticatedSupabaseClient();
  if (!auth || auth.userId !== userId) return;
  try {
    await auth.supabase.from("reports").upsert(
      {
        id: report.id,
        user_id: userId,
        chat_id: chatId,
        slug: report.slug,
        category: report.category,
        title: report.title,
        subtitle: report.subtitle,
        payload: report,
        is_public: isPublic,
        share_token: shareToken,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
  } catch {
    // Non-fatal
  }
}

export async function getPublicReportFromSupabaseBySlug(
  slug: string
): Promise<GeoRetinaReport | null> {
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("reports")
      .select("payload")
      .eq("slug", slug)
      .limit(1)
      .maybeSingle();
    if (error || !data?.payload) return null;
    return data.payload as GeoRetinaReport;
  } catch {
    return null;
  }
}

export async function syncMemoryToSupabase(memory: BackendMemory): Promise<void> {
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getAuthenticatedSupabaseClient();
  if (!auth || auth.userId !== memory.userId) return;
  try {
    await auth.supabase.from("memories").upsert(
      {
        id: memory.id,
        user_id: memory.userId,
        content: memory.content,
        category: memory.category,
        source_chat_id: memory.sourceChatId ?? null,
        created_at: memory.createdAt,
        updated_at: memory.updatedAt,
      },
      { onConflict: "id" }
    );
  } catch {
    // Non-fatal
  }
}

export async function syncRoiToSupabase(roi: BackendRoiGeometry): Promise<void> {
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getAuthenticatedSupabaseClient();
  if (!auth || auth.userId !== roi.userId) return;
  try {
    await auth.supabase.from("roi_geometries").upsert(
      {
        id: roi.id,
        user_id: roi.userId,
        chat_id: roi.chatId ?? null,
        name: roi.name,
        geometry: roi.geometry,
        area_sq_km: roi.areaSqKm,
        source: roi.source,
        created_at: roi.createdAt,
      },
      { onConflict: "id" }
    );
  } catch {
    // Non-fatal
  }
}

export async function syncTaskToSupabase(task: BackendTask): Promise<void> {
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getAuthenticatedSupabaseClient();
  if (!auth || auth.userId !== task.userId) return;
  try {
    await auth.supabase.from("scheduled_tasks").upsert(
      {
        id: task.id,
        user_id: task.userId,
        project_id: task.projectId ?? null,
        title: task.title,
        prompt: task.prompt,
        analysis_type: task.analysisType,
        location: task.location,
        kind: task.kind,
        cron_expression: task.cronExpression ?? null,
        status: task.status,
        outcome: task.outcome ?? null,
        last_run_at: task.lastRunAt ?? null,
        next_run_at: task.nextRunAt ?? null,
        last_result_summary: task.lastResultSummary ?? null,
        last_job_id: task.lastJobId ?? null,
        created_at: task.createdAt,
      },
      { onConflict: "id" }
    );
  } catch {
    // Non-fatal
  }
}

export async function syncApiKeyToSupabase(key: BackendApiKey): Promise<void> {
  const probe = await probeSupabaseSchema();
  if (!probe.v2TablesReady) return;
  const auth = await getAuthenticatedSupabaseClient();
  if (!auth || auth.userId !== key.userId) return;
  try {
    await auth.supabase.from("api_keys").upsert(
      {
        id: key.id,
        user_id: key.userId,
        name: key.name,
        key_prefix: key.keyPrefix,
        key_hash: key.keyHash,
        scopes: key.scopes,
        request_count: key.requestCount,
        last_used_at: key.lastUsedAt ?? null,
        revoked_at: key.revokedAt ?? null,
        created_at: key.createdAt,
      },
      { onConflict: "id" }
    );
  } catch {
    // Non-fatal
  }
}

export async function syncDocumentToSupabase(doc: BackendDocument): Promise<void> {
  const probe = await probeSupabaseSchema();
  if (!probe.baseTablesReady) return;
  const auth = await getAuthenticatedSupabaseClient();
  if (!auth || auth.userId !== doc.userId) return;
  try {
    await auth.supabase.from("document_files").upsert(
      {
        id: doc.id,
        user_id: doc.userId,
        file_name: doc.name,
        folder_id: doc.groupId,
        total_pages: doc.pages,
        ...(probe.v2TablesReady
          ? {
              mime_type: doc.mimeType,
              content_text: doc.contentText.slice(0, 100_000),
              updated_at: doc.updatedAt,
            }
          : {}),
      },
      { onConflict: "id" }
    );
  } catch {
    // Non-fatal
  }
}

export async function syncUsageDeltaToSupabase(
  userId: string,
  delta: { messages?: number; docs?: number }
): Promise<void> {
  const probe = await probeSupabaseSchema();
  if (!probe.baseTablesReady) return;
  const auth = await getAuthenticatedSupabaseClient();
  if (!auth || auth.userId !== userId) return;
  try {
    const { data: current } = await auth.supabase
      .from("user_usage")
      .select("requests_count, knowledge_base_docs_count")
      .eq("id", userId)
      .maybeSingle();

    const nextRequests = (current?.requests_count ?? 0) + (delta.messages ?? 0);
    const nextDocs = Math.max(
      0,
      (current?.knowledge_base_docs_count ?? 0) + (delta.docs ?? 0)
    );

    await auth.supabase.from("user_usage").upsert(
      {
        id: userId,
        requests_count: nextRequests,
        knowledge_base_docs_count: nextDocs,
      },
      { onConflict: "id" }
    );
  } catch {
    // Non-fatal
  }
}
