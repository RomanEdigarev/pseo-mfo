CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE TABLE "cbr_mfo_registry" (
	"id" serial PRIMARY KEY NOT NULL,
	"reg_number" text NOT NULL,
	"status" text NOT NULL,
	"mfo_type" text NOT NULL,
	"inn" text,
	"ogrn" text,
	"full_name" text NOT NULL,
	"short_name" text,
	"official_domains" text[] DEFAULT '{}'::text[] NOT NULL,
	"official_etld1" text[] DEFAULT '{}'::text[] NOT NULL,
	"address" text,
	"phone" text,
	"email" text,
	"registered_at" date,
	"excluded_at" date,
	"search_text" text NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cbr_sync_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"status" text NOT NULL,
	"rows_total" integer DEFAULT 0 NOT NULL,
	"rows_active" integer DEFAULT 0 NOT NULL,
	"rows_excluded" integer DEFAULT 0 NOT NULL,
	"checksum" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"error_message" text
);
--> statement-breakpoint
CREATE TABLE "cbr_warning_list" (
	"id" serial PRIMARY KEY NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"inn" text,
	"domains" text[] DEFAULT '{}'::text[] NOT NULL,
	"social_handles" text[] DEFAULT '{}'::text[] NOT NULL,
	"signs" text[] DEFAULT '{}'::text[] NOT NULL,
	"region" text,
	"address" text,
	"is_liquidated" boolean DEFAULT false NOT NULL,
	"added_at" date,
	"source_updated_at" date,
	"search_text" text NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "cbr_mfo_registry_reg_number_idx" ON "cbr_mfo_registry" USING btree ("reg_number");--> statement-breakpoint
CREATE INDEX "cbr_mfo_registry_inn_idx" ON "cbr_mfo_registry" USING btree ("inn");--> statement-breakpoint
CREATE INDEX "cbr_mfo_registry_ogrn_idx" ON "cbr_mfo_registry" USING btree ("ogrn");--> statement-breakpoint
CREATE INDEX "cbr_mfo_registry_status_idx" ON "cbr_mfo_registry" USING btree ("status");--> statement-breakpoint
CREATE INDEX "cbr_mfo_registry_official_domains_gin_idx" ON "cbr_mfo_registry" USING gin ("official_domains");--> statement-breakpoint
CREATE INDEX "cbr_mfo_registry_official_etld1_gin_idx" ON "cbr_mfo_registry" USING gin ("official_etld1");--> statement-breakpoint
CREATE INDEX "cbr_mfo_registry_search_text_trgm_idx" ON "cbr_mfo_registry" USING gin ("search_text" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "cbr_sync_runs_source_started_idx" ON "cbr_sync_runs" USING btree ("source","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "cbr_warning_list_external_id_idx" ON "cbr_warning_list" USING btree ("external_id");--> statement-breakpoint
CREATE INDEX "cbr_warning_list_inn_idx" ON "cbr_warning_list" USING btree ("inn");--> statement-breakpoint
CREATE INDEX "cbr_warning_list_domains_gin_idx" ON "cbr_warning_list" USING gin ("domains");--> statement-breakpoint
CREATE INDEX "cbr_warning_list_social_handles_gin_idx" ON "cbr_warning_list" USING gin ("social_handles");--> statement-breakpoint
CREATE INDEX "cbr_warning_list_search_text_trgm_idx" ON "cbr_warning_list" USING gin ("search_text" gin_trgm_ops);