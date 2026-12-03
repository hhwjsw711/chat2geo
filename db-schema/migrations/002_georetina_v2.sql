-- ============================================================
-- chat2geo · GeoRetina 2.0 Additive Schema Migration (002)
-- Safe & idempotent to run on top of existing db-schema/schema.sql
-- ============================================================

-- 0. Ensure new-user signup trigger preserves organization metadata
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
    'USER',
    'Essentials',
    CURRENT_DATE,
    CURRENT_DATE + INTERVAL '1 year'
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_usage (id, requests_count, knowledge_base_docs_count)
  VALUES (NEW.id, 0, 0)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- 1. Projects (Workspace folders organizing chats)
CREATE TABLE IF NOT EXISTS "public"."projects" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL PRIMARY KEY,
    "user_id" "uuid" NOT NULL REFERENCES "auth"."users"("id") ON DELETE CASCADE,
    "name" character varying(255) NOT NULL,
    "description" "text" DEFAULT ''::text NOT NULL,
    "icon" character varying(64) DEFAULT 'folder'::character varying NOT NULL,
    "visibility" character varying(32) DEFAULT 'private'::character varying NOT NULL,
    "is_system_default" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."projects"
    ADD COLUMN IF NOT EXISTS "icon" character varying(64) DEFAULT 'folder'::character varying NOT NULL;

CREATE INDEX IF NOT EXISTS "projects_user_id_idx" ON "public"."projects" ("user_id");

-- 2. Extend chats & messages for GeoRetina 2.0
ALTER TABLE "public"."chats"
    ADD COLUMN IF NOT EXISTS "project_id" "uuid" REFERENCES "public"."projects"("id") ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT "now"(),
    ADD COLUMN IF NOT EXISTS "metadata" "jsonb" DEFAULT '{}'::jsonb;

ALTER TABLE "public"."messages"
    ADD COLUMN IF NOT EXISTS "structured_payload" "jsonb";

-- 3. Persistent Agent Memories
CREATE TABLE IF NOT EXISTS "public"."memories" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL PRIMARY KEY,
    "user_id" "uuid" NOT NULL REFERENCES "auth"."users"("id") ON DELETE CASCADE,
    "content" "text" NOT NULL,
    "category" character varying(64) DEFAULT 'general'::character varying NOT NULL,
    "source_chat_id" "uuid" REFERENCES "public"."chats"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

CREATE INDEX IF NOT EXISTS "memories_user_id_idx" ON "public"."memories" ("user_id");

-- 4. Saved ROI Geometries
CREATE TABLE IF NOT EXISTS "public"."roi_geometries" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL PRIMARY KEY,
    "user_id" "uuid" NOT NULL REFERENCES "auth"."users"("id") ON DELETE CASCADE,
    "chat_id" "uuid" REFERENCES "public"."chats"("id") ON DELETE SET NULL,
    "name" character varying(255) NOT NULL,
    "geometry" "jsonb" NOT NULL,
    "area_sq_km" double precision,
    "source" character varying(64) DEFAULT 'drawn'::character varying NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

CREATE INDEX IF NOT EXISTS "roi_geometries_user_id_idx" ON "public"."roi_geometries" ("user_id");

-- 5. Geospatial Analysis Jobs & Outputs
CREATE TABLE IF NOT EXISTS "public"."analysis_jobs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL PRIMARY KEY,
    "user_id" "uuid" NOT NULL REFERENCES "auth"."users"("id") ON DELETE CASCADE,
    "chat_id" "uuid" REFERENCES "public"."chats"("id") ON DELETE SET NULL,
    "analysis_type" character varying(128) NOT NULL,
    "title" character varying(255) NOT NULL,
    "status" character varying(32) DEFAULT 'queued'::character varying NOT NULL,
    "progress" integer DEFAULT 0 NOT NULL,
    "engine" character varying(64) DEFAULT 'open-data'::character varying NOT NULL,
    "params" "jsonb" DEFAULT '{}'::jsonb NOT NULL,
    "stats" "jsonb",
    "layer_data" "jsonb",
    "report_id" "uuid",
    "error_message" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "completed_at" timestamp with time zone
);

ALTER TABLE "public"."analysis_jobs"
    ADD COLUMN IF NOT EXISTS "report_id" "uuid";

CREATE INDEX IF NOT EXISTS "analysis_jobs_user_id_idx" ON "public"."analysis_jobs" ("user_id");
CREATE INDEX IF NOT EXISTS "analysis_jobs_chat_id_idx" ON "public"."analysis_jobs" ("chat_id");

-- 6. Structured GeoRetina Reports
CREATE TABLE IF NOT EXISTS "public"."reports" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL PRIMARY KEY,
    "user_id" "uuid" NOT NULL REFERENCES "auth"."users"("id") ON DELETE CASCADE,
    "chat_id" "uuid" REFERENCES "public"."chats"("id") ON DELETE SET NULL,
    "slug" character varying(255) NOT NULL,
    "category" character varying(255) DEFAULT 'GEOSPATIAL INSIGHTS REPORT'::character varying NOT NULL,
    "title" character varying(255) NOT NULL,
    "subtitle" "text" DEFAULT ''::text NOT NULL,
    "payload" "jsonb" NOT NULL,
    "share_token" character varying(128),
    "is_public" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

CREATE INDEX IF NOT EXISTS "reports_user_id_idx" ON "public"."reports" ("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "reports_user_slug_uidx" ON "public"."reports" ("user_id", "slug");
CREATE INDEX IF NOT EXISTS "reports_slug_idx" ON "public"."reports" ("slug");
CREATE UNIQUE INDEX IF NOT EXISTS "reports_share_token_uidx" ON "public"."reports" ("share_token") WHERE "share_token" IS NOT NULL;

-- 7. Analysis Tasks & Recurring Schedules
CREATE TABLE IF NOT EXISTS "public"."scheduled_tasks" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL PRIMARY KEY,
    "user_id" "uuid" NOT NULL REFERENCES "auth"."users"("id") ON DELETE CASCADE,
    "project_id" "uuid" REFERENCES "public"."projects"("id") ON DELETE SET NULL,
    "title" character varying(255) NOT NULL,
    "prompt" "text" NOT NULL,
    "analysis_type" character varying(128) DEFAULT 'lulc_dynamic_world'::character varying NOT NULL,
    "location" character varying(255) DEFAULT ''::character varying NOT NULL,
    "kind" character varying(32) DEFAULT 'schedule'::character varying NOT NULL,
    "cron_expression" character varying(128),
    "status" character varying(32) DEFAULT 'active'::character varying NOT NULL,
    "outcome" character varying(32),
    "last_run_at" timestamp with time zone,
    "next_run_at" timestamp with time zone,
    "last_result_summary" "text",
    "last_job_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."scheduled_tasks"
    ADD COLUMN IF NOT EXISTS "last_job_id" "uuid";

CREATE INDEX IF NOT EXISTS "scheduled_tasks_user_id_idx" ON "public"."scheduled_tasks" ("user_id");

-- 8. API Keys (GeoRetina AI API v1)
CREATE TABLE IF NOT EXISTS "public"."api_keys" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL PRIMARY KEY,
    "user_id" "uuid" NOT NULL REFERENCES "auth"."users"("id") ON DELETE CASCADE,
    "name" character varying(255) NOT NULL,
    "key_prefix" character varying(32) NOT NULL,
    "key_hash" character varying(128) NOT NULL UNIQUE,
    "scopes" "text"[] DEFAULT ARRAY['chats:read','chats:write','analyses:read','analyses:write','jobs:read','roi:read','roi:write','usage:read']::text[] NOT NULL,
    "request_count" integer DEFAULT 0 NOT NULL,
    "last_used_at" timestamp with time zone,
    "revoked_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

CREATE INDEX IF NOT EXISTS "api_keys_user_id_idx" ON "public"."api_keys" ("user_id");

-- 9. Document Groups & Knowledge Base Metadata Extensions
CREATE TABLE IF NOT EXISTS "public"."document_groups" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL PRIMARY KEY,
    "user_id" "uuid" NOT NULL REFERENCES "auth"."users"("id") ON DELETE CASCADE,
    "name" character varying(255) NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

CREATE INDEX IF NOT EXISTS "document_groups_user_id_idx" ON "public"."document_groups" ("user_id");

ALTER TABLE "public"."document_files"
    ADD COLUMN IF NOT EXISTS "mime_type" character varying(128) DEFAULT 'application/pdf'::character varying,
    ADD COLUMN IF NOT EXISTS "content_text" "text",
    ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT "now"();

-- 10. User Integrations (OAuth / Connected Services)
CREATE TABLE IF NOT EXISTS "public"."user_integrations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL PRIMARY KEY,
    "user_id" "uuid" NOT NULL REFERENCES "auth"."users"("id") ON DELETE CASCADE,
    "provider" character varying(64) NOT NULL,
    "status" character varying(32) DEFAULT 'disconnected'::character varying NOT NULL,
    "account_label" character varying(255),
    "metadata" "jsonb" DEFAULT '{}'::jsonb NOT NULL,
    "connected_at" timestamp with time zone,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    UNIQUE ("user_id", "provider")
);

CREATE INDEX IF NOT EXISTS "user_integrations_user_id_idx" ON "public"."user_integrations" ("user_id");

-- 11. Row-Level Security Policies (strictly split by operation)
ALTER TABLE "public"."projects" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."memories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."roi_geometries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."analysis_jobs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."scheduled_tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."api_keys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."document_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."user_integrations" ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'projects' AND policyname = 'PROJECTS_OWNER') THEN
        CREATE POLICY "PROJECTS_OWNER" ON "public"."projects" TO "authenticated" USING ("user_id" = "auth"."uid"()) WITH CHECK ("user_id" = "auth"."uid"());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'memories' AND policyname = 'MEMORIES_OWNER') THEN
        CREATE POLICY "MEMORIES_OWNER" ON "public"."memories" TO "authenticated" USING ("user_id" = "auth"."uid"()) WITH CHECK ("user_id" = "auth"."uid"());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'roi_geometries' AND policyname = 'ROI_OWNER') THEN
        CREATE POLICY "ROI_OWNER" ON "public"."roi_geometries" TO "authenticated" USING ("user_id" = "auth"."uid"()) WITH CHECK ("user_id" = "auth"."uid"());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'analysis_jobs' AND policyname = 'ANALYSIS_JOBS_OWNER') THEN
        CREATE POLICY "ANALYSIS_JOBS_OWNER" ON "public"."analysis_jobs" TO "authenticated" USING ("user_id" = "auth"."uid"()) WITH CHECK ("user_id" = "auth"."uid"());
    END IF;

    -- Drop legacy over-broad REPORTS_OWNER policy if present, and split per command
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'reports' AND policyname = 'REPORTS_OWNER') THEN
        DROP POLICY "REPORTS_OWNER" ON "public"."reports";
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'reports' AND policyname = 'REPORTS_SELECT') THEN
        CREATE POLICY "REPORTS_SELECT" ON "public"."reports" FOR SELECT TO "authenticated" USING ("user_id" = "auth"."uid"() OR "is_public" = true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'reports' AND policyname = 'REPORTS_PUBLIC_ANON_SELECT') THEN
        CREATE POLICY "REPORTS_PUBLIC_ANON_SELECT" ON "public"."reports" FOR SELECT TO "anon" USING ("is_public" = true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'reports' AND policyname = 'REPORTS_INSERT') THEN
        CREATE POLICY "REPORTS_INSERT" ON "public"."reports" FOR INSERT TO "authenticated" WITH CHECK ("user_id" = "auth"."uid"());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'reports' AND policyname = 'REPORTS_UPDATE') THEN
        CREATE POLICY "REPORTS_UPDATE" ON "public"."reports" FOR UPDATE TO "authenticated" USING ("user_id" = "auth"."uid"()) WITH CHECK ("user_id" = "auth"."uid"());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'reports' AND policyname = 'REPORTS_DELETE') THEN
        CREATE POLICY "REPORTS_DELETE" ON "public"."reports" FOR DELETE TO "authenticated" USING ("user_id" = "auth"."uid"());
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'scheduled_tasks' AND policyname = 'TASKS_OWNER') THEN
        CREATE POLICY "TASKS_OWNER" ON "public"."scheduled_tasks" TO "authenticated" USING ("user_id" = "auth"."uid"()) WITH CHECK ("user_id" = "auth"."uid"());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'api_keys' AND policyname = 'API_KEYS_OWNER') THEN
        CREATE POLICY "API_KEYS_OWNER" ON "public"."api_keys" TO "authenticated" USING ("user_id" = "auth"."uid"()) WITH CHECK ("user_id" = "auth"."uid"());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'document_groups' AND policyname = 'DOC_GROUPS_OWNER') THEN
        CREATE POLICY "DOC_GROUPS_OWNER" ON "public"."document_groups" TO "authenticated" USING ("user_id" = "auth"."uid"()) WITH CHECK ("user_id" = "auth"."uid"());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'user_integrations' AND policyname = 'USER_INTEGRATIONS_OWNER') THEN
        CREATE POLICY "USER_INTEGRATIONS_OWNER" ON "public"."user_integrations" TO "authenticated" USING ("user_id" = "auth"."uid"()) WITH CHECK ("user_id" = "auth"."uid"());
    END IF;
END $$;
