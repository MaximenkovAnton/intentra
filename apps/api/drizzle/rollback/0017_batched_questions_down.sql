SET lock_timeout = '10s';
DROP INDEX IF EXISTS "escalations_intent_batch_idx";
ALTER TABLE "escalations" DROP COLUMN IF EXISTS "position";
ALTER TABLE "escalations" DROP COLUMN IF EXISTS "kind";
ALTER TABLE "escalations" DROP COLUMN IF EXISTS "batch_id";
