SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN IF NOT EXISTS "lane" text NOT NULL DEFAULT 'batch';--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'jobs_lane_check') THEN
    ALTER TABLE "jobs" ADD CONSTRAINT "jobs_lane_check" CHECK ("lane" IN ('batch','interactive'));
  END IF;
END $$;--> statement-breakpoint
UPDATE "jobs" SET "lane" = 'interactive' WHERE "lane" = 'batch' AND "payload"->>'kind' IN ('intake','discuss');--> statement-breakpoint
ALTER TABLE "jobs" VALIDATE CONSTRAINT "jobs_lane_check";--> statement-breakpoint
ALTER TABLE "runners" ADD COLUMN IF NOT EXISTS "batch_paused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "runners" ADD COLUMN IF NOT EXISTS "capacity" integer NOT NULL DEFAULT 1;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runners_capacity_check') THEN
    ALTER TABLE "runners" ADD CONSTRAINT "runners_capacity_check" CHECK ("capacity" >= 1);
  END IF;
END $$;--> statement-breakpoint
ANALYZE "jobs";
