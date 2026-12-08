SET lock_timeout = '10s';
ALTER TABLE "intents" DROP COLUMN IF EXISTS "paused_at";
