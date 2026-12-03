import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { getUsageForUser, getUserRoleAndTier } from "@/lib/database/usage";
import { getPermissionSet } from "@/lib/auth";
import { getUsageSummary, hasSupabaseBackend } from "@/lib/backend/store";
import { resolveRequestContext } from "@/lib/backend/auth";

export async function GET(request: Request) {
  if (hasSupabaseBackend()) {
    try {
      const supabase = await createClient();
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!authError && authData?.user) {
        const userId = authData.user.id;
        const usage = await getUsageForUser(userId);
        const userRoleRecord = await getUserRoleAndTier(userId);
        if (userRoleRecord) {
          const { role, subscription_tier } = userRoleRecord;
          const { maxRequests, maxDocs, maxArea } = await getPermissionSet(
            role,
            subscription_tier
          );
          return NextResponse.json({
            requests_count: usage.requests_count,
            knowledge_base_docs_count: usage.knowledge_base_docs_count,
            maxRequests,
            maxDocs,
            maxArea,
          });
        }
      }
    } catch {
      // Fall through to dual-mode backend summary in local dev
    }
  }

  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  }

  const summary = getUsageSummary(ctx.userId, ctx.role, ctx.tier);
  return NextResponse.json({
    requests_count: summary.messagesUsed,
    knowledge_base_docs_count: summary.knowledgeBaseDocsCount,
    maxRequests: summary.messagesLimit,
    maxDocs: summary.knowledgeBaseDocsLimit,
    maxArea: summary.maxAreaSqKm,
    ...summary,
  });
}
