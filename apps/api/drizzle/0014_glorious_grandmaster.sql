SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "source_paths" jsonb;