CREATE TABLE IF NOT EXISTS "seo_sync_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"source" text NOT NULL,
	"status" text NOT NULL,
	"watermark_date" date,
	"rows_upserted" integer DEFAULT 0 NOT NULL,
	"error_code" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "seo_sync_runs_run_id_idx" ON "seo_sync_runs" USING btree ("run_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "seo_sync_runs_source_started_idx" ON "seo_sync_runs" USING btree ("source","started_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "seo_search_daily" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"engine" text NOT NULL,
	"canonical_path" text NOT NULL,
	"query" text,
	"device" text DEFAULT 'ALL' NOT NULL,
	"impressions" integer DEFAULT 0 NOT NULL,
	"clicks" integer DEFAULT 0 NOT NULL,
	"ctr" real DEFAULT 0 NOT NULL,
	"position" real DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "seo_search_daily_natural_idx" ON "seo_search_daily" USING btree ("date","engine","canonical_path","query","device") NULLS NOT DISTINCT;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "seo_search_daily_path_date_idx" ON "seo_search_daily" USING btree ("canonical_path","date");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "seo_index_snapshots" (
	"id" serial PRIMARY KEY NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	"engine" text NOT NULL,
	"canonical_path" text NOT NULL,
	"verdict" text NOT NULL,
	"excluded_reason" text,
	"canonical_declared" text,
	"canonical_selected" text,
	"last_crawl_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "seo_index_snapshots_natural_idx" ON "seo_index_snapshots" USING btree ("checked_at","engine","canonical_path");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "seo_index_snapshots_path_idx" ON "seo_index_snapshots" USING btree ("canonical_path","checked_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "seo_metrika_daily" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"canonical_path" text NOT NULL,
	"traffic_source" text NOT NULL,
	"device" text DEFAULT 'all' NOT NULL,
	"visits" integer DEFAULT 0 NOT NULL,
	"users" integer DEFAULT 0 NOT NULL,
	"offer_click_reaches" integer DEFAULT 0 NOT NULL,
	"bounce_rate" real DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "seo_metrika_daily_natural_idx" ON "seo_metrika_daily" USING btree ("date","canonical_path","traffic_source","device");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "seo_metrika_daily_path_date_idx" ON "seo_metrika_daily" USING btree ("canonical_path","date");
