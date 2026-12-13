SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "escalations" ADD COLUMN IF NOT EXISTS "batch_id" text;--> statement-breakpoint
ALTER TABLE "escalations" ADD COLUMN IF NOT EXISTS "kind" text;--> statement-breakpoint
ALTER TABLE "escalations" ADD COLUMN IF NOT EXISTS "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "escalations" SET "batch_id" = "id"::text WHERE "batch_id" IS NULL;--> statement-breakpoint
UPDATE "escalations" SET "kind" = 'decision' WHERE "kind" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "escalations_intent_batch_idx" ON "escalations" USING btree ("intent_id","batch_id");--> statement-breakpoint
ANALYZE "escalations";
