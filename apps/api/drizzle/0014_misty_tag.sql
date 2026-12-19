SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "intents" ADD COLUMN "paused_at" timestamp with time zone;
