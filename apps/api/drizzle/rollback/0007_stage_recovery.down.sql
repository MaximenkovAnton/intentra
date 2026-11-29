SET lock_timeout = '10s';
ALTER TABLE "specs" DROP CONSTRAINT IF EXISTS "specs_job_id_jobs_id_fk";
ALTER TABLE "specs" DROP COLUMN IF EXISTS "job_id";
