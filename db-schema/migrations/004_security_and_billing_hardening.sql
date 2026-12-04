-- ============================================================
-- chat2geo · GeoRetina 2.0 Security & Billing Hardening (004)
-- Safe & idempotent to run after 003_georetina_v2_fixes.sql
-- ============================================================

-- 1. CRITICAL (P0-1): Lock down public.user_roles against self-promotion!
--    Drop the overly broad USER_ROLES_SELF_UPDATE policy from 003,
--    revoke broad UPDATE from authenticated, and enforce a BEFORE UPDATE
--    guard trigger so non-service-role updates can ONLY modify name/organization.
DROP POLICY IF EXISTS "USER_ROLES_SELF_UPDATE" ON "public"."user_roles";

REVOKE UPDATE ON TABLE "public"."user_roles" FROM "authenticated";
GRANT UPDATE ("name", "organization") ON TABLE "public"."user_roles" TO "authenticated";

CREATE OR REPLACE FUNCTION "public"."protect_user_roles_privileged_columns"()
RETURNS "trigger"
LANGUAGE "plpgsql"
SET "search_path" TO ''
AS $$
DECLARE
    jwt_role text;
BEGIN
    jwt_role := COALESCE(
        NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
        NULLIF(current_setting('request.jwt.claim.role', true), '')
    );
    IF (jwt_role IS NOT NULL AND jwt_role <> 'service_role')
       OR current_user IN ('authenticated', 'anon') THEN
        IF NEW.id IS DISTINCT FROM OLD.id
           OR NEW.email IS DISTINCT FROM OLD.email
           OR NEW.role IS DISTINCT FROM OLD.role
           OR NEW.subscription_tier IS DISTINCT FROM OLD.subscription_tier
           OR NEW.license_start IS DISTINCT FROM OLD.license_start
           OR NEW.license_end IS DISTINCT FROM OLD.license_end THEN
            RAISE EXCEPTION 'Insufficient privilege to modify protected user_roles columns'
                USING ERRCODE = '42501';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "trg_protect_user_roles_privileged_columns" ON "public"."user_roles";
CREATE TRIGGER "trg_protect_user_roles_privileged_columns"
    BEFORE UPDATE ON "public"."user_roles"
    FOR EACH ROW
    EXECUTE FUNCTION "public"."protect_user_roles_privileged_columns"();

DROP POLICY IF EXISTS "USER_ROLES_SELF_UPDATE_PROFILE" ON "public"."user_roles";
CREATE POLICY "USER_ROLES_SELF_UPDATE_PROFILE"
    ON "public"."user_roles"
    FOR UPDATE
    TO "authenticated"
    USING ("id" = "auth"."uid"())
    WITH CHECK ("id" = "auth"."uid"());

-- Ensure users can always SELECT their own user_roles row by id even if email changes
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE tablename = 'user_roles' AND policyname = 'USER_ROLES_SELF_SELECT_BY_ID'
    ) THEN
        CREATE POLICY "USER_ROLES_SELF_SELECT_BY_ID"
            ON "public"."user_roles"
            FOR SELECT
            TO "authenticated"
            USING ("id" = "auth"."uid"());
    END IF;
END $$;

-- 2. Persist self-hosted/admin billing overrides on user_usage (fixes cold-start wipe)
ALTER TABLE "public"."user_usage"
    ADD COLUMN IF NOT EXISTS "plan_override" character varying(32),
    ADD COLUMN IF NOT EXISTS "bonus_analysis_credits" integer DEFAULT 0 NOT NULL;

-- Protect plan_override & bonus_analysis_credits from direct PostgREST tampering by non-ADMIN users
CREATE OR REPLACE FUNCTION "public"."protect_user_usage_billing_columns"()
RETURNS "trigger"
LANGUAGE "plpgsql"
SECURITY DEFINER
SET "search_path" TO ''
AS $$
DECLARE
    jwt_role text;
    caller_role text;
    mutates_billing boolean;
BEGIN
    jwt_role := COALESCE(
        NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
        NULLIF(current_setting('request.jwt.claim.role', true), '')
    );
    IF (jwt_role IS NOT NULL AND jwt_role <> 'service_role')
       OR session_user IN ('authenticated', 'anon') THEN
        IF TG_OP = 'INSERT' THEN
            mutates_billing :=
                NEW.plan_override IS NOT NULL
                OR COALESCE(NEW.bonus_analysis_credits, 0) <> 0;
        ELSE
            mutates_billing :=
                NEW.plan_override IS DISTINCT FROM OLD.plan_override
                OR NEW.bonus_analysis_credits IS DISTINCT FROM OLD.bonus_analysis_credits;
        END IF;

        IF mutates_billing THEN
            SELECT ur.role::text INTO caller_role
            FROM public.user_roles ur
            WHERE ur.id = auth.uid();

            IF COALESCE(caller_role, '') <> 'ADMIN' THEN
                RAISE EXCEPTION 'Only ADMIN may modify plan_override or bonus_analysis_credits'
                    USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "trg_protect_user_usage_billing_columns" ON "public"."user_usage";
CREATE TRIGGER "trg_protect_user_usage_billing_columns"
    BEFORE INSERT OR UPDATE ON "public"."user_usage"
    FOR EACH ROW
    EXECUTE FUNCTION "public"."protect_user_usage_billing_columns"();

-- 3. CRITICAL (P1-1): Stop anonymous token harvesting on public.reports
--    Drop direct anon SELECT on reports so anon cannot SELECT share_token.
--    All public/tokenized reads go strictly through SECURITY DEFINER get_shared_report_by_slug(),
--    which NEVER exposes share_token and enforces is_public = true OR exact active share_token.
DROP POLICY IF EXISTS "REPORTS_PUBLIC_ANON_SELECT" ON "public"."reports";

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
        OR (
            r.share_token IS NOT NULL
            AND p_share_token IS NOT NULL
            AND length(p_share_token) >= 16
            AND r.share_token = p_share_token
        )
      )
    ORDER BY r.updated_at DESC
    LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION "public"."get_shared_report_by_slug"("text", "text") TO "anon", "authenticated", "service_role";

-- 4. Revoke legacy overly permissive anon grants on embeddings & document_files
DO $$ BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'embeddings'
    ) THEN
        EXECUTE 'REVOKE ALL ON TABLE public.embeddings FROM anon';
    END IF;
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'document_files'
    ) THEN
        EXECUTE 'REVOKE ALL ON TABLE public.document_files FROM anon';
    END IF;
END $$;

-- 5. Allow duplicate filenames per user (identity is external_id / unique file_path)
ALTER TABLE "public"."document_files"
    DROP CONSTRAINT IF EXISTS "document_files_owner_name_key";

-- 6. Revoke Supabase template default anon grants on future objects created in public
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM PUBLIC, "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON FUNCTIONS FROM PUBLIC, "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON TABLES FROM PUBLIC, "anon";


