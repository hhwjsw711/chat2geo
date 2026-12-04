import { createClient } from "@/utils/supabase/server";
import {
  findApiKeyByRawTokenAsync,
  hasSupabaseBackend,
  hydrateUserStoreIfNeeded,
  LOCAL_DEV_USER_ID,
} from "./store";
import type { ApiKeyScope, RequestAuthContext } from "./types";

function isLocalDevAuthAllowed(): boolean {
  if (process.env.NODE_ENV === "production") {
    return false;
  }
  return process.env.ALLOW_LOCAL_DEV_AUTH !== "false";
}

export function isApiKeyToken(token: string): boolean {
  return (
    token.startsWith("grai_") ||
    token.startsWith("gr_live_") ||
    token.startsWith("gr_test_")
  );
}

/**
 * Checks whether the caller's auth context has the required API scope.
 * Session-authenticated users (supabase / local-dev) have full user-level access.
 * API key callers are strictly constrained to their granted scopes.
 */
export function hasScope(
  ctx: RequestAuthContext,
  requiredScope: ApiKeyScope
): boolean {
  if (ctx.authMethod !== "api-key") {
    return true;
  }
  const scopes = new Set(ctx.scopes ?? []);
  if (scopes.has(requiredScope)) return true;

  // Backward compatibility for legacy coarse scopes ("read", "write", "analyses")
  if (requiredScope.endsWith(":read") && scopes.has("read")) return true;
  if (requiredScope.endsWith(":write") && scopes.has("write")) return true;
  if (requiredScope.startsWith("analyses") && scopes.has("analyses")) return true;
  return false;
}

export function isSessionAuth(ctx: RequestAuthContext): boolean {
  return ctx.authMethod !== "api-key";
}

export async function resolveRequestContext(
  request?: Request
): Promise<RequestAuthContext | null> {
  // 1. Check API Key authentication (Authorization: Bearer grai_... / gr_live_... or x-api-key)
  if (request) {
    const authHeader = request.headers.get("authorization") ?? "";
    const apiKeyHeader = request.headers.get("x-api-key") ?? "";
    const bearer = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const candidate = apiKeyHeader.trim() || bearer;

    if (candidate && isApiKeyToken(candidate)) {
      const matched = await findApiKeyByRawTokenAsync(candidate);
      if (!matched) {
        return null;
      }
      await hydrateUserStoreIfNeeded(matched.userId);
      return {
        userId: matched.userId,
        email: "api-key@chat2geo.local",
        name: `API Key (${matched.name})`,
        role: matched.ownerRole ?? "USER",
        tier: matched.ownerTier ?? "Essentials",
        authMethod: "api-key",
        apiKeyId: matched.id,
        scopes: matched.scopes,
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
        // Enforce MFA AAL2: reject cookie sessions that still require TOTP verification
        try {
          const { data: aal } =
            await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
          if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
            return null;
          }
        } catch {
          // If MFA API is unavailable, continue with verified user
        }

        const { data: roleRow } = await supabase
          .from("user_roles")
          .select("name, role, subscription_tier, license_start, license_end")
          .eq("id", user.id)
          .maybeSingle();

        const role =
          (roleRow?.role as RequestAuthContext["role"] | undefined) ?? "USER";
        const defaultTier: RequestAuthContext["tier"] =
          role === "ADMIN" ? "Pro" : "Essentials";

        await hydrateUserStoreIfNeeded(user.id);

        return {
          userId: user.id,
          email: user.email ?? "user@georetina.local",
          name:
            roleRow?.name ??
            (user.user_metadata?.full_name as string | undefined) ??
            user.email?.split("@")[0] ??
            "User",
          role,
          tier:
            (roleRow?.subscription_tier as RequestAuthContext["tier"] | undefined) ??
            defaultTier,
          authMethod: "supabase",
          licenseStart: roleRow?.license_start ?? undefined,
          licenseEnd: roleRow?.license_end ?? undefined,
        };
      }
    } catch {
      // Fall through to fail-closed check below
    }
  }

  // 3. Fail closed unconditionally in production (even if Supabase env vars are missing!)
  if (!isLocalDevAuthAllowed()) {
    return null;
  }

  // 4. Local development mode only (never reachable in production)
  if (
    process.env.NODE_ENV !== "production" &&
    process.env.ALLOW_LOCAL_DEV_AUTH === "true" &&
    process.env.AUDIT_PERSONA === "ref-trial"
  ) {
    const now = Date.now();
    const licenseEnd = new Date(now + 15 * 86_400_000).toISOString().slice(0, 10);
    const licenseStart = new Date(now - 86_400_000).toISOString().slice(0, 10);
    return {
      userId: LOCAL_DEV_USER_ID,
      email: "miya32@zumi.dev",
      name: "Mi Ya",
      role: "TRIAL",
      tier: "Essentials",
      authMethod: "local-dev",
      licenseStart,
      licenseEnd,
    };
  }

  return {
    userId: LOCAL_DEV_USER_ID,
    email: "dev@georetina.local",
    name: "Local Developer",
    role: "ADMIN",
    tier: "Pro",
    authMethod: "local-dev",
  };
}
