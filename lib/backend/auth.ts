import { createClient } from "@/utils/supabase/server";
import {
  findApiKeyByRawToken,
  hasSupabaseBackend,
  LOCAL_DEV_USER_ID,
} from "./store";
import type { RequestAuthContext } from "./types";

export async function resolveRequestContext(
  request?: Request
): Promise<RequestAuthContext | null> {
  // 1. Check API Key authentication (Authorization: Bearer gr_live_... or x-api-key)
  if (request) {
    const authHeader = request.headers.get("authorization") ?? "";
    const apiKeyHeader = request.headers.get("x-api-key") ?? "";
    const bearer = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const candidate = apiKeyHeader.trim() || bearer;

    if (candidate.startsWith("gr_live_") || candidate.startsWith("gr_test_")) {
      const matched = findApiKeyByRawToken(candidate);
      if (!matched) {
        return null;
      }
      return {
        userId: matched.userId,
        email: "api-key@chat2geo.local",
        name: `API Key (${matched.name})`,
        role: "ADMIN",
        tier: "Pro",
        authMethod: "api-key",
        apiKeyId: matched.id,
      };
    }
  }

  // 2. Check Supabase Auth when Supabase env vars are configured
  if (hasSupabaseBackend()) {
    try {
      const supabase = await createClient();
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      if (!error && user) {
        const { data: roleRow } = await supabase
          .from("user_roles")
          .select("name, role, subscription_tier")
          .eq("id", user.id)
          .single();

        return {
          userId: user.id,
          email: user.email ?? "user@chat2geo.local",
          name:
            roleRow?.name ??
            (user.user_metadata?.full_name as string | undefined) ??
            user.email?.split("@")[0] ??
            "User",
          role: (roleRow?.role as RequestAuthContext["role"]) ?? "USER",
          tier: (roleRow?.subscription_tier as RequestAuthContext["tier"]) ?? "Pro",
          authMethod: "supabase",
        };
      }
      // If Supabase is configured and caller is unauthenticated, fall back to local dev only in non-production
      if (process.env.NODE_ENV === "production") {
        return null;
      }
    } catch {
      if (process.env.NODE_ENV === "production") {
        return null;
      }
    }
  }

  // 3. Self-hosted / Local development mode (zero-config)
  return {
    userId: LOCAL_DEV_USER_ID,
    email: "miya32@zumi.dev",
    name: "Miya",
    role: "ADMIN",
    tier: "Pro",
    authMethod: "local-dev",
  };
}
