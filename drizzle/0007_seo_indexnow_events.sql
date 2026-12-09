CREATE TABLE "seo_indexnow_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"canonical_path" text NOT NULL,
	"event_type" text NOT NULL,
	"content_hash" text NOT NULL,
	"batch_id" text NOT NULL,
	"http_status" integer,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "seo_indexnow_events_path_submitted_idx" ON "seo_indexnow_events" USING btree ("canonical_path","submitted_at");--> statement-breakpoint
CREATE INDEX "seo_indexnow_events_batch_idx" ON "seo_indexnow_events" USING btree ("batch_id");