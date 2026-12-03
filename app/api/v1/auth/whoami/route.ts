import { resolveRequestContext } from "@/lib/backend/auth";
import { apiV1Error, apiV1Json, enforceRateLimit } from "@/lib/backend/api-response";

export async function GET(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return apiV1Error("UNAUTHORIZED", "Valid session or API key is required.", 401);
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  return apiV1Json(
    {
      user_id: ctx.userId,
      email: ctx.email,
      name: ctx.name,
      role: ctx.role,
      subscription_tier: ctx.tier,
      auth_method: ctx.authMethod,
      api_key_id: ctx.apiKeyId ?? null,
    },
    { rateKey: ctx.userId }
  );
}
