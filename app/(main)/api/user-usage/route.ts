import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { getUsageForUser, getUserRoleAndTier } from "@/lib/database/usage";
import { getPermissionSet } from "@/lib/auth";
import {
  getUsageSummary,
  hasSupabaseBackend,
  isUsingEphemeralTmpStore,
} from "@/lib/backend/store";
import { resolveStorageRuntimeMode } from "@/lib/backend/supabase-sync";
import { resolveRequestContext } from "@/lib/backend/auth";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  }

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
        const userId = authData.user.id;
        const [usage, userRoleRecord] = await Promise.all([
          getUsageForUser(userId),
          getUserRoleAndTier(userId),
        ]);
        const mergedMessages = Math.max(
          summary.messagesUsed,
          usage?.requests_count ?? 0
        );
        const mergedDocs = Math.max(
          summary.knowledgeBaseDocsCount,
          usage?.knowledge_base_docs_count ?? 0
        );

        let maxRequests = summary.messagesLimit;
        let maxDocs = summary.knowledgeBaseDocsLimit;
        let maxArea = summary.maxAreaSqKm;

        if (userRoleRecord) {
          const perms = await getPermissionSet(
            userRoleRecord.role,
            userRoleRecord.subscription_tier
          );
          maxRequests = perms.maxRequests || maxRequests;
          maxDocs = perms.maxDocs || maxDocs;
          maxArea = perms.maxArea || maxArea;
        }

        return NextResponse.json({
          ...summary,
          messagesUsed: mergedMessages,
          messagesLimit: maxRequests,
          knowledgeBaseDocsCount: mergedDocs,
          knowledgeBaseDocsLimit: maxDocs,
          maxAreaSqKm: maxArea,
          requests_count: mergedMessages,
          knowledge_base_docs_count: mergedDocs,
          maxRequests,
          maxDocs,
          maxArea,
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
