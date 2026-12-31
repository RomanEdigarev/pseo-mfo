CREATE TYPE "public"."news_status" AS ENUM('draft', 'published', 'archived', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."news_stream" AS ENUM('cbr_diff', 'official_feed');--> statement-breakpoint
CREATE TABLE "cbr_registry_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"sync_run_id" integer,
	"source" text NOT NULL,
	"event_type" text NOT NULL,
	"entity_key" text NOT NULL,
	"inn" text,
	"entity_name" text NOT NULL,
	"mfo_slug" text,
	"event_date" date,
	"payload_json" jsonb NOT NULL,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cbr_registry_events_dedup_idx" UNIQUE NULLS NOT DISTINCT("source","event_type","entity_key","event_date")
);
--> statement-breakpoint
CREATE TABLE "news_articles" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"stream" "news_stream" NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"h1" text NOT NULL,
	"lead" text NOT NULL,
	"content_json" jsonb NOT NULL,
	"effective_date" date,
	"reading_time_min" integer DEFAULT 2 NOT NULL,
	"linked_mfo_slugs" text[] DEFAULT '{}'::text[] NOT NULL,
	"linked_tool_paths" text[] DEFAULT '{}'::text[] NOT NULL,
	"linked_intent_slugs" text[] DEFAULT '{}'::text[] NOT NULL,
	"evidence_fact_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"source_raw_id" bigint,
	"source_label" text NOT NULL,
	"source_url" text NOT NULL,
	"quality_report_json" jsonb,
	"content_hash" text NOT NULL,
	"status" "news_status" DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "news_sources_raw" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"stream" "news_stream" NOT NULL,
	"source_key" text NOT NULL,
	"external_id" text NOT NULL,
	"external_url" text NOT NULL,
	"title_raw" text NOT NULL,
	"summary_raw" text DEFAULT '' NOT NULL,
	"body_raw" text DEFAULT '' NOT NULL,
	"document_number" text,
	"source_published_at" timestamp with time zone NOT NULL,
	"content_hash" text NOT NULL,
	"triage_score" integer DEFAULT 0 NOT NULL,
	"triage_category" text,
	"triage_status" text DEFAULT 'new' NOT NULL,
	"triage_reason" text,
	"matched_metadata_json" jsonb,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cbr_registry_events" ADD CONSTRAINT "cbr_registry_events_sync_run_id_cbr_sync_runs_id_fk" FOREIGN KEY ("sync_run_id") REFERENCES "public"."cbr_sync_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "news_articles" ADD CONSTRAINT "news_articles_source_raw_id_news_sources_raw_id_fk" FOREIGN KEY ("source_raw_id") REFERENCES "public"."news_sources_raw"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cbr_registry_events_detected_idx" ON "cbr_registry_events" USING btree ("source","detected_at");--> statement-breakpoint
CREATE UNIQUE INDEX "news_articles_slug_idx" ON "news_articles" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "news_articles_status_pub_idx" ON "news_articles" USING btree ("status","published_at");--> statement-breakpoint
CREATE INDEX "news_articles_cat_status_pub_idx" ON "news_articles" USING btree ("category","status","published_at");--> statement-breakpoint
CREATE INDEX "news_articles_mfo_slugs_gin_idx" ON "news_articles" USING gin ("linked_mfo_slugs");--> statement-breakpoint
CREATE UNIQUE INDEX "news_sources_raw_source_ext_idx" ON "news_sources_raw" USING btree ("source_key","external_id");--> statement-breakpoint
CREATE INDEX "news_sources_raw_status_score_idx" ON "news_sources_raw" USING btree ("triage_status","triage_score");--> statement-breakpoint
CREATE INDEX "news_sources_raw_doc_num_idx" ON "news_sources_raw" USING btree ("document_number");