CREATE TABLE "doc_builder_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"template_slug" text NOT NULL,
	"event_type" text NOT NULL,
	"meta_variant" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "doc_builder_events_slug_type_created_idx" ON "doc_builder_events" USING btree ("template_slug","event_type","created_at");