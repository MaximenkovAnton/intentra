SET lock_timeout = '10s';
DROP TABLE IF EXISTS "task_runs";
ALTER TABLE "intents" DROP COLUMN IF EXISTS "workflow_id";
