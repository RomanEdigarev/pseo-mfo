CREATE TABLE "offer_feedback_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"offer_slug" text NOT NULL,
	"page_slug" text NOT NULL,
	"outcome" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "offer_feedback_events_offer_outcome_created_idx" ON "offer_feedback_events" USING btree ("offer_slug","outcome","created_at");