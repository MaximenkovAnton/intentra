SET lock_timeout = '10s';
ALTER TABLE "jobs" ADD COLUMN IF NOT EXISTS "lane" text NOT NULL DEFAULT 'batch';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'jobs_lane_check') THEN
    ALTER TABLE "jobs" ADD CONSTRAINT "jobs_lane_check" CHECK ("lane" IN ('batch','interactive')) NOT VALID;
  END IF;
END $$;
UPDATE "jobs" SET "lane" = 'interactive' WHERE "lane" = 'batch' AND "payload"->>'kind' IN ('intake','discuss');
ALTER TABLE "jobs" VALIDATE CONSTRAINT "jobs_lane_check";
ANALYZE "jobs";
