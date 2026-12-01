CREATE TYPE "public"."click_status" AS ENUM('clicked', 'pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."offer_category" AS ENUM('bfl', 'refinance', 'credit_card', 'mfo');--> statement-breakpoint
CREATE TYPE "public"."page_cluster" AS ENUM('calculator', 'bfl_city', 'scenario', 'mfo_intent');--> statement-breakpoint
CREATE TABLE "click_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"click_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"offer_id" integer NOT NULL,
	"page_slug" text NOT NULL,
	"calc_segment" text DEFAULT 'direct' NOT NULL,
	"position" integer DEFAULT 1 NOT NULL,
	"status" "click_status" DEFAULT 'clicked' NOT NULL,
	"payout_rub" numeric(10, 2) DEFAULT '0.00' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "geo_entities" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"city_name" text NOT NULL,
	"city_prepositional" text NOT NULL,
	"region_name" text NOT NULL,
	"population" integer NOT NULL,
	"arbitration_court_name" text NOT NULL,
	"arbitration_court_address" text NOT NULL,
	"living_wage_rub" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "offers" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"category" "offer_category" NOT NULL,
	"title" text NOT NULL,
	"badge" text,
	"legal_entity" text NOT NULL,
	"inn" text NOT NULL,
	"erid" text NOT NULL,
	"min_amount_rub" integer NOT NULL,
	"max_amount_rub" integer NOT NULL,
	"min_term_days" integer DEFAULT 7 NOT NULL,
	"max_term_days" integer DEFAULT 30 NOT NULL,
	"daily_rate_pct" numeric(4, 2) DEFAULT '0.80' NOT NULL,
	"rate_text" text NOT NULL,
	"psk_text" text NOT NULL,
	"is_zero_percent_first_loan" boolean DEFAULT false NOT NULL,
	"accepts_bad_credit" boolean DEFAULT false NOT NULL,
	"is_round_the_clock" boolean DEFAULT true NOT NULL,
	"no_phone_calls" boolean DEFAULT false NOT NULL,
	"age_min" integer DEFAULT 18 NOT NULL,
	"age_max" integer DEFAULT 75 NOT NULL,
	"approval_rate_pct" integer DEFAULT 75 NOT NULL,
	"payout_methods" jsonb DEFAULT '["card_mir","sbp"]'::jsonb NOT NULL,
	"features" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"affiliate_url" text NOT NULL,
	"epc_rub" numeric(10, 2) DEFAULT '0.00' NOT NULL,
	"priority_weight" integer DEFAULT 100 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pages" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"cluster" "page_cluster" NOT NULL,
	"geo_slug" text,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"h1" text NOT NULL,
	"content_json" jsonb NOT NULL,
	"filter_rules_json" jsonb NOT NULL,
	"is_published" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "click_logs" ADD CONSTRAINT "click_logs_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "click_logs_click_id_idx" ON "click_logs" USING btree ("click_id");--> statement-breakpoint
CREATE INDEX "click_logs_offer_created_idx" ON "click_logs" USING btree ("offer_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "geo_entities_slug_idx" ON "geo_entities" USING btree ("slug");--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_geo_slug_geo_entities_slug_fk" FOREIGN KEY ("geo_slug") REFERENCES "public"."geo_entities"("slug") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "offers_slug_idx" ON "offers" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "offers_category_active_idx" ON "offers" USING btree ("category","is_active");--> statement-breakpoint
CREATE INDEX "offers_mfo_filters_idx" ON "offers" USING btree ("category","is_active","is_zero_percent_first_loan","accepts_bad_credit");--> statement-breakpoint
CREATE UNIQUE INDEX "pages_slug_idx" ON "pages" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "pages_cluster_pub_idx" ON "pages" USING btree ("cluster","is_published");
