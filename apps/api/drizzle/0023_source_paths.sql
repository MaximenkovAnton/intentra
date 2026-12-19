SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "source_paths" jsonb;
