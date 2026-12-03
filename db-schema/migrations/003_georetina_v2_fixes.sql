-- ============================================================
-- chat2geo · GeoRetina 2.0 Schema Fixes & Serverless Parity (003)
-- Safe & idempotent to run after 002_georetina_v2.sql
-- ============================================================

-- 1. Fix handle_new_auth_user() trigger bug from 002_georetina_v2.sql:
--    user_usage has (id uuid PK, user_id uuid NOT NULL UNIQUE FK->user_roles(id)).
--    Inserting into (id, ...) omitted user_id NOT NULL and rolled back auth.users signups.
CREATE OR REPLACE FUNCTION "public"."handle_new_auth_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  INSERT INTO public.user_roles (
    id, email, name, organization, role, subscription_tier, license_start, license_end
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(
      NEW.raw_user_meta_data->>'full_name',
      NEW.raw_user_meta_data->>'name',
      split_part(NEW.email, '@', 1)
    ),
    COALESCE(NEW.raw_user_meta_data->>'organization', ''),
    'TRIAL',
    'Essentials',
    CURRENT_DATE,
    CURRENT_DATE + INTERVAL '14 days'
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_usage (user_id, requests_count, knowledge_base_docs_count)
  VALUES (NEW.id, 0, 0)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- 2. Extend user_usage with GeoRetina 2.0 credit & API telemetry columns
ALTER TABLE "public"."user_usage"
    ADD COLUMN IF NOT EXISTS "analysis_credits_used" integer DEFAULT 0 NOT NULL,
    ADD COLUMN IF NOT EXISTS "export_credits_used" integer DEFAULT 0 NOT NULL,
    ADD COLUMN IF NOT EXISTS "api_requests_count" integer DEFAULT 0 NOT NULL;

-- 3. Extend scheduled_tasks with fields tracked by BackendTask
ALTER TABLE "public"."scheduled_tasks"
    ADD COLUMN IF NOT EXISTS "project_name" character varying(255),
    ADD COLUMN IF NOT EXISTS "duration_seconds" integer,
    ADD COLUMN IF NOT EXISTS "last_chat_id" "uuid";

-- 4. Extend api_keys with optional expiration & owner metadata
ALTER TABLE "public"."api_keys"
    ADD COLUMN IF NOT EXISTS "expires_at" timestamp with time zone,
    ADD COLUMN IF NOT EXISTS "owner_role" character varying(32) DEFAULT 'USER'::character varying NOT NULL,
    ADD COLUMN IF NOT EXISTS "owner_tier" character varying(32) DEFAULT 'Essentials'::character varying NOT NULL;

-- 5. Extend document_files so v2 UUID external_id & metadata sync cleanly
ALTER TABLE "public"."document_files"
    ADD COLUMN IF NOT EXISTS "external_id" "uuid",
    ADD COLUMN IF NOT EXISTS "file_type" character varying(32) DEFAULT 'PDF'::character varying,
    ADD COLUMN IF NOT EXISTS "size_bytes" bigint DEFAULT 0 NOT NULL,
    ADD COLUMN IF NOT EXISTS "owner_name" character varying(255) DEFAULT ''::character varying,
    ADD COLUMN IF NOT EXISTS "chunks" "jsonb" DEFAULT '[]'::jsonb NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "document_files_owner_external_id_uidx"
    ON "public"."document_files" ("owner", "external_id")
    WHERE "external_id" IS NOT NULL;

-- 6. Allow authenticated users to update their own profile name/organization safely
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE tablename = 'user_roles' AND policyname = 'USER_ROLES_SELF_UPDATE'
    ) THEN
        CREATE POLICY "USER_ROLES_SELF_UPDATE"
            ON "public"."user_roles"
            FOR UPDATE
            TO "authenticated"
            USING ("id" = "auth"."uid"())
            WITH CHECK ("id" = "auth"."uid"());
    END IF;
END $$;

-- 7. Constant-hash API Key verification RPC (enables stateless cross-lambda API key auth
--    without requiring SUPABASE_SERVICE_ROLE_KEY in client-side env).
--    Only matches an exact SHA-256 hex digest of an active, non-expired key.
CREATE OR REPLACE FUNCTION "public"."verify_api_key_hash"("p_key_hash" "text")
RETURNS TABLE (
    "id" "uuid",
    "user_id" "uuid",
    "name" character varying(255),
    "key_prefix" character varying(32),
    "scopes" "text"[],
    "request_count" integer,
    "last_used_at" timestamp with time zone,
    "expires_at" timestamp with time zone,
    "created_at" timestamp with time zone,
    "owner_role" character varying(32),
    "owner_tier" character varying(32)
)
LANGUAGE "plpgsql"
SECURITY DEFINER
SET "search_path" TO ''
AS $$
BEGIN
    IF p_key_hash IS NULL OR length(p_key_hash) <> 64 THEN
        RETURN;
    END IF;

    RETURN QUERY
    UPDATE public.api_keys k
    SET
        request_count = k.request_count + 1,
        last_used_at = now()
    WHERE k.key_hash = p_key_hash
      AND k.revoked_at IS NULL
      AND (k.expires_at IS NULL OR k.expires_at > now())
    RETURNING
        k.id,
        k.user_id,
        k.name,
        k.key_prefix,
        k.scopes,
        k.request_count,
        k.last_used_at,
        k.expires_at,
        k.created_at,
        COALESCE(
            (SELECT ur.role::text FROM public.user_roles ur WHERE ur.id = k.user_id),
            k.owner_role
        )::character varying(32) AS owner_role,
        COALESCE(
            (SELECT ur.subscription_tier::text FROM public.user_roles ur WHERE ur.id = k.user_id),
            k.owner_tier
        )::character varying(32) AS owner_tier;
END;
$$;

GRANT EXECUTE ON FUNCTION "public"."verify_api_key_hash"("text") TO "anon", "authenticated", "service_role";

-- 8. Public or share-token report lookup RPC (enforces is_public OR exact share_token)
CREATE OR REPLACE FUNCTION "public"."get_shared_report_by_slug"(
    "p_slug" "text",
    "p_share_token" "text" DEFAULT NULL
)
RETURNS TABLE (
    "id" "uuid",
    "slug" character varying(255),
    "payload" "jsonb",
    "is_public" boolean
)
LANGUAGE "plpgsql"
SECURITY DEFINER
SET "search_path" TO ''
AS $$
BEGIN
    RETURN QUERY
    SELECT r.id, r.slug, r.payload, r.is_public
    FROM public.reports r
    WHERE (r.slug = p_slug OR r.id::text = p_slug)
      AND (
        r.is_public = true
        OR (p_share_token IS NOT NULL AND length(p_share_token) >= 16 AND r.share_token = p_share_token)
      )
    ORDER BY r.updated_at DESC
    LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION "public"."get_shared_report_by_slug"("text", "text") TO "anon", "authenticated", "service_role";
