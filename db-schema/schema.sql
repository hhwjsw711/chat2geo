-- ============================================================
-- chat2geo · GeoRetina 2.0 完整数据库初始化脚本（已合并 002 / 003 / 004）
--
-- 说明：
--   - 全新空白 Supabase 项目：仅需执行本文件一次即可建全表、函数、触发器与 RLS 加固策略。
--   - 已运行过旧版 schema.sql 的存量项目：请按序运行 db-schema/migrations/ 下的增量脚本，
--     无需重复执行本文件。
--
-- 已内置整合的全部关键修复与 GeoRetina 2.0 扩展：
--   1. v1 基础修复：create_user_usage_row() SECURITY DEFINER、auth.users 注册触发器绑定、
--      user_usage.user_id 唯一约束、updated_at 默认值修复、search_gee_datasets_ft() plainto_tsquery 修复
--   2. 002_georetina_v2.sql：projects / memories / roi_geometries / analysis_jobs / reports /
--      scheduled_tasks / api_keys / document_groups / user_integrations 与 chats/messages/document_files 扩展
--   3. 003_georetina_v2_fixes.sql：修复 handle_new_auth_user() 插入 user_usage(user_id)、
--      补齐计费遥测列/任务列/API Key 列/文档 external_id & chunks 列、verify_api_key_hash() RPC
--   4. 004_security_and_billing_hardening.sql：user_roles 列级权限与防提权触发器、
--      user_usage 计费覆盖列与防篡改触发器、reports 匿名 token 收割防护（仅走 get_shared_report_by_slug RPC）、
--      撤销 anon 对 document_files/embeddings 权限、允许同用户同名文档（改用 file_path / external_id 标识）
-- ============================================================

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";
CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";
CREATE EXTENSION IF NOT EXISTS "vector" WITH SCHEMA "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';


-- ============================================================
-- Enums
-- ============================================================

CREATE TYPE "public"."subscription_tier_enum" AS ENUM (
    'Essentials',
    'Pro',
    'Enterprise'
);

ALTER TYPE "public"."subscription_tier_enum" OWNER TO "postgres";


CREATE TYPE "public"."user_role_enum" AS ENUM (
    'ADMIN',
    'USER',
    'TRIAL',
    'VIEWER'
);

ALTER TYPE "public"."user_role_enum" OWNER TO "postgres";


-- ============================================================
-- Functions & RPCs
-- ============================================================

CREATE OR REPLACE FUNCTION "public"."create_user_usage_row"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER SET "search_path" = ''
    AS $$
BEGIN
  INSERT INTO public.user_usage (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."create_user_usage_row"() OWNER TO "postgres";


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

ALTER FUNCTION "public"."handle_new_auth_user"() OWNER TO "postgres";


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

ALTER FUNCTION "public"."protect_user_roles_privileged_columns"() OWNER TO "postgres";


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

ALTER FUNCTION "public"."protect_user_usage_billing_columns"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."search_documents_by_similarity"(
    "query_embedding" "public"."vector",
    "match_count" integer DEFAULT NULL::integer,
    "filter" "jsonb" DEFAULT '{}'::"jsonb"
) RETURNS TABLE("id" bigint, "content" "text", "metadata" "jsonb")
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  RETURN QUERY
  SELECT
    e.id,
    e.content,
    e.metadata
      || jsonb_build_object('similarity', 1 - (e.embedding <=> query_embedding)) AS metadata
  FROM public.embeddings e
  JOIN public.document_files f ON f.id = e.file_id
  WHERE
    f.owner = (filter->>'owner')::uuid
  ORDER BY
    e.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

ALTER FUNCTION "public"."search_documents_by_similarity"("query_embedding" "public"."vector", "match_count" integer, "filter" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."search_documents_by_similarity"(
    "query_embedding" "public"."vector",
    "match_count" integer DEFAULT NULL::integer,
    "owner_uuid" "uuid" DEFAULT NULL::"uuid",
    "metadata_filter" "jsonb" DEFAULT '{}'::"jsonb"
) RETURNS TABLE("id" bigint, "content" "text", "metadata" "jsonb")
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  RETURN QUERY
  SELECT
    e.id,
    e.content,
    e.metadata
      || jsonb_build_object('similarity', 1 - (e.embedding <=> query_embedding)) AS metadata
  FROM public.embeddings e
  JOIN public.document_files f ON f.id = e.file_id
  WHERE
    (owner_uuid IS NULL OR f.owner = owner_uuid)
    AND (
      metadata_filter = '{}'
      OR e.metadata @> metadata_filter
    )
  ORDER BY
    e.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

ALTER FUNCTION "public"."search_documents_by_similarity"("query_embedding" "public"."vector", "match_count" integer, "owner_uuid" "uuid", "metadata_filter" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."search_gee_datasets_ft"("query" "text")
RETURNS TABLE(
    "id" integer,
    "dataset_id" "text",
    "asset_url" "text",
    "type" "text",
    "start_date" "date",
    "end_date" "date",
    "title" "text",
    "rank" real
)
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  RETURN QUERY
  SELECT
    gd.id,
    gd.dataset_id,
    gd.asset_url,
    gd.type,
    gd.start_date,
    gd.end_date,
    gd.title,
    ts_rank(gd.search_vector, plainto_tsquery('simple', regexp_replace(query, '-', ' ', 'g'))) AS rank
  FROM public.gee_datasets gd
  WHERE gd.search_vector @@ plainto_tsquery('simple', regexp_replace(query, '-', ' ', 'g'))
  ORDER BY rank DESC;
END;
$$;

ALTER FUNCTION "public"."search_gee_datasets_ft"("query" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_user_usage_docs_count"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  affected_user UUID;
BEGIN
  affected_user := COALESCE(NEW.owner, OLD.owner);

  UPDATE public.user_usage
  SET knowledge_base_docs_count = (
    SELECT COUNT(*)
    FROM public.document_files
    WHERE owner = affected_user
  ),
  updated_at = now()
  WHERE user_id = affected_user;

  RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."update_user_usage_docs_count"() OWNER TO "postgres";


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

ALTER FUNCTION "public"."verify_api_key_hash"("text") OWNER TO "postgres";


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

ALTER FUNCTION "public"."get_shared_report_by_slug"("text", "text") OWNER TO "postgres";


-- ============================================================
-- Tables
-- ============================================================

SET default_tablespace = '';
SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."user_roles" (
    "id" "uuid" NOT NULL,
    "name" character varying(255) NOT NULL,
    "email" character varying(255) NOT NULL,
    "organization" character varying(255),
    "role" "public"."user_role_enum" NOT NULL,
    "license_start" "date",
    "license_end" "date",
    "created_at" timestamp without time zone DEFAULT "now"(),
    "subscription_tier" "public"."subscription_tier_enum" DEFAULT 'Essentials'::"public"."subscription_tier_enum" NOT NULL
);

ALTER TABLE "public"."user_roles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_usage" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "requests_count" integer DEFAULT 0 NOT NULL,
    "knowledge_base_docs_count" integer DEFAULT 0 NOT NULL,
    "analysis_credits_used" integer DEFAULT 0 NOT NULL,
    "export_credits_used" integer DEFAULT 0 NOT NULL,
    "api_requests_count" integer DEFAULT 0 NOT NULL,
    "plan_override" character varying(32),
    "bonus_analysis_credits" integer DEFAULT 0 NOT NULL,
    "updated_at" timestamp without time zone DEFAULT "now"(),
    CONSTRAINT "user_usage_user_id_unique" UNIQUE ("user_id")
);

ALTER TABLE "public"."user_usage" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."projects" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" character varying(255) NOT NULL,
    "description" "text" DEFAULT ''::"text" NOT NULL,
    "icon" character varying(64) DEFAULT 'folder'::character varying NOT NULL,
    "visibility" character varying(32) DEFAULT 'private'::character varying NOT NULL,
    "is_system_default" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."projects" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."chats" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "userId" "uuid",
    "project_id" "uuid",
    "chatTitle" character varying(255),
    "createdAt" timestamp without time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "metadata" "jsonb" DEFAULT '{}'::"jsonb"
);

ALTER TABLE "public"."chats" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."document_groups" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" character varying(255) NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."document_groups" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."document_files" (
    "id" bigint NOT NULL,
    "name" "text" NOT NULL,
    "owner" "uuid" NOT NULL,
    "number_of_pages" integer,
    "created_at" timestamp without time zone DEFAULT "now"() NOT NULL,
    "file_path" "text" NOT NULL,
    "folder_id" "text",
    "mime_type" character varying(128) DEFAULT 'application/pdf'::character varying,
    "content_text" "text",
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "external_id" "uuid",
    "file_type" character varying(32) DEFAULT 'PDF'::character varying,
    "size_bytes" bigint DEFAULT 0 NOT NULL,
    "owner_name" character varying(255) DEFAULT ''::character varying,
    "chunks" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL
);

ALTER TABLE "public"."document_files" OWNER TO "postgres";

ALTER TABLE "public"."document_files" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."document_files_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


CREATE TABLE IF NOT EXISTS "public"."drafted_reports" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "userId" "uuid",
    "title" character varying(255) NOT NULL,
    "content" "text",
    "createdAt" timestamp without time zone DEFAULT "now"()
);

ALTER TABLE "public"."drafted_reports" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."embeddings" (
    "id" bigint NOT NULL,
    "content" "text",
    "metadata" "jsonb",
    "embedding" "public"."vector"(3072),
    "file_id" bigint NOT NULL
);

ALTER TABLE "public"."embeddings" OWNER TO "postgres";

CREATE SEQUENCE IF NOT EXISTS "public"."embeddings_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER TABLE "public"."embeddings_id_seq" OWNER TO "postgres";
ALTER SEQUENCE "public"."embeddings_id_seq" OWNED BY "public"."embeddings"."id";


CREATE TABLE IF NOT EXISTS "public"."gee_datasets" (
    "id" integer NOT NULL,
    "dataset_id" "text",
    "asset_url" "text",
    "provider" "text",
    "title" "text",
    "start_date" "date",
    "end_date" "date",
    "tags" "text",
    "type" "text",
    "thumbnail_url" "text",
    "search_vector" "tsvector"
);

ALTER TABLE "public"."gee_datasets" OWNER TO "postgres";

CREATE SEQUENCE IF NOT EXISTS "public"."gee_datasets_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER TABLE "public"."gee_datasets_id_seq" OWNER TO "postgres";
ALTER SEQUENCE "public"."gee_datasets_id_seq" OWNED BY "public"."gee_datasets"."id";


CREATE TABLE IF NOT EXISTS "public"."messages" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "chatId" "uuid",
    "draftedReportId" "uuid",
    "role" character varying(50) NOT NULL,
    "content" "json" NOT NULL,
    "createdAt" timestamp without time zone DEFAULT "now"(),
    "toolResult" "jsonb",
    "structured_payload" "jsonb"
);

ALTER TABLE "public"."messages" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."memories" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "content" "text" NOT NULL,
    "category" character varying(64) DEFAULT 'general'::character varying NOT NULL,
    "source_chat_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."memories" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."roi_geometries" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "chat_id" "uuid",
    "name" character varying(255) NOT NULL,
    "geometry" "jsonb" NOT NULL,
    "area_sq_km" double precision,
    "source" character varying(64) DEFAULT 'drawn'::character varying NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."roi_geometries" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."analysis_jobs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "chat_id" "uuid",
    "analysis_type" character varying(128) NOT NULL,
    "title" character varying(255) NOT NULL,
    "status" character varying(32) DEFAULT 'queued'::character varying NOT NULL,
    "progress" integer DEFAULT 0 NOT NULL,
    "engine" character varying(64) DEFAULT 'open-data'::character varying NOT NULL,
    "params" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "stats" "jsonb",
    "layer_data" "jsonb",
    "report_id" "uuid",
    "error_message" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "completed_at" timestamp with time zone
);

ALTER TABLE "public"."analysis_jobs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."reports" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "chat_id" "uuid",
    "slug" character varying(255) NOT NULL,
    "category" character varying(255) DEFAULT 'GEOSPATIAL INSIGHTS REPORT'::character varying NOT NULL,
    "title" character varying(255) NOT NULL,
    "subtitle" "text" DEFAULT ''::"text" NOT NULL,
    "payload" "jsonb" NOT NULL,
    "share_token" character varying(128),
    "is_public" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."reports" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."scheduled_tasks" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "project_id" "uuid",
    "project_name" character varying(255),
    "title" character varying(255) NOT NULL,
    "prompt" "text" NOT NULL,
    "analysis_type" character varying(128) DEFAULT 'lulc_dynamic_world'::character varying NOT NULL,
    "location" character varying(255) DEFAULT ''::character varying NOT NULL,
    "kind" character varying(32) DEFAULT 'schedule'::character varying NOT NULL,
    "cron_expression" character varying(128),
    "status" character varying(32) DEFAULT 'active'::character varying NOT NULL,
    "outcome" character varying(32),
    "duration_seconds" integer,
    "last_run_at" timestamp with time zone,
    "next_run_at" timestamp with time zone,
    "last_result_summary" "text",
    "last_job_id" "uuid",
    "last_chat_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."scheduled_tasks" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."api_keys" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" character varying(255) NOT NULL,
    "key_prefix" character varying(32) NOT NULL,
    "key_hash" character varying(128) NOT NULL,
    "scopes" "text"[] DEFAULT ARRAY['chats:read','chats:write','analyses:read','analyses:write','jobs:read','roi:read','roi:write','usage:read']::"text"[] NOT NULL,
    "request_count" integer DEFAULT 0 NOT NULL,
    "last_used_at" timestamp with time zone,
    "revoked_at" timestamp with time zone,
    "expires_at" timestamp with time zone,
    "owner_role" character varying(32) DEFAULT 'USER'::character varying NOT NULL,
    "owner_tier" character varying(32) DEFAULT 'Essentials'::character varying NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."api_keys" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_integrations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "provider" character varying(64) NOT NULL,
    "status" character varying(32) DEFAULT 'disconnected'::character varying NOT NULL,
    "account_label" character varying(255),
    "metadata" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "connected_at" timestamp with time zone,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."user_integrations" OWNER TO "postgres";


-- ============================================================
-- Sequence Defaults & Primary / Unique Constraints
-- ============================================================

ALTER TABLE ONLY "public"."embeddings"
    ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."embeddings_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."gee_datasets"
    ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."gee_datasets_id_seq"'::"regclass");


ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_email_key" UNIQUE ("email");

ALTER TABLE ONLY "public"."user_usage"
    ADD CONSTRAINT "user_usage_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."projects"
    ADD CONSTRAINT "projects_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."chats"
    ADD CONSTRAINT "chats_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."document_groups"
    ADD CONSTRAINT "document_groups_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."document_files"
    ADD CONSTRAINT "document_files_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."document_files"
    ADD CONSTRAINT "document_files_file_path_key" UNIQUE ("file_path");

ALTER TABLE ONLY "public"."drafted_reports"
    ADD CONSTRAINT "drafted_reports_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."embeddings"
    ADD CONSTRAINT "embeddings_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."gee_datasets"
    ADD CONSTRAINT "gee_datasets_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."memories"
    ADD CONSTRAINT "memories_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."roi_geometries"
    ADD CONSTRAINT "roi_geometries_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."analysis_jobs"
    ADD CONSTRAINT "analysis_jobs_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."scheduled_tasks"
    ADD CONSTRAINT "scheduled_tasks_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."api_keys"
    ADD CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."api_keys"
    ADD CONSTRAINT "api_keys_key_hash_key" UNIQUE ("key_hash");

ALTER TABLE ONLY "public"."user_integrations"
    ADD CONSTRAINT "user_integrations_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."user_integrations"
    ADD CONSTRAINT "user_integrations_user_id_provider_key" UNIQUE ("user_id", "provider");


-- ============================================================
-- Indexes
-- ============================================================

CREATE INDEX IF NOT EXISTS "gee_datasets_dataset_id_idx" ON "public"."gee_datasets" USING "btree" ("lower"("dataset_id"));
CREATE INDEX IF NOT EXISTS "gee_datasets_search_idx" ON "public"."gee_datasets" USING "gin" ("search_vector");
CREATE INDEX IF NOT EXISTS "gee_datasets_title_idx" ON "public"."gee_datasets" USING "btree" ("lower"("title"));

CREATE INDEX IF NOT EXISTS "projects_user_id_idx" ON "public"."projects" ("user_id");
CREATE INDEX IF NOT EXISTS "memories_user_id_idx" ON "public"."memories" ("user_id");
CREATE INDEX IF NOT EXISTS "roi_geometries_user_id_idx" ON "public"."roi_geometries" ("user_id");
CREATE INDEX IF NOT EXISTS "analysis_jobs_user_id_idx" ON "public"."analysis_jobs" ("user_id");
CREATE INDEX IF NOT EXISTS "analysis_jobs_chat_id_idx" ON "public"."analysis_jobs" ("chat_id");
CREATE INDEX IF NOT EXISTS "reports_user_id_idx" ON "public"."reports" ("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "reports_user_slug_uidx" ON "public"."reports" ("user_id", "slug");
CREATE INDEX IF NOT EXISTS "reports_slug_idx" ON "public"."reports" ("slug");
CREATE UNIQUE INDEX IF NOT EXISTS "reports_share_token_uidx" ON "public"."reports" ("share_token") WHERE "share_token" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "scheduled_tasks_user_id_idx" ON "public"."scheduled_tasks" ("user_id");
CREATE INDEX IF NOT EXISTS "api_keys_user_id_idx" ON "public"."api_keys" ("user_id");
CREATE INDEX IF NOT EXISTS "document_groups_user_id_idx" ON "public"."document_groups" ("user_id");
CREATE INDEX IF NOT EXISTS "user_integrations_user_id_idx" ON "public"."user_integrations" ("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "document_files_owner_external_id_uidx"
    ON "public"."document_files" ("owner", "external_id")
    WHERE "external_id" IS NOT NULL;


-- ============================================================
-- Foreign Keys
-- ============================================================

ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."user_usage"
    ADD CONSTRAINT "user_usage_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."user_roles"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."projects"
    ADD CONSTRAINT "projects_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."chats"
    ADD CONSTRAINT "chats_user_id_fkey" FOREIGN KEY ("userId") REFERENCES "public"."user_roles"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."chats"
    ADD CONSTRAINT "chats_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."document_groups"
    ADD CONSTRAINT "document_groups_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."document_files"
    ADD CONSTRAINT "document_files_owner_fkey" FOREIGN KEY ("owner") REFERENCES "public"."user_roles"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."drafted_reports"
    ADD CONSTRAINT "drafted_reports_user_id_fkey" FOREIGN KEY ("userId") REFERENCES "public"."user_roles"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."embeddings"
    ADD CONSTRAINT "embeddings_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "public"."document_files"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_chat_id_fkey" FOREIGN KEY ("chatId") REFERENCES "public"."chats"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_drafted_report_id_fkey" FOREIGN KEY ("draftedReportId") REFERENCES "public"."drafted_reports"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."memories"
    ADD CONSTRAINT "memories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."memories"
    ADD CONSTRAINT "memories_source_chat_id_fkey" FOREIGN KEY ("source_chat_id") REFERENCES "public"."chats"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."roi_geometries"
    ADD CONSTRAINT "roi_geometries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."roi_geometries"
    ADD CONSTRAINT "roi_geometries_chat_id_fkey" FOREIGN KEY ("chat_id") REFERENCES "public"."chats"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."analysis_jobs"
    ADD CONSTRAINT "analysis_jobs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."analysis_jobs"
    ADD CONSTRAINT "analysis_jobs_chat_id_fkey" FOREIGN KEY ("chat_id") REFERENCES "public"."chats"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_chat_id_fkey" FOREIGN KEY ("chat_id") REFERENCES "public"."chats"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."scheduled_tasks"
    ADD CONSTRAINT "scheduled_tasks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."scheduled_tasks"
    ADD CONSTRAINT "scheduled_tasks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."api_keys"
    ADD CONSTRAINT "api_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."user_integrations"
    ADD CONSTRAINT "user_integrations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


-- ============================================================
-- Triggers
-- ============================================================

CREATE OR REPLACE TRIGGER "trigger_update_docs_count"
    AFTER INSERT OR DELETE OR UPDATE OF "owner" ON "public"."document_files"
    FOR EACH ROW EXECUTE FUNCTION "public"."update_user_usage_docs_count"();

CREATE OR REPLACE TRIGGER "user_roles_after_insert"
    AFTER INSERT ON "public"."user_roles"
    FOR EACH ROW EXECUTE FUNCTION "public"."create_user_usage_row"();

CREATE OR REPLACE TRIGGER "trg_protect_user_roles_privileged_columns"
    BEFORE UPDATE ON "public"."user_roles"
    FOR EACH ROW EXECUTE FUNCTION "public"."protect_user_roles_privileged_columns"();

CREATE OR REPLACE TRIGGER "trg_protect_user_usage_billing_columns"
    BEFORE INSERT OR UPDATE ON "public"."user_usage"
    FOR EACH ROW EXECUTE FUNCTION "public"."protect_user_usage_billing_columns"();

DROP TRIGGER IF EXISTS "on_auth_user_created" ON "auth"."users";
CREATE TRIGGER "on_auth_user_created"
    AFTER INSERT ON "auth"."users"
    FOR EACH ROW EXECUTE FUNCTION "public"."handle_new_auth_user"();


-- ============================================================
-- Row-Level Security (RLS)
-- ============================================================

ALTER TABLE "public"."user_roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."user_usage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."projects" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."chats" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."document_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."document_files" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."drafted_reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."embeddings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."gee_datasets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."memories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."roi_geometries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."analysis_jobs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."scheduled_tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."api_keys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."user_integrations" ENABLE ROW LEVEL SECURITY;


-- Core v1 policies
CREATE POLICY "AUTHENTICATED" ON "public"."chats"
    TO "authenticated"
    USING (("userId" = "auth"."uid"()))
    WITH CHECK (("userId" = "auth"."uid"()));

CREATE POLICY "AUTHENTICATED" ON "public"."document_files"
    TO "authenticated"
    USING ((EXISTS (
        SELECT 1 FROM "public"."user_roles"
        WHERE (("user_roles"."id" = "document_files"."owner") AND ("user_roles"."id" = "auth"."uid"()))
    )))
    WITH CHECK ((EXISTS (
        SELECT 1 FROM "public"."user_roles"
        WHERE (("user_roles"."id" = "document_files"."owner") AND ("user_roles"."id" = "auth"."uid"()))
    )));

CREATE POLICY "AUTHENTICATED" ON "public"."embeddings"
    TO "authenticated"
    USING ((EXISTS (
        SELECT 1 FROM "public"."document_files"
        WHERE (("document_files"."id" = "embeddings"."file_id") AND (EXISTS (
            SELECT 1 FROM "public"."user_roles"
            WHERE (("user_roles"."id" = "document_files"."owner") AND ("user_roles"."id" = "auth"."uid"()))
        )))
    )))
    WITH CHECK ((EXISTS (
        SELECT 1 FROM "public"."document_files"
        WHERE (("document_files"."id" = "embeddings"."file_id") AND (EXISTS (
            SELECT 1 FROM "public"."user_roles"
            WHERE (("user_roles"."id" = "document_files"."owner") AND ("user_roles"."id" = "auth"."uid"()))
        )))
    )));

CREATE POLICY "AUTHENTICATED" ON "public"."messages"
    TO "authenticated"
    USING ((EXISTS (
        SELECT 1 FROM "public"."chats"
        WHERE (("chats"."id" = "messages"."chatId") AND ("chats"."userId" = "auth"."uid"()))
    )))
    WITH CHECK ((EXISTS (
        SELECT 1 FROM "public"."chats"
        WHERE (("chats"."id" = "messages"."chatId") AND ("chats"."userId" = "auth"."uid"()))
    )));

CREATE POLICY "Allow authenticated users to access their own roles" ON "public"."user_roles"
    FOR SELECT
    USING ((("auth"."uid"() IS NOT NULL) AND (("email")::"text" = "auth"."email"())));

CREATE POLICY "USER_ROLES_SELF_SELECT_BY_ID" ON "public"."user_roles"
    FOR SELECT
    TO "authenticated"
    USING ("id" = "auth"."uid"());

CREATE POLICY "INSERT" ON "public"."user_roles"
    FOR INSERT
    TO "service_role", "postgres"
    WITH CHECK (true);

CREATE POLICY "USER_ROLES_SELF_UPDATE_PROFILE" ON "public"."user_roles"
    FOR UPDATE
    TO "authenticated"
    USING ("id" = "auth"."uid"())
    WITH CHECK ("id" = "auth"."uid"());

CREATE POLICY "SELECT" ON "public"."gee_datasets"
    FOR SELECT
    TO "authenticated"
    USING (true);

CREATE POLICY "INSERT" ON "public"."user_usage"
    FOR INSERT
    TO "authenticated"
    WITH CHECK (("user_id" = "auth"."uid"()));

CREATE POLICY "SELECT" ON "public"."user_usage"
    FOR SELECT
    TO "authenticated"
    USING (("user_id" = "auth"."uid"()));

CREATE POLICY "UPDATE" ON "public"."user_usage"
    FOR UPDATE
    TO "authenticated"
    USING (("user_id" = "auth"."uid"()))
    WITH CHECK (("user_id" = "auth"."uid"()));

-- GeoRetina 2.0 policies
CREATE POLICY "PROJECTS_OWNER" ON "public"."projects"
    TO "authenticated"
    USING ("user_id" = "auth"."uid"())
    WITH CHECK ("user_id" = "auth"."uid"());

CREATE POLICY "MEMORIES_OWNER" ON "public"."memories"
    TO "authenticated"
    USING ("user_id" = "auth"."uid"())
    WITH CHECK ("user_id" = "auth"."uid"());

CREATE POLICY "ROI_OWNER" ON "public"."roi_geometries"
    TO "authenticated"
    USING ("user_id" = "auth"."uid"())
    WITH CHECK ("user_id" = "auth"."uid"());

CREATE POLICY "ANALYSIS_JOBS_OWNER" ON "public"."analysis_jobs"
    TO "authenticated"
    USING ("user_id" = "auth"."uid"())
    WITH CHECK ("user_id" = "auth"."uid"());

-- Reports: anon access is strictly via get_shared_report_by_slug() RPC (no direct anon SELECT)
CREATE POLICY "REPORTS_SELECT" ON "public"."reports"
    FOR SELECT
    TO "authenticated"
    USING ("user_id" = "auth"."uid"() OR "is_public" = true);

CREATE POLICY "REPORTS_INSERT" ON "public"."reports"
    FOR INSERT
    TO "authenticated"
    WITH CHECK ("user_id" = "auth"."uid"());

CREATE POLICY "REPORTS_UPDATE" ON "public"."reports"
    FOR UPDATE
    TO "authenticated"
    USING ("user_id" = "auth"."uid"())
    WITH CHECK ("user_id" = "auth"."uid"());

CREATE POLICY "REPORTS_DELETE" ON "public"."reports"
    FOR DELETE
    TO "authenticated"
    USING ("user_id" = "auth"."uid"());

CREATE POLICY "TASKS_OWNER" ON "public"."scheduled_tasks"
    TO "authenticated"
    USING ("user_id" = "auth"."uid"())
    WITH CHECK ("user_id" = "auth"."uid"());

CREATE POLICY "API_KEYS_OWNER" ON "public"."api_keys"
    TO "authenticated"
    USING ("user_id" = "auth"."uid"())
    WITH CHECK ("user_id" = "auth"."uid"());

CREATE POLICY "DOC_GROUPS_OWNER" ON "public"."document_groups"
    TO "authenticated"
    USING ("user_id" = "auth"."uid"())
    WITH CHECK ("user_id" = "auth"."uid"());

CREATE POLICY "USER_INTEGRATIONS_OWNER" ON "public"."user_integrations"
    TO "authenticated"
    USING ("user_id" = "auth"."uid"())
    WITH CHECK ("user_id" = "auth"."uid"());


-- ============================================================
-- Grants (Hardened Least-Privilege; explicitly overrides Supabase template defaults)
-- ============================================================

GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";

REVOKE ALL ON FUNCTION "public"."search_documents_by_similarity"("query_embedding" "public"."vector", "match_count" integer, "filter" "jsonb") FROM PUBLIC, "anon";
REVOKE ALL ON FUNCTION "public"."search_documents_by_similarity"("query_embedding" "public"."vector", "match_count" integer, "owner_uuid" "uuid", "metadata_filter" "jsonb") FROM PUBLIC, "anon";
REVOKE ALL ON FUNCTION "public"."search_gee_datasets_ft"("query" "text") FROM PUBLIC, "anon";

GRANT ALL ON FUNCTION "public"."create_user_usage_row"() TO "authenticated", "service_role";
GRANT ALL ON FUNCTION "public"."handle_new_auth_user"() TO "service_role";
GRANT ALL ON FUNCTION "public"."protect_user_roles_privileged_columns"() TO "authenticated", "service_role";
GRANT ALL ON FUNCTION "public"."protect_user_usage_billing_columns"() TO "authenticated", "service_role";
GRANT EXECUTE ON FUNCTION "public"."search_documents_by_similarity"("query_embedding" "public"."vector", "match_count" integer, "filter" "jsonb") TO "authenticated", "service_role";
GRANT EXECUTE ON FUNCTION "public"."search_documents_by_similarity"("query_embedding" "public"."vector", "match_count" integer, "owner_uuid" "uuid", "metadata_filter" "jsonb") TO "authenticated", "service_role";
GRANT EXECUTE ON FUNCTION "public"."search_gee_datasets_ft"("query" "text") TO "authenticated", "service_role";
GRANT ALL ON FUNCTION "public"."update_user_usage_docs_count"() TO "authenticated", "service_role";
GRANT EXECUTE ON FUNCTION "public"."verify_api_key_hash"("text") TO "anon", "authenticated", "service_role";
GRANT EXECUTE ON FUNCTION "public"."get_shared_report_by_slug"("text", "text") TO "anon", "authenticated", "service_role";

-- Revoke any template-inherited anon grants on private tables & sequences
REVOKE ALL ON TABLE
    "public"."chats",
    "public"."document_files",
    "public"."document_groups",
    "public"."drafted_reports",
    "public"."embeddings",
    "public"."gee_datasets",
    "public"."messages",
    "public"."projects",
    "public"."memories",
    "public"."roi_geometries",
    "public"."analysis_jobs",
    "public"."reports",
    "public"."scheduled_tasks",
    "public"."api_keys",
    "public"."user_integrations",
    "public"."user_roles",
    "public"."user_usage"
FROM PUBLIC, "anon";

REVOKE ALL ON SEQUENCE
    "public"."document_files_id_seq",
    "public"."embeddings_id_seq",
    "public"."gee_datasets_id_seq"
FROM PUBLIC, "anon";

-- Tables & sequences: authenticated + service_role only
GRANT ALL ON TABLE "public"."chats" TO "authenticated", "service_role";
GRANT ALL ON TABLE "public"."document_files" TO "authenticated", "service_role";
GRANT ALL ON SEQUENCE "public"."document_files_id_seq" TO "authenticated", "service_role";
GRANT ALL ON TABLE "public"."document_groups" TO "authenticated", "service_role";
GRANT ALL ON TABLE "public"."drafted_reports" TO "authenticated", "service_role";
GRANT ALL ON TABLE "public"."embeddings" TO "authenticated", "service_role";
GRANT ALL ON SEQUENCE "public"."embeddings_id_seq" TO "authenticated", "service_role";
GRANT ALL ON TABLE "public"."gee_datasets" TO "authenticated", "service_role";
GRANT ALL ON SEQUENCE "public"."gee_datasets_id_seq" TO "authenticated", "service_role";
GRANT ALL ON TABLE "public"."messages" TO "authenticated", "service_role";
GRANT ALL ON TABLE "public"."projects" TO "authenticated", "service_role";
GRANT ALL ON TABLE "public"."memories" TO "authenticated", "service_role";
GRANT ALL ON TABLE "public"."roi_geometries" TO "authenticated", "service_role";
GRANT ALL ON TABLE "public"."analysis_jobs" TO "authenticated", "service_role";
GRANT ALL ON TABLE "public"."reports" TO "authenticated", "service_role";
GRANT ALL ON TABLE "public"."scheduled_tasks" TO "authenticated", "service_role";
GRANT ALL ON TABLE "public"."api_keys" TO "authenticated", "service_role";
GRANT ALL ON TABLE "public"."user_integrations" TO "authenticated", "service_role";
GRANT ALL ON TABLE "public"."user_usage" TO "authenticated", "service_role";

-- user_roles: revoke broad authenticated grants first, then grant SELECT + column-scoped UPDATE only
REVOKE ALL ON TABLE "public"."user_roles" FROM "authenticated";
GRANT SELECT ON TABLE "public"."user_roles" TO "authenticated";
GRANT UPDATE ("name", "organization") ON TABLE "public"."user_roles" TO "authenticated";
GRANT ALL ON TABLE "public"."user_roles" TO "service_role";


-- Explicitly revoke Supabase template default grants to PUBLIC/anon for future objects
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM PUBLIC, "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON FUNCTIONS FROM PUBLIC, "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON TABLES FROM PUBLIC, "anon";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres", "authenticated", "service_role";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres", "authenticated", "service_role";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres", "authenticated", "service_role";

RESET ALL;
