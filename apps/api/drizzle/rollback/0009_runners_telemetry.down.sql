SET lock_timeout = '10s';
ALTER TABLE "runners" DROP COLUMN IF EXISTS "adapters";
ALTER TABLE "runners" DROP COLUMN IF EXISTS "max_concurrent_jobs";
ALTER TABLE "runners" DROP COLUMN IF EXISTS "cpu_cores";
ALTER TABLE "runners" DROP COLUMN IF EXISTS "cpu_load_percent";
ALTER TABLE "runners" DROP COLUMN IF EXISTS "memory_used_bytes";
ALTER TABLE "runners" DROP COLUMN IF EXISTS "memory_total_bytes";
