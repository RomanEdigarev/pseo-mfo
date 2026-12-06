CREATE TYPE "public"."partner_network" AS ENUM('leadgid', 'rafinad', 'leads_su', 'other');--> statement-breakpoint
DROP INDEX "leadgid_conversions_lead_goal_idx";--> statement-breakpoint
ALTER TABLE "click_logs" ADD COLUMN "network" "partner_network" DEFAULT 'leadgid' NOT NULL;--> statement-breakpoint
ALTER TABLE "click_logs" ADD COLUMN "payout_goal_ids" jsonb;--> statement-breakpoint
ALTER TABLE "leadgid_conversions" ADD COLUMN "network" "partner_network" DEFAULT 'leadgid' NOT NULL;--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "cbr_registry_number" text;--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "cbr_complaints_per_100k" real;--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "terms_verified_at" date;--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "intent_tags" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "approval_profile" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "partner_conversions_network_lead_goal_idx" ON "leadgid_conversions" USING btree ("network","lead_id","goal_id");