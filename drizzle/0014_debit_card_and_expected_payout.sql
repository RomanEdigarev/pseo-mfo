ALTER TYPE "public"."offer_category" ADD VALUE IF NOT EXISTS 'debit_card';--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN IF NOT EXISTS "expected_payout_rub" numeric(10, 2) DEFAULT '0.00' NOT NULL;
