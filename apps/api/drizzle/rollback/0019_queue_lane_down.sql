SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "runners" DROP CONSTRAINT IF EXISTS "runners_capacity_check";--> statement-breakpoint
ALTER TABLE "runners" DROP COLUMN IF EXISTS "capacity";--> statement-breakpoint
ALTER TABLE "runners" DROP COLUMN IF EXISTS "batch_paused_at";--> statement-breakpoint
ALTER TABLE "jobs" DROP CONSTRAINT IF EXISTS "jobs_lane_check";--> statement-breakpoint
ALTER TABLE "jobs" DROP COLUMN IF EXISTS "lane";
