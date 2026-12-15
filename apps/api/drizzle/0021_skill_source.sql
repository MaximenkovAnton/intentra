SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "skills" ADD COLUMN IF NOT EXISTS "source_url" text;--> statement-breakpoint
ALTER TABLE "skills" ADD COLUMN IF NOT EXISTS "source_updated_at" timestamp with time zone;
