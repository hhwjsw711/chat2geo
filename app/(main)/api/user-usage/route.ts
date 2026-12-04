import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { getUsageForUser } from "@/lib/database/usage";
import {
  getUsageSummary,
  hasSupabaseBackend,
  isUsingEphemeralTmpStore,
} from "@/lib/backend/store";
import { resolveStorageRuntimeMode } from "@/lib/backend/supabase-sync";
import { hasScope, resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  }
  if (!hasScope(ctx, "usage:read")) {
    return NextResponse.json(
      { error: "Insufficient scope: usage:read required" },
      { status: 403 }
    );
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const storageMode = await resolveStorageRuntimeMode(
    isUsingEphemeralTmpStore()
  );

  const summary = getUsageSummary(ctx.userId, ctx.role, ctx.tier, {
    licenseStart: ctx.licenseStart,
    licenseEnd: ctx.licenseEnd,
    storageMode,
  });

  // Merge live Supabase usage counters when user is authenticated via Supabase
  if (hasSupabaseBackend() && ctx.authMethod === "supabase") {
    try {
      const supabase = await createClient();
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!authError && authData?.user) {
        const usage = await getUsageForUser(authData.user.id);
        const mergedMessages = Math.max(
          summary.messagesUsed,
          usage?.requests_count ?? 0
        );
        const mergedDocs = Math.max(
          summary.knowledgeBaseDocsCount,
          usage?.knowledge_base_docs_count ?? 0
        );

        return NextResponse.json({
          ...summary,
          messagesUsed: mergedMessages,
          knowledgeBaseDocsCount: mergedDocs,
          requests_count: mergedMessages,
          knowledge_base_docs_count: mergedDocs,
          maxRequests: summary.messagesLimit,
          maxDocs: summary.knowledgeBaseDocsLimit,
          maxArea: summary.maxAreaSqKm,
        });
      }
    } catch {
      // Fall through to unified backend summary
    }
  }

  return NextResponse.json({
    ...summary,
    requests_count: summary.messagesUsed,
    knowledge_base_docs_count: summary.knowledgeBaseDocsCount,
    maxRequests: summary.messagesLimit,
    maxDocs: summary.knowledgeBaseDocsLimit,
    maxArea: summary.maxAreaSqKm,
  });
}
