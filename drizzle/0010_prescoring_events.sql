CREATE TABLE "prescoring_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"page_path" text DEFAULT '/kalkulyator/podbor-zaima' NOT NULL,
	"event_type" text NOT NULL,
	"score_band" text NOT NULL,
	"route_code" text NOT NULL,
	"stop_factor_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "prescoring_events_type_band_created_idx" ON "prescoring_events" USING btree ("event_type","score_band","created_at");