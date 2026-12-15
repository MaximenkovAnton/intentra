SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "skills" DROP COLUMN IF EXISTS "source_updated_at";--> statement-breakpoint
ALTER TABLE "skills" DROP COLUMN IF EXISTS "source_url";
