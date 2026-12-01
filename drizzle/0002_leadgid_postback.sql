CREATE TABLE "leadgid_conversions" (
	"id" serial PRIMARY KEY NOT NULL,
	"lead_id" text NOT NULL,
	"goal_id" text NOT NULL,
	"click_id" uuid NOT NULL,
	"status" "click_status" NOT NULL,
	"payout_rub" numeric(10, 2) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "click_logs" ADD COLUMN "leadgid_payout_goal_ids" jsonb;--> statement-breakpoint
ALTER TABLE "leadgid_conversions" ADD CONSTRAINT "leadgid_conversions_click_id_click_logs_click_id_fk" FOREIGN KEY ("click_id") REFERENCES "public"."click_logs"("click_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "leadgid_conversions_lead_goal_idx" ON "leadgid_conversions" USING btree ("lead_id","goal_id");--> statement-breakpoint
CREATE INDEX "leadgid_conversions_click_idx" ON "leadgid_conversions" USING btree ("click_id");